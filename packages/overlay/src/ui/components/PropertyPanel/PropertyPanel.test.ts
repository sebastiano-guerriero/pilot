// @vitest-environment happy-dom
import { type ComponentChildren, h, render } from "preact";
import { useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PanelExit, PropertyPanel, escapePanels } from "./PropertyPanel.tsx";

let container: HTMLElement;
let closed: Array<[string, boolean | undefined]>;
let toggles: Record<string, (open: boolean) => void>;

/** A panel `name`, opened and closed from outside (`toggles`), with what's inside it. */
function Panel({ name, children }: { name: string; children?: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  toggles[name] = setOpen;
  if (!open) return null;
  return h(PropertyPanel, {
    title: name,
    beside: () => null,
    onClose: (replaced?: boolean) => {
      closed.push([name, replaced]);
      setOpen(false);
    },
    children,
  });
}

const shown = () => [...container.querySelectorAll(".property-panel")].map((p) => p.getAttribute("aria-label"));
const toggle = (name: string, open: boolean) => act(() => toggles[name]!(open));

beforeEach(() => {
  closed = [];
  toggles = {};
  container = document.createElement("div");
  document.body.append(container);
  // Two panels opened from the dialog (a shadow, a color), and a color picker opened from inside the shadow's.
  act(() => {
    render(h("div", null, h(Panel, { name: "Shadow" }, h(Panel, { name: "Shadow color" })), h(Panel, { name: "Color" })), container);
  });
});
afterEach(() => {
  render(null, container);
  container.remove();
});

describe("PropertyPanel", () => {
  it("opening, its first field takes the focus without scrolling the page (it keeps itself on screen)", () => {
    render(null, container);
    act(() => render(h(Panel, { name: "Color" }, h("input", { class: "field" })), container));
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    toggle("Color", true);
    expect(focus).toHaveBeenCalled();
    for (const call of focus.mock.calls) expect(call[0]).toEqual({ preventScroll: true });
    expect((container.querySelector("input") as HTMLInputElement) === document.activeElement).toBe(true);
    focus.mockRestore();
  });

  it("one open at a time: opening one closes the others, as replaced (the focus stays in the new one)", () => {
    toggle("Shadow", true);
    expect(shown()).toEqual(["Shadow"]);
    toggle("Color", true);
    expect(shown()).toEqual(["Color"]);
    expect(closed).toEqual([["Shadow", true]]);
  });

  it("a panel opened from inside another keeps that one open; opening another closes both", () => {
    toggle("Shadow", true);
    toggle("Shadow color", true);
    expect(shown()).toEqual(["Shadow", "Shadow color"]);
    expect(closed).toEqual([]);
    toggle("Color", true);
    expect(shown()).toEqual(["Color"]);
  });

  it("× closes it, not as replaced (the focus goes back to what opened it)", () => {
    toggle("Shadow", true);
    act(() => (container.querySelector(".panel-close") as HTMLButtonElement).click());
    expect(shown()).toEqual([]);
    expect(closed).toEqual([["Shadow", undefined]]);
  });

  it("Esc closes the panel and, in the dialog (PanelExit), moves on to its search; one opened from a panel stays with that one", async () => {
    render(null, container);
    const exit = vi.fn();
    act(() => render(h(PanelExit.Provider, { value: exit }, h(Panel, { name: "Shadow" }, h(Panel, { name: "Shadow color" }))), container));
    toggle("Shadow", true);
    toggle("Shadow color", true);
    const esc = (name: string) =>
      act(() => {
        container.querySelector(`.property-panel[aria-label="${name}"]`)?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
    const settled = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 5)));
    esc("Shadow color");
    await settled();
    expect(shown()).toEqual(["Shadow"]);
    expect(exit).not.toHaveBeenCalled();
    esc("Shadow");
    await settled();
    expect(shown()).toEqual([]);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("Esc in the dialog with a panel open (escapePanels): the panels close first, then on to the search", async () => {
    render(null, container);
    const exit = vi.fn();
    act(() => render(h(PanelExit.Provider, { value: exit }, h(Panel, { name: "Mask" })), container));
    expect(escapePanels()).toBe(false);
    toggle("Mask", true);
    let closedSome = false;
    act(() => {
      closedSome = escapePanels();
    });
    expect(closedSome).toBe(true);
    expect(shown()).toEqual([]);
    expect(closed).toEqual([["Mask", undefined]]);
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 5)));
    expect(exit).toHaveBeenCalledTimes(1);
  });
});

