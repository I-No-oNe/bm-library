// Reads library_map.svg into a floor plan: shelf columns, rugs, plinths and closed areas.

import type { Shape } from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { COLUMN_ID } from "../lib/shelves";
import { minAreaRect, type OrientedRect } from "./geometry";

export interface Plan {
  width: number;
  height: number;
  columns: { id: string; rect: OrientedRect }[];
  /** the round reading areas */
  rugs: Shape[];
  /** the dark strips shelves stand on */
  plinths: Shape[];
  /** closed or unused areas */
  blocks: Shape[];
}

export function parsePlan(svgText: string): Plan {
  const data = new SVGLoader().parse(svgText);
  const svg = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const [, , width = 1047, height = 2221] = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  const plan: Plan = { width, height, columns: [], rugs: [], plinths: [], blocks: [] };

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
    } else if (/[-_]bg$/.test(id)) plan.rugs.push(...shapes());
    else if (id.startsWith("wall")) plan.plinths.push(...shapes());
    else if (fill === "#333333") plan.blocks.push(...shapes());
  }
  return plan;
}
