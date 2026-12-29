// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MOTION_SETTINGS_HELP } from "@pilot/protocol";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cssProperty } from "../../css/properties.ts";
import { filterEditor } from "../filter/FilterEditor.tsx";
import { matchEditors } from "../registry.ts";
import { MOTION_PROPERTIES, MOTION_SETTINGS } from "./motionBlur.ts";

let element: HTMLElement;
let container: HTMLElement;
let declared: Record<string, string>;
/** What other rules give (the element's own, under a hover). */
let beneath: Record<string, string>;
let pseudo: boolean;
let changes: Array<[string, string]>;
let gestures: Set<object | undefined>;

const mount = () =>
  act(() => {
    render(
      h(filterEditor.component, {
        element,
        values: {},
        declared: { ...declared },
        applied: (p: string) => declared[p] || beneath[p] || "",
        pseudo,
        onChange: (p: string, v: string, o?: { gesture?: object }) => {
          changes.push([p, v]);
          gestures.add(o?.gesture);
          declared[p] = v;
          mount();
        },
      }),
      container,
    );
  });

beforeEach(() => {
  declared = {};
  beneath = {};
  pseudo = false;
  changes = [];
  gestures = new Set();
  element = document.createElement("div");
  container = document.createElement("div");
  document.body.append(element, container);
});
afterEach(() => {
  render(null, container);
  container.remove();
  element.remove();
});

