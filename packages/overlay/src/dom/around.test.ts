// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aroundSelection, paintsOf } from "./around.ts";

describe("pilot-find-element's list: the elements around the selection, with what each paints", () => {
  let page: HTMLElement;
  let sheet: HTMLStyleElement;
  beforeEach(() => {
    sheet = document.createElement("style");
    sheet.textContent = `
      .card { box-shadow: 0 4px 12px black; border-radius: 12px; }
      .card:hover { box-shadow: 0 8px 24px black; }
      .media::before { content: ""; background-image: linear-gradient(red, blue); }
      .gone { display: none; }`;
    document.head.append(sheet);
    page = document.createElement("main");
    page.innerHTML = `
      <article class="card" data-slot="card">
        <div class="media"><span class="badge">New</span></div>
        <h2 class="title">Team <svg><path d="M0 0"/></svg></h2>
        <p class="gone"><b>hidden</b></p>
        <script></script>
      </article>
      <aside class="next"></aside>`;
    document.body.append(page);
  });
  afterEach(() => {
    page.remove();
    sheet.remove();
  });
  const q = (s: string) => page.querySelector(s) as Element;

  it("from the page down: ancestors, the selected one, what's inside, its siblings; hidden ones and scripts left out", () => {
    const { around } = aroundSelection([q(".media")]);
    expect(around.map((e) => `${e.relation} ${e.tag}${e.classes.length ? `.${e.classes[0]}` : ""}`)).toEqual([
      "ancestor body",
      "ancestor main",
      "ancestor article.card",
      "selected div.media",
      "inside span.badge",
      "sibling h2.title",
    ]);
    expect(around[2]?.name).toBe("article[data-slot=card]");
    expect(around[4]?.text).toBe("New");
  });

  it("an icon's shapes only when it's what's selected", () => {
    expect(aroundSelection([q(".title")]).around.map((e) => e.tag)).not.toContain("path");
    expect(aroundSelection([q("svg")]).around.map((e) => e.tag)).toContain("path");
  });

  it("what each paints, as declared: as it is, on hover where it changes, and its ::before when it has one", () => {
    expect(paintsOf(q(".card"))).toEqual([
      { property: "box-shadow", value: "0 4px 12px black" },
      { property: "border-radius", value: "12px" },
      { property: "box-shadow", value: "0 8px 24px black", state: "hover" },
    ]);
    expect(paintsOf(q(".media"))).toEqual([{ property: "background-image", value: "linear-gradient(red, blue)", state: "before" }]);
    expect(paintsOf(q(".badge"))).toEqual([]);
  });

  it("past the cap, what's inside gives way, counted", () => {
    const { around, more } = aroundSelection([q(".card")], [], 5);
    expect(around.map((e) => e.relation)).toEqual(["ancestor", "ancestor", "selected", "inside", "sibling"]);
    expect(more).toBe(3); // the badge, the title and its icon (not its path: not the one selected)
  });
});
