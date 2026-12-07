"""Mirror the library Excel file into the Supabase `books` table.

Usage:
    uv run --with pandas --with openpyxl --with "psycopg[binary]" python scripts/sync_books.py [file.xlsx]

Needs SUPABASE_DB_URL (a Postgres connection string). Without it, prints what it would write.
Rows are upserted by id, only changed rows get a new updated_at, rows missing from the file are deleted.
"""
import os
import re
import sys
from pathlib import Path

import pandas as pd

EXCEL_PATH = Path("data/tblbooks2026.xlsx")
SHEET_NAME = "tblbooks"                 # Falls back to the first sheet if this name doesn't exist

# Dewey code: 3 digits (100-999), optionally followed by decimals.
DEWEY_RE = re.compile(r"^([1-9]\d{2})(?:\.(\d{1,3}))?")


def clean_str(val) -> str:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return ""
    s = re.sub(r"\s+", " ", str(val)).strip()
    return "" if s.lower() == "nan" else s


def parse_int(val) -> int | None:
    m = re.search(r"\d+", clean_str(val))
    return int(m.group(0)) if m else None


def normalize_code(val) -> str | None:
    """'104.2' -> '104.20', '100' -> '100.00', '104.115' -> '104.115'.

    Excel stores codes as numbers, so trailing zeros get lost (104.20 becomes 104.2).
    Padding to two decimals restores them. Returns None for non-Dewey values (e.g. 0).
    """
    m = DEWEY_RE.match(clean_str(val))
    if not m:
        return None
    decimals = (m.group(2) or "").ljust(2, "0")
    return f"{m.group(1)}.{decimals}"


def build_author(row) -> str:
    """Honorific + first name + family name, e.g. "ר' שמעון פרץ יפה"."""
    return " ".join(p for p in (clean_str(row.get(c)) for c in ("title", "private", "family")) if p)


def build_nickname(row, author: str) -> str:
    """Nickname/acronym like רש"י. Skipped if it's already part of the author's name."""
    nick = clean_str(row.get("nickn"))
    return "" if not nick or nick in author else nick


# ---- Books bound together in one physical volume ("בתוך ספר") ----------------------------
# A row with כרכים = 0 has no volume of its own: it's printed inside another book.
# Its host is found, in this order:
#   1. same code + same inbookcode, and the host has its own volume(s)
#   2. same code, and the host's title matches the row's "בתוך ספר" text
#   3. same code, and there's exactly one book with its own volume at that code
# Rows like "מאור עינים - ראה: תורה מאור עינים" are another name for the host, not a separate
# work, so they're marked alias=True: searchable, but not listed as a sub-book.
ALIAS_RE = re.compile(r"(?:\s-\s*|^)(?:ראה|עיין)\b|ראה:")


def title_key(s: str) -> str:
    """Loose title comparison: letters only, ignoring ו/י spelling differences (פרושים = פירושים)."""
    s = re.sub(r"[^\u05d0-\u05eaA-Za-z0-9]", "", s or "")
    return re.sub(r"[וי]", "", s)


def link_bound_books(books: list[dict]) -> None:
    by_code: dict[str, list[dict]] = {}
    for b in books:
        by_code.setdefault(b["code"], []).append(b)

    parent: dict[int, dict] = {}
    for code, group in by_code.items():
        own_volume = [b for b in group if b["_vols"] > 0]
        for b in group:
            if b["_vols"] > 0:
                continue
            host = None
            same_ibc = [h for h in own_volume if b["_ibc"] and h["_ibc"] == b["_ibc"]]
            if len(same_ibc) == 1:
                host = same_ibc[0]
            if host is None and b.get("in_book"):
                key = title_key(b["in_book"])
                for h in group:
                    hk = title_key(h.get("title", ""))
                    if h is not b and key and hk and (hk == key or hk.startswith(key) or key.startswith(hk)):
                        host = h
                        break
            if host is None and len(own_volume) == 1:
                host = own_volume[0]
            if host is not None:
                parent[id(b)] = host

    # A chain (A inside B, B inside C) is one physical volume: point everything at the top book.
    for b in books:
        host, seen = parent.get(id(b)), {id(b)}
        while host is not None and id(host) in parent and id(host) not in seen:
            seen.add(id(host))
            host = parent[id(host)]
        if host is not None and host is not b and host.get("id"):
            b["parent"] = host["id"]
            if ALIAS_RE.search(b.get("title", "")):
                b["alias"] = True


