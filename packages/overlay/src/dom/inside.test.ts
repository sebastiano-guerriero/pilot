// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { innerElements } from "./inside.ts";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the elements inside a variants job's", () => {
  it("numbered after the selected ones, in page order, each with what it's in and its own words", () => {
    document.body.innerHTML = `
      <section id="a"><h2 class="title">Plans <b>new</b></h2><div class="row"><a class="btn">Buy</a><svg><path d="M0 0"/></svg></div><script></script><p style="display:none">x</p></section>
      <aside id="b"><span>Note</span></aside>`;
    const a = document.getElementById("a") as Element;
    const b = document.getElementById("b") as Element;
    const { inside, more } = innerElements([a, b]);
    expect(inside.map((e) => [e.n, e.in, e.target.tag, e.target.text ?? ""])).toEqual([
      [3, 1, "h2", "Plans"],
      [4, 3, "b", "new"],
      [5, 1, "div", ""],
      [6, 5, "a", "Buy"],
      // An icon is one element: its paths aren't listed.
      [7, 5, "svg", ""],
      [8, 2, "span", "Note"],
    ]);
    expect(more).toBe(0);
  });

  it("up to the cap, the rest counted; one selected inside another keeps its own number", () => {
    document.body.innerHTML = `<ul id="list">${"<li><span>i</span></li>".repeat(5)}</ul>`;
    const list = document.getElementById("list") as Element;
    const first = list.firstElementChild as Element;
    const { inside, more } = innerElements([list, first], 3);
    expect(inside.map((e) => e.target.tag)).toEqual(["li", "span", "li"]);
    // Past the cap: the third li's span, the last two li with theirs, and the selected li's span.
    expect(more).toBe(6);
  });
});
