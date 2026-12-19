// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseValue } from "../../css/values.ts";
import { EditHistory } from "../../edits/history.ts";
import { inlinePreview } from "../../test/inlinePreview.ts";
import { matchEditors } from "../registry.ts";
import { clipPathEditor } from "./ClipPathEditor.tsx";

let element: HTMLElement;
let container: HTMLElement;
let history: EditHistory;
let changes: Array<[string, string]>;
let pageValue: string;

const mount = () =>
  act(() => {
    render(
      h(clipPathEditor.component, {
        element,
        values: { "clip-path": "none" },
        declared: { "clip-path": history.valueOf(element, "clip-path") ?? pageValue },
        onChange: (p: string, v: string) => {
          changes.push([p, v]);
          history.apply(element, p, v);
          mount(); // the dialog re-renders after a change
        },
      }),
      container,
    );
  });

beforeEach(() => {
  history = new EditHistory(inlinePreview());
  changes = [];
  pageValue = "";
  element = document.createElement("div");
  container = document.createElement("div");
  document.body.append(element, container);
});
afterEach(() => {
  render(null, container);
  container.remove();
  element.remove();
});

const select = () => container.querySelector('[role="combobox"]') as HTMLButtonElement;
const shown = () => {
  const value = select().querySelector(".value") as HTMLElement;
  return value.classList.contains("placeholder") ? "" : value.textContent;
};
const field = () => container.querySelector("input") as HTMLInputElement | null;
const pick = (value: string) => {
  act(() => select().click());
  const option = [...container.querySelectorAll('[role="option"]')].find((o) => o.textContent === value) as HTMLElement;
  act(() => option.click());
};
const typeAndEnter = (text: string) => {
  const input = field() as HTMLInputElement;
  act(() => input.focus());
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
};

