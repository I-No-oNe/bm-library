// Draws a book's location in the book window:
//   - in the details pane: a list of column/shelf/volumes (ordered from the first volume) and a small
//     drawing of each column's shelves, with the book's shelves in red
//   - in the map pane: the whole library map with the book's columns in red, glowing, and labelled with
//     their names beside them (not on top), plus a zoom button. Clicking any column shows its name.

import { escapeHtml, compressNumbers } from "./common.js";
import { shelvesToDraw } from "./location.js";

let svgPromise = null;
function getSvgText() {
  if (!svgPromise) {
    const file = (window.APP_CONFIG || {}).SVG_FILENAME || "library_map.svg";
    svgPromise = fetch(file).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    });
  }
  return svgPromise;
}

const MAX_DIAGRAMS = 6;                       // more columns than this: show the list only
const COLUMN_ID = /^[a-z]\d+(_\d+)?$/i;       // shelf columns in library_map.svg: a1, f10, d3_2 ...
const SVG_NS = "http://www.w3.org/2000/svg";
const LABEL_SIZE = { full: 38, zoom: 18 };    // label font size in map units

const colName = (col) => col.toUpperCase();
// Numbers like "1–17" must stay left-to-right inside Hebrew text
const ltr = (s) => `<bdi dir="ltr">${s}</bdi>`;

// infoBox: where the list + shelf drawing go. mapPane: { box, zoomBtn } in the map pane.
// Returns false when the book has no known location (the caller then hides the map pane).
export async function renderLocation(infoBox, mapPane, data, result) {
  const { hits, missingVols } = result;
  if (!hits.length) {
    infoBox.innerHTML = `<p class="loc-note">המיקום של ספר זה עדיין לא מופה.</p>`;
    return false;
  }

  // hits are already ordered by first volume, so columns keep that order too
  const byCol = new Map();
  for (const h of hits) {
    if (!byCol.has(h.col)) byCol.set(h.col, []);
    byCol.get(h.col).push(h);
  }

  const lines = hits.map((h) => {
    const vols = h.vols.length ? ` · כרכים ${ltr(compressNumbers(h.vols))}` : "";
    return `<li data-col="${escapeHtml(h.col)}"><strong>עמודה ${escapeHtml(colName(h.col))}</strong> · מדף ${h.shelf}${vols}</li>`;
  });
  if (missingVols.length) {
    lines.push(`<li class="loc-missing">כרכים ${ltr(compressNumbers(missingVols))}: מיקום לא ידוע</li>`);
  }

  let diagrams = "";
  if (byCol.size <= MAX_DIAGRAMS) {
    diagrams = `<div class="shelf-diagrams">${[...byCol.entries()].map(([col, colHits]) => {
      const red = new Set(colHits.map((h) => h.shelf));
      const n = Math.max(shelvesToDraw(col, data), ...red);
      const shelves = Array.from({ length: n }, (_, i) =>
        `<div class="shelf-box${red.has(i + 1) ? " is-here" : ""}">מדף ${i + 1}</div>`).join("");
      return `<div class="shelf-diagram" data-col="${escapeHtml(col)}"><div class="shelf-col-name">${escapeHtml(colName(col))}</div>${shelves}</div>`;
    }).join("")}</div>`;
  }
  infoBox.innerHTML = `<ul class="loc-list">${lines.join("")}</ul>${diagrams}`;

  // ---- Map pane ----
  const { box, zoomBtn } = mapPane;
  box.innerHTML = `<p class="loc-note">טוען מפה...</p>`;
  zoomBtn.hidden = true;
  try {
    box.innerHTML = await getSvgText();
  } catch {
    box.innerHTML = `<p class="loc-note">לא ניתן לטעון את המפה.</p>`;
    return true;
  }

  const svg = box.querySelector("svg");
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const fullView = svg.getAttribute("viewBox") || "0 0 1047 2221";

  enableColumnNames(svg, box);

  const els = new Map();
  for (const col of byCol.keys()) {
    const el = svg.querySelector(`[id="${CSS.escape(col)}"]`);
    if (el) {
      el.classList.add("loc-hit");
      els.set(col, el);
    }
  }

  addGlow(svg, [...els.values()]);
  let labelLayer = null;
  const drawLabels = (size) => {
    if (labelLayer) labelLayer.remove();
    labelLayer = addLabels(svg, els, size, fullView);
  };
  drawLabels(LABEL_SIZE.full);

  // Pointing at a line or a shelf drawing in the details pane marks that column on the map
  infoBox.querySelectorAll("[data-col]").forEach((item) => {
    const el = els.get(item.dataset.col);
    if (!el) return;
    item.addEventListener("mouseenter", () => el.classList.add("loc-focus"));
    item.addEventListener("mouseleave", () => el.classList.remove("loc-focus"));
  });

  const bbox = unionBox([...els.values()]);
  if (!bbox) return true;

  const zoomView = zoomBox(bbox, fullView);
  let zoomed = false;
  zoomBtn.hidden = false;
  zoomBtn.textContent = "התקרב";
  zoomBtn.onclick = () => {
    zoomed = !zoomed;
    svg.setAttribute("viewBox", zoomed ? zoomView : fullView);
    drawLabels(zoomed ? LABEL_SIZE.zoom : LABEL_SIZE.full);
    zoomBtn.textContent = zoomed ? "הצג את כל המפה" : "התקרב";
  };
  return true;
}

