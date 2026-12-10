// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { holeAt, holesClip } from "./dotHoles.ts";
import { dotCenters } from "./components/Highlight/Highlight.tsx";

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
/** The holes' centers in a clip, in the layer's own px. */
const centers = (clip: string | undefined) => [...(clip ?? "").matchAll(/M(-?[\d.]+) (-?[\d.]+)a/g)].map((m) => [Number(m[1]) + 3, Number(m[2])]);

describe("dotHoles", () => {
  it("a dot's center in the page, or in the window for a pinned element", () => {
    expect(holeAt(10, 20, { x: 0, y: 300 })).toEqual({ x: 10, y: 320, pinned: false });
    expect(holeAt(10, 20, null)).toEqual({ x: 10, y: 20, pinned: true });
  });

  it("the dots sit on the corners, 1px inside on the window's edge, none on a corner at it or on a box too small", () => {
    const rect = Object.assign(new DOMRect(100, 50, 200, 80), { at: { x: 0, y: 0, height: 2000 } });
    expect(dotCenters(rect, 1000, 800).map((h) => [h.x, h.y])).toEqual([[100, 50], [300, 50], [100, 130], [300, 130]]);
    const onEdge = Object.assign(new DOMRect(0, 50, 200, 80), { at: null });
    expect(dotCenters(onEdge, 1000, 800).map((h) => [h.x, h.y])).toEqual([[199, 51], [199, 129]]);
    expect(dotCenters(Object.assign(new DOMRect(100, 50, 6, 80), { at: null }), 1000, 800)).toEqual([]);
  });

  it("clips a layer around the dots near it, in its own px, scrolled or not", () => {
    const holes = [holeAt(100, 50, { x: 0, y: 0 }), holeAt(300, 50, { x: 0, y: 0 }), holeAt(900, 700, { x: 0, y: 0 })];
    expect(centers(holesClip(holes, box(100, 50, 200, 80), { x: 0, y: 0 }))).toEqual([[0, 0], [200, 0]]);
    // Measured after a 40px scroll: the box is 40px higher in the window, the holes stay on its corners.
    expect(centers(holesClip(holes, box(100, 10, 200, 80), { x: 0, y: 40 }))).toEqual([[0, 0], [200, 0]]);
    // A line 1px wide (a grid's column line) through a dot.
    expect(centers(holesClip(holes, box(300, 0, 0, 100), { x: 0, y: 0 }))).toEqual([[0, 50]]);
    // A hole keeps the rest: a huge rectangle first, the even-odd rule.
    expect(holesClip(holes, box(100, 50, 200, 80), { x: 0, y: 0 })).toMatch(/^path\(evenodd, "M-99999 -99999H99999V99999H-99999Z/);
  });

  it("no clip with no dot near, nor across frames (a pinned dot over a layer in the page)", () => {
    expect(holesClip([], box(0, 0, 10, 10), null)).toBeUndefined();
    expect(holesClip([holeAt(500, 500, null)], box(0, 0, 100, 100), null)).toBeUndefined();
    expect(holesClip([holeAt(0, 0, null)], box(0, 0, 100, 100), { x: 0, y: 0 })).toBeUndefined();
  });

  it("two dots on one spot make one hole (a second circle would fill the first again)", () => {
    const holes = [holeAt(100, 50, null), holeAt(100, 50, null), holeAt(100.4, 50, null)];
    expect(centers(holesClip(holes, box(100, 50, 200, 80), null))).toEqual([[0, 0]]);
  });
});
