import { describe, expect, it } from "vitest";
import { parseValue } from "../../css/values.ts";
import { addPoint, formatPolygon, insertIndex, parsePolygon } from "./polygon.ts";

describe("clip-path polygons", () => {
  it("reads a polygon in percent, zeros bare, with its fill rule", () => {
    expect(parsePolygon("polygon(50% 0, 100% 100%, 0 100%)")).toEqual({ points: [[50, 0], [100, 100], [0, 100]] });
    expect(parsePolygon("polygon(evenodd, 0 0, 10.5% -5%, 20% 30%)")).toEqual({ fill: "evenodd", points: [[0, 0], [10.5, -5], [20, 30]] });
    // As parseValue writes the page's own.
    expect(parsePolygon(parseValue("clip-path", "polygon(50% 0%,100% 100%,0px 100%)") as string)).toEqual({ points: [[50, 0], [100, 100], [0, 100]] });
  });

  it("isn't one the canvas draws: px, math, a box, another shape", () => {
    for (const v of ["polygon(0 0, 10px 0, 0 10px)", "polygon(calc(50% - 1px) 0, 100% 100%, 0 100%)", "polygon(0 0, 100% 0, 0 100%) border-box", "circle()", "polygon()"]) {
      expect(parsePolygon(v), v).toBeNull();
    }
  });

  it("writes it as the clip kind does, back to the same value", () => {
    const v = "polygon(evenodd, 50% 0, 100% 100%, 0 100%)";
    expect(formatPolygon(parsePolygon(v) as never)).toBe(v);
    expect(formatPolygon({ points: [[33.333, 0], [-0.001, 66.666], [100, 100]] })).toBe("polygon(33.33% 0, 0 66.67%, 100% 100%)");
    expect(parseValue("clip-path", formatPolygon({ points: [[0, 0], [100, 0], [0, 100]] }))).toBe("polygon(0 0, 100% 0, 0 100%)");
  });

  it("a point added goes on the edge it's nearest, so the shape doesn't cross itself", () => {
    const square: Array<[number, number]> = [[0, 0], [100, 0], [100, 100], [0, 100]];
    // By the right edge: between its corners.
    expect(insertIndex(square, [110, 50])).toBe(2);
    // By the left edge (last corner back to the first): at the end.
    expect(insertIndex(square, [-10, 50])).toBe(4);
    expect(addPoint(square, [50, -10])).toEqual({ points: [[0, 0], [50, -10], [100, 0], [100, 100], [0, 100]], index: 1 });
    // Fewer than three: in the order clicked.
    expect(addPoint([[0, 0]], [100, 100])).toEqual({ points: [[0, 0], [100, 100]], index: 1 });
  });

  it("nearest as seen: on a box that isn't square, x and y count as long as they're drawn", () => {
    // (60, 20) is nearer the top edge in percent; drawn on a tall box, its y counts 4 times: the slanted edge's nearer.
    const triangle: Array<[number, number]> = [[0, 0], [100, 0], [100, 100]];
    expect(insertIndex(triangle, [60, 20])).toBe(1);
    expect(insertIndex(triangle, [60, 20], [4, 1])).toBe(1);
    expect(insertIndex(triangle, [60, 20], [1, 4])).toBe(3);
  });
});
