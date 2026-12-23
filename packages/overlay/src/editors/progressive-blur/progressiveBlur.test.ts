// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BLUR_SETTINGS_HELP } from "@pilot/protocol";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssProperty } from "../../css/properties.ts";
import { clearsView } from "../listOrder.ts";
import { matchEditors } from "../registry.ts";
import { BLUR_PROPERTIES, BLUR_SETTINGS, directionOf, parseSetting } from "./progressiveBlur.ts";
import { progressiveBlurEditor } from "./ProgressiveBlurEditor.tsx";

let element: HTMLElement;
let container: HTMLElement;
let declared: Record<string, string>;
let changes: Array<[string, string]>;
let gestures: Set<object | undefined>;

const mount = () =>
  act(() => {
    render(
      h(progressiveBlurEditor.component, {
        element,
        values: {},
        declared: { ...declared },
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

const add = () => act(() => (container.querySelector(".layer-add") as HTMLButtonElement).click());
const field = (name: string) => document.querySelector(`input[aria-label="progressive blur ${name}"]`) as HTMLInputElement | null;
const key = (name: string, k: string) => act(() => void field(name)?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
const typeAndEnter = (name: string, text: string) => {
  const input = field(name) as HTMLInputElement;
  act(() => input.focus());
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  key(name, "Enter");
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

  it("+ blurs the content from 0px to 16px, as one undo step, its panel open: a linear mask's rows, the places' defaults dimmed", () => {
    start();
    add();
    expect(changes).toEqual([
      ["--progressive-blur", "content"],
      ["--progressive-blur-from-blur", "0px"],
      ["--progressive-blur-to-blur", "16px"],
    ]);
    expect(gestures.size).toBe(1);
    expect(direction()).toContain("to bottom");
    expect(settings.map((s) => [field(s)?.value, field(s)?.placeholder])).toEqual([
      ["", "0%"],
      ["0px", "0px"],
      ["", "100%"],
      ["16px", "16px"],
    ]);
    expect(field("angle")).toBeNull();
    expect(container.querySelector(".layer-add")).toBeNull();
  });

  it("the direction: an angle with a name shows as it, any other in a field of its own", () => {
    expect(["0deg", "135deg", "180deg", "30deg", "var(--a)"].map(directionOf)).toEqual(["to top", "to bottom right", "to bottom", "angle", "angle"]);
    declared["--progressive-blur-direction"] = "89deg";
    start();
    add();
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

  it("a bare number is in the setting's unit; ↑ steps in the value's own, from the default when it's empty", () => {
    start();
    add();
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
    for (const p of BLUR_PROPERTIES.slice(1)) declared[p] = cssProperty(p).initial;
    start();
    add();
    changes = [];
    gestures.clear();
    act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    expect(changes).toEqual(BLUR_PROPERTIES.map((p) => [p, ""]));
    expect(gestures.size).toBe(1);
  });

  it("background is there on an element that holds none, but not to pick", () => {
    for (const [tag, off] of [["div", []], ["img", ["background"]]] as const) {
      start(tag);
      add();
      act(() => (document.querySelector('[aria-label="progressive blur type"]') as HTMLButtonElement).click());
      const options = [...document.querySelectorAll('[role="option"]')];
      expect(options.map((o) => o.textContent)).toEqual(["content", "background", "none"]);
      expect(options.filter((o) => o.hasAttribute("aria-disabled")).map((o) => o.textContent)).toEqual(off);
      render(null, container);
      element.remove();
      declared = {};
    }
  });

  it("none, declared: no settings shown", () => {
    declared["--progressive-blur"] = "none";
    start();
    act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());
    expect(field("to")).toBeNull();
    expect(document.querySelector(".property-panel")?.textContent).toContain("× declares nothing");
  });

  it("is found by its name, its settings aren't rows of their own, and it hides the highlights", () => {
    expect(matchEditors("progressive")[0]?.id).toBe("progressive-blur");
    expect(matchEditors("blur").map((e) => e.id)).toContain("progressive-blur");
    expect(clearsView("progressive-blur")).toBe(true);
  });
});
