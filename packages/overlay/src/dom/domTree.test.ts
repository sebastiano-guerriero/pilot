// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ancestorsWithin, describe as describeRow, domRows, fillOf, isTransparent } from "./domTree.ts";

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement("main");
  root.innerHTML = `
    <section id="hero">
      <h1>Ship the design you meant</h1>
      <div class="actions"><a class="btn">Get started</a><a class="btn">Learn more</a></div>
    </section>
    <script>1</script>
    <pilot-root></pilot-root>
    <svg data-glass-own class="glass-svg"></svg>
    <progressive-blur data-progressive-blur-own></progressive-blur>
    <svg data-motion-blur-own></svg>
    <footer data-testid="foot"></footer>`;
  document.body.append(root);
});
afterEach(() => root.remove());

const names = (rows: ReturnType<typeof domRows>) =>
  rows.map((r) => `${"  ".repeat(r.depth)}${r.tag}${r.identifiers ?? ""}${r.details ? `(${r.details})` : ""}${r.text ? ` "${r.text}"` : ""}`);

describe("layers", () => {
  it("collapsed: the root's children, without scripts, Pilot or the glass and progressive blur scripts' elements", () => {
    expect(names(domRows(root, new Set()))).toEqual(["section#hero", "footer[data-testid=foot]"]);
  });

  it("expanded elements show their children, indented, with their own text", () => {
    const hero = root.querySelector("#hero") as Element;
    const actions = root.querySelector(".actions") as Element;
    expect(names(domRows(root, new Set([hero, actions])))).toEqual([
      "section#hero",
      '  h1 "Ship the design you meant"',
      "  div",
      '    a "Get started"',
      '    a "Learn more"',
      "footer[data-testid=foot]",
    ]);
  });

  it("says which rows open, and which are open", () => {
    const rows = domRows(root, new Set());
    expect(rows.map((r) => [r.expandable, r.expanded])).toEqual([
      [true, false],
      [false, false],
    ]);
  });

  it("the ancestors to expand to show an element", () => {
    const link = root.querySelector(".btn") as Element;
    expect(ancestorsWithin(link, root).map((e) => e.tagName.toLowerCase())).toEqual(["section", "div"]);
  });

  it("describes each row: identifiers always (id, data-*, no classes), what it points at, its text", () => {
    const el = (html: string) => {
      const t = document.createElement("template");
      t.innerHTML = html;
      return t.content.firstElementChild as Element;
    };
    expect(describeRow(el(`<div id="hero" class="flex p-4" data-slot="card-header" data-open data-pilot-edit="3">Hi</div>`))).toEqual({
      tag: "div",
      identifiers: "#hero[data-slot=card-header][data-open]",
      text: "Hi",
    });
    expect(describeRow(el(`<a class="nav" href="${location.origin}/about#team">About</a>`))).toEqual({
      tag: "a",
      details: 'href="/about#team"',
      text: "About",
    });
    // A long URL keeps its end: the file name.
    const long = "https://cdn.example.com/a/very/long/path/to/the/images/hero-large.jpg";
    expect(describeRow(el(`<img src="${long}">`)).details).toBe(`src="…${long.slice(-39)}"`);
    expect(describeRow(el(`<input type="email" name="email">`)).details).toBe('type="email" name="email"');
    expect(describeRow(el(`<input>`)).details).toBe('type="text"');
    // No text of its own: its aria-label says what it is.
    expect(describeRow(el(`<button type="button" aria-label="Close"><svg></svg></button>`)).details).toBe('type="button" aria-label="Close"');
    expect(describeRow(el(`<div role="dialog" data-state="open"></div>`))).toEqual({ tag: "div", identifiers: "[data-state=open]", details: 'role="dialog"' });
  });
});

describe("a row's swatch: what the element paints as its own background", () => {
  it("its color unless transparent, its image or gradient, both, or none", () => {
    const el = document.createElement("div");
    root.append(el);
    expect(fillOf(el)).toBeUndefined();
    el.style.backgroundColor = "rgb(244, 114, 182)";
    expect(fillOf(el)).toEqual({ color: "rgb(244, 114, 182)" });
    el.style.backgroundImage = "linear-gradient(red, blue)";
    expect(fillOf(el)?.image).toContain("linear-gradient");
    el.style.backgroundColor = "rgba(0, 0, 0, 0)";
    expect(fillOf(el)?.color).toBeUndefined();
    // On the element's row; not its parent's, which paints nothing of its own.
    expect(domRows(root, new Set()).find((r) => r.element === el)?.fill?.image).toContain("linear-gradient");
    expect(domRows(root, new Set()).find((r) => r.tag === "section")?.fill).toBeUndefined();
  });

  it("an image shows its picture, over its own background; one previewed in Pilot first", () => {
    const img = document.createElement("img");
    img.setAttribute("src", '/photos/a "b".png');
    root.append(img);
    const image = fillOf(img)?.image ?? "";
    expect(image).toMatch(/^url\("[^"]*\/photos\/a%20%22b%22\.png"\)$|^url\("[^"]*\/photos\/a %22b%22\.png"\)$/);
    img.style.backgroundColor = "rgb(1, 2, 3)";
    img.style.backgroundImage = "linear-gradient(red, blue)";
    expect(fillOf(img)).toEqual({ color: "rgb(1, 2, 3)", image: expect.stringMatching(/^url\(".*\), linear-gradient/) });
    img.style.setProperty("content", 'url("/next.png")');
    expect(fillOf(img)?.image).toMatch(/^url\(".*next\.png"\)/);
    // Not an image: its src isn't a picture it shows.
    const frame = document.createElement("iframe");
    frame.setAttribute("src", "/a.png");
    root.append(frame);
    expect(fillOf(frame)).toBeUndefined();
  });

  it("transparent, as browsers write it: a keyword, or an alpha of 0", () => {
    for (const c of ["transparent", "rgba(0, 0, 0, 0)", "rgb(0 0 0 / 0)", "rgb(0 0 0 / 0%)", "color(srgb 1 0 0 / 0)"]) expect(isTransparent(c), c).toBe(true);
    for (const c of ["rgb(0, 0, 0)", "rgb(0 0 0)", "rgba(10, 0, 0, 1)", "rgba(0, 0, 0, 0.5)", "rgb(0 0 0 / 50%)", "rgba(0, 0, 0, 0.05)"]) expect(isTransparent(c), c).toBe(false);
  });
});
