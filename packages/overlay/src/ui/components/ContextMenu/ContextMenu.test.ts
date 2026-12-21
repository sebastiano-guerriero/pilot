// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu.tsx";

describe("ContextMenu as a list of choices (the elements under the pointer)", () => {
  let container: HTMLElement;
  let picked: string[];
  let active: (number | null)[];
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    picked = [];
    active = [];
  });
  afterEach(() => {
    act(() => render(null, container));
    container.remove();
  });
  const mount = (items: ContextMenuItem[]) =>
    act(() => render(h(ContextMenu, { x: 10, y: 10, items, onActive: (i) => active.push(i), onClose: () => {} }), container));
  const choice = (label: string, checked: boolean): ContextMenuItem => ({
    key: `${label}-${picked.length}-${checked}`,
    label,
    checked,
    content: h("span", { class: "rich" }, label),
    onSelect: () => picked.push(label),
  });

  it("a check on the chosen one, a column for it on all; its content shown, its label read", () => {
    mount([choice("div", true), choice("div", false)]);
    const items = [...container.querySelectorAll(".context-item")];
    expect(items.map((i) => i.getAttribute("role"))).toEqual(["menuitemradio", "menuitemradio"]);
    expect(items.map((i) => i.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(items.map((i) => i.querySelectorAll(".context-check").length)).toEqual([1, 1]);
    expect(items.map((i) => !!i.querySelector(".context-check svg"))).toEqual([true, false]);
    expect(items[1]!.querySelector(".rich")?.textContent).toBe("div");
    expect(items[1]!.getAttribute("aria-label")).toBe("div");
  });

  it("says which one is active, hovered or moved to with the keys; picked, its own", async () => {
    mount([choice("a", false), choice("b", false)]);
    const menu = container.querySelector(".context-menu") as HTMLElement;
    await act(() => void menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    await act(() => void menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    expect(active.at(-1)).toBe(1);
    await act(() => void menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(picked).toEqual(["b"]);
  });

  it("an action menu has no check column", () => {
    mount([{ label: "Copy", onSelect: () => {} }]);
    expect(container.querySelector(".context-item")?.getAttribute("role")).toBe("menuitem");
    expect(container.querySelector(".context-check")).toBeNull();
  });
});
