// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyMotionBlur, isMotionBlur, withoutMotionBlur } from "./motionBlur.ts";
import { stylesheetPreview } from "./preview.ts";

describe("motion blur on the page", () => {
  it("a value that blurs: not nothing, nor 0 in any unit", () => {
    expect(["24px", "0.5rem", ".5px", "var(--streak)", "calc(1px + 1em)"].filter((v) => !isMotionBlur(v))).toEqual([]);
    expect([undefined, "", " ", "0", "0px", "0.0rem", "-0px"].filter(isMotionBlur)).toEqual([]);
  });

  it("an element's own filters, without the script's", () => {
    expect(withoutMotionBlur('saturate(1.4) url("#motion-blur-12")')).toBe("saturate(1.4)");
    expect(withoutMotionBlur("url(#motion-blur-3)")).toBe("none");
    expect(withoutMotionBlur('url("#noise") blur(4px)')).toBe('url("#noise") blur(4px)');
  });

  it("goes into a copy of the page that has none: its filters, and each element's as the page shows them", () => {
    document.body.innerHTML = `<svg data-motion-blur-own=""><filter id="motion-blur-7"></filter></svg><p data-motion-blur="1" style='filter: saturate(1.4) url("#motion-blur-7")'>Text</p>`;
    const copy = document.implementation.createHTMLDocument("Copy");
    copy.body.innerHTML = `<p data-motion-blur="1">Text</p>`;
    copyMotionBlur(copy);
    expect(copy.querySelector("svg[data-motion-blur-own] filter")?.id).toBe("motion-blur-7");
    const rule = copy.querySelector("style[data-motion-blur-own]")?.textContent;
    expect(rule).toMatch(/^\[data-motion-blur="/);
    expect(rule).toMatch(/saturate\(1\.4\) url\("?#motion-blur-7"?\) !important/);
    document.body.innerHTML = "";
  });
});

describe("the script told of what it can't see (rules put in the page's own sheets)", () => {
  afterEach(() => {
    stylesheetPreview.render([]);
    delete window.motionBlur;
    document.body.innerHTML = "";
  });

  it("when a rule it draws from is new, changed or gone, not on every render", () => {
    const refresh = vi.fn();
    window.motionBlur = { refresh } as unknown as typeof window.motionBlur;
    document.body.innerHTML = "<div></div>";
    const element = document.body.firstElementChild as Element;
    const blur = { element, property: "--motion-blur", value: "24px" };
    const times = (rules: Parameters<typeof stylesheetPreview.render>[0]) => {
      refresh.mockClear();
      stylesheetPreview.render(rules);
      return refresh.mock.calls.length;
    };
    expect(times([blur])).toBe(1);
    expect(times([blur])).toBe(0);
    expect(times([{ ...blur, value: "30px" }])).toBe(1);
    expect(times([{ ...blur, value: "30px" }, { element, property: "color", value: "red" }])).toBe(0);
    expect(times([{ ...blur, value: "30px" }, { element, property: "filter", value: "saturate(2)" }])).toBe(1);
    expect(times([])).toBe(1);
  });
});
