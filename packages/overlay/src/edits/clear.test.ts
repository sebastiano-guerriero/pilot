// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearProperty } from "./clear.ts";
import { EditHistory } from "./history.ts";

let style: HTMLStyleElement;
let element: HTMLElement;
let history: EditHistory;

beforeEach(() => {
  style = document.createElement("style");
  document.head.append(style);
  element = document.createElement("div");
  element.className = "card";
  document.body.append(element);
  history = new EditHistory();
});
afterEach(() => {
  style.remove();
  element.remove();
});

// Matched rules are cached until the end of the task (see declared.ts).
const nextTask = () => Promise.resolve();

describe("clearProperty", () => {
  it("only Pilot set it: Pilot's value is dropped, nothing to remove", () => {
    history.apply(element, "gap", "10px");
    clearProperty(history, element, "gap");
    expect(history.valueOf(element, "gap")).toBeNull();
    expect(history.removalOf(element, "gap")).toBeNull();
  });

  it("only a reset sets it (`*`, Tailwind's preflight): Pilot's value is dropped, the reset left alone", async () => {
    style.textContent = "*, ::before, ::after { border: 0 solid; }";
    await nextTask();
    history.apply(element, "border-width", "1px");
    clearProperty(history, element, "border-width");
    expect(history.valueOf(element, "border-width")).toBeNull();
    expect(history.removalOf(element, "border-width")).toBeNull();
  });

  it("a stylesheet sets it: a removal, previewed with revert when no other rule declares it", () => {
    style.textContent = ".card { gap: 16px; }";
    clearProperty(history, element, "gap");
    expect(history.valueOf(element, "gap")).toBe("revert");
    expect(history.removalOf(element, "gap")).toEqual({
      from: "16px",
      source: { kind: "rule", selector: ".card", elements: 1 },
    });
  });

  it("rules declaring the very same value (Tailwind composing box-shadow from several classes) go with it, all named", async () => {
    await nextTask();
    element.className = "card shadow-card ring-1";
    style.textContent = `
      .ring-1 { --tw-ring-shadow: 0 0 0 1px #e2e8f0; box-shadow: var(--tw-ring-shadow), var(--tw-shadow); }
      .shadow-card { --tw-shadow: 0 4px 16px #0000000f; box-shadow: var(--tw-ring-shadow), var(--tw-shadow); }
      div { box-shadow: 0 1px 2px red; }`;
    clearProperty(history, element, "box-shadow");
    // Not the ring's same composite again: the next different value.
    expect(history.valueOf(element, "box-shadow")).toBe("0 1px 2px red");
    expect(history.removalOf(element, "box-shadow")).toEqual({
      from: "var(--tw-ring-shadow), var(--tw-shadow)",
      source: { kind: "rule", selector: ".shadow-card", elements: 1, also: [".ring-1"] },
    });
  });

  it("previews the next rule in the cascade when there is one", async () => {
    style.textContent = "div { gap: 8px; } .card { gap: 16px; }";
    await nextTask();
    clearProperty(history, element, "gap");
    expect(history.valueOf(element, "gap")).toBe("8px");
    expect(history.removalOf(element, "gap")?.from).toBe("16px");
  });

  it("the app's own style attribute: the stylesheet's value shows, the attribute is left alone", async () => {
    style.textContent = ".card { gap: 4px; }";
    element.style.gap = "16px";
    await nextTask();
    clearProperty(history, element, "gap");
    expect(history.valueOf(element, "gap")).toBe("4px");
    expect(element.style.gap).toBe("16px");
    expect(history.removalOf(element, "gap")).toEqual({ from: "16px", source: { kind: "inline" } });
  });

  it("after Pilot changed it, the removed value is still the page's own", async () => {
    style.textContent = ".card { gap: 16px; }";
    await nextTask();
    history.apply(element, "gap", "20px");
    clearProperty(history, element, "gap");
    expect(history.removalOf(element, "gap")?.from).toBe("16px");
  });

  it("is undoable, and a new value replaces the removal", async () => {
    style.textContent = ".card { gap: 16px; }";
    await nextTask();
    clearProperty(history, element, "gap");
    history.undo();
    expect(history.valueOf(element, "gap")).toBeNull();
    expect(history.removalOf(element, "gap")).toBeNull();
    history.redo();
    expect(history.removalOf(element, "gap")).not.toBeNull();
    history.apply(element, "gap", "revert"); // even the same text as the preview
    expect(history.removalOf(element, "gap")).toBeNull();
  });

  // happy-dom expands padding (not gap, unlike browsers): a shorthand case.
  it("a shorthand: removed, previewed on its longhands too", async () => {
    style.textContent = ".card { padding: 16px; }";
    await nextTask();
    history.apply(element, "padding", "20px");
    clearProperty(history, element, "padding");
    expect(history.removalOf(element, "padding")?.from).toBe("16px");
    expect(history.valueOf(element, "padding-top")).toBe("revert");
  });

  it("Pilot never writes the app's own style attribute: its value stays the page's", () => {
    element.style.padding = "4px";
    history.apply(element, "padding", "20px");
    expect(element.style.padding).toBe("4px");
    clearProperty(history, element, "padding");
    expect(history.removalOf(element, "padding")).toEqual({ from: "4px", source: { kind: "inline" } });
  });

  it("a removal for some widths removes the project's rule for exactly that breakpoint, and records its media query", () => {
    style.textContent = ".card { gap: 8px; } @media (min-width: 1200px) { .card { gap: 16px; } }";
    clearProperty(history, element, "gap", undefined, { min: 1200 });
    expect(history.removalOf(element, "gap", 1440)?.source).toEqual({
      kind: "rule",
      selector: ".card",
      elements: 1,
      media: "(min-width: 1200px)",
    });
    expect(history.changes()[0]?.widths).toEqual({ min: 1200 });
    // Only there.
    expect(history.removalOf(element, "gap", 800)).toBeNull();
    expect(history.valueOf(element, "gap", 800)).toBeNull();
  });

  it("Pilot's value for exactly a range, whatever the window's width (what the chip's fields show)", () => {
    history.apply(element, "gap", "10px", undefined, { widths: { min: 768 } });
    history.apply(element, "gap", "20px", undefined, { widths: { min: 1200 } });
    expect(history.valueOf(element, "gap", { min: 768 })).toBe("10px");
    expect(history.valueOf(element, "gap", { min: 1200 })).toBe("20px");
    expect(history.valueOf(element, "gap", { min: 900 })).toBeNull();
    expect(history.valueOf(element, "gap", "base")).toBeNull();
  });

  it("nothing set for that breakpoint (only the base, or another breakpoint): nothing of the page's to remove there", () => {
    style.textContent = ".card { gap: 16px; } @media (min-width: 1px) { .card { gap: 20px; } }";
    clearProperty(history, element, "gap", undefined, { min: 1200 });
    expect(history.removalOf(element, "gap", { min: 1200 })).toBeNull();
    expect(history.changes()).toEqual([]);
  });

  it("a shorthand and its sides cleared from one rule: one removal, in either order (it counted once a side; the border editor clears each side's too)", async () => {
    const values: Record<string, string> = { "border-width": "2px", "border-style": "solid", "border-color": "red" };
    for (const shorthand of ["padding", "margin", "inset", "gap", "border-radius", "border-width", "border-style", "border-color"]) {
      style.textContent = `.card { ${shorthand}: ${values[shorthand] ?? "24px"}; }`;
      await nextTask();
      for (const order of ["shorthand first", "sides first"]) {
        history = new EditHistory();
        const sides: string[] = [];
        const probe = document.createElement("div").style;
        probe.setProperty(shorthand, "initial");
        for (let i = 0; i < probe.length; i++) sides.push(probe.item(i));
        const all = order === "shorthand first" ? [shorthand, ...sides] : [...sides, shorthand];
        const gesture = {};
        for (const p of all) clearProperty(history, element, p, gesture);
        expect(history.changes().map((c) => c.property), `${shorthand}, ${order}`).toEqual([shorthand]);
      }
    }
  });

  it("a side declared apart from its shorthand (another rule) is a removal of its own", async () => {
    style.textContent = ".card { padding: 24px; } .card.tall { padding-top: 48px; }";
    element.classList.add("tall");
    await nextTask();
    const gesture = {};
    for (const p of ["padding", "padding-top", "padding-right", "padding-bottom", "padding-left"]) clearProperty(history, element, p, gesture);
    expect(history.changes().map((c) => c.property)).toEqual(["padding", "padding-top"]);
  });
});
