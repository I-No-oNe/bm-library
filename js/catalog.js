// Loads books_catalog.json and groups books bound together in one volume.
//
// Each returned "group" is a book that stands on the shelf by itself (the host), with:
//   group.subs     – works printed inside it ("בתוך ספר"), in catalog order
//   group.aliases  – other names that point to it ("... - ראה: ..."), used only for searching
// Every entry also gets pre-normalized search fields (_title, _author, _other).

import { normalizeText, authorLine } from "./common.js";

export async function loadCatalog() {
  const file = (window.APP_CONFIG || {}).BOOKS_CATALOG_JSON || "books_catalog.json";
  const res = await fetch(file);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const entries = await res.json();

  const byId = new Map();
  entries.forEach((b, i) => {
    b._i = i;
    b.subs = [];
    b.aliases = [];
    b.host = null;
    if (b.id != null) byId.set(String(b.id), b);
  });

  for (const b of entries) {
    const host = b.parent != null ? byId.get(String(b.parent)) : null;
    if (host && host !== b) {
      b.host = host;
      (b.alias ? host.aliases : host.subs).push(b);
    }
  }

  for (const b of entries) {
    b._title = normalizeText(b.title);
    b._author = normalizeText(`${authorLine(b)} ${b.contributors || ""}`);
    b._other = normalizeText(`${b.publisher || ""} ${b.notes || ""} ${b.in_book || ""}`);
  }
  for (const b of entries) {
    b._aliases = b.aliases.map((a) => a._title).join(" ");
  }

  const groups = entries
    .filter((b) => !b.host)
    .sort((a, b) => a.code.localeCompare(b.code) || a._i - b._i);

  return { entries, groups };
}
