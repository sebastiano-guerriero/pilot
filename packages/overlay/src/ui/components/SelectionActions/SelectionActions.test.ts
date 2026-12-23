// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { actionsBox } from "./SelectionActions.tsx";

const rect = (left: number, top: number, width: number, height = 40) => new DOMRect(left, top, width, height);

describe("actionsBox", () => {
  it("right-aligned with the box, 4px above the selection's 2px line, selected or not (selecting doesn't move them); inside it, 4px in, when it touches the window's top", () => {
    expect(actionsBox(rect(100, 200, 120), 2, 1000)).toEqual({ left: 176, top: 175, right: 220, bottom: 195, inside: false, flipped: false });
    expect(actionsBox(rect(100, 10, 120), 1, 1000)).toMatchObject({ left: 196, top: 14, right: 216, inside: true, flipped: false });
  });

  it("a small element (narrower than three actions): aligned with its left edge, growing right, wherever it is", () => {
    for (const width of [12, 24, 40, 67]) {
      expect(actionsBox(rect(100, 200, width), 2, 1000)).toEqual({ left: 100, top: 175, right: 144, bottom: 195, inside: false, flipped: true });
    }
    expect(actionsBox(rect(12, 10, 30), 2, 1000)).toMatchObject({ left: 16, flipped: true });
    expect(actionsBox(rect(100, 200, 68), 2, 1000)).toMatchObject({ left: 124, right: 168, flipped: false });
  });

  it("a small element by the window's right edge: right-aligned, as growing right would leave the window", () => {
    expect(actionsBox(rect(950, 200, 24), 2, 1000)).toMatchObject({ left: 930, right: 974, flipped: false });
  });

  it("a comment's icon is on the same spot whatever comes beside it, whichever edge it's on", () => {
    // Its edge: the right one, or the left one when flipped (drawn in reverse then).
    const edge = (box: ReturnType<typeof actionsBox>) => (box.flipped ? { left: box.left } : { right: box.right });
    for (const [left, width] of [[100, 12], [100, 60], [100, 120], [12, 30], [-20, 80], [920, 24], [950, 24]] as const) {
      const at = (count: number) => edge(actionsBox(rect(left, 200, width), count, 1000));
      expect(at(2)).toEqual(at(1));
      expect(at(3)).toEqual(at(1));
    }
  });

  it("an element partly off screen: kept 8px inside the window", () => {
    expect(actionsBox(rect(-50, 200, 60), 2, 1000)).toMatchObject({ left: 8, right: 52, flipped: true });
  });
});
