// @vitest-environment happy-dom
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetForTests, setPageZoom, zoomedPoint } from "../dom/pageZoom.ts";
import { draggedSpot, forgetDragged } from "./panelSpot.ts";
import { useStillThroughZoom } from "./useStillThroughZoom.ts";

type Spot = { left: number; top: number };

// A window that scrolls: body's box moves with the scroll, as in a browser.
let scroll = { x: 0, y: 0 };
const scrollTo = (x: number, y: number) => {
  scroll = { x: Math.max(0, x), y: Math.max(0, y) };
};
/** A scroll whose event comes later (as the browser's, at the next frame): `report()` sends it. */
const pan = (dx: number, dy: number) => scrollTo(scroll.x + dx, scroll.y + dy);
const report = () => act(() => void window.dispatchEvent(new Event("scroll")));

let spot: Spot | null = null;
let zoomed = false;
const beside = document.createElement("div");
function Panel({ start }: { start: Spot }) {
  const [s, setS] = useState<Spot | null>(start);
  spot = s;
  zoomed = useStillThroughZoom(s, beside, setS).zoomed;
  return null;
}
/** Where the panel's spot is on screen now. */
const onScreen = () => {
  const at = zoomedPoint(spot as Spot);
  return { x: Math.round(at.left - scroll.x), y: Math.round(at.top - scroll.y) };
};

const root = document.createElement("div");
beforeEach(() => {
  _resetForTests();
  forgetDragged();
  scroll = { x: 0, y: 0 };
  vi.spyOn(window, "scrollX", "get").mockImplementation(() => scroll.x);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => scroll.y);
  vi.spyOn(window, "scrollTo").mockImplementation(scrollTo as typeof window.scrollTo);
  vi.spyOn(document.body, "getBoundingClientRect").mockImplementation(() => new DOMRect(-scroll.x, -scroll.y, 1000, 3000));
  act(() => render(h(Panel, { start: { left: 700, top: 300 } }), root));
});
afterEach(() => {
  act(() => render(null, root));
  _resetForTests();
  vi.restoreAllMocks();
});

describe("a panel while the page is zoomed", () => {
  it("holds still on screen through zoom steps and scrolling, drawn fixed", () => {
    const start = onScreen();
    act(() => setPageZoom(2, { x: 100, y: 100 }));
    expect(zoomed).toBe(true);
    expect(onScreen()).toEqual(start);
    pan(0, 250);
    report();
    expect(onScreen()).toEqual(start);
    act(() => setPageZoom(3.5, { x: 600, y: 50 }));
    pan(120, -80);
    report();
    expect(onScreen()).toEqual(start);
    // Kept as if dragged there, for the other tool's panel.
    expect(draggedSpot(beside)).toEqual(spot);
  });

  it("a scroll told after the next zoom step is held through too", () => {
    const start = onScreen();
    act(() => setPageZoom(2, { x: 100, y: 100 }));
    pan(0, 300);
    act(() => setPageZoom(1));
    report();
    expect(onScreen()).toEqual(start);
  });

  it("at 100% it moves with the page's scroll again", () => {
    act(() => setPageZoom(2, { x: 100, y: 100 }));
    act(() => setPageZoom(1));
    expect(zoomed).toBe(false);
    const before = onScreen();
    pan(0, 100);
    report();
    expect(onScreen()).toEqual({ x: before.x, y: before.y - 100 });
  });
});
