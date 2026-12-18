// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

// The longhands a shorthand sets, as the browser lists them (css/longhands.ts reads them from a scratch declaration).
vi.mock("../css/longhands.ts", () => {
  const sides = (p: string) => ["top", "right", "bottom", "left"].map((s) => `${p}-${s}`);
  const table: Record<string, string[]> = {
    padding: sides("padding"),
    "padding-block": ["padding-top", "padding-bottom"],
    margin: sides("margin"),
    overflow: ["overflow-x", "overflow-y"],
    "background-position": ["background-position-x", "background-position-y"],
    background: ["background-image", "background-position-x", "background-position-y", "background-color"],
  };
  return { longhandsOf: (p: string) => table[p] ?? [p] };
});

const { declarationsIn, hasLost, ownerOf, runsOf } = await import("./written.ts");

// Chrome can't write back a var() shorthand a longhand follows: its other longhands come out empty (2026-12-18).
describe("what CSSOM lost", () => {
  it("is a longhand read as nothing", () => {
    expect(hasLost("padding-right: ; padding-bottom: ; padding-left: ; padding-top: var(--space-8);")).toBe(true);
    expect(hasLost(".card-body { position: relative; padding-right: ; padding-top: 1px; }")).toBe(true);
    expect(hasLost("padding: var(--a); color: red;")).toBe(false);
  });

  it("isn't a custom property with an empty value", () => {
    expect(hasLost("--tw-ring: ; color: red;")).toBe(false);
  });
});

describe("a stylesheet's blocks of declarations", () => {
  it("are each block's, with what each sits in", () => {
    const css = ":root { --space-6: 24px; } .card-body { padding: var(--space-6); padding-top: var(--space-8); } @media (min-width: 768px) { .card { margin: 0; } }";
    expect(runsOf(css)).toEqual([
      { prelude: ":root", text: "--space-6: 24px;" },
      { prelude: ".card-body", text: "padding: var(--space-6); padding-top: var(--space-8);" },
      { prelude: ".card", text: "margin: 0;" },
    ]);
  });

  it("leave comments out and keep strings, url()s and brackets whole", () => {
    const css = `.a { /* a } comment; */ content: "x; } y"; background: url(data:image/png;base64,AAA{}); grid-template-areas: "a b"; }`;
    expect(runsOf(css)).toEqual([{ prelude: ".a", text: 'content: "x; } y"; background: url(data:image/png;base64,AAA{}); grid-template-areas: "a b";' }]);
  });

  it("are split around a nested rule, and given whole too (how browsers without CSSNestedDeclarations read them)", () => {
    const runs = runsOf(".a { padding: var(--a); padding-top: 1px; &:hover { color: red } padding-left: 2px }");
    expect(runs).toEqual([
      { prelude: ".a", text: "padding: var(--a); padding-top: 1px;" },
      { prelude: "&:hover", text: "color: red;" },
      { prelude: ".a", text: "padding-left: 2px;" },
      { prelude: ".a", text: "padding: var(--a); padding-top: 1px; padding-left: 2px;" },
    ]);
  });

  it("aren't at-rule statements", () => {
    expect(runsOf('@import url("a.css"); @layer base, components; .a { color: red }')).toEqual([{ prelude: ".a", text: "color: red;" }]);
  });
});

describe("a block's declarations", () => {
  it("come with their importance", () => {
    expect(declarationsIn("padding: var(--a) !important; padding-top: 1px; --x: a;b")).toEqual([
      { name: "padding", value: "var(--a)", important: true },
      { name: "padding-top", value: "1px", important: false },
      { name: "--x", value: "a", important: false },
    ]);
  });
});

describe("the declaration a value comes from", () => {
  const owner = (text: string, property: string) => ownerOf(declarationsIn(text), property);

  it("is the last that sets it", () => {
    expect(owner("padding: var(--a); padding-top: 1px", "padding-left")).toMatchObject({ name: "padding", value: "var(--a)" });
    expect(owner("padding: var(--a); padding-top: 1px", "padding-top")).toMatchObject({ name: "padding-top", value: "1px" });
    expect(owner("padding-block: var(--b); padding: var(--a); padding-top: 1px", "padding-bottom")).toMatchObject({ name: "padding", value: "var(--a)" });
  });

  it("is an important one over the others", () => {
    expect(owner("margin: var(--a) !important; margin-top: 2px", "margin-top")).toMatchObject({ name: "margin", important: true });
  });

  it("is none when the last only sets part of it", () => {
    expect(owner("background: var(--c); background-position-x: 0", "background-position")).toBeNull();
  });

  it("is none when nothing sets it", () => {
    expect(owner("padding: var(--a)", "margin-top")).toBeNull();
  });
});
