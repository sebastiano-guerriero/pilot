// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { namingOutline } from "./naming.ts";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("pilot-name-elements' outline", () => {
  it("the selected element and what's in it, in page order and nesting, named or not, as the hover label names it", () => {
    document.body.innerHTML = `
      <article id="card"><div class="media rounded"><img src="a.jpg"></div><div data-slot="body"><h3>Tokyo <strong>new</strong></h3><svg><path d="M0 0"/></svg><input name="email"></div><script></script><p style="display:none">x</p></article>`;
    const card = document.getElementById("card") as Element;
    const { outline, more } = namingOutline([card]);
    expect(outline.map((e) => [e.depth, e.tag, e.name ?? "", e.text ?? ""])).toEqual([
      [0, "article", "article#card", ""],
      [1, "div", "", ""],
      [2, "img", "", ""],
      [1, "div", "div[data-slot=body]", ""],
      // Its own words; inline formatting isn't listed, nor an icon's paths, nor what's hidden.
      [2, "h3", "", "Tokyo"],
      [2, "svg", "", ""],
      [2, "input", "input[name=email]", ""],
    ]);
    expect(outline[1]?.classes).toEqual(["media", "rounded"]);
    expect(more).toBe(0);
  });

  it("run on an icon, its shapes are listed, not what it defines; inside a bigger selection, an icon is one entry", () => {
    document.body.innerHTML = `
      <button id="b"><svg id="icon" viewBox="0 0 24 24"><title>Close</title><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><g><path d="M0 0"/><path d="M1 1"/></g><circle r="2"/></svg></button>`;
    const icon = document.getElementById("icon") as Element;
    expect(namingOutline([icon]).outline.map((e) => [e.depth, e.tag, e.name ?? ""])).toEqual([
      [0, "svg", "svg#icon"],
      [1, "g", ""],
      [2, "path", ""],
      [2, "path", ""],
      [1, "circle", ""],
    ]);
    // A group in it, selected: its paths too.
    expect(namingOutline([icon.querySelector("g") as Element]).outline.map((e) => e.tag)).toEqual(["g", "path", "path"]);
    // The button around it: the icon is one thing.
    expect(namingOutline([document.getElementById("b") as Element]).outline.map((e) => e.tag)).toEqual(["button", "svg"]);
  });

  it("the project's own naming attribute names too; past the cap, the rest counted", () => {
    document.body.innerHTML = `<ul class="list" data-block="plans">${"<li><span>i</span></li>".repeat(3)}</ul>`;
    const list = document.querySelector(".list") as Element;
    expect(namingOutline([list], ["data-block"]).outline[0]?.name).toBe("ul[data-block=plans]");
    const { outline, more } = namingOutline([list], [], 3);
    expect(outline.map((e) => e.tag)).toEqual(["ul", "li", "span"]);
    expect(more).toBe(4);
  });
});