// A soft, slowly pulsing red glow around each of the book's columns, so they stand out on the full map.
// It's a blurred red outline drawn over the column's edges, so the column itself stays visible.
function addGlow(svg, els) {
  if (!els.length) return;
  let defs = svg.querySelector("defs");
  if (!defs) { defs = document.createElementNS(SVG_NS, "defs"); svg.prepend(defs); }
  defs.insertAdjacentHTML("beforeend",
    `<filter id="locGlow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="9"/></filter>`);
  for (const el of els) {
    const glow = el.cloneNode(true);
    glow.removeAttribute("id");
    glow.querySelectorAll("[id], title").forEach((n) => (n.tagName === "title" ? n.remove() : n.removeAttribute("id")));
    glow.setAttribute("class", "loc-glow");
    glow.setAttribute("filter", "url(#locGlow)");
    el.parentNode.appendChild(glow);
  }
}

// Name tags beside the book's columns: pushed away from the centre of the shape each column belongs to
// (outward along a semicircle, into the aisle next to a wall shelf), with a thin line to the column.
function addLabels(svg, els, size, fullView) {
  const [vx, vy, vw, vh] = fullView.split(/[\s,]+/).map(Number);
  const layer = document.createElementNS(SVG_NS, "g");
  layer.setAttribute("class", "loc-labels");
  svg.appendChild(layer);
  const placed = [];

  for (const [col, el] of els) {
    let b;
    try { b = el.getBBox(); } catch { continue; }
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const [dx, dy] = outwardDirection(el, cx, cy);

    // the tag itself: text first, to measure it
    const tag = document.createElementNS(SVG_NS, "g");
    tag.setAttribute("class", "loc-tag");
    const rect = document.createElementNS(SVG_NS, "rect");
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("font-size", size);
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.textContent = colName(col);
    tag.append(rect, text);
    layer.appendChild(tag);
    const tw = text.getComputedTextLength() + size * 0.7;
    const th = size * 1.35;

    // distance from the column's centre to just outside its box, plus a gap
    const reach = Math.abs(dx) * b.width / 2 + Math.abs(dy) * b.height / 2;
    let dist = reach + size * 1.0 + Math.abs(dx) * tw / 2 + Math.abs(dy) * th / 2;
    let lx, ly, box;
    for (let tries = 0; tries < 8; tries++) {
      lx = clamp(cx + dx * dist, vx + tw / 2 + 4, vx + vw - tw / 2 - 4);
      ly = clamp(cy + dy * dist, vy + th / 2 + 4, vy + vh - th / 2 - 4);
      box = { x: lx - tw / 2, y: ly - th / 2, w: tw, h: th };
      if (!placed.some((p) => overlaps(p, box))) break;
      dist += th * 0.9;   // collides with another tag: move further out
    }
    placed.push(box);

    rect.setAttribute("x", box.x); rect.setAttribute("y", box.y);
    rect.setAttribute("width", tw); rect.setAttribute("height", th);
    rect.setAttribute("rx", th / 2);
    text.setAttribute("x", lx); text.setAttribute("y", ly);

    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", cx + dx * reach * 0.6); line.setAttribute("y1", cy + dy * reach * 0.6);
    line.setAttribute("x2", lx); line.setAttribute("y2", ly);
    line.setAttribute("stroke-width", Math.max(size / 12, 1.2));
    line.setAttribute("class", "loc-leader");
    layer.insertBefore(line, layer.firstChild);   // lines under all tags
  }
  return layer;
}

