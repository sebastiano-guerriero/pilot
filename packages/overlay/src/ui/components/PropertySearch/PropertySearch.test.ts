// @vitest-environment happy-dom
import { createRef, h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Condition } from "../../../edits/condition.ts";
import { aloneState, menuList, PropertySearch } from "./PropertySearch.tsx";
import type { ElementState } from "@pilot/protocol";
import type { Modifier } from "../../../search/modifiers.ts";

describe("Create modifier: words after / that match no modifier", () => {
  let container: HTMLElement;
  let element: HTMLElement;
  let set: Array<Condition | null>;
  let value: string;
  const mount = () =>
    act(() => {
      render(
        h(PropertySearch, {
          value,
          onChange: (v: string) => {
            value = v;
            mount();
          },
          inputRef: createRef<HTMLInputElement>(),
          onWidthsChange: () => {},
          onStatesChange: () => {},
          element,
          onConditionChange: (c: Condition | null) => set.push(c),
        }),
        container,
      );
    });
  const rows = () => [...container.querySelectorAll(".modifier")].map((r) => r.querySelector(".modifier-name")?.textContent);
  const enter = () =>
    act(() => {
      container.querySelector("input")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });

  beforeEach(() => {
    document.body.innerHTML = `<section class="card"><p id="title">Title</p></section>`;
    element = document.getElementById("title") as HTMLElement;
    container = document.createElement("div");
    document.body.append(container);
    set = [];
  });
  afterEach(() => {
    render(null, container);
    document.body.innerHTML = "";
  });

  it("words: Create modifier using natural language, the page following it only after Send to agent (in the accent); Enter sets them as typed", () => {
    value = "/the parent .card is hovered";
    mount();
    expect(rows()).toEqual(["Create modifier using natural language"]);
    // Said while typing: the page follows it only after the job.
    const note = container.querySelector(".modifier-description") as HTMLElement;
    expect(note.textContent).toBe("Works on the page after you Send to agent");
    expect(note.dataset.caution).toBe("true");
    enter();
    expect(set).toEqual([{ words: "the parent .card is hovered" }]);
    expect(value).toBe("");
  });

  it("CSS typed as such: used as written", () => {
    value = "/.card:hover &";
    mount();
    expect(rows()).toEqual(["Create modifier"]);
    expect(container.querySelector(".modifier-description")?.textContent).toBe("CSS, previewed as written");
    expect((container.querySelector(".modifier-description") as HTMLElement).dataset.caution).toBeUndefined();
    enter();
    expect(set).toEqual([{ words: ".card:hover &", selector: ".card:hover &" }]);
  });

  it("a word that matches a modifier lists it, not Create modifier", () => {
    value = "/hov";
    mount();
    expect(rows()).toEqual(["Hover"]);
  });
});

describe("a condition's force state checkbox", () => {
  it("checked: its changes shown as if it held (the preview only); unchecked: Pilot doesn't interfere", async () => {
    const { EditHistory } = await import("../../../edits/history.ts");
    const { inlinePreview } = await import("../../../test/inlinePreview.ts");
    document.body.innerHTML = `<p id="title">Title</p>`;
    const element = document.getElementById("title") as HTMLElement;
    const container = document.createElement("div");
    document.body.append(container);
    const history = new EditHistory(inlinePreview());
    const open = { words: "it has data-open", selector: "&[data-open]" };
    act(() => {
      render(
        h(PropertySearch, { value: "", onChange: () => {}, inputRef: createRef<HTMLInputElement>(), element, condition: open, history, onConditionChange: () => {} }),
        container,
      );
    });
    const box = () => container.querySelector(".pill-force input") as HTMLInputElement;
    expect(container.querySelector(".pill-force")?.textContent).toBe("force state");
    expect(box().checked).toBe(false);
    act(() => box().click());
    expect(box().checked).toBe(true);
    expect(history.forced({ condition: open })).toBe(true);
    act(() => box().click());
    expect(history.forced({ condition: open })).toBe(false);
    // Its text too.
    act(() => (container.querySelector(".pill-force .force-label") as HTMLElement).click());
    expect(history.forced({ condition: open })).toBe(true);
    expect(box().checked).toBe(true);
    // Checked: the select's checkmark over the box.
    expect(container.querySelector(".force-box svg")).not.toBeNull();
    act(() => (container.querySelector(".pill-force .force-label") as HTMLElement).click());
    expect(history.forced({ condition: open })).toBe(false);
    render(null, container);
    document.body.innerHTML = "";
  });
});

