// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderAnchored } from "./anchored.ts";
import { baseValue, declaredValue, rangeValue } from "./declared.ts";

let style: HTMLStyleElement;
let element: HTMLElement;

beforeEach(() => {
  style = document.createElement("style");
  // A base value, a breakpoint (always on in the test), a state, and Pilot's own rule from before.
  style.textContent = [
    ".box { padding: 40px; }",
    "@media (min-width: 1px) { .box { padding: 56px; } }",
    ".box:hover { padding: 8px; }",
    '.box:where([data-pilot-edit="99"]) { padding: 1px; }',
  ].join("\n");
  document.head.append(style);
  element = document.createElement("div");
  element.className = "box";
  element.setAttribute("data-pilot-edit", "99");
  document.body.append(element);
});
afterEach(() => {
  renderAnchored([], false);
  style.remove();
  element.remove();
});

/** Every rule's text, nested ones too. */
const texts = (list: CSSRuleList | undefined): string[] =>
  Array.from(list ?? []).flatMap((r) => [r.cssText, ...texts((r as CSSRule & { cssRules?: CSSRuleList }).cssRules)]);
const pilotRules = () => texts(style.sheet?.cssRules).filter((t) => t.includes('data-pilot-edit="7"'));

describe("baseValue", () => {
  it("the element's value without media queries or states (nor Pilot's own rules), whatever applies now", () => {
    expect(declaredValue(element, "padding-top")?.value).toBe("56px");
    expect(baseValue(element, "padding-top")?.value).toBe("40px");
    expect(baseValue(element, "padding-top")?.source).toEqual({ selector: ".box" });
  });
});

describe("renderAnchored", () => {
  const request = (text: string) => ({ element, property: "padding", text, id: 7 });

  it("puts a base edit right after the declaration it replaces, for this element only; updates it in place; takes it away", () => {
    expect(renderAnchored([request("padding: 20px;")], false)).toEqual([]);
    const shown = pilotRules();
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.join("\n")).toContain("padding: 20px");
    // Right after `.box`'s own declarations: before the breakpoint and the state, which still come after.
    const all = texts(style.sheet?.cssRules);
    const at = all.findIndex((t) => t.includes('data-pilot-edit="7"'));
    expect(at).toBeLessThan(all.findIndex((t) => t.startsWith("@media")));
    // A new value (a drag): the same rule, updated.
    const rule = Array.from(style.sheet?.cssRules ?? []).find((r) => r.cssText.includes('data-pilot-edit="7"'));
    renderAnchored([request("padding: 24px;")], false);
    expect(pilotRules().join("\n")).toContain("padding: 24px");
    expect(Array.from(style.sheet?.cssRules ?? []).includes(rule as CSSRule)).toBe(true);
    renderAnchored([], false);
    expect(pilotRules()).toEqual([]);
  });

  it("a variable, over an !important value or one in the style attribute: it shows", () => {
    style.textContent += "\n.box { padding: 4px !important; }";
    renderAnchored([request("padding: var(--space, 20px);")], false);
    expect(pilotRules().join("\n")).toContain("padding: var(--space, 20px) !important");
    element.style.setProperty("margin", "36px");
    renderAnchored([{ element, property: "margin", text: "margin: 20px;", id: 7 }], false);
    expect(pilotRules().join("\n")).toMatch(/margin: 20px !important/);
  });

  it("the project's value is !important (Tailwind's !pt-4): Pilot's is too, so the change shows", () => {
    style.textContent += "\n.box { margin: 4px !important; }";
    renderAnchored([{ element, property: "margin", text: "margin: 20px;", id: 7 }], false);
    expect(pilotRules().join("\n")).toContain("margin: 20px !important");
    // Not where nothing is: padding stays plain.
    renderAnchored([request("padding: 20px;")], false);
    expect(pilotRules().join("\n")).not.toContain("padding: 20px !important");
  });

  it("a property the element declares nowhere: a rule of its own right after the element's rule, normal (the breakpoint and the state after it still win)", () => {
    expect(renderAnchored([{ element, property: "color", text: "color: red;", id: 7 }], false)).toEqual([]);
    const top = Array.from(style.sheet?.cssRules ?? []).map((r) => r.cssText);
    expect(top[0]).toContain(".box { padding: 40px; }");
    expect(top[1]).toContain('data-pilot-edit="7"');
    expect(top[1]).toContain("color: red;");
    expect(top[1]).not.toContain("important");
    // An element with no rule of its own: nothing of the page's to go by (the caller's layer).
    const bare = document.createElement("p");
    document.body.append(bare);
    expect(renderAnchored([{ element: bare, property: "color", text: "color: red;", id: 8 }], false)).toHaveLength(1);
    bare.remove();
  });

  it("a stylesheet replaced (hot reload) loses the rule: the check puts it back beside the new one", () => {
    renderAnchored([request("padding: 20px;")], false);
    style.textContent = ".box { padding: 40px; }";
    expect(pilotRules()).toEqual([]);
    renderAnchored([request("padding: 20px;")], true);
    expect(pilotRules().join("\n")).toContain("padding: 20px");
  });

  it("another class (a component restyled): the check moves the rule beside the new base", () => {
    style.textContent = ".box { padding: 40px; }\n.box-b { padding: 30px; }";
    renderAnchored([request("padding: 20px;")], false);
    element.className = "box-b";
    renderAnchored([request("padding: 20px;")], true);
    // Beside `.box-b` now (nested in it, or right after it), and no longer beside `.box`.
    const top = Array.from(style.sheet?.cssRules ?? []) as CSSStyleRule[];
    const holds = (selector: string) => {
      const at = top.findIndex((r) => r.selectorText === selector);
      const own = top[at]?.cssText.includes('data-pilot-edit="7"');
      const next = top[at + 1]?.selectorText?.includes('data-pilot-edit="7"');
      return !!(own || next);
    };
    expect(holds(".box-b")).toBe(true);
    expect(holds(".box")).toBe(false);
    expect(baseValue(element, "padding-top")?.source).toEqual({ selector: ".box-b" });
  });
});