describe("PropertyPanel and the toolbar", () => {
  it("not dragged, the window resized: held clear of the toolbar again", () => {
    render(null, container);
    const height = window.innerHeight;
    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    vi.spyOn(toolbar, "getBoundingClientRect").mockImplementation(() => new DOMRect(500, window.innerHeight - 60, 500, 48));
    container.append(toolbar);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    // Opened by a row well above the toolbar: not lifted.
    const row = new DOMRect(700, height - 400, 100, 24);
    act(() => render(h(PropertyPanel, { title: "Filter", beside: () => null, anchor: () => row, onClose: () => {}, children: null }), container));
    act(() => void window.dispatchEvent(new Event("resize")));
    const panel = container.querySelector(".property-panel") as HTMLElement;
    expect(Number.parseFloat(panel.style.top) + 200).toBeLessThan(height - 68);
    // 200px shorter, the row where it was: the toolbar is now in the way, so it's lifted above it.
    Object.defineProperty(window, "innerHeight", { value: height - 200, configurable: true });
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(Number.parseFloat(panel.style.top) + 200).toBe(window.innerHeight - 60 - 8);
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    vi.restoreAllMocks();
    toolbar.remove();
  });

  it("dropped by hand, then the window resized: stuck above the toolbar in line with it, else at the window's bottom", () => {
    render(null, container);
    const height = window.innerHeight;
    const setHeight = (h: number) => {
      Object.defineProperty(window, "innerHeight", { value: h, configurable: true });
      act(() => void window.dispatchEvent(new Event("resize")));
    };
    // The toolbar 60px above the window's bottom, from x 500 (the panel opens at the window's right, in line with it).
    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    vi.spyOn(toolbar, "getBoundingClientRect").mockImplementation(() => new DOMRect(500, window.innerHeight - 60, 500, 48));
    container.append(toolbar);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    const row = new DOMRect(700, 100, 100, 24);
    act(() => render(h(PropertyPanel, { title: "Filter", beside: () => null, anchor: () => row, onClose: () => {}, children: null }), container));
    act(() => void window.dispatchEvent(new Event("resize")));
    const panel = container.querySelector(".property-panel") as HTMLElement;
    const handle = panel.querySelector(".drag-handle") as HTMLElement;
    const pointer = (type: string, y: number) =>
      act(() => void handle.dispatchEvent(new PointerEvent(type, { clientX: 0, clientY: y, button: 0, bubbles: true, cancelable: true })));
    // Dropped low, 8px above the toolbar.
    const top = Number.parseFloat(panel.style.top);
    pointer("pointerdown", 0);
    pointer("pointermove", height - 68 - 200 - top);
    pointer("pointerup", height - 68 - 200 - top);
    expect(Number.parseFloat(panel.style.top) + 200).toBe(height - 68);
    // 200px shorter: stuck above the toolbar, not under it.
    setHeight(height - 200);
    expect(Number.parseFloat(panel.style.top) + 200).toBe(window.innerHeight - 60 - 8);
    // Back to the size it was dropped at: where it was dropped.
    setHeight(height);
    expect(Number.parseFloat(panel.style.top) + 200).toBe(height - 68);
    // Out of line with the toolbar (dragged left of it): at the window's bottom.
    pointer("pointerdown", 0);
    act(() => void handle.dispatchEvent(new PointerEvent("pointermove", { clientX: -5000, clientY: 0, button: 0, bubbles: true, cancelable: true })));
    pointer("pointerup", 0);
    setHeight(height - 200);
    expect(Number.parseFloat(panel.style.top) + 200).toBe(window.innerHeight - 8);
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    vi.restoreAllMocks();
    toolbar.remove();
  });

  it("held up by the window's bottom where it opens, it follows the dialog as one piece too", () => {
    render(null, container);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(300);
    let row = new DOMRect(700, window.innerHeight - 100, 100, 24);
    const draw = () =>
      act(() => render(h(PropertyPanel, { title: "Filter", beside: () => null, anchor: () => row, onClose: () => {}, children: null }), container));
    draw();
    act(() => void window.dispatchEvent(new Event("resize")));
    const panel = container.querySelector(".property-panel") as HTMLElement;
    const opened = Number.parseFloat(panel.style.top);
    expect(opened + 300).toBe(window.innerHeight - 8);
    // The dialog dragged 128px up: the panel too, all 128px (it moved only what its row cleared the edge by).
    row = new DOMRect(700, window.innerHeight - 228, 100, 24);
    draw();
    expect(Number.parseFloat(panel.style.top)).toBe(opened - 128);
    vi.restoreAllMocks();
  });

  it("lifted clear of it where it opens, it then follows the dialog as one piece, over the toolbar too", () => {
    render(null, container);
    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    vi.spyOn(toolbar, "getBoundingClientRect").mockReturnValue(new DOMRect(500, window.innerHeight - 60, 500, 48));
    container.append(toolbar);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(300);
    let row = new DOMRect(700, window.innerHeight - 340, 100, 24);
    const draw = () =>
      act(() => render(h(PropertyPanel, { title: "Filter", beside: () => null, anchor: () => row, onClose: () => {}, children: null }), container));
    draw();
    act(() => void window.dispatchEvent(new Event("resize")));
    const panel = container.querySelector(".property-panel") as HTMLElement;
    const opened = Number.parseFloat(panel.style.top);
    // Lifted: its bottom 8px above the toolbar.
    expect(opened + 300).toBe(window.innerHeight - 60 - 8);
    // The dialog dragged 10px down: the panel too, the same 10px, over the toolbar now (it stayed put before).
    row = new DOMRect(700, window.innerHeight - 330, 100, 24);
    draw();
    expect(Number.parseFloat(panel.style.top)).toBe(opened + 10);
    // And 100px up from there: 100px up.
    row = new DOMRect(700, window.innerHeight - 430, 100, 24);
    draw();
    expect(Number.parseFloat(panel.style.top)).toBe(opened - 90);
    // Dragged by hand, 50px left: on its own from then on, the dialog moving no longer moves it.
    const handle = panel.querySelector(".drag-handle") as HTMLElement;
    const pointer = (type: string, x: number) =>
      act(() => void handle.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 0, button: 0, bubbles: true, cancelable: true })));
    pointer("pointerdown", 100);
    pointer("pointermove", 50);
    pointer("pointerup", 50);
    const dropped = [panel.style.left, panel.style.top];
    row = new DOMRect(400, window.innerHeight - 330, 100, 24);
    draw();
    expect([panel.style.left, panel.style.top]).toEqual(dropped);
    // Closed and opened again: by the row, as usual.
    render(null, container);
    draw();
    const reopened = container.querySelector(".property-panel") as HTMLElement;
    expect(reopened.style.top).not.toBe(dropped[1]);
    vi.restoreAllMocks();
    toolbar.remove();
  });

  it("stays clear of it, as the dialog does: above it, and no taller than the room there", () => {
    render(null, container);
    // The toolbar near the window's bottom, in line with where the panel opens (the window's right side).
    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    vi.spyOn(toolbar, "getBoundingClientRect").mockReturnValue(new DOMRect(500, window.innerHeight - 60, 500, 48));
    container.append(toolbar);
    // A tall panel, opened by a row low in the window.
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(300);
    const row = new DOMRect(700, window.innerHeight - 100, 100, 24);
    act(() => render(h(PropertyPanel, { title: "Filter", beside: () => null, anchor: () => row, onClose: () => {}, children: null }), container));
    act(() => void window.dispatchEvent(new Event("resize")));
    const panel = container.querySelector(".property-panel") as HTMLElement;
    const toolbarTop = window.innerHeight - 60;
    expect(Number.parseFloat(panel.style.top) + 300).toBeLessThanOrEqual(toolbarTop - 8);
    expect(panel.style.maxHeight).toBe(`${toolbarTop - 16}px`);
    // Dragged down by hand: over the toolbar, to 8px from the window's bottom, and no taller or shorter.
    const handle = panel.querySelector(".drag-handle") as HTMLElement;
    const pointer = (type: string, y: number) =>
      act(() => void handle.dispatchEvent(new PointerEvent(type, { clientX: 10, clientY: y, button: 0, bubbles: true, cancelable: true })));
    pointer("pointerdown", 0);
    pointer("pointermove", 5000);
    pointer("pointerup", 5000);
    expect(Number.parseFloat(panel.style.top)).toBe(window.innerHeight - 8 - 300);
    expect(panel.style.maxHeight).toBe(`${toolbarTop - 16}px`);
    vi.restoreAllMocks();
    toolbar.remove();
  });
});
