// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { inlinePreview } from "../test/inlinePreview.ts";
import { EditHistory, historyShortcut } from "./history.ts";

let el: HTMLElement;
let history: EditHistory;
beforeEach(() => {
  el = document.createElement("div");
  history = new EditHistory(inlinePreview());
});

describe("EditHistory", () => {
  it("applies, undoes and redoes a change", () => {
    history.apply(el, "padding-top", "12px");
    expect(el.style.paddingTop).toBe("12px");
    expect(history.undo()).toBe(true);
    expect(el.style.paddingTop).toBe("");
    expect(history.redo()).toBe(true);
    expect(el.style.paddingTop).toBe("12px");
  });

  it("restores a previous inline value, not just removes it", () => {
    el.style.paddingTop = "4px";
    history.apply(el, "padding-top", "12px");
    history.undo();
    expect(el.style.paddingTop).toBe("4px");
  });

  it("undoes changes one at a time, newest first", () => {
    history.apply(el, "padding-top", "10px");
    history.apply(el, "padding-top", "20px");
    history.apply(el, "padding-left", "5px");
    history.undo();
    expect([el.style.paddingTop, el.style.paddingLeft]).toEqual(["20px", ""]);
    history.undo();
    expect(el.style.paddingTop).toBe("10px");
  });

  it("a shorthand replaces its longhands' changes; `again` writes one after it even when it gives the same value", () => {
    // Any shorthand (transition's rows after its panels; padding here, which the test DOM expands).
    history.apply(el, "padding-top", "10px");
    expect(history.setsItself(el, "padding-top", "base")).toBe(true);
    history.apply(el, "padding", "10px");
    // Replaced: the shorthand gives it now.
    expect(history.setsItself(el, "padding-top", "base")).toBe(false);
    expect(history.changes().map((c) => c.property)).toEqual(["padding"]);
    // Unchanged, so nothing to record; again, a change of its own, after the shorthand.
    history.apply(el, "padding-top", "10px");
    expect(history.changes().map((c) => c.property)).toEqual(["padding"]);
    history.apply(el, "padding-top", "10px", undefined, { again: true });
    expect(history.changes().map((c) => c.property)).toEqual(["padding", "padding-top"]);
    expect(history.setsItself(el, "padding-top", "base")).toBe(true);
  });

  it("groups a gesture (e.g. a drag) into one step", () => {
    const drag = {};
    for (const v of ["11px", "12px", "13px", "14px"]) history.apply(el, "padding-top", v, drag);
    expect(el.style.paddingTop).toBe("14px");
    history.undo();
    expect(el.style.paddingTop).toBe("");
    expect(history.undo()).toBe(false);
  });

  it("groups changes to several properties under one gesture (linked sides)", () => {
    const linked = {};
    history.apply(el, "padding-left", "8px", linked);
    history.apply(el, "padding-right", "8px", linked);
    history.apply(el, "padding-top", "3px");
    history.undo();
    expect([el.style.paddingLeft, el.style.paddingRight, el.style.paddingTop]).toEqual(["8px", "8px", ""]);
    history.undo();
    expect([el.style.paddingLeft, el.style.paddingRight]).toEqual(["", ""]);
    history.redo();
    expect([el.style.paddingLeft, el.style.paddingRight]).toEqual(["8px", "8px"]);
  });

  it("reverts one property of an ongoing gesture to exactly what it was", () => {
    el.style.paddingBottom = "4px";
    const drag = {};
    history.apply(el, "padding-top", "20px", drag);
    history.apply(el, "padding-bottom", "20px", drag);
    history.apply(el, "padding-left", "20px", drag);
    history.revert(el, "padding-bottom", drag);
    history.revert(el, "padding-left", drag);
    expect([el.style.paddingTop, el.style.paddingBottom, el.style.paddingLeft]).toEqual(["20px", "4px", ""]);
    history.undo(); // only padding-top is left in the step
    expect([el.style.paddingTop, el.style.paddingBottom]).toEqual(["", "4px"]);
    expect(history.undo()).toBe(false);
  });

  it("drops a gesture's step entirely when everything in it is reverted", () => {
    history.apply(el, "padding-top", "1px");
    const drag = {};
    history.apply(el, "padding-bottom", "9px", drag);
    history.revert(el, "padding-bottom", drag);
    history.undo();
    expect(el.style.paddingTop).toBe(""); // the earlier change, not an empty step
  });

  it("ignores re-applying the current value", () => {
    history.apply(el, "padding-top", "12px");
    history.apply(el, "padding-top", "12px");
    history.undo();
    expect(history.undo()).toBe(false);
  });

  it("drops the redo stack after a new change", () => {
    history.apply(el, "padding-top", "12px");
    history.undo();
    history.apply(el, "padding-top", "30px");
    expect(history.redo()).toBe(false);
  });
});

