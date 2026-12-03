// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { craftProblems, lineBoxes } from "./craft.ts";

// The test DOM has no layout: every element counts as shown, one box each.
beforeEach(() => {
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() => [{ top: 0, bottom: 10, left: 0, right: 10 }] as unknown as DOMRectList);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const card = (html: string) => {
  document.body.innerHTML = `<div class="card">${html}</div>`;
  return document.querySelector(".card") as Element;
};
const kinds = (root: Element) => craftProblems(root).map((p) => p.key.split(":")[1]);

describe("craftProblems", () => {
  it("a heading no larger or bolder than the text around it", () => {
    const root = card(
      `<h3 style="font-size: 16px; font-weight: 400">Plans</h3><p style="font-size: 16px; font-weight: 400">Pick the plan that fits your team, and change it whenever you need to.</p>`,
    );
    expect(kinds(root)).toContain("heading");
    const fine = card(`<h3 style="font-size: 24px; font-weight: 600">Plans</h3><p style="font-size: 16px">Pick the plan that fits your team, and change it whenever you need to.</p>`);
    expect(kinds(fine)).not.toContain("heading");
  });

  it("more font sizes than a component needs", () => {
    const sizes = [12, 13, 14, 15, 16, 18, 20];
    const root = card(sizes.map((s) => `<span style="font-size: ${s}px">Text</span>`).join(""));
    const problem = craftProblems(root).find((p) => p.key.startsWith("craft:sizes"));
    expect(problem?.text).toContain("7 font sizes inside it (12px, 13px, 14px, 15px, 16px, 18px, 20px)");
    expect(kinds(card(sizes.slice(0, 4).map((s) => `<span style="font-size: ${s}px">Text</span>`).join("")))).not.toContain("sizes");
  });

  it("keys leave out numbers, so the same problem measured a little differently is the same", () => {
    const a = craftProblems(card(`<h3 style="font-size: 15px">Plans</h3><p style="font-size: 16px">Pick the plan that fits your team, and change it whenever.</p>`));
    const b = craftProblems(card(`<h3 style="font-size: 14px">Plans</h3><p style="font-size: 16px">Pick the plan that fits your team, and change it whenever.</p>`));
    expect(a.map((p) => p.key)).toEqual(b.map((p) => p.key));
  });
});

describe("lineBoxes", () => {
  it("one box per line, a line's inline pieces merged", () => {
    expect(
      lineBoxes([
        { top: 0, bottom: 20, left: 0, right: 100 },
        { top: 2, bottom: 18, left: 100, right: 160 },
        { top: 24, bottom: 44, left: 0, right: 80 },
        { top: 24, bottom: 44, left: 80, right: 80 },
      ]),
    ).toEqual([
      { top: 0, bottom: 20, left: 0, right: 160 },
      { top: 24, bottom: 44, left: 0, right: 80 },
    ]);
  });
});
