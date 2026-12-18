// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderAnchored } from "./anchored.ts";
import { specificity } from "./declared.ts";
import { forcedCopyFor, forcedSelector, renderForced } from "./forced.ts";

let style: HTMLStyleElement;
let title: HTMLElement;

beforeEach(() => {
  style = document.createElement("style");
  document.head.append(style);
  document.body.innerHTML = `<div class="card"><span id="t" class="title" data-pilot-edit="3"></span></div>`;
  title = document.getElementById("t") as HTMLElement;
});
afterEach(() => {
  renderAnchored([], false);
  renderForced([], false);
  style.remove();
  document.body.innerHTML = "";
});

const top = () => Array.from(style.sheet?.cssRules ?? []).map((r) => r.cssText);

describe("forcedSelector: the element, at the project's rule's specificity", () => {
  it("pads to the original's weight, the element's own states last", () => {
    const plain = forcedSelector(".card:hover .title", 3, []);
    expect(plain).toBe(':where([data-pilot-edit="3"]):not(.pilot-never):not(.pilot-never):not(.pilot-never)');
    expect(specificity(plain)).toEqual(specificity(".card:hover .title"));
    const withState = forcedSelector(".card:hover .title:focus", 3, ["focus"]);
    expect(withState.endsWith(":focus")).toBe(true);
    expect(specificity(withState)).toEqual(specificity(".card:hover .title:focus"));
    expect(specificity(forcedSelector("#app .card:hover span", 3, []))).toEqual(specificity("#app .card:hover span"));
  });
});

describe("renderForced: the project's rules for the condition, made to hold for the element", () => {
  it("a copy right after each rule, its widths kept; changes under it go beside the copy", () => {
    style.textContent = [".title { color: black; }", ".card:hover .title { color: red; }", "@media (min-width: 1px) { .card:hover .title { padding-top: 4px; } }"].join("\n");
    expect(renderForced([{ element: title, id: 3, condition: { selector: ".card:hover &" } , states: [] }], false)).toBe(true);
    const rules = top();
    expect(rules[1]).toContain(".card:hover .title");
    expect(rules[2]).toContain('[data-pilot-edit="3"]');
    expect(rules[2]).toContain("color: red");
    expect(rules[4]).toMatch(/^@media \(min-width: 1px\)/);
    expect(rules[4]).toContain("padding-top: 4px");
    // Asked again, the same: nothing changes.
    expect(renderForced([{ element: title, id: 3, condition: { selector: ".card:hover &" } , states: [] }], false)).toBe(false);
    // A change under it, forced: beside the copy that holds, not the project's rule.
    const original = (style.sheet?.cssRules[1] as CSSStyleRule).style;
    expect(forcedCopyFor(original, title)).toBe((style.sheet?.cssRules[2] as CSSStyleRule).style);
    expect(renderAnchored([{ element: title, property: "color", text: "color: blue;", id: 3, condition: { selector: ".card:hover &" }, forced: true }], false)).toEqual([]);
    const after = top();
    expect(after[1]).not.toContain("blue");
    expect(after.slice(2, 4).join(" ")).toContain("color: blue");
    // Off: the copies go.
    renderAnchored([], false);
    expect(renderForced([], false)).toBe(true);
    expect(top().join(" ")).not.toContain("data-pilot-edit");
  });

  it("a rule with nothing left for the element (each declaration cleared there) is still copied, empty, for changes under it to sit beside", () => {
    // What the element clears is left out of the copy (dom/excluded.ts); every one cleared, it's as an empty rule.
    // Without the copy, Pilot's changes under the condition went beside the rule's :hover, and forcing showed nothing.
    style.textContent = [".title { color: black; }", ".card:hover .title { }"].join("\n");
    expect(renderForced([{ element: title, id: 3, condition: { selector: ".card:hover &" } , states: [] }], false)).toBe(true);
    const rules = top();
    expect(rules[2]).toMatch(/^:where\(\[data-pilot-edit="3"\]\)/);
    expect(forcedCopyFor((style.sheet?.cssRules[1] as CSSStyleRule).style, title)).toBe((style.sheet?.cssRules[2] as CSSStyleRule).style);
  });

  it("the condition's own media query is left out (it holds); not another condition's rules", () => {
    style.textContent = ["@media print { .title { color: gray; } }", ".card:focus-within .title { color: green; }"].join("\n");
    renderForced([{ element: title, id: 3, condition: { media: "print" } , states: [] }], false);
    const copy = top().find((t) => t.includes("data-pilot-edit"));
    expect(copy).toBeDefined();
    expect(copy).not.toContain("@media");
    expect(copy).toContain("color: gray");
    expect(top().join(" ")).not.toMatch(/data-pilot-edit[^}]*green/);
  });
});

describe("renderForced: a forced state, the element's own rules for it made to hold", () => {
  it("each of its rules for the state copied without it (other states kept), at any width; changes under it beside the copy", () => {
    style.textContent = [
      ".title { color: black; }",
      ".title:hover { color: red; }",
      ".title:hover:focus { color: purple; }",
      "@media (min-width: 9999px) { .title:hover { color: orange; } }",
      ".title:focus { color: green; }",
    ].join("\n");
    expect(renderForced([{ element: title, id: 3, states: ["hover"] }], false)).toBe(true);
    const copies = top().filter((t) => t.includes("data-pilot-edit"));
    // hover, hover+focus (focus kept), and hover at a width this window doesn't have (the copy keeps it); not focus alone.
    expect(copies).toHaveLength(3);
    expect(copies[0]).toContain("color: red");
    expect(copies[0]).not.toContain(":hover");
    expect(copies[1]).toMatch(/:focus \{/);
    expect(copies[1]).toContain("color: purple");
    expect(copies[2]).toMatch(/^@media \(min-width: 9999px\)/);
    expect(top().join(" ")).not.toMatch(/data-pilot-edit[^}]*green/);
    // Pilot's change under hover, hover forced: beside the copy, not the project's :hover rule.
    expect(renderAnchored([{ element: title, property: "color", text: "color: blue;", id: 3, states: ["hover"], forcedStates: ["hover"] }], false)).toEqual([]);
    // Right after the copy, at its weight (where nesting isn't read, as here: else nested in the copy).
    const after = top();
    expect(after[1]).not.toContain("blue");
    expect(after[3]).toContain("color: blue");
    expect(specificity(after[3]?.split(" {")[0] ?? "")).toEqual(specificity(after[2]?.split(" {")[0] ?? ""));
  });

  it("with nothing of the project's for the state, Pilot's own rule without it, at its weight", () => {
    style.textContent = ".title { color: black; }";
    renderForced([{ element: title, id: 3, states: ["hover"] }], false);
    expect(renderAnchored([{ element: title, property: "color", text: "color: blue;", id: 3, states: ["hover"], forcedStates: ["hover"] }], false)).toEqual([]);
    const own = top().find((t) => t.includes("blue")) ?? "";
    expect(own).not.toContain(":hover");
    expect(own).toContain(":not(.pilot-never)");
  });
});

describe("a skipped rule keeps its weight for every other element", () => {
  it("the skip clause is in :where(): read back as the project wrote it, and weighing nothing", async () => {
    const { withoutSkips } = await import("./excluded.ts");
    const skipped = '.title:where(:not([data-pilot-skip~="r1"]))';
    expect(specificity(skipped)).toEqual(specificity(".title"));
    expect(withoutSkips(skipped)).toBe(".title");
    // The form before, still read back.
    expect(withoutSkips('.title:not([data-pilot-skip~="r1"])')).toBe(".title");
  });
});