describe("historyShortcut", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
  it("uses Cmd on macOS and Ctrl elsewhere", () => {
    expect(historyShortcut(key({ key: "z", metaKey: true }), true)).toBe("undo");
    expect(historyShortcut(key({ key: "z", ctrlKey: true }), true)).toBeNull();
    expect(historyShortcut(key({ key: "z", ctrlKey: true }), false)).toBe("undo");
    expect(historyShortcut(key({ key: "Z", metaKey: true, shiftKey: true }), true)).toBe("redo");
    expect(historyShortcut(key({ key: "y", ctrlKey: true }), false)).toBe("redo");
    expect(historyShortcut(key({ key: "z" }), true)).toBeNull();
  });
});

describe("shorthands", () => {
  // happy-dom expands padding but not grid-column; browsers expand both
  // (grid-column is checked in the playground).
  it("knows a shorthand's longhands", async () => {
    const { longhandsOf } = await import("./history.ts");
    expect(longhandsOf("padding")).toEqual(["padding-top", "padding-right", "padding-bottom", "padding-left"]);
    expect(longhandsOf("padding-top")).toEqual(["padding-top"]);
  });

  it("a side read out of Pilot's own shorthand with a var(), which the browser doesn't split", () => {
    history.apply(el, "border-color", "var(--brand)");
    expect(history.valueOf(el, "border-top-color")).toBe("var(--brand)");
    expect(history.valueOf(el, "border-left-color")).toBe("var(--brand)");
    // A variable with an opacity (the color picker's wheel): one value, every side.
    history.apply(el, "border-color", "color-mix(in srgb, var(--brand) 50%, transparent)");
    expect(history.valueOf(el, "border-top-color")).toBe("color-mix(in srgb, var(--brand) 50%, transparent)");
    history.apply(el, "border-color", "var(--a) var(--b)");
    expect(history.valueOf(el, "border-right-color")).toBe("var(--b)");
  });

  it("undoing a shorthand puts back a longhand that was set on its own", () => {
    history.apply(el, "padding-top", "4px");
    history.apply(el, "padding", "10px");
    expect(el.style.getPropertyValue("padding-top")).toBe("10px");
    history.undo();
    expect(el.style.getPropertyValue("padding-top")).toBe("4px");
    expect(el.style.getPropertyValue("padding-left")).toBe("");
    history.undo();
    expect(el.style.getPropertyValue("padding-top")).toBe("");
  });
});

describe("widths", () => {
  it("records the widths a change is for, a separate change per range", () => {
    history.apply(el, "padding-top", "10px");
    history.apply(el, "padding-top", "20px", undefined, { widths: { min: 1200 } });
    history.apply(el, "padding-top", "24px", undefined, { widths: { min: 1200 } });
    expect(history.changes().map(({ property, value, widths }) => ({ property, value, widths }))).toEqual([
      { property: "padding-top", value: "10px", widths: undefined },
      { property: "padding-top", value: "24px", widths: { min: 1200 } },
    ]);
  });

  it("the same value for other widths is still a change", () => {
    history.apply(el, "padding-top", "10px");
    history.apply(el, "padding-top", "10px", undefined, { widths: { max: 767 } });
    expect(history.changes()).toHaveLength(2);
    history.apply(el, "padding-top", "10px", undefined, { widths: { max: 767 } });
    expect(history.changes()).toHaveLength(2);
  });

  it("undone changes aren't in effect", () => {
    history.apply(el, "padding-top", "10px", undefined, { widths: { min: 768, max: 1199 } });
    history.undo();
    expect(history.changes()).toEqual([]);
  });
});

