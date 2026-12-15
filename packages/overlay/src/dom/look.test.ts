// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { endTransitions, forceState } from "./look.ts";

/** The rules' selectors, the media query's too, in order. */
function selectors(doc: Document): string[] {
  const out: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of rules) {
      const r = rule as CSSRule & { selectorText?: string; cssRules?: CSSRuleList };
      if (r.selectorText) out.push(r.selectorText);
      if (r.cssRules) visit(r.cssRules);
    }
  };
  for (const sheet of doc.styleSheets) visit(sheet.cssRules);
  return out;
}

function page(css: string): { doc: Document; button: Element } {
  const doc = document.implementation.createHTMLDocument("copy");
  const style = doc.createElement("style");
  style.textContent = css;
  doc.head.append(style);
  doc.body.innerHTML = `<section class="card"><a class="cta">Buy</a></section>`;
  return { doc, button: doc.querySelector(".cta") as Element };
}

describe("a look's state, forced in the copy of the page", () => {
  it("hover: each rule for it gets a twin right after it, for the element and the ones around it (group hover too)", () => {
    const { doc, button } = page(".cta:hover { color: red } .card:hover .cta { color: blue } @media (hover: hover) { .x:hover { color: green } } .cta { color: black }");
    forceState(doc, button, "hover");
    expect(selectors(doc)).toEqual([
      ".cta:hover",
      '.cta[data-pilot-look~="hover"]',
      ".card:hover .cta",
      '.card[data-pilot-look~="hover"] .cta',
      ".x:hover",
      '.x[data-pilot-look~="hover"]',
      ".cta",
    ]);
    expect(button.getAttribute("data-pilot-look")).toBe("hover");
    expect(doc.querySelector(".card")?.getAttribute("data-pilot-look")).toBe("hover");
  });

  it("focus: the focus and focus-visible rules on the element, focus-within on the ones around it", () => {
    const { doc, button } = page(".cta:focus-visible { outline: 2px solid } .card:focus-within { border-color: blue } .cta:hover { color: red }");
    forceState(doc, button, "focus");
    expect(selectors(doc)).toEqual([
      ".cta:focus-visible",
      '.cta[data-pilot-look~="focus"]',
      ".card:focus-within",
      '.card[data-pilot-look~="focus-within"]',
      ".cta:hover",
    ]);
    expect(button.getAttribute("data-pilot-look")).toBe("focus");
    expect(doc.querySelector(".card")?.getAttribute("data-pilot-look")).toBe("focus-within");
  });
});

describe("a look's picture", () => {
  it("is taken with the copy's transitions at their end, its animations playing on", () => {
    const transition = { transitionProperty: "opacity", finish: vi.fn() };
    const animation = { animationName: "spin", finish: vi.fn() };
    endTransitions({ getAnimations: () => [transition, animation] } as unknown as Document);
    expect(transition.finish).toHaveBeenCalledOnce();
    expect(animation.finish).not.toHaveBeenCalled();
  });
});
