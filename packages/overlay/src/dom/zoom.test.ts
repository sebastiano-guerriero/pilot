// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { dialogPosition, dialogSpot } from "../ui/components/PropertyDialog/PropertyDialog.tsx";
import {
  type Zoom,
  boxToScreen,
  isZoomed,
  magnified,
  onZoom,
  pointToScreen,
  pointerOnScreen,
  rootStyle,
  screenScroll,
  screenSize,
  screenToPoint,
  toScreen,
  unmagnified,
  zoomOf,
} from "./zoom.ts";

/** A window with a visual viewport (happy-dom has none): pinch-zoomed `scale` times, the screen's corner at x, y. */
function windowAt(scale: number, x = 0, y = 0, inner = { width: 1280, height: 800 }) {
  const vv = Object.assign(new EventTarget(), { scale, offsetLeft: x, offsetTop: y, width: inner.width / scale, height: inner.height / scale });
  return { visualViewport: vv, innerWidth: inner.width, innerHeight: inner.height } as unknown as Window & { visualViewport: typeof vv };
}

/** 2×, the screen's corner at (100, 50) in the window's layout. */
const twice: Zoom = { scale: 2, x: 100, y: 50, width: 1280, height: 800 };
const none: Zoom = { scale: 1, x: 0, y: 0, width: 1280, height: 800 };

describe("zoomOf", () => {
  it("reads the visual viewport: how much, where the screen is, its size in screen px", () => {
    expect(zoomOf(windowAt(2, 100, 50))).toEqual(twice);
  });

  it("is none at 100%, or close to it (a pinch back out), and without a visual viewport", () => {
    expect(isZoomed(zoomOf(windowAt(1)))).toBe(false);
    expect(isZoomed(zoomOf(windowAt(1.0004, 3, 3)))).toBe(false);
    expect(zoomOf(windowAt(1.0004, 3, 3))).toEqual(none);
    const old = { innerWidth: 1280, innerHeight: 800 } as unknown as Window;
    expect(zoomOf(old)).toEqual(none);
  });
});

describe("toScreen and the points", () => {
  it("magnifies a box measured in the page from the screen's corner", () => {
    const r = toScreen(new DOMRect(150, 100, 40, 20), twice);
    expect([r.left, r.top, r.width, r.height]).toEqual([100, 100, 80, 40]);
  });

  it("gives back what it's given at 100%: the same box, the same point", () => {
    const rect = new DOMRect(10, 20, 30, 40);
    expect(toScreen(rect, none)).toBe(rect);
    const point = { x: 3, y: 4 };
    expect(pointToScreen(point, none)).toBe(point);
    const box = { left: 1, top: 2, width: 3, height: 4, key: "a" };
    expect(boxToScreen(box, none)).toBe(box);
  });

  it("keeps a box's other fields", () => {
    expect(boxToScreen({ left: 110, top: 60, width: 5, height: 5, key: "padding-top" }, twice)).toEqual({ left: 20, top: 20, width: 10, height: 10, key: "padding-top" });
  });

  it("a pointer: on the screen, and back in the page's px", () => {
    const at = pointerOnScreen({ clientX: 150, clientY: 100 }, twice);
    expect(at).toEqual({ x: 100, y: 100 });
    expect(screenToPoint(at, twice)).toEqual({ x: 150, y: 100 });
  });

  it("a drag on the screen moves as far as the pointer does, zoomed or not", () => {
    const from = pointerOnScreen({ clientX: 150, clientY: 100 }, twice);
    const to = pointerOnScreen({ clientX: 160, clientY: 100 }, twice);
    // 10px in the page is 20px on a 2× screen: what's dragged follows the pointer.
    expect(to.x - from.x).toBe(20);
  });
});

describe("spots in the page (the dialogs')", () => {
  const scroll = { x: 0, y: 400 };

  it("are drawn where their page point is on the zoomed screen", () => {
    // A spot at page (300, 600): in the window's layout at (300, 200), on screen at ((300 − 100) × 2, (200 − 50) × 2).
    const spot = { left: 300, top: 600 };
    const shown = dialogPosition(magnified(spot, twice), { width: 100, height: 100 }, screenSize(twice, twice), screenScroll(scroll, twice));
    expect(shown).toEqual({ left: 400, top: 300 });
  });

  it("are kept in page px: the same page point at any zoom", () => {
    const spot = { left: 300, top: 600 };
    expect(unmagnified(magnified(spot, twice), twice)).toEqual(spot);
    expect(magnified(spot, none)).toBe(spot);
  });

  it("are picked beside the element's box on the screen", () => {
    // The element at (150, 100) in the window, 40 × 20: on screen (100, 100), 80 × 40.
    const box = toScreen(new DOMRect(150, 100, 40, 20), twice);
    const picked = unmagnified(dialogSpot(box, 300, 1280, screenScroll(scroll, twice)), twice);
    // Beside it on the screen (8px after its right edge, level with its top), back in the page.
    const shown = dialogPosition(magnified(picked, twice), { width: 300, height: 100 }, screenSize(twice, twice), screenScroll(scroll, twice));
    expect(shown).toEqual({ left: 188, top: 100 });
  });

  it("at 100%: the scroll as it is", () => {
    expect(screenScroll(scroll, none)).toBe(scroll);
  });
});

describe("rootStyle", () => {
  it("puts Pilot's layer on the screen, at its size, scaled back", () => {
    expect(rootStyle(twice)).toEqual({ width: "1280px", height: "800px", transform: "translate(100px, 50px) scale(0.5)" });
  });

  it("is nothing at 100%: Pilot draws as it always has", () => {
    expect(rootStyle(none)).toBeNull();
  });
});

describe("onZoom", () => {
  it("calls back on a pinch (resize) and a pan (scroll), until stopped", () => {
    const win = windowAt(2);
    const changed = vi.fn();
    const stop = onZoom(changed, win);
    win.visualViewport.dispatchEvent(new Event("resize"));
    win.visualViewport.dispatchEvent(new Event("scroll"));
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    win.visualViewport.dispatchEvent(new Event("resize"));
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("does nothing without a visual viewport", () => {
    expect(() => onZoom(() => {}, {} as Window)()).not.toThrow();
  });
});