describe("the preview's rules", () => {
  // Records what the history hands its preview.
  let rendered: string[];
  const recording = () =>
    new EditHistory({
      render: (rules) => {
        rendered = rules.map((r) => `${r.property}: ${r.value}${r.widths ? ` @${r.widths.min ?? ""}-${r.widths.max ?? ""}` : ""}`);
      },
    });
  beforeEach(() => {
    rendered = [];
  });

  it("every change in effect, in the order made; undo leaves one out", () => {
    const h = recording();
    h.apply(el, "padding-top", "10px");
    h.apply(el, "padding-top", "40px", undefined, { widths: { min: 1200 } });
    expect(rendered).toEqual(["padding-top: 10px", "padding-top: 40px @1200-"]);
    h.undo();
    expect(rendered).toEqual(["padding-top: 10px"]);
    h.redo();
    expect(rendered).toEqual(["padding-top: 10px", "padding-top: 40px @1200-"]);
  });

  it("a later change replaces the same property's for the same widths, and moves after the others", () => {
    const h = recording();
    h.apply(el, "padding-top", "10px");
    h.apply(el, "padding-top", "40px", undefined, { widths: { min: 1200 } });
    h.apply(el, "padding-top", "12px");
    expect(rendered).toEqual(["padding-top: 40px @1200-", "padding-top: 12px"]);
  });

  it("a shorthand replaces its longhands; clearing to '' leaves nothing", () => {
    const h = recording();
    h.apply(el, "padding-top", "4px");
    h.apply(el, "padding", "10px");
    expect(rendered).toEqual(["padding: 10px"]);
    h.apply(el, "padding", "");
    expect(rendered).toEqual([]);
  });

  it("valueOf and removalOf: what Pilot sets at a given width", () => {
    const h = recording();
    h.apply(el, "padding-top", "10px");
    h.apply(el, "padding-top", "40px", undefined, { widths: { min: 1200 } });
    h.apply(el, "padding-top", "revert", undefined, {
      widths: { max: 767 },
      removal: { from: "8px", source: { kind: "inline" } },
    });
    expect(h.valueOf(el, "padding-top", 1440)).toBe("40px");
    expect(h.valueOf(el, "padding-top", 1000)).toBe("10px");
    expect(h.removalOf(el, "padding-top", 1000)).toBeNull();
    expect(h.removalOf(el, "padding-top", 375)).toEqual({ from: "8px", source: { kind: "inline" } });
    expect(h.valueOf(el, "padding-bottom", 1440)).toBeNull();
  });

  it("valueOf reads a longhand out of a shorthand", () => {
    const h = recording();
    h.apply(el, "padding", "10px 20px");
    expect(h.valueOf(el, "padding-right", 1000)).toBe("20px");
  });

  it("a shorthand with a variable: one value is each side's (the browser leaves the sides empty until it resolves it)", () => {
    const h = recording();
    h.apply(el, "padding", "calc(var(--spacing) * 10)");
    expect(h.valueOf(el, "padding-top", 1000)).toBe("calc(var(--spacing) * 10)");
    h.apply(el, "margin", "var(--a) 8px");
    expect(h.valueOf(el, "margin-top", 1000)).not.toBe("var(--a) 8px");
    // Other shorthands a version sets with one token: corners, borders (gap and inset too in a browser; happy-dom doesn't split them).
    const pairs = [["border-radius", "border-top-left-radius"], ["border-width", "border-top-width"], ["border-color", "border-top-color"], ["border-style", "border-top-style"]];
    const read = pairs.map(([shorthand, longhand]) => {
      h.apply(el, shorthand as string, "var(--x)");
      return [shorthand, h.valueOf(el, longhand as string, 1000)];
    });
    expect(read).toEqual(pairs.map(([shorthand]) => [shorthand, "var(--x)"]));
  });

  it("a longhand Pilot's shorthand leaves out reads as nothing set, not `initial`", async () => {
    const { implicitReset } = await import("./history.ts");
    // What the browser reads out of `background: linear-gradient(…) #0f172a` for background-clip.
    expect(implicitReset("linear-gradient(#000, #fff) rgb(15, 23, 42)", "initial")).toBe(true);
    expect(implicitReset("url(a), url(b)", "initial, initial")).toBe(true);
    // Written, it's a value.
    expect(implicitReset("initial", "initial")).toBe(false);
    expect(implicitReset("url(a) initial", "initial")).toBe(false);
    expect(implicitReset("url(a) content-box", "content-box")).toBe(false);
  });

  it("clearing a side after a shorthand: the side falls back to the page's value (revert-layer)", () => {
    const h = recording();
    h.apply(el, "padding", "12px");
    h.apply(el, "padding-top", "");
    expect(rendered).toEqual(["padding: 12px", "padding-top: revert-layer"]);
    expect(h.valueOf(el, "padding-top", 1000)).toBeNull();
    expect(h.valueOf(el, "padding-left", 1000)).toBe("12px");
    expect(h.changes().map((c) => c.property)).toEqual(["padding"]);
  });
});


