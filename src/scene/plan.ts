// Reads library_map.svg into a floor plan: shelf columns, plinths and closed areas.

import type { Shape } from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { COLUMN_ID } from "../lib/shelves";
import { minAreaRect, type OrientedRect } from "./geometry";

export interface Plan {
  width: number;
  height: number;
  columns: { id: string; rect: OrientedRect }[];
  /** the dark strips shelves stand on */
  plinths: Shape[];
  /** closed or unused areas */
  blocks: Shape[];
  /** middle of the entrance door; the hall lies towards -y */
  entrance?: { x: number; y: number; width: number };
}

export function parsePlan(svgText: string): Plan {
  const data = new SVGLoader().parse(svgText);
  const svg = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const [, , width = 1047, height = 2221] = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  const plan: Plan = { width, height, columns: [], plinths: [], blocks: [] };
  const door = svg.querySelector("#entrance");
  if (door) {
    const n = (a: string) => Number(door.getAttribute(a) || 0);
    plan.entrance = { x: n("x") + n("width") / 2, y: n("y") + n("height") / 2, width: n("width") };
  }

  for (const path of data.paths) {
    const node = path.userData?.node as Element | undefined;
    if (!node) continue;
    const id = node.id || "";
    const parent = node.parentElement;
    const fill = String((path.userData?.style as { fill?: string } | undefined)?.fill || "").toLowerCase();
    const shapes = () => path.toShapes();

    // A column is a path with the column id, or the first path of a group with that id (the rest is its outline)
    const colId = COLUMN_ID.test(id) ? id : parent && COLUMN_ID.test(parent.id) ? parent.id : null;
    if (colId) {
      if (colId !== id && node !== parent?.firstElementChild) continue;
      const points = shapes().flatMap((s) => s.getPoints(8));
      if (points.length >= 3) plan.columns.push({ id: colId.toLowerCase(), rect: minAreaRect(points) });
    } else if (/[-_]bg$/.test(id)) continue; // floor of a round reading area: plain floor in 3D
    else if (id.startsWith("wall")) plan.plinths.push(...shapes());
    else if (fill === "#333333" && id) plan.blocks.push(...shapes()); // unnamed dark paths are outline slivers
  }
  return plan;
}
