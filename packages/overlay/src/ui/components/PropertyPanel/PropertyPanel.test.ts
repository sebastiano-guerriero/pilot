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
    vi.restoreAllMocks();
    toolbar.remove();
  });
});
