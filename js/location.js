// Where is a book? Uses the shelf ranges saved by mapping.html (Supabase table shelf_submissions)
// and shelf_config.json for how many shelves each column has.

import { padCode } from "./common.js";

let loading = null;

// Loads once per page; later calls reuse the same result.
export function loadLocations() {
  if (!loading) loading = fetchLocations();
  return loading;
}

async function fetchLocations() {
  const cfg = window.APP_CONFIG || {};
  if (!window.supabase || !cfg.SUPABASE_URL || /PASTE_/.test(cfg.SUPABASE_URL)) {
    throw new Error("Supabase is not configured");
  }
  const db = window.supabase.createClient(
    cfg.SUPABASE_URL.trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, ""),
    cfg.SUPABASE_ANON_KEY.trim()
  );

  const [subsRes, cfgRes] = await Promise.all([
    db.from("shelf_submissions")
      .select("column_id,shelf_num,status,start_code,start_vol,end_code,end_vol,created_at")
      .order("created_at", { ascending: true }),
    fetch("shelf_config.json", { cache: "no-store" }).catch(() => null),
  ]);
  if (subsRes.error) throw new Error(subsRes.error.message);

  // Latest submission per column+shelf wins (same rule as mapping.html)
  const latest = new Map();
  for (const s of subsRes.data || []) {
    if (s.shelf_num >= 1) latest.set(`${s.column_id}|${s.shelf_num}`, s);
  }
  // Highest shelf number saved for each column (any status), so a column drawn with too few
  // shelves in shelf_config.json still shows every shelf that was actually mapped.
  const maxShelf = new Map();
  for (const r of latest.values()) {
    const col = r.column_id.toLowerCase();
    maxShelf.set(col, Math.max(maxShelf.get(col) || 0, Number(r.shelf_num)));
  }

  const ranges = [...latest.values()]
    .filter((r) => r.status === "indexed" && r.start_code && r.end_code)
    .map((r) => ({
      col: r.column_id,
      shelf: Number(r.shelf_num),
      start: padCode(r.start_code),
      sVol: r.start_vol || 0,
      end: padCode(r.end_code),
      eVol: r.end_vol || 0,
    }));

  let shelfConfig = { default: 5, letters: { d: 3, e: 3, f: 3, g: 3 }, columns: {} };
  if (cfgRes && cfgRes.ok) {
    try { shelfConfig = await cfgRes.json(); }
    catch (e) { console.warn("shelf_config.json is not valid JSON, using fallback shelf counts", e); }
  } else {
    console.warn("shelf_config.json could not be loaded, using fallback shelf counts");
  }
  return { ranges, shelfConfig, maxShelf };
}

// Shelves to draw for a column: shelf_config.json, or more if more shelves were actually mapped.
export function shelvesToDraw(colId, data) {
  return Math.max(shelfCount(colId, data.shelfConfig), (data.maxShelf && data.maxShelf.get(colId.toLowerCase())) || 0);
}

export function shelfCount(colId, shelfConfig) {
  const id = colId.toLowerCase();
  const base = id.replace(/_\d+$/, "");
  const cols = shelfConfig.columns || {};
  if (cols[id] != null) return cols[id];
  if (cols[base] != null) return cols[base];
  const byLetter = (shelfConfig.letters || {})[id[0]];
  return byLetter != null ? byLetter : shelfConfig.default || 5;
}

// Codes always have a 3-digit whole part, so comparing the padded strings compares them as decimals.
function inRange(r, q, v) {
  const afterStart = q > r.start || (q === r.start && (v === 0 || v >= r.sVol));
  const beforeEnd = q < r.end || (q === r.end && (v === 0 || r.eVol === 0 || v <= r.eVol));
  return afterStart && beforeEnd;
}

// Returns { hits: [{ col, shelf, vols: [..] }], missingVols: [..] }.
// For a multi-volume set each volume is looked up separately, so a set split across columns shows all of them.
export function findLocations(data, code, vols) {
  const q = padCode(code);
  const volList = vols > 1 ? Array.from({ length: vols }, (_, i) => i + 1) : [0];
  const hits = new Map();
  const missingVols = [];

  for (const v of volList) {
    let found = false;
    for (const r of data.ranges) {
      if (!inRange(r, q, v)) continue;
      found = true;
      const key = `${r.col}|${r.shelf}`;
      if (!hits.has(key)) hits.set(key, { col: r.col, shelf: r.shelf, vols: [] });
      if (v > 0) hits.get(key).vols.push(v);
    }
    if (!found && v > 0) missingVols.push(v);
  }

  // Order by the first volume each shelf holds (volume 1's shelf first), then by column and shelf
  const firstVol = (h) => (h.vols.length ? Math.min(...h.vols) : Infinity);
  const sorted = [...hits.values()].sort(
    (a, b) => firstVol(a) - firstVol(b)
      || a.col.localeCompare(b.col, undefined, { numeric: true })
      || a.shelf - b.shelf
  );
  return { hits: sorted, missingVols };
}
