// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { copyProgressiveBlur } from "./progressiveBlur.ts";

describe("copyProgressiveBlur: the live page's blurs, put into a copy of the page that has none", () => {
  it("each element's layers as on the page (first in it, right after an image), and the script's sheet first", () => {
    const live = document.implementation.createHTMLDocument("Page");
    const layers = `<progressive-blur data-progressive-blur-own=""><progressive-blur-layer data-progressive-blur-own=""></progressive-blur-layer></progressive-blur>`;
    live.body.innerHTML = `<header data-progressive-blur="1">${layers}<h1>Title</h1></header><img data-progressive-blur="2">${layers}<p>Text</p>`;
    const sheet = live.createElement("style");
    sheet.setAttribute("data-progressive-blur-own", "");
    live.head.prepend(sheet);
    const copy = document.implementation.createHTMLDocument("Copy");
    copy.head.innerHTML = "<title>Copy</title>";
    copy.body.innerHTML = `<header data-progressive-blur="1"><h1>Title</h1></header><img data-progressive-blur="2"><p>Text</p>`;
    copyProgressiveBlur(copy, live);
    expect([...copy.querySelector("header")!.children].map((c) => c.localName)).toEqual(["progressive-blur", "h1"]);
    expect([...copy.body.children].map((c) => c.localName)).toEqual(["header", "img", "progressive-blur", "p"]);
    expect(copy.head.firstElementChild?.localName).toBe("style");
  });
});
