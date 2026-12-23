// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { stylesheetPreview } from "./preview.ts";
import { copyProgressiveBlur } from "./progressiveBlur.ts";

describe("copyProgressiveBlur: the live page's blurs, put into a copy of the page that has none", () => {
  it("each element's layers as on the page (first in it, right before an image), and the script's sheet first", () => {
    const live = document.implementation.createHTMLDocument("Page");
    const layers = `<progressive-blur data-progressive-blur-own=""><progressive-blur-layer data-progressive-blur-own=""></progressive-blur-layer></progressive-blur>`;
    live.body.innerHTML = `<header data-progressive-blur="1">${layers}<h1>Title</h1></header>${layers}<img data-progressive-blur="2"><p>Text</p>`;
    const sheet = live.createElement("style");
    sheet.setAttribute("data-progressive-blur-own", "");
    live.head.prepend(sheet);
    const copy = document.implementation.createHTMLDocument("Copy");
    copy.head.innerHTML = "<title>Copy</title>";
    copy.body.innerHTML = `<header data-progressive-blur="1"><h1>Title</h1></header><img data-progressive-blur="2"><p>Text</p>`;
    copyProgressiveBlur(copy, live);
    expect([...copy.querySelector("header")!.children].map((c) => c.localName)).toEqual(["progressive-blur", "h1"]);
    expect([...copy.body.children].map((c) => c.localName)).toEqual(["header", "progressive-blur", "img", "p"]);
    expect(copy.head.firstElementChild?.localName).toBe("style");
  });

  it("a masked element's layers right before it, and not taken for its neighbor's", () => {
    const own = (attrs = "") => `<progressive-blur ${attrs} data-progressive-blur-own=""></progressive-blur>`;
    const live = document.implementation.createHTMLDocument("Page");
    live.body.innerHTML = `<header data-progressive-blur="1"><h1>Title</h1></header>${own("under")}<nav data-progressive-blur="2">${own()}<a>Link</a></nav>${own("under")}<img data-progressive-blur="3">${own("under")}<p data-progressive-blur="4">Text</p>`;
    const copy = document.implementation.createHTMLDocument("Copy");
    copy.body.innerHTML = `<header data-progressive-blur="1"><h1>Title</h1></header><nav data-progressive-blur="2"><a>Link</a></nav><img data-progressive-blur="3"><p data-progressive-blur="4">Text</p>`;
    copyProgressiveBlur(copy, live);
    expect(copy.body.innerHTML).toBe(live.body.innerHTML);
  });
});

describe("the script told of what it can't see (rules put in the page's own sheets)", () => {
  afterEach(() => {
    stylesheetPreview.render([]);
    delete window.progressiveBlur;
    document.body.innerHTML = "";
  });

  it("when a rule that says where the layers go is new, changed or gone, not on every render", () => {
    const refresh = vi.fn();
    window.progressiveBlur = { refresh } as unknown as typeof window.progressiveBlur;
    document.body.innerHTML = "<div></div>";
    const element = document.body.firstElementChild as Element;
    const none = { element, property: "--progressive-blur", value: "none", states: ["hover" as const] };
    const times = (rules: Parameters<typeof stylesheetPreview.render>[0]) => {
      refresh.mockClear();
      stylesheetPreview.render(rules);
      return refresh.mock.calls.length;
    };
    expect(times([none])).toBe(1);
    expect(times([none])).toBe(0);
    // a drag of something else, or of the blur's amount (the layers read it in their CSS)
    expect(times([none, { element, property: "--progressive-blur-to-blur", value: "4px" }])).toBe(0);
    expect(times([none, { element, property: "backdrop-filter", value: "blur(4px)" }])).toBe(1);
    expect(times([])).toBe(1);
  });
});
