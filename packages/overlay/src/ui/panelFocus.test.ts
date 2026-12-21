// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { claimsFocus } from "./panelFocus.ts";

describe("a press in a panel takes the focus to its field", () => {
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <div class="tree"><button class="row">div</button></div>
    <div class="panel" role="dialog">
      <div class="drag-handle"></div>
      <input class="search" />
      <div class="rows"><span class="name">padding</span><button class="pick">Select</button></div>
      <div class="resize-handle"></div>
    </div>`;
  document.body.append(host);
  afterEach(() => (root.activeElement as HTMLElement | null)?.blur());
  const panel = root.querySelector(".panel") as HTMLElement;
  const press = (selector: string, button = 0) => {
    const target = root.querySelector(selector) as Element;
    const e = new MouseEvent("mousedown", { button, bubbles: true, composed: true });
    Object.defineProperty(e, "target", { value: target });
    return claimsFocus(e, panel);
  };

  it("where nothing takes the focus, while it's outside the panel (the DOM tree)", () => {
    (root.querySelector(".row") as HTMLElement).focus();
    expect(press(".name")).toBe(true);
    expect(press(".rows")).toBe(true);
  });

  it("not on a control (it keeps its own), nor moving or resizing the panel, nor a right-click", () => {
    (root.querySelector(".row") as HTMLElement).focus();
    expect(press(".pick")).toBe(false);
    expect(press(".search")).toBe(false);
    expect(press(".drag-handle")).toBe(false);
    expect(press(".resize-handle")).toBe(false);
    expect(press(".name", 2)).toBe(false);
  });

  it("not while the focus is in the panel already", () => {
    (root.querySelector(".search") as HTMLElement).focus();
    expect(press(".name")).toBe(false);
  });
});