describe("changes under a condition", () => {
  const open = { words: "it has data-open", selector: "&[data-open]" };
  let shown: Array<{ property: string; value: string; condition?: unknown }>;
  const recording = () =>
    new EditHistory({
      render: (rules) => {
        shown = rules.map((r) => ({ property: r.property, value: r.value, ...(r.condition ? { condition: r.condition } : {}), ...(r.forced ? { forced: true } : {}) }));
      },
    });

  it("are their own: they don't replace the element's value, and its value doesn't replace them", () => {
    const h = recording();
    h.apply(el, "color", "red");
    h.apply(el, "color", "blue", undefined, { condition: open });
    h.apply(el, "color", "green");
    expect(h.valueOf(el, "color", "base")).toBe("green");
    expect(h.valueOf(el, "color", "base", undefined, open)).toBe("blue");
    // Another phrasing of the same condition is the same condition.
    expect(h.valueOf(el, "color", "base", undefined, { words: "with data-open", selector: "&[data-open]" })).toBe("blue");
    expect(h.changes().map((c) => [c.value, c.condition?.selector ?? ""])).toEqual([
      ["blue", "&[data-open]"],
      ["green", ""],
    ]);
  });

  it("forced, shown as if it held (marked so: the preview makes the project's rules for it hold), the preview only; not forced: as the page says", () => {
    const h = recording();
    h.apply(el, "color", "blue", undefined, { condition: open });
    expect(shown).toEqual([{ property: "color", value: "blue", condition: open }]);
    h.force({ condition: open }, true);
    expect(shown).toEqual([{ property: "color", value: "blue", condition: open, forced: true }]);
    expect(h.forced({ condition: open })).toBe(true);
    h.force({ condition: open }, false);
    expect(shown).toEqual([{ property: "color", value: "blue", condition: open }]);
    // Never recorded: the change is the same.
    expect(h.changes()[0]?.condition).toEqual(open);
  });

  it("words only (Pilot couldn't read them): recorded, shown only when forced; two of them are two conditions", () => {
    const h = recording();
    const loggedIn = { words: "when the user is logged in" };
    h.apply(el, "color", "red", undefined, { condition: loggedIn });
    h.apply(el, "color", "blue", undefined, { condition: { words: "on sale" } });
    expect(shown).toEqual([]);
    expect(h.valueOf(el, "color", "base", undefined, loggedIn)).toBe("red");
    h.force({ condition: loggedIn }, true);
    expect(shown).toEqual([{ property: "color", value: "red", condition: loggedIn, forced: true }]);
  });
});

