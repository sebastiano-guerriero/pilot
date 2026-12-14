// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseValue } from "../../css/values.ts";
import { EditHistory } from "../../edits/history.ts";
import { inlinePreview } from "../../test/inlinePreview.ts";
import { borderRadiusEditor } from "../border-radius/BorderRadiusEditor.tsx";
import { matchEditors } from "../registry.ts";
import { cornerShapeEditor } from "./CornerShapeEditor.tsx";

let element: HTMLElement;
let container: HTMLElement;
let history: EditHistory;
let changes: Array<[string, string]>;

const mount = () =>
  act(() => {
    render(
      h(cornerShapeEditor.component, {
        element,
        values: { "corner-shape": "round" },
        declared: { "corner-shape": history.valueOf(element, "corner-shape") ?? "" },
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

describe("corner-shape", () => {
  it("offers the shapes, superellipse and custom, and no none", () => {
    mount();
    expect(shown()).toBe("");
    expect(field()).toBeNull();
    act(() => select().click());
    expect([...container.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toEqual([
      "Select",
      "round",
      "scoop",
      "bevel",
      "notch",
      "square",
      "squircle",
      "superellipse",
      "custom",
    ]);
  });

  it("picking a shape writes it, with no field", () => {
    mount();
    pick("squircle");
    expect(changes).toEqual([["corner-shape", "squircle"]]);
    expect(shown()).toBe("squircle");
    expect(field()).toBeNull();
  });

  it("superellipse writes 1.33, and its field holds just the number", async () => {
    mount();
    pick("superellipse");
    expect(changes).toEqual([["corner-shape", "superellipse(1.33)"]]);
    expect(shown()).toBe("superellipse");
    expect(field()?.value).toBe("1.33");
    // Into the field, to tune the number.
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
    expect(document.activeElement).toBe(field());
    typeAndEnter("3");
    expect(changes.at(-1)).toEqual(["corner-shape", "superellipse(3)"]);
    expect(field()?.value).toBe("3");
    // Picked again, it keeps the number.
    pick("superellipse");
    expect(changes).toHaveLength(2);
  });

  it("↑ steps superellipse's number by a tenth", () => {
    mount();
    pick("superellipse");
    const input = field() as HTMLInputElement;
    act(() => input.focus());
    act(() => void input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true })));
    expect(changes.at(-1)).toEqual(["corner-shape", "superellipse(1.43)"]);
  });

  it("superellipse's field has a drag handle: up a hundredth a pixel, one undo step; custom's has none", () => {
    mount();
    pick("custom");
    expect(container.querySelector(".scrub-handle")).toBeNull();
    pick("superellipse");
    const handle = container.querySelector(".scrub-handle") as HTMLElement;
    expect(handle).not.toBeNull();
    act(() => void handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientY: 100 })));
    act(() => void document.body.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 1, clientY: 50 })));
    act(() => void document.body.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })));
    expect(changes.at(-1)).toEqual(["corner-shape", "superellipse(1.83)"]);
    act(() => void history.undo());
    expect(history.valueOf(element, "corner-shape")).toBe("superellipse(1.33)");
  });

  it("custom takes a shape per corner", () => {
    mount();
    pick("custom");
    expect(changes).toEqual([]);
    typeAndEnter("round bevel");
    expect(changes).toEqual([["corner-shape", "round bevel"]]);
    expect(shown()).toBe("custom");
    expect(field()?.value).toBe("round bevel");
  });

  it("parses keywords, functions and up to four corners", () => {
    expect(parseValue("corner-shape", "Bevel")).toBe("bevel");
    expect(parseValue("corner-shape", "superellipse(2)")).toBe("superellipse(2)");
    expect(parseValue("corner-shape", "round_bevel")).toBe("round bevel");
    expect(parseValue("corner-shape", "round bevel scoop notch")).toBe("round bevel scoop notch");
    expect(parseValue("corner-shape", "round bevel scoop notch round")).toBeNull();
    expect(parseValue("corner-shape", "12px")).toBeNull();
  });

  it("searching border-radius shows it right below; searching corner-shape shows it alone", () => {
    const list = [borderRadiusEditor, cornerShapeEditor];
    for (const q of ["border-radius", "rounded"]) {
      expect(matchEditors(q, list).map((e) => e.id).slice(0, 2), q).toEqual(["border-radius", "corner-shape"]);
    }
    expect(matchEditors("corner-shape", list).map((e) => e.id)).toEqual(["corner-shape"]);
  });
});
