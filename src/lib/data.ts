// Books and shelf ranges, cached in IndexedDB: a repeat visit starts instantly from the cache and
// then checks Supabase for changes (stale-while-revalidate).

import type { RawBook } from "./types";
import type { ShelfConfig, Submission } from "./shelves";
import { cacheGet, cacheSet } from "./cache";
import { countRows, fetchAll, fetchJson } from "./rest";

const BOOK_FIELDS =
  "id,code,title,author,nickname,contributors,in_book,publisher,city,year,notes,vols,copies,parent,alias";
const SHELF_FIELDS = "id,column_id,shelf_num,status,start_code,start_vol,end_code,end_vol,created_at";

interface Cached<T> {
  version: string;
  rows: T[];
}

/** Rows count + newest change: cheap to ask, changes whenever the table does. */
async function tableVersion(table: string, stamp: string): Promise<{ version: string; total: number }> {
  const [total, latest] = await Promise.all([
    countRows(table),
    fetchJson<Record<string, string>[]>(`${table}?select=${stamp}&order=${stamp}.desc&limit=1`),
  ]);
  return { version: `${total}|${latest[0]?.[stamp] ?? ""}`, total };
}

/**
 * Calls `onRows` with cached rows right away (when there are any), then again if Supabase has newer
 * data. Resolves once the fresh check is done.
 */
async function syncTable<T>(
  table: string,
  select: string,
  order: string,
  stamp: string,
  onRows: (rows: T[], fresh: boolean) => void,
): Promise<void> {
  const key = `table:${table}`;
  const cached = await cacheGet<Cached<T>>(key);
  if (cached) onRows(cached.rows, false);
  const { version, total } = await tableVersion(table, stamp);
  if (cached?.version === version) return;
  const rows = await fetchAll<T>(table, select, order, total);
  onRows(rows, true);
  void cacheSet(key, { version, rows } satisfies Cached<T>);
}

export function syncBooks(onRows: (rows: RawBook[], fresh: boolean) => void) {
  return syncTable<RawBook>("books", BOOK_FIELDS, "code.asc,id.asc", "updated_at", (rows, fresh) =>
    onRows(rows.map(compact), fresh),
  );
}

export function syncShelves(onRows: (rows: Submission[], fresh: boolean) => void) {
  return syncTable<Submission>("shelf_submissions", SHELF_FIELDS, "created_at.asc,id.asc", "created_at", onRows);
}

export async function loadShelfConfig(): Promise<ShelfConfig> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/shelf_config.json`, {
    cache: "no-cache",
  });
  if (!res.ok) throw new Error(`shelf_config.json: ${res.status}`);
  return res.json() as Promise<ShelfConfig>;
}

// Drop nulls so rows look like the catalog the rest of the code expects.
function compact(row: RawBook): RawBook {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (v != null && v !== false && v !== "") out[k] = v;
  return out as unknown as RawBook;
}
