// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BLUR_SETTINGS_HELP } from "@pilot/protocol";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssProperty } from "../../css/properties.ts";
import { matchEditors } from "../registry.ts";
import { angleOf, BLUR_PROPERTIES, BLUR_SETTINGS, directionOf, oneWay, parseSetting } from "./progressiveBlur.ts";
import { backdropFilterEditor } from "../filter/FilterEditor.tsx";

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
      h(backdropFilterEditor.component, {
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
const start = (tag = "div") => {
  element = document.createElement(tag);
  document.body.append(element);
  mount();
};

beforeEach(() => {
  declared = {};
  beneath = {};
  pseudo = false;
  changes = [];
  gestures = new Set();
  container = document.createElement("div");
  document.body.append(container);
});
afterEach(() => {
  render(null, container);
  container.remove();
  element?.remove();
});

/** An element with a progressive blur, its panel open. */
const open = (set: Record<string, string> = {}) => {
  Object.assign(declared, { "--progressive-blur": "background", "--progressive-blur-from-blur": "0px", "--progressive-blur-to-blur": "16px", ...set });
  start();
  act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());
};
const kinds = () => [...document.querySelectorAll<HTMLButtonElement>('.property-switch [role="radio"]')];
const pickKind = (name: string) => act(() => kinds().find((b) => b.textContent === name)?.click());
const chips = () => [...container.querySelectorAll(".layer-chip-name")].map((c) => [...c.children].map((s) => s.textContent).join(" "));
const add = () => act(() => (container.querySelector(".layer-add") as HTMLButtonElement).click());
const field = (name: string) => document.querySelector(`input[aria-label="progressive blur ${name}"]`) as HTMLInputElement | null;
const key = (name: string, k: string) => act(() => void field(name)?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
const typeAndEnter = (name: string, text: string) => typeAndEnterIn(`progressive blur ${name}`, text);
const typeAndEnterIn = (label: string, text: string) => {
  const input = document.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
  act(() => input.focus());
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => void input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
};

describe("the settings", () => {
  it("are the script's, in its order, with its defaults: the panel's, the prompt's and css/properties.ts's", () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../progressive-blur/src/progressive-blur.js"), "utf8");
    const script = [...source.matchAll(/\{ name: '(--progressive-blur-[a-z-]+)', syntax: '[^']+', initial: '([^']+)'/g)].map((m) => [m[1], m[2]]);
    expect(script).toHaveLength(5);
    expect(BLUR_SETTINGS.map((s) => [s.property, s.initial])).toEqual(script);
    expect(BLUR_SETTINGS_HELP.map((s) => [s.name, s.initial])).toEqual(script);
    expect(BLUR_PROPERTIES.slice(1).map((p) => [p, cssProperty(p).initial])).toEqual(script);
  });
});

describe("what's typed", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("a place takes a percentage, a length or math; a blur no percentage", () => {
    // happy-dom says yes to everything, as browsers do for a variable: what they say for the two properties asked
    vi.stubGlobal("CSS", {
      supports: (property: string, value: string) => property.startsWith("--") || property === "text-indent" || (property === "filter" && !value.includes("%")),
    });
    const setting = (label: string) => BLUR_SETTINGS.find((s) => s.label === label)!;
    expect(["20", "100px", "50% - 20px", "calc(50% - 20px)"].map((t) => parseSetting(setting("from"), t))).toEqual([
      "20%",
      "100px",
      "calc(50% - 20px)",
      "calc(50% - 20px)",
    ]);
    expect(["20", "1em", "20%", "100% - 20px"].map((t) => parseSetting(setting("to-blur"), t))).toEqual(["20px", "1em", null, null]);
  });
});

describe("the editor", () => {
  const direction = () => document.querySelector('[aria-label="progressive blur direction"]')?.textContent;
  const settings = ["from", "from-blur", "to", "to-blur"];

  it("uniform turns into progressive, from 0px to its blur, as one undo step: a linear mask's rows, the places' defaults dimmed", () => {
    start();
    add();
    expect(kinds().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([["uniform", "true"], ["gradual", "false"]]);
    typeAndEnterIn("filter value", "8");
    changes = [];
    gestures.clear();
    pickKind("gradual");
    expect(changes).toEqual([
      ["backdrop-filter", ""],
      ["--progressive-blur", "background"],
      ["--progressive-blur-from-blur", "0px"],
      ["--progressive-blur-to-blur", "8px"],
    ]);
    expect(gestures.size).toBe(1);
    expect(chips()).toEqual(["blur 0px → 8px"]);
    expect(kinds().map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    expect(direction()).toContain("to bottom");
    expect(settings.map((s) => [field(s)?.value, field(s)?.placeholder])).toEqual([
      ["", "0%"],
      ["0px", "0px"],
      ["", "100%"],
      ["8px", "16px"],
    ]);
    expect(field("angle")).toBeNull();
  });

  it("and back: its settings go, and the blur is its stronger end's", () => {
    for (const [set, blur] of [
      [{}, "16px"],
      [{ "--progressive-blur-from-blur": "20px", "--progressive-blur-to-blur": "0px", "--progressive-blur-from": "50%" }, "20px"],
      [{ "--progressive-blur-to-blur": "var(--blur)" }, "var(--blur)"],
    ] as const) {
      open(set);
      changes = [];
      gestures.clear();
      pickKind("uniform");
      expect(declared["backdrop-filter"]).toBe(`blur(${blur})`);
      expect(BLUR_PROPERTIES.map((p) => declared[p] ?? "").join("")).toBe("");
      expect(gestures.size).toBe(1);
      expect(chips()).toEqual([`blur ${blur}`]);
      render(null, container);
      element.remove();
      declared = {};
    }
  });

  it("beside other filters: first, theirs kept, and turned into another of them", () => {
    declared["backdrop-filter"] = "saturate(150%) blur(6px)";
    start();
    act(() => container.querySelectorAll<HTMLButtonElement>(".layer-chip-open")[1]?.click());
    pickKind("gradual");
    expect(declared["backdrop-filter"]).toBe("saturate(150%)");
    expect(chips()).toEqual(["blur 0px → 6px", "saturate 150%"]);
    // the panel stays on it
    expect(field("to-blur")?.value).toBe("6px");
    // one that grows at most
    add();
    expect(chips()).toEqual(["blur 0px → 6px", "saturate 150%", "blur 4px"]);
    expect(kinds()).toEqual([]);
    act(() => container.querySelectorAll<HTMLButtonElement>(".layer-chip-remove")[0]?.click());
    expect(declared["--progressive-blur"]).toBe("");
    expect(declared["backdrop-filter"]).toBe("saturate(150%) blur(4px)");
  });

  it("over another rule's blur (the element's own, under a hover), that one is turned off here", () => {
    beneath["backdrop-filter"] = "saturate(150%) blur(6px)";
    start();
    add();
    pickKind("gradual");
    expect(declared["backdrop-filter"]).toBe("saturate(150%)");
    declared = {};
    beneath = { "backdrop-filter": "blur(6px)" };
    mount();
    add();
    pickKind("gradual");
    expect(declared["backdrop-filter"]).toBe("none");
    expect(chips()).toEqual(["blur 0px → 4px"]);
    // over a progressive one, + starts from it; uniform turns it off, and × leaves nothing set
    declared = {};
    beneath = { "--progressive-blur": "background", "--progressive-blur-to-blur": "20px" };
    mount();
    add();
    expect(chips()).toEqual(["blur 0px → 20px"]);
    pickKind("uniform");
    expect([declared["--progressive-blur"], declared["backdrop-filter"]]).toEqual(["none", "blur(20px)"]);
    expect(chips()).toEqual(["blur 20px"]);
    act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    expect([declared["--progressive-blur"], declared["backdrop-filter"]]).toEqual(["", ""]);
  });

  it("a hover that only changes a setting of the element's own is that blur, its other end the element's", () => {
    beneath = { "--progressive-blur": "background", "--progressive-blur-from-blur": "2px", "--progressive-blur-to-blur": "24px" };
    declared["--progressive-blur-to-blur"] = "0px";
    start();
    expect(chips()).toEqual(["blur 2px → 0px"]);
    act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());
    expect(field("to-blur")?.value).toBe("0px");
    act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    expect(declared["--progressive-blur-to-blur"]).toBe("");
    expect(chips()).toEqual([]);
    // settings with no blur to change are nothing
    beneath = {};
    declared = { "--progressive-blur-to-blur": "0px" };
    mount();
    expect(chips()).toEqual([]);
  });

  it("none takes both off; not for a ::before, which can't hold the layers, nor for the other filters", () => {
    beneath = { "--progressive-blur": "background" };
    open();
    act(() => (document.querySelector('[role="combobox"][aria-label="filter function"]') as HTMLButtonElement).click());
    act(() => ([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.startsWith("none")) as HTMLElement).click());
    expect([declared["--progressive-blur"], declared["backdrop-filter"]]).toEqual(["none", "none"]);
    expect(chips()).toEqual(["none"]);
    expect(kinds()).toEqual([]);
    declared = { "backdrop-filter": "blur(4px)" };
    pseudo = true;
    mount();
    expect(kinds()).toEqual([]);
    declared = { "backdrop-filter": "sepia(50%)" };
    pseudo = false;
    mount();
    expect(kinds()).toEqual([]);
  });

  it("the direction: an angle with a name shows as it, any other in a field of its own", () => {
    expect(["0deg", "135deg", "180deg", "30deg", "var(--a)"].map(directionOf)).toEqual(["to top", "to bottom right", "to bottom", "angle", "angle"]);
    open({ "--progressive-blur-direction": "89deg" });
    changes = [];
    expect(direction()).toContain("angle");
    // through an angle with a name, the field stays
    key("angle", "ArrowUp");
    key("angle", "ArrowUp");
    expect(changes).toEqual([
      ["--progressive-blur-direction", "90deg"],
      ["--progressive-blur-direction", "91deg"],
    ]);
  });

  it("to both edges: the script's words, from starting at the middle; angle after it starts from the axis's own", () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../progressive-blur/src/progressive-blur.js"), "utf8");
    for (const [name, value, angle] of [["left and right", "left-and-right", "90deg"], ["top and bottom", "top-and-bottom", "180deg"]] as const) {
      expect([angleOf(name), directionOf(value), oneWay(value)]).toEqual([value, name, angle]);
      expect(source).toContain(`'${value}': '${angle}'`);
      expect(cssProperty("--progressive-blur-direction").keywords).toContain(value);
    }
    open({ "--progressive-blur-direction": "left-and-right" });
    changes = [];
    expect(direction()).toContain("left and right");
    expect(field("from")?.placeholder).toBe("50%");
    const pick = (name: string) => {
      act(() => (document.querySelector('[aria-label="progressive blur direction"]') as HTMLButtonElement).click());
      act(() => ([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === name) as HTMLElement).click());
    };
    pick("top and bottom");
    pick("angle");
    expect(changes).toEqual([
      ["--progressive-blur-direction", "top-and-bottom"],
      ["--progressive-blur-direction", "180deg"],
    ]);
    expect(field("angle")?.value).toBe("180deg");
    expect(field("from")?.placeholder).toBe("0%");
  });

  it("a bare number is in the setting's unit; ↑ steps in the value's own, from the default when it's empty", () => {
    open();
    changes = [];
    typeAndEnter("to-blur", "24");
    typeAndEnter("from", "20");
    typeAndEnter("to", "120px");
    key("to", "ArrowUp");
    typeAndEnter("from", "");
    key("from", "ArrowUp");
    expect(changes).toEqual([
      ["--progressive-blur-to-blur", "24px"],
      ["--progressive-blur-from", "20%"],
      ["--progressive-blur-to", "120px"],
      ["--progressive-blur-to", "121px"],
      ["--progressive-blur-from", ""],
      ["--progressive-blur-from", "1%"],
    ]);
  });

  it("× takes the blur off with its settings, as one undo step", () => {
    open(Object.fromEntries(BLUR_PROPERTIES.slice(1).map((p) => [p, cssProperty(p).initial])));
    changes = [];
    gestures.clear();
    act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    expect(changes).toEqual(BLUR_PROPERTIES.map((p) => [p, ""]));
    expect(gestures.size).toBe(1);
  });

  it("is found in backdrop-filter by its name, and by blur", () => {
    expect(matchEditors("progressive").map((e) => e.id)).toEqual(["backdrop-filter"]);
    expect(matchEditors("progressive-blur")[0]?.id).toBe("backdrop-filter");
    expect(matchEditors("blur").map((e) => e.id)).toContain("backdrop-filter");
  });
});