describe("force state for every modifier that can hold or not", () => {
  it("a state pill has it, a pseudo-element, the scheme or a width alone doesn't; one for the whole pill; a changed pill starts unchecked", async () => {
    const { EditHistory } = await import("../../../edits/history.ts");
    const { inlinePreview } = await import("../../../test/inlinePreview.ts");
    document.body.innerHTML = `<p id="title">Title</p>`;
    const element = document.getElementById("title") as HTMLElement;
    const container = document.createElement("div");
    document.body.append(container);
    const history = new EditHistory(inlinePreview());
    const show = (states: ElementState[], widths: { min: number } | null = null, condition: Condition | null = null) =>
      act(() => {
        render(
          h(PropertySearch, { value: "", onChange: () => {}, inputRef: createRef<HTMLInputElement>(), element, history, states, widths, condition, onWidthsChange: () => {}, onStatesChange: () => {}, onConditionChange: () => {} }),
          container,
        );
      });
    const boxes = () => container.querySelectorAll(".pill-force input").length;
    for (const states of [["before"], ["dark"], ["after", "light"]] as ElementState[][]) {
      show(states);
      expect(boxes()).toBe(0);
    }
    show([], { min: 768 });
    expect(boxes()).toBe(0);
    show(["hover", "before"], { min: 768 }, { words: "it has data-open", selector: "&[data-open]" });
    expect(boxes()).toBe(1);
    act(() => (container.querySelector(".pill-force input") as HTMLInputElement).click());
    expect(history.forced({ states: ["hover"], condition: { words: "it has data-open", selector: "&[data-open]" } })).toBe(true);
    // The pill changed (focus added): the old one let go, the new one unchecked.
    show(["hover", "focus"], { min: 768 }, { words: "it has data-open", selector: "&[data-open]" });
    expect(history.forced({ states: ["hover"], condition: { words: "it has data-open", selector: "&[data-open]" } })).toBe(false);
    expect((container.querySelector(".pill-force input") as HTMLInputElement).checked).toBe(false);
    render(null, container);
    document.body.innerHTML = "";
  });
});

describe("the / menu with a pseudo-element: hover and before combine, in either order", () => {
  const row = (states: ElementState[], widths?: { min: number }): Modifier => ({
    id: `used:${states.join(":")}`,
    name: states.join(" + "),
    description: "",
    syntax: "",
    insert: "",
    used: { states, ...(widths && { widths }) },
  });
  const used = [row(["hover"]), row(["before"]), row(["after"]), row(["hover", "before"]), row(["hover"], { min: 768 })];

  it("a state used alone is added to the pills; a combination sets exactly its own", () => {
    expect(aloneState(row(["before"]), ["hover"])).toBe("before");
    expect(aloneState(row(["hover"]), ["before"])).toBe("hover");
    expect(aloneState(row(["hover", "before"]), ["before"])).toBe("hover");
    expect(aloneState(row(["hover", "focus"]), [])).toBe(null);
    expect(aloneState(row(["hover"], { min: 768 }), [])).toBe(null);
  });

  it("with before on: that box's rows and the other pseudo-elements, not the element's own hover", () => {
    const names = menuList(used, ["before"]).map((m) => m.id);
    expect(names.slice(0, 3)).toEqual(["used:before", "used:after", "used:hover:before"]);
    expect(names).not.toContain("used:hover");
    // hover:before stands for Hover there.
    expect(names.filter((n) => n === "hover")).toEqual([]);
    expect(menuList(used, []).map((m) => m.id).slice(0, 5)).toEqual(used.map((u) => u.id));
  });
});
