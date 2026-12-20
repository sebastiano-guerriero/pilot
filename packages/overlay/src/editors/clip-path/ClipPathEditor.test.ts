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
        onChange: (p: string, v: string, options?: { gesture?: object }) => {
          changes.push([p, v]);
          history.apply(element, p, v, options?.gesture);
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
      "inset",
      "polygon",
      "triangle",
      "diamond",
      "hexagon",
      "border-box",
      "padding-box",
      "content-box",
      "custom",
      "none",
    ]);
  });

  it("a shape picked writes its CSS, shown by its name; its polygon under it, on the canvas and as CSS", () => {
    mount();
    pick("triangle");
    expect(changes).toEqual([["clip-path", "polygon(50% 0, 100% 100%, 0 100%)"]]);
    expect(shown()).toBe("triangle");
    expect(container.querySelectorAll(".polygon-canvas .dot")).toHaveLength(3);
    expect([...container.querySelectorAll("input")].map((i) => i.value)).toEqual(["polygon(50% 0, 100% 100%, 0 100%)"]);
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
    typeAndEnter("inset(10px) padding-box");
    expect(changes).toEqual([["clip-path", "inset(10px) padding-box"]]);
    expect(shown()).toBe("custom");
    expect(field()?.value).toBe("inset(10px) padding-box");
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

  describe("polygon's canvas", () => {
    const canvas = () => container.querySelector(".polygon-canvas svg") as SVGSVGElement | null;
    const dots = () => [...container.querySelectorAll(".polygon-canvas .dot")].map((d) => [Number(d.getAttribute("cx")), Number(d.getAttribute("cy"))]);
    // The square's 140px, drawn at 140px; an element happy-dom can't measure is a square box, 12px in: 1% is 1.16px.
    const at = (x: number, y: number) => [12 + (x / 100) * 116, 12 + (y / 100) * 116];
    const pointer = (type: string, [clientX, clientY]: number[]) =>
      act(() => {
        const svg = canvas() as SVGSVGElement;
        svg.getBoundingClientRect = () => new DOMRect(0, 0, 140, 140);
        svg.dispatchEvent(new PointerEvent(type, { clientX, clientY, button: 0, bubbles: true, cancelable: true }));
      });
    const click = (x: number, y: number) => {
      pointer("pointerdown", at(x, y));
      pointer("pointerup", at(x, y));
    };

    it("picked with none set: it starts empty, and is written from the third corner", () => {
      mount();
      pick("polygon");
      expect(changes).toEqual([]);
      expect([shown(), dots(), field()?.value, field()?.placeholder]).toEqual(["polygon", [], "", "polygon(…)"]);
      click(50, 0);
      click(100, 100);
      expect(changes).toEqual([]);
      expect(dots()).toHaveLength(2);
      click(0, 100);
      expect(changes).toEqual([["clip-path", "polygon(50% 0, 100% 100%, 0 100%)"]]);
      // A triangle's corners: the triangle, still on the canvas.
      expect([shown(), dots()]).toEqual(["triangle", [at(50, 0), at(100, 100), at(0, 100)]]);
      expect(field()?.value).toBe("polygon(50% 0, 100% 100%, 0 100%)");
    });

    it("picked over another shape: that shape is cleared, the canvas empty; over a polygon, it's kept", () => {
      mount();
      pick("ellipse");
      pick("polygon");
      expect(changes).toEqual([
        ["clip-path", "ellipse()"],
        ["clip-path", ""],
      ]);
      expect([shown(), dots()]).toEqual(["polygon", []]);
      click(50, 0);
      click(100, 100);
      click(0, 100);
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(50% 0, 100% 100%, 0 100%)"]);
      // A triangle is a polygon: picked, nothing changes.
      pick("polygon");
      expect(changes).toHaveLength(3);
      expect(shown()).toBe("polygon");
      expect(dots()).toHaveLength(3);
    });

    it("a corner added goes on the nearest edge; dragged, it's one change, to whole percents", () => {
      pageValue = "polygon(50% 0, 100% 100%, 0 100%)";
      mount();
      pointer("pointerdown", at(80, 40));
      pointer("pointermove", at(90.4, 33.3));
      pointer("pointermove", at(91.6, 20.2));
      pointer("pointerup", at(91.6, 20.2));
      expect(changes.map(([, v]) => v)).toEqual([
        "polygon(50% 0, 80% 40%, 100% 100%, 0 100%)",
        "polygon(50% 0, 90% 33%, 100% 100%, 0 100%)",
        "polygon(50% 0, 92% 20%, 100% 100%, 0 100%)",
      ]);
      expect(shown()).toBe("polygon");
      // One drag, one undo step: back to the triangle.
      act(() => void history.undo());
      expect(history.valueOf(element, "clip-path") ?? null).toBeNull();
    });

    it("a dragged corner snaps to the box's edges and middle, and to the other corners' lines", () => {
      pageValue = "polygon(50% 0, 100% 100%, 0 100%)";
      mount();
      pointer("pointerdown", at(50, 0));
      pointer("pointermove", at(52.5, 97.5));
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(50% 100%, 100% 100%, 0 100%)"]);
      pointer("pointermove", at(30, 47));
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(30% 50%, 100% 100%, 0 100%)"]);
    });

    it("Delete removes the corner picked, down to three; double-click doesn't", () => {
      pageValue = "polygon(0 0, 100% 0, 100% 100%, 0 100%)";
      mount();
      const [x, y] = at(100, 100);
      act(() => void canvas()?.dispatchEvent(new MouseEvent("dblclick", { clientX: x, clientY: y, bubbles: true })));
      expect(changes).toEqual([]);
      pointer("pointerdown", at(100, 0));
      pointer("pointerup", at(100, 0));
      const del = () => act(() => void canvas()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true })));
      del();
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(0 0, 100% 100%, 0 100%)"]);
      pointer("pointerdown", at(0, 0));
      pointer("pointerup", at(0, 0));
      del();
      expect(changes).toHaveLength(1);
    });

    it("arrows move the corner picked a percent, Shift ten", () => {
      pageValue = "polygon(50% 0, 100% 100%, 0 100%)";
      mount();
      pointer("pointerdown", at(0, 100));
      pointer("pointerup", at(0, 100));
      const key = (k: string, shiftKey = false) =>
        act(() => void canvas()?.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true })));
      key("ArrowRight");
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(50% 0, 100% 100%, 1% 100%)"]);
      key("ArrowUp", true);
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(50% 0, 100% 100%, 1% 90%)"]);
    });

    it("under it, the polygon as CSS: typed, it's taken, any clip-path; emptied, none is set", () => {
      pageValue = "polygon(50% 0, 100% 100%, 0 100%)";
      mount();
      expect(field()?.value).toBe("polygon(50% 0, 100% 100%, 0 100%)");
      typeAndEnter("polygon(0% 0%,100% 0%, 50% 100%)");
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(0 0, 100% 0, 50% 100%)"]);
      expect([shown(), dots()]).toEqual(["polygon", [at(0, 0), at(100, 0), at(50, 100)]]);
      // In px: custom, the canvas gone.
      typeAndEnter("polygon(0 0, 10px 0, 0 10px)");
      expect(changes.at(-1)).toEqual(["clip-path", "polygon(0 0, 10px 0, 0 10px)"]);
      expect([shown(), canvas()]).toEqual(["custom", null]);
    });

    it("Tab: the select, then the function, then on to the next editor; Shift+Tab back", () => {
      pageValue = "polygon(50% 0, 100% 100%, 0 100%)";
      const out: number[] = [];
      act(() => {
        render(
          h(clipPathEditor.component, {
            element,
            values: { "clip-path": "none" },
            declared: { "clip-path": pageValue },
            onChange: () => {},
            onTabOut: (d: 1 | -1) => void out.push(d),
          }),
          container,
        );
      });
      const tab = (from: Element, shiftKey = false) =>
        act(() => void from.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true })));
      act(() => select().focus());
      tab(select());
      expect(document.activeElement).toBe(field());
      tab(field() as HTMLInputElement);
      expect(out).toEqual([1]);
      tab(field() as HTMLInputElement, true);
      expect(document.activeElement).toBe(select());
    });

    it("the function emptied: the element sets no clip-path", () => {
      mount();
      pick("triangle");
      typeAndEnter("");
      expect(changes.at(-1)).toEqual(["clip-path", ""]);
    });

    it("only polygons in percent: in px it's custom, with no canvas", () => {
      pageValue = "polygon(0 0, 10px 0, 0 10px)";
      mount();
      expect([shown(), canvas()]).toEqual(["custom", null]);
      pageValue = "circle()";
      mount();
      expect(canvas()).toBeNull();
    });
  });

  it("the boxes are options of their own, each the whole value", () => {
    mount();
    pick("padding-box");
    expect(changes).toEqual([["clip-path", "padding-box"]]);
    expect([shown(), field()]).toEqual(["padding-box", null]);
    pageValue = "content-box";
    changes = [];
    history = new EditHistory(inlinePreview());
    mount();
    expect(shown()).toBe("content-box");
  });

  describe("inset", () => {
    const input = (label: string) => container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement | null;
    const typeIn = (label: string, text: string) => {
      const el = input(label) as HTMLInputElement;
      act(() => el.focus());
      act(() => {
        el.value = text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    };

    it("picked, its two rows under it, nothing written until a value is typed; then one inset()", () => {
      mount();
      pick("inset");
      expect(changes).toEqual([]);
      expect([shown(), input("clip-inset")?.value, input("clip-radius")?.value]).toEqual(["inset", "", ""]);
      // Empty, they read 0px, dimmed: what inset() takes when it's not given.
      expect([input("clip-inset")?.placeholder, input("clip-radius")?.placeholder]).toEqual(["0px", "0px"]);
      typeIn("clip-inset", "10");
      expect(changes.at(-1)).toEqual(["clip-path", "inset(10px)"]);
      typeIn("clip-radius", "8");
      expect(changes.at(-1)).toEqual(["clip-path", "inset(10px round 8px)"]);
      expect([shown(), input("clip-inset")?.value, input("clip-radius")?.value]).toEqual(["inset", "10px", "8px"]);
    });

    it("sides that differ show split, each its own field; one typed changes just it", () => {
      pageValue = "inset(0 0 20% 0 round 12px 0)";
      mount();
      expect([input("clip-inset top")?.value, input("clip-inset right")?.value, input("clip-inset bottom")?.value, input("clip-inset left")?.value]).toEqual([
        "",
        "",
        "20%",
        "",
      ]);
      expect([input("clip-radius top left")?.value, input("clip-radius top right")?.value]).toEqual(["12px", ""]);
      expect([input("clip-inset top")?.placeholder, input("clip-inset bottom")?.placeholder]).toEqual(["0px", ""]);
      // Each row named for the clip, to read in the list of every property set.
      expect([...container.querySelectorAll(".row-labels span")].map((l) => l.textContent)).toEqual([
        "clip-top",
        "clip-right",
        "clip-bottom",
        "clip-left",
        // A corner's radius, by its initials: clip-top-left would read as an inset.
        "clip-radius-tl",
        "clip-radius-tr",
        "clip-radius-br",
        "clip-radius-bl",
      ]);
      typeIn("clip-inset top", "4");
      expect(changes.at(-1)).toEqual(["clip-path", "inset(4px 0 20% round 12px 0)"]);
    });

    it("takes variables, as any length field", () => {
      mount();
      pick("inset");
      typeIn("clip-inset", "var(--space-2)");
      typeIn("clip-radius", "var(--radius-md)");
      expect(changes.at(-1)).toEqual(["clip-path", "inset(var(--space-2) round var(--radius-md))"]);
      expect(input("clip-radius")?.value).toBe("--radius-md");
    });

    it("picked over another shape, that shape is taken off", () => {
      pageValue = "circle()";
      mount();
      pick("inset");
      expect(changes).toEqual([["clip-path", ""]]);
      expect(shown()).toBe("inset");
    });
  });

  it("is found by its label and its property", () => {
    for (const q of ["clip", "clip-path", "clip path"]) {
      expect(matchEditors(q, [clipPathEditor]).map((e) => e.id), q).toEqual(["clip-path"]);
    }
  });
});