const openChip = (n = 0) => act(() => container.querySelectorAll<HTMLButtonElement>(".layer-chip-open")[n]?.click());
const removeChip = (n = 0) => act(() => container.querySelectorAll<HTMLButtonElement>(".layer-chip-remove")[n]?.click());
const add = () => act(() => (container.querySelector(".layer-add") as HTMLButtonElement).click());
const kinds = () => [...document.querySelectorAll<HTMLButtonElement>('.property-switch [role="radio"]')];
const pickKind = (name: string) => act(() => kinds().find((b) => b.textContent === name)?.click());
const chips = () => [...container.querySelectorAll(".layer-chip-name")].map((c) => [...c.children].map((s) => s.textContent).join(" "));
const field = (name: string) => document.querySelector(`input[aria-label="motion blur ${name}"]`) as HTMLInputElement | null;
const key = (name: string, k: string) => act(() => void field(name)?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
const typeAndEnter = (input: HTMLInputElement, text: string) => {
  act(() => input.focus());
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => void input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
};
const value = () => document.querySelector('input[aria-label="filter value"]') as HTMLInputElement;

describe("motion blur, filter's other blur", () => {
  it("its settings are the script's, in its order, with its defaults: the panel's, the prompt's and css/properties.ts's", () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../motion-blur/src/motion-blur.js"), "utf8");
    for (const name of ["BLUR = '--motion-blur'", "ANGLE = '--motion-blur-angle'"]) expect(source).toContain(`const ${name};`);
    const script = [...source.matchAll(/\{ name: (BLUR|ANGLE), syntax: '[^']+', initial: '([^']+)'/g)].map((m) => [m[1] === "BLUR" ? "--motion-blur" : "--motion-blur-angle", m[2]]);
    expect(script).toHaveLength(2);
    expect(MOTION_SETTINGS.map((s) => [s.property, s.initial])).toEqual(script);
    expect(MOTION_SETTINGS_HELP.map((s) => [s.name, s.initial])).toEqual(script);
    expect(MOTION_PROPERTIES.map((p) => [p, cssProperty(p).initial])).toEqual(script);
  });

  it("a new blur turns into one of its own length, one with a value keeps it; and back, each as one undo step", () => {
    mount();
    add();
    expect(kinds().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([["uniform", "true"], ["motion", "false"]]);
    changes = [];
    gestures.clear();
    pickKind("motion");
    expect(changes).toEqual([["filter", ""], ["--motion-blur", "24px"]]);
    expect(gestures.size).toBe(1);
    expect(chips()).toEqual(["blur 24px 90deg"]);
    expect(["distance", "angle"].map((s) => [field(s)?.value, field(s)?.placeholder])).toEqual([["24px", "0px"], ["", "90deg"]]);
    gestures.clear();
    pickKind("uniform");
    expect([declared.filter, declared["--motion-blur"]]).toEqual(["blur(4px)", ""]);
    expect(gestures.size).toBe(1);
    typeAndEnter(value(), "10");
    pickKind("motion");
    expect(chips()).toEqual(["blur 10px 90deg"]);
    key("angle", "ArrowUp");
    expect(declared["--motion-blur-angle"]).toBe("91deg");
    pickKind("uniform");
    expect([declared.filter, declared["--motion-blur"], declared["--motion-blur-angle"]]).toEqual(["blur(10px)", "", ""]);
  });

  it("after the other filters, one at most; + adds before it, and × takes it off alone", () => {
    declared.filter = "blur(6px) saturate(150%)";
    mount();
    openChip();
    pickKind("motion");
    expect(declared.filter).toBe("saturate(150%)");
    expect(chips()).toEqual(["saturate 150%", "blur 6px 90deg"]);
    // the panel stays on it
    expect(field("distance")?.value).toBe("6px");
    add();
    expect(chips()).toEqual(["saturate 150%", "blur 4px", "blur 6px 90deg"]);
    expect(value().value).toBe("4px");
    expect(kinds()).toEqual([]);
    removeChip(2);
    expect([declared.filter, declared["--motion-blur"]]).toEqual(["saturate(150%) blur(4px)", ""]);
  });

  it("brought to 0 it stays in the list, to bring back; × leaves nothing set", () => {
    declared = { "--motion-blur": "24px", "--motion-blur-angle": "30deg" };
    mount();
    openChip();
    typeAndEnter(field("distance")!, "0");
    expect(chips()).toEqual(["blur 0px 30deg"]);
    expect(field("distance")).not.toBeNull();
    changes = [];
    gestures.clear();
    removeChip();
    expect(changes).toEqual([["--motion-blur", ""], ["--motion-blur-angle", ""]]);
    expect(gestures.size).toBe(1);
    expect(chips()).toEqual([]);
  });

  it("over another rule's (the element's own, under a hover): + starts from it, uniform and none turn it off here", () => {
    beneath = { "--motion-blur": "40px", "--motion-blur-angle": "20deg" };
    mount();
    add();
    expect(chips()).toEqual(["blur 40px 20deg"]);
    pickKind("uniform");
    expect([declared.filter, declared["--motion-blur"]]).toEqual(["blur(40px)", "0px"]);
    expect(chips()).toEqual(["blur 40px"]);
    pickKind("motion");
    expect(chips()).toEqual(["blur 40px 20deg"]);
    act(() => (document.querySelector('[role="combobox"][aria-label="filter function"]') as HTMLButtonElement).click());
    act(() => ([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.startsWith("none")) as HTMLElement).click());
    expect([declared.filter, declared["--motion-blur"]]).toEqual(["none", "0px"]);
    expect(chips()).toEqual(["none"]);
    // a hover that only turns it is that blur
    declared = { "--motion-blur-angle": "0deg" };
    mount();
    expect(chips()).toEqual(["blur 40px 0deg"]);
    // and over a uniform one, that one is turned off
    declared = {};
    beneath = { filter: "blur(6px)" };
    mount();
    add();
    pickKind("motion");
    expect([declared.filter, declared["--motion-blur"]]).toEqual(["none", "24px"]);
  });

  it("an empty angle's dial points along the default, as if it were typed", () => {
    declared = { "--motion-blur": "24px" };
    mount();
    openChip();
    const dial = () => field("angle")?.closest(".input-wrap")?.querySelector("svg")?.outerHTML;
    const empty = dial();
    expect(empty).toBeTruthy();
    declared["--motion-blur-angle"] = "90deg";
    mount();
    expect(dial()).toBe(empty);
    declared["--motion-blur-angle"] = "0deg";
    mount();
    expect(dial()).not.toBe(empty);
  });

  it("not for a ::before, which the script can't draw on", () => {
    declared.filter = "blur(4px)";
    pseudo = true;
    mount();
    openChip();
    expect(value()).not.toBeNull();
    expect(kinds()).toEqual([]);
  });

  it("is found in filter by its name, and by blur", () => {
    expect(matchEditors("motion").map((e) => e.id)).toEqual(["filter"]);
    expect(matchEditors("motion-blur")[0]?.id).toBe("filter");
    expect(matchEditors("blur").map((e) => e.id)).toContain("filter");
  });
});