describe("changes for widths and states, among the project's rules", () => {
  beforeEach(() => {
    style.textContent = [
      ".box { padding: 40px; }",
      "@media (min-width: 768px) { .box { padding: 56px; } }",
      "@media (min-width: 1200px) { .box { padding: 72px; } }",
      ".box:hover { padding: 8px; }",
      ".box:focus { padding: 4px; }",
    ].join("\n");
  });
  const index = (pred: (t: string) => boolean) => Array.from(style.sheet?.cssRules ?? []).findIndex((r) => pred(r.cssText));
  const ours = (t: string) => t.includes('data-pilot-edit="7"');

  it("a width the project has a rule for: beside it, in its media query", () => {
    renderAnchored([{ element, property: "padding", text: "padding: 60px;", id: 7, widths: { min: 768 } }], false);
    const at = index(ours);
    expect(at).toBeGreaterThan(-1);
    // In (or right after) the 768px rule, before the 1200px one: that one still wins above it.
    expect(at).toBeLessThan(index((t) => t.includes("1200px")));
    expect(at).toBeGreaterThanOrEqual(index((t) => t.includes("768px")));
  });

  it("a new breakpoint: its own rule, between the project's smaller and larger ones", () => {
    renderAnchored([{ element, property: "padding", text: "padding: 60px;", id: 7, widths: { min: 900 } }], false);
    const at = index(ours);
    expect(Array.from(style.sheet?.cssRules ?? [])[at]?.cssText).toContain("min-width: 900px");
    expect(at).toBeGreaterThan(index((t) => t.includes("768px")));
    expect(at).toBeLessThan(index((t) => t.includes("1200px")));
  });

  it("a state the project has a rule for: beside it, before its other states", () => {
    renderAnchored([{ element, property: "padding", text: "padding: 10px;", id: 7, states: ["hover"] }], false);
    const at = index(ours);
    expect(at).toBeGreaterThanOrEqual(index((t) => t.startsWith(".box:hover")));
    expect(at).toBeLessThan(index((t) => t.startsWith(".box:focus")));
  });

  it("a state the project has no rule for: its own rule right after the base, for that state", () => {
    renderAnchored([{ element, property: "padding", text: "padding: 10px;", id: 7, states: ["active"] }], false);
    const rule = Array.from(style.sheet?.cssRules ?? []).find((r) => ours(r.cssText));
    expect(rule?.cssText).toContain(":active");
    expect(index(ours)).toBeLessThan(index((t) => t.startsWith(".box:hover")));
  });
});

describe("rangeValue (what a field shows with the width chip)", () => {
  it("the project's rule for exactly that breakpoint, whatever the window's width; none for a new one", () => {
    style.textContent = [
      ".box { padding: 40px; }",
      "@media (min-width: 768px) { .box { padding: 56px; } }",
      "@media (min-width: 1200px) { .box { padding: 72px; } }",
      "@media (max-width: 767px) { .box { padding: 24px; } }",
    ].join("\n");
    expect(rangeValue(element, "padding-top", { min: 768 })?.value).toBe("56px");
    expect(rangeValue(element, "padding-top", { min: 1200 })?.value).toBe("72px");
    expect(rangeValue(element, "padding-top", { max: 767 })?.value).toBe("24px");
    expect(rangeValue(element, "padding-top", { min: 900 })).toBeNull();
  });
});

describe("rules of Pilot's own, where the agent's would go (found by the differential test in a browser, 2026-11-29)", () => {
  it("a reset's declaration isn't placed by or written with: the element's own class, after its rule", () => {
    style.textContent = ["*, ::before, ::after { padding: 0; }", ".box { color: red; }", "@media (min-width: 1px) { .box { color: blue; } }"].join("\n");
    expect(renderAnchored([{ element, property: "padding-top", text: "padding-top: 13px;", id: 7, widths: { min: 1024 } }], false)).toEqual([]);
    const placed = pilotRules().join("\n");
    expect(placed).toContain(":is(.box)");
    expect(placed).not.toContain(":is(*)");
  });

  it("several placed before one rule and after it keep apart: one meant before stays before", () => {
    style.textContent = [".box { color: red; }", "@media (min-width: 1px) { .md-x { color: blue; } }"].join("\n");
    const other = document.createElement("div");
    other.className = "md-x";
    document.body.append(other);
    // The other element: only a breakpoint rule, so its rule of its own goes before it.
    renderAnchored([{ element, property: "padding-top", text: "padding-top: 1px;", id: 7 }, { element: other, property: "padding-top", text: "padding-top: 2px;", id: 8 }], false);
    const top = Array.from(style.sheet?.cssRules ?? []).map((r) => r.cssText);
    const mediaAt = top.findIndex((t) => t.startsWith("@media"));
    const otherAt = top.findIndex((t) => t.includes('data-pilot-edit="8"'));
    expect(otherAt).toBeGreaterThan(-1);
    expect(otherAt).toBeLessThan(mediaAt);
    other.remove();
  });
});
