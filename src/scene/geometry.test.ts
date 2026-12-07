import { describe, expect, it } from "vitest";
import { circleCenter, minAreaRect } from "./geometry";

describe("minAreaRect", () => {
  it("keeps an axis-aligned shelf as is", () => {
    const r = minAreaRect([
      { x: 304, y: 1675 },
      { x: 344, y: 1675 },
      { x: 344, y: 1739 },
      { x: 304, y: 1739 },
    ]);
    expect(r.cx).toBeCloseTo(324);
    expect(r.cy).toBeCloseTo(1707);
    expect(r.width).toBeCloseTo(64);
    expect(r.depth).toBeCloseTo(40);
    expect(Math.abs(r.uy)).toBeCloseTo(1);
  });

  it("finds the long side of a rotated rectangle", () => {
    const a = Math.PI / 6,
      w = 90,
      d = 45;
    const ux = Math.cos(a),
      uy = Math.sin(a);
    const pts = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([s, t]) => ({
      x: 100 + ((s! * w) / 2) * ux - ((t! * d) / 2) * uy,
      y: 200 + ((s! * w) / 2) * uy + ((t! * d) / 2) * ux,
    }));
    const r = minAreaRect(pts);
    expect(r.width).toBeCloseTo(w);
    expect(r.depth).toBeCloseTo(d);
    expect(Math.abs(r.ux * ux + r.uy * uy)).toBeCloseTo(1);
  });
});

describe("circleCenter", () => {
  it("finds the centre of a half ring of shelves", () => {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (i / 5) * Math.PI; // half circle only, like one reading area
      return { x: 668.5 + 160 * Math.cos(a), y: 1188.7 + 160 * Math.sin(a) };
    });
    const c = circleCenter(pts)!;
    expect(c.x).toBeCloseTo(668.5);
    expect(c.y).toBeCloseTo(1188.7);
  });
});