describe("force state for a pill's states", () => {
  const open = { words: "it has data-open", selector: "&[data-open]" };
  it("the element's changes under the forced states hold (others stay); only on the elements forced; a pill with nothing to force does nothing", () => {
    const other = document.createElement("div");
    let shown: Array<{ el: Element; property: string; forced?: boolean; forcedStates?: string[] }> = [];
    const h = new EditHistory({
      render: (rules) => {
        shown = rules.map((r) => ({ el: r.element, property: r.property, ...(r.forced ? { forced: true } : {}), ...(r.forcedStates ? { forcedStates: r.forcedStates } : {}) }));
      },
    });
    h.apply(el, "color", "red", undefined, { states: ["hover"] });
    h.apply(el, "padding", "4px", undefined, { states: ["hover", "focus"] });
    h.apply(el, "margin", "2px", undefined, { states: ["focus"] });
    h.apply(other, "color", "blue", undefined, { states: ["hover"] });
    h.force({ states: ["hover"] }, true, [el]);
    expect(h.forced({ states: ["hover"] })).toBe(true);
    expect(shown).toEqual([
      { el, property: "color", forcedStates: ["hover"] },
      { el, property: "padding", forcedStates: ["hover"] },
      { el, property: "margin" },
      { el: other, property: "color" },
    ]);
    h.force({ states: ["hover"] }, false);
    expect(shown.every((r) => !r.forcedStates)).toBe(true);
    // before, after, the scheme: nothing to force.
    h.force({ states: ["before", "dark"] }, true, [el]);
    expect(h.forced({ states: ["before", "dark"] })).toBe(false);
    // One checkbox for the pill: hover and a condition hold together, a change under either alone too.
    h.apply(el, "opacity", "0.5", undefined, { condition: open });
    h.force({ states: ["hover", "before"], condition: open }, true, [el]);
    expect(h.forced({ states: ["hover"], condition: open })).toBe(true);
    expect(h.conditionForced(open)).toBe(true);
    expect(shown.find((r) => r.property === "opacity")).toEqual({ el, property: "opacity", forced: true });
    expect(shown.find((r) => r.property === "color" && r.el === el)).toEqual({ el, property: "color", forcedStates: ["hover"] });
  });
});

describe("a condition the agent named", () => {
  it("its job's changes under those words get the label and CSS; the preview then shows it as CSS", () => {
    document.body.append(el);
    el.className = "title";
    let shown: Array<{ condition?: unknown }> = [];
    const h = new EditHistory({ render: (rules) => (shown = rules.map((r) => ({ condition: r.condition }))) });
    h.apply(el, "color", "red", undefined, { condition: { words: "the card is hovered" } });
    // Words only, not sent: nothing to show it by.
    expect(shown).toEqual([]);
    h.send("job-1");
    h.nameCondition("job-1", el, "The card is hovered", { label: "group-hover", selector: ".card:hover &" });
    const named = { words: "the card is hovered", label: "group-hover", selector: ".card:hover &" };
    expect(h.changes()[0]?.condition).toEqual(named);
    expect(shown).toEqual([{ condition: named }]);
    // A pill still on the words becomes the named one.
    expect(h.namedAs({ words: "the card is hovered" })).toEqual(named);
    el.remove();
  });

  it("the unsent changes under those words are named too: an earlier value the job replaced goes when it settles", () => {
    const h = new EditHistory({ render: () => {} });
    const words = { words: "if the card is hovered" };
    // -27px, then 0: only 0 is sent.
    h.apply(el, "--pilot-translate-y", "-27px", undefined, { condition: words });
    h.apply(el, "--pilot-translate-y", "0px", undefined, { condition: words });
    h.send("job-1");
    // Set while the agent works: the next job's.
    h.apply(el, "opacity", "50%", undefined, { condition: words });
    h.nameCondition("job-1", el, words.words, { label: "card-hover", selector: ".card:hover &" });
    h.settle("job-1");
    // The -27px doesn't come back; the opacity stays, under the named condition.
    expect(h.changes().map((c) => [c.property, c.value, c.condition?.selector])).toEqual([["opacity", "50%", ".card:hover &"]]);
  });
});