describe("clip-path", () => {
  it("offers the shapes by name, then custom, then none", () => {
    mount();
    expect(shown()).toBe("");
    act(() => select().click());
    expect([...container.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toEqual([
      "Select",
      "circle",
      "ellipse",
      "triangle",
      "diamond",
      "hexagon",
      "custom",
      "none",
    ]);
  });

  it("a shape picked writes its CSS, shown by its name, with no field", () => {
    mount();
    pick("triangle");
    expect(changes).toEqual([["clip-path", "polygon(50% 0, 100% 100%, 0 100%)"]]);
    expect(shown()).toBe("triangle");
    expect(field()).toBeNull();
    // Picked again, nothing is written.
    pick("triangle");
    expect(changes).toHaveLength(1);
  });

  it("the page's shape, written its own way, shows as the preset", () => {
    pageValue = "polygon(50% 0%,100% 100%,0px 100%)";
    mount();
    expect(shown()).toBe("triangle");
    pageValue = "circle()";
    mount();
    expect(shown()).toBe("circle");
  });

  it("circle has an inset beside it: empty, the element's size; a number trims that many px around it", async () => {
    mount();
    pick("circle");
    expect(changes).toEqual([["clip-path", "circle()"]]);
    expect(shown()).toBe("circle");
    expect(field()?.value).toBe("");
    expect(field()?.placeholder).toBe("0px");
    // Into the field, to type the inset.
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
    expect(document.activeElement).toBe(field());
    typeAndEnter("1");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(50% - 1px))"]);
    expect(shown()).toBe("circle");
    expect(field()?.value).toBe("1px");
    // Emptied, the circle stays, its inset gone.
    typeAndEnter("");
    expect(changes.at(-1)).toEqual(["clip-path", "circle()"]);
  });

  it("↑/↓ step the inset by a pixel, keeping its unit; 0 is none, below it goes out", () => {
    mount();
    pick("circle");
    const key = (k: string) => {
      const input = field() as HTMLInputElement;
      act(() => input.focus());
      act(() => void input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
    };
    key("ArrowUp");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(50% - 1px))"]);
    key("ArrowDown");
    expect(changes.at(-1)).toEqual(["clip-path", "circle()"]);
    key("ArrowDown");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(50% + 1px))"]);
    expect(field()?.value).toBe("-1px");
    typeAndEnter("0.5rem");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(50% - 0.5rem))"]);
    key("ArrowUp");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(50% - 1.5rem))"]);
  });

  it("on a rectangle, circle's inset is written from the closest side, measured", () => {
    // A test element's own size, to measure (Pilot never sets one on the page).
    element.style.cssText = "display: block; width: 344px; height: 450px; box-sizing: border-box";
    mount();
    pick("circle");
    expect(changes).toEqual([["clip-path", "circle()"]]);
    typeAndEnter("1");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(171px)"]);
    expect([shown(), field()?.value]).toEqual(["circle", "1px"]);
    const key = (k: string) => {
      const input = field() as HTMLInputElement;
      act(() => input.focus());
      act(() => void input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
    };
    key("ArrowUp");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(170px)"]);
    expect(field()?.value).toBe("2px");
    // Another unit: from the closest side, in calc().
    typeAndEnter("0.5rem");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(172px - 0.5rem))"]);
    expect([shown(), field()?.value]).toEqual(["circle", "0.5rem"]);
    // Back to 0: the element's size again.
    typeAndEnter("0");
    expect(changes.at(-1)).toEqual(["clip-path", "circle()"]);
  });

  it("a square's circle inset follows the element: calc(50% - …)", () => {
    element.style.cssText = "display: block; width: 200px; height: 200px";
    mount();
    pick("circle");
    typeAndEnter("1");
    expect(changes.at(-1)).toEqual(["clip-path", "circle(calc(50% - 1px))"]);
  });

  it("ellipse's inset takes both radii in, exact on any box", () => {
    mount();
    pick("ellipse");
    expect(changes).toEqual([["clip-path", "ellipse()"]]);
    typeAndEnter("2");
    expect(changes.at(-1)).toEqual(["clip-path", "ellipse(calc(50% - 2px) calc(50% - 2px))"]);
    expect(field()?.value).toBe("2px");
  });

  it("the page's circle and ellipse read back with their inset", () => {
    pageValue = "circle(calc(50% - 1px) at 50% 50%)";
    mount();
    expect([shown(), field()?.value]).toEqual(["circle", "1px"]);
    pageValue = "ellipse(calc(50% - 3px) calc(50% - 3px))";
    mount();
    expect([shown(), field()?.value]).toEqual(["ellipse", "3px"]);
    // Radii that differ are no inset: custom.
    pageValue = "ellipse(calc(50% - 3px) calc(50% - 1px))";
    mount();
    expect(shown()).toBe("custom");
    pageValue = "circle(40%)";
    mount();
    expect(shown()).toBe("custom");
  });

  it("custom takes any other shape, in its field", () => {
    mount();
    pick("custom");
    expect(changes).toEqual([]);
    typeAndEnter("inset(0 0 20% 0 round 12px)");
    expect(changes).toEqual([["clip-path", "inset(0 0 20% 0 round 12px)"]]);
    expect(shown()).toBe("custom");
    expect(field()?.value).toBe("inset(0 0 20% 0 round 12px)");
  });

  it("parses shapes one way: commas, parentheses and zeros", () => {
    expect(parseValue("clip-path", "Circle( 40% at 50% 50% )")).toBe("circle(40% at 50% 50%)");
    expect(parseValue("clip-path", "polygon(0px 0%,100% 0.0px , 50% 100%)")).toBe("polygon(0 0, 100% 0, 50% 100%)");
    expect(parseValue("clip-path", "polygon(10% 0.5%, 0 10px)")).toBe("polygon(10% 0.5%, 0 10px)");
    // In math a zero keeps its unit: `calc(50% - 0)` isn't valid.
    expect(parseValue("clip-path", "circle(calc(50% - 0px) at 0% 0px)")).toBe("circle(calc(50% - 0px) at 0 0)");
    expect(parseValue("clip-path", "padding-box")).toBe("padding-box");
    expect(parseValue("clip-path", "none")).toBe("none");
  });

  it("is found by its label and its property", () => {
    for (const q of ["clip", "clip-path", "clip path"]) {
      expect(matchEditors(q, [clipPathEditor]).map((e) => e.id), q).toEqual(["clip-path"]);
    }
  });
});
