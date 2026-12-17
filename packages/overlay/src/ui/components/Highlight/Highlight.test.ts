// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { atWindowEdge, Highlight, isPage, touchesWindow } from "./Highlight.tsx";

let container: HTMLElement;
let el: HTMLElement;
const label = () => container.querySelector(".label") as HTMLElement;
const draw = (width: number, labelRoom?: number) =>
  act(() => render(h(Highlight, { element: el, rect: new DOMRect(10, 100, width, 30), variant: "hover", labelRoom }), container));

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  el = document.createElement("code");
  document.body.append(el);
});
afterEach(() => {
  render(null, container);
  container.remove();
  el.remove();
});

describe("Highlight", () => {
  it("the page (the body, <html>), selected or hovered, has no line and no dots, whatever its size; its label stays", () => {
    expect([isPage(document.body), isPage(document.documentElement), isPage(el)]).toEqual([true, true, false]);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const draw = (element: Element, variant: "hover" | "selected" | "dots", rect: DOMRect, label = false) => {
      act(() => render(h(Highlight, { element, rect, variant, label }), container));
      return container.querySelector(".highlight") as HTMLElement;
    };
    // A body shorter than the window (the owner's report: its bottom line across the page), and one filling it.
    for (const rect of [new DOMRect(0, 0, vw, vh - 300), new DOMRect(0, 0, vw, vh), new DOMRect(8, 8, vw - 16, vh - 400)]) {
      expect(draw(document.body, "selected", rect).hasAttribute("data-page")).toBe(true);
      // Not its line drawn inside either (an element on the window's edges gets that).
      expect(draw(document.body, "selected", rect).hasAttribute("data-line-inside")).toBe(false);
      expect(draw(document.body, "dots", rect).querySelectorAll(".handle").length).toBe(0);
    }
    expect(draw(document.documentElement, "hover", new DOMRect(0, 0, vw, vh)).hasAttribute("data-page")).toBe(true);
    // Hovered, its label stays.
    expect(draw(document.body, "hover", new DOMRect(0, 0, vw, vh - 300), true).querySelector(".label")).not.toBeNull();
    // Any other element keeps its line and dots.
    expect(draw(el, "selected", new DOMRect(100, 100, 200, 200)).hasAttribute("data-page")).toBe(false);
    expect(draw(el, "dots", new DOMRect(100, 100, 200, 200)).querySelectorAll(".handle").length).toBe(4);
  });

  it("the selection's corner dots, only when the box is big enough to tell them apart", () => {
    const dots = (width: number, height: number) => {
      act(() => render(h(Highlight, { element: el, rect: new DOMRect(10, 100, width, height), variant: "dots", label: false }), container));
      return container.querySelectorAll(".handle").length;
    };
    expect(dots(120, 30)).toBe(4);
    expect(dots(18, 18)).toBe(4);
    expect(dots(8, 8)).toBe(4); // side by side, touching
    expect(dots(120, 6)).toBe(0);
    expect(dots(7, 80)).toBe(0);
  });

  it("the label shows the name and size, above the box", () => {
    draw(120);
    expect(label().textContent).toBe("code120×30");
    expect(label().hasAttribute("data-below")).toBe(false);
    expect(label().style.maxWidth).toBe("");
  });

  it("pinch-zoomed, the label still says the size in the page's px: the box is drawn magnified, on the screen", () => {
    // Measured at 2× (useElementRect): 240 × 60 on screen is 120 × 30 in the page.
    const rect = Object.assign(new DOMRect(10, 100, 240, 60), { scale: 2 });
    act(() => render(h(Highlight, { element: el, rect, variant: "hover" }), container));
    expect(label().textContent).toBe("code120×30");
  });

  it("with something further along its row, the label stops before it, or goes below the box when there's no room", () => {
    draw(120, 73);
    expect(label().style.maxWidth).toBe("73px");
    expect(label().hasAttribute("data-below")).toBe(false);
    draw(60, 13);
    expect(label().hasAttribute("data-below")).toBe(true);
    expect(label().style.maxWidth).toBe("");
  });

  it("near the window's right edge, the label lines up with the box's right edge instead; not beside corner icons", () => {
    const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const clientWidth = Object.getOwnPropertyDescriptor(document.documentElement, "clientWidth");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 90 });
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1000 });
    try {
      const at = (left: number, labelRoom?: number) =>
        act(() => render(h(Highlight, { element: el, rect: new DOMRect(left, 100, 40, 30), variant: "hover", labelRoom }), container));
      at(100);
      expect(label().hasAttribute("data-flipped")).toBe(false);
      at(940); // a 90px label from 939 would end at 1029
      expect(label().hasAttribute("data-flipped")).toBe(true);
      // With corner icons on its row, it keeps to its room (and goes below when there's none).
      at(940, 10);
      expect(label().hasAttribute("data-flipped")).toBe(false);
    } finally {
      if (width) Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
      if (clientWidth) Object.defineProperty(document.documentElement, "clientWidth", clientWidth);
      else delete (document.documentElement as { clientWidth?: number }).clientWidth;
    }
  });

  it("below would leave the window: inside the box, at its bottom", () => {
    act(() => render(h(Highlight, { element: el, rect: new DOMRect(10, window.innerHeight - 30, 40, 28), variant: "hover", labelRoom: 10 }), container));
    expect(label().hasAttribute("data-below")).toBe(false);
    expect(label().hasAttribute("data-inside-bottom")).toBe(true);
  });
});

describe("atWindowEdge", () => {
  it("leaves out the dots on the window's edges (the body, a full-width element), not elsewhere", () => {
    const window = { left: 0, top: 0, right: 1200, bottom: 800 };
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) expect(atWindowEdge(corner, window, 1200, 800), corner).toBe(true);
    const fullWidth = { left: 0, top: 200, right: 1200, bottom: 300 };
    expect(atWindowEdge("bottom-right", fullWidth, 1200, 800)).toBe(true);
    const card = { left: 40, top: 60, right: 400, bottom: 300 };
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) expect(atWindowEdge(corner, card, 1200, 800), corner).toBe(false);
    // Scrolled far past the top: its top corners are off screen either way, the others drawn.
    expect(atWindowEdge("top-left", { ...card, top: -500 }, 1200, 800)).toBe(false);
  });
});

describe("touchesWindow", () => {
  it("is true for a box on any of the window's edges (its line then drawn inside), not one within it", () => {
    expect(touchesWindow({ left: 0, top: 200, right: 300, bottom: 300 }, 1200, 800)).toBe(true);
    expect(touchesWindow({ left: 40, top: 0, right: 300, bottom: 300 }, 1200, 800)).toBe(true);
    expect(touchesWindow({ left: 40, top: 200, right: 1200, bottom: 300 }, 1200, 800)).toBe(true);
    expect(touchesWindow({ left: 40, top: 200, right: 300, bottom: 800 }, 1200, 800)).toBe(true);
    expect(touchesWindow({ left: 40, top: 60, right: 400, bottom: 300 }, 1200, 800)).toBe(false);
  });

  it("marks the selection drawn inside on the window's edge", () => {
    const el = document.createElement("div");
    const at = (left: number) => {
      act(() => render(h(Highlight, { element: el, rect: new DOMRect(left, 100, 200, 30), variant: "selected", label: false }), container));
      return container.querySelector(".highlight")?.hasAttribute("data-line-inside");
    };
    expect(at(0)).toBe(true);
    expect(at(40)).toBe(false);
  });
});