// Unit vector pointing away from the middle of the shape the column belongs to.
function outwardDirection(el, cx, cy) {
  const parent = el.parentNode;
  let gb = null;
  if (parent && parent.tagName === "g") {
    try { gb = parent.getBBox(); } catch { gb = null; }
  }
  if (!gb) return [-1, 0];
  const gx = gb.x + gb.width / 2, gy = gb.y + gb.height / 2;
  let dx = cx - gx, dy = cy - gy;
  // A long, thin row of shelves: go sideways into the aisle, not along the row
  if (gb.height > 2.5 * gb.width) dy = 0;
  if (gb.width > 2.5 * gb.height) dx = 0;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    if (gb.height > gb.width) dx = gx > 523 ? -1 : 1; else dy = -1;
  }
  const len = Math.hypot(dx, dy);
  return [dx / len, dy / len];
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Every column on the map gets its name on hover (computer) and on tap/click (phone and computer).
function enableColumnNames(svg, box) {
  svg.querySelectorAll("[id]").forEach((el) => {
    if (!COLUMN_ID.test(el.id)) return;
    el.classList.add("map-col");
    const title = document.createElementNS(SVG_NS, "title");
    title.textContent = `עמודה ${colName(el.id)}`;
    el.prepend(title);
  });

  const tip = document.createElement("div");
  tip.className = "map-tip";
  tip.hidden = true;
  box.appendChild(tip);
  let timer;

  svg.addEventListener("click", (e) => {
    let el = e.target;
    while (el && el !== svg && !(el.id && COLUMN_ID.test(el.id))) el = el.parentNode;
    if (!el || el === svg) { tip.hidden = true; return; }
    const r = box.getBoundingClientRect();
    tip.textContent = `עמודה ${colName(el.id)}`;
    tip.style.left = `${e.clientX - r.left}px`;
    tip.style.top = `${e.clientY - r.top}px`;
    tip.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (tip.hidden = true), 2500);
  });
}

function unionBox(els) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const el of els) {
    let b;
    try { b = el.getBBox(); } catch { continue; }
    x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height);
  }
  return isFinite(x1) ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null;
}

// A viewBox around the highlighted columns with some surroundings, roughly the pane's shape.
function zoomBox(b, fullView) {
  const [, , fullW, fullH] = fullView.split(/[\s,]+/).map(Number);
  const PAD = 140, MIN_W = 520, MIN_H = 720;
  const w = Math.min(Math.max(b.w + 2 * PAD, MIN_W), fullW);
  const h = Math.min(Math.max(b.h + 2 * PAD, MIN_H), fullH);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const x = Math.min(Math.max(cx - w / 2, 0), fullW - w);
  const y = Math.min(Math.max(cy - h / 2, 0), fullH - h);
  return `${x} ${y} ${w} ${h}`;
}