def read_sheet(path: Path) -> pd.DataFrame:
    sheets = pd.ExcelFile(path).sheet_names
    sheet = SHEET_NAME if SHEET_NAME in sheets else sheets[0]
    if sheet != SHEET_NAME:
        print(f"Sheet '{SHEET_NAME}' not found, using '{sheet}'.")
    return pd.read_excel(path, sheet_name=sheet, dtype=str)


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else EXCEL_PATH
    df = read_sheet(path)

    books, skipped = [], 0
    for _, row in df.iterrows():
        code = normalize_code(row.get("numID"))
        if not code:
            skipped += 1
            continue

        entry = {"code": code}
        book_id = clean_str(row.get("codeID"))
        if book_id:
            entry["id"] = book_id
        entry["_vols"] = parse_int(row.get("כרכים")) or 0      # helper fields, removed before saving
        entry["_ibc"] = clean_str(row.get("inbookcode"))

        title = clean_str(row.get("שם ספר"))
        if title:
            entry["title"] = title

        author = build_author(row)
        if author:
            entry["author"] = author
        nickname = build_nickname(row, author)
        if nickname:
            entry["nickname"] = nickname

        optional = {
            "contributors": "מחבר נוסף",     # additional author, shown as "מחבר נוסף: ..."
            "donors": "תורמים",              # kept in the data, not shown on the site
            "in_book": "בתוך ספר",
            "publisher": "המוציא לאור",
            "city": "עיר ההוצאה לאור",
            "year": "שנת ההוצאה לאור",
            "notes": "הערות על הספר",
        }
        for key, col in optional.items():
            val = clean_str(row.get(col))
            if val:
                entry[key] = val

        vols = parse_int(row.get("כרכים"))
        if vols and vols > 1:
            entry["vols"] = vols
        copies = parse_int(row.get("עותקים"))
        if copies and copies > 1:
            entry["copies"] = copies

        books.append(entry)

    link_bound_books(books)
    for b in books:
        b.pop("_vols", None)
        b.pop("_ibc", None)
    print(f"Read {len(books)} books (skipped {skipped} rows without a Dewey code).")

    db_url = os.environ.get("SUPABASE_DB_URL")
    if not db_url:
        print("SUPABASE_DB_URL is not set: nothing written.")
        return
    write_books(db_url, books)


COLUMNS = ["id", "code", "title", "author", "nickname", "contributors", "donors", "in_book",
           "publisher", "city", "year", "notes", "vols", "copies", "parent", "alias"]


def write_books(db_url: str, books: list[dict]) -> None:
    import psycopg

    cols = ", ".join(COLUMNS)
    changed = " OR ".join(f"b.{c} IS DISTINCT FROM excluded.{c}" for c in COLUMNS[1:])
    updates = ", ".join(f"{c} = excluded.{c}" for c in COLUMNS[1:])
    with psycopg.connect(db_url) as conn, conn.cursor() as cur:
        cur.execute("CREATE TEMP TABLE incoming (LIKE public.books INCLUDING DEFAULTS) ON COMMIT DROP")
        with cur.copy(f"COPY incoming ({cols}) FROM STDIN") as copy:
            for b in books:
                copy.write_row([bool(b.get("alias")) if c == "alias" else b.get(c) for c in COLUMNS])
        cur.execute(f"""
            INSERT INTO public.books AS b ({cols}) SELECT {cols} FROM incoming
            ON CONFLICT (id) DO UPDATE SET {updates}, updated_at = now() WHERE {changed}""")
        upserted = cur.rowcount
        cur.execute("DELETE FROM public.books b WHERE NOT EXISTS (SELECT 1 FROM incoming i WHERE i.id = b.id)")
        print(f"Inserted or changed {upserted} rows, deleted {cur.rowcount}.")


if __name__ == "__main__":
    main()
