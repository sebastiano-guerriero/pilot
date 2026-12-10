// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mathFor } from "../css/values.ts";
import { aspectRatioEditor } from "./aspect-ratio/AspectRatioEditor.tsx";
import { colSpanEditor, colStartEditor } from "./grid-column/GridColumnEditor.tsx";
import { opacityEditor } from "./opacity/OpacityEditor.tsx";
import { transitionDurationEditor } from "./transition/TransitionEditor.tsx";
import type { PropertyEditor } from "./types.ts";
import { fontSizeEditor, fontWeightEditor, lineHeightEditor } from "./typography/TypographyEditors.tsx";
import { widthEditor } from "./width/WidthEditor.tsx";

/**
 * Math typed in an editor's field (`400px + 80`), end to end: from the field, through the editor's parsing, to the
 * value it sets. Each property's kind reads the result its own way (a unitless line-height, an opacity's percent).
 * A color's opacity field: ColorEditor.test.ts.
 */

let element: HTMLElement;
let container: HTMLElement;
let changes: Array<[string, string]>;

beforeEach(() => {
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

const mount = (editor: PropertyEditor, values: Record<string, string> = {}) =>
  act(() => {
    render(h(editor.component, { element, values, onChange: (p: string, v: string) => void changes.push([p, v]) }), container);
  });

/** The editor's last field (a preset's custom field comes after its select). */
const field = () => [...container.querySelectorAll("input")].at(-1) as HTMLInputElement;

const typeAndEnter = (text: string) => {
  act(() => field().focus());
  act(() => {
    field().value = text;
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => void field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
};

describe("typed math, through the editors", () => {
  it("width: 400px + 80 → 480px", () => {
    element.style.width = "400px";
    mount(widthEditor, { width: "400px" });
    expect(field().value).toBe("400px");
    typeAndEnter("400px + 80");
    expect(changes).toEqual([["width", "480px"]]);
  });

  it("width: a percentage keeps its unit, 100% - 20 → 80%", () => {
    element.style.width = "100%";
    mount(widthEditor);
    typeAndEnter("100% - 20");
    expect(changes).toEqual([["width", "80%"]]);
  });

  it("width: two units stay CSS math, as before", () => {
    mount(widthEditor);
    typeAndEnter("100% - 20px");
    expect(changes).toEqual([["width", "calc(100% - 20px)"]]);
  });

  it("width: a plain number worked out is px, as a plain number typed is", () => {
    mount(widthEditor);
    typeAndEnter("400 + 80");
    expect(changes).toEqual([["width", "480px"]]);
  });

  it("font-size: rem stays rem", () => {
    element.style.fontSize = "1rem";
    mount(fontSizeEditor);
    typeAndEnter("1rem * 1.5");
    expect(changes).toEqual([["font-size", "1.5rem"]]);
  });

  it("line-height: unitless stays unitless", () => {
    element.style.lineHeight = "1.5";
    mount(lineHeightEditor);
    typeAndEnter("1.5 + 0.25");
    expect(changes).toEqual([["line-height", "1.75"]]);
  });

  it("opacity: the field's 0–100, then a percent", () => {
    element.style.opacity = "0.5";
    mount(opacityEditor);
    expect(field().value).toBe("50");
    typeAndEnter("50 + 10");
    expect(changes).toEqual([["opacity", "60%"]]);
  });

  it("font-weight's custom field: 450 + 100 → 550", () => {
    element.style.fontWeight = "450";
    mount(fontWeightEditor);
    expect(field().value).toBe("450");
    typeAndEnter("450 + 100");
    expect(changes).toEqual([["font-weight", "550"]]);
  });

  it("a transition's duration: 300ms + 200 → 500ms", () => {
    element.style.transitionDuration = "300ms";
    mount(transitionDurationEditor);
    typeAndEnter("300ms + 200");
    expect(changes.at(-1)).toEqual(["transition-duration", "500ms"]);
  });

  it("a grid line: 2 + 1 → 3", () => {
    mount(colStartEditor);
    typeAndEnter("2 + 1");
    expect(changes).toEqual([["grid-column-start", "3"]]);
  });
});

describe("typed math: where `/` isn't a division", () => {
  it("mathFor: off for a ratio and a grid span, on elsewhere", () => {
    expect(mathFor("aspect-ratio")).toBe(false);
    expect(mathFor("grid-column")).toBe(false);
    expect(mathFor("grid-row")).toBe(false);
    for (const p of ["width", "padding-top", "opacity", "line-height", "font-weight", "grid-column-start", "z-index", "rotate"]) {
      expect(mathFor(p)).toBe(true);
    }
  });

  it("aspect-ratio's custom field: 16 / 9 stays a ratio", () => {
    element.style.aspectRatio = "5 / 4";
    mount(aspectRatioEditor);
    typeAndEnter("16 / 9");
    expect(changes).toEqual([["aspect-ratio", "16 / 9"]]);
  });

  it("grid-column: 2 / 4 stays a start and an end", () => {
    mount(colSpanEditor);
    typeAndEnter("2 / 4");
    expect(changes).toEqual([["grid-column", "2 / 4"]]);
  });
});
