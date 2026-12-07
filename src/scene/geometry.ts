// Plan geometry in SVG units (y points down, as in library_map.svg).

export type Pt = { x: number; y: number };

export interface OrientedRect {
  cx: number;
  cy: number;
  /** along the long side */
  width: number;
  depth: number;
  /** unit vector along the long side */
  ux: number;
  uy: number;
}

const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Andrew's monotone chain. */
export function convexHull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/**
 * Smallest-area rectangle around the points (one side always lies on a hull edge). A curved shelf
 * segment becomes its chord-aligned box, which is how curved library shelving is built anyway.
 */
export function minAreaRect(points: Pt[]): OrientedRect {
  const hull = convexHull(points);
  let best: OrientedRect | null = null;
  let bestArea = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    let minU = Infinity,
      maxU = -Infinity,
      minV = Infinity,
      maxV = -Infinity;
    for (const p of hull) {
      const u = p.x * ux + p.y * uy;
      const v = -p.x * uy + p.y * ux;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area >= bestArea) continue;
    bestArea = area;
    const mu = (minU + maxU) / 2,
      mv = (minV + maxV) / 2;
    const w = maxU - minU,
      d = maxV - minV;
    const center = { cx: mu * ux - mv * uy, cy: mu * uy + mv * ux };
    best = w >= d ? { ...center, width: w, depth: d, ux, uy } : { ...center, width: d, depth: w, ux: -uy, uy: ux };
  }
  if (!best) throw new Error("minAreaRect needs at least two distinct points");
  return best;
}
