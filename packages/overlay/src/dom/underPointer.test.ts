// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { elementsAt, layersAt } from "./underPointer.ts";

/**
 * The page laid out by hand: happy-dom has no layout. Each element gets a box (`getClientRects`), and the browser's
 * own hit list (`elementsFromPoint`) is what it would say: the ones a click can reach, top first.
 */
describe("elementsAt: every element under the pointer, the top one first, hidden ones too", () => {
  let page: HTMLElement;
  let host: HTMLElement;
  const box = (el: Element, left: number, top: number, width: number, height: number) =>
    vi.spyOn(el, "getClientRects").mockReturnValue([{ left, top, right: left + width, bottom: top + height }] as unknown as DOMRectList);
  const ids = (list: Element[]) => list.map((el) => el.id || el.localName);

  beforeEach(() => {
    page = document.createElement("main");
    page.id = "page";
    page.innerHTML = `
      <section id="card">
        <div id="back"></div>
        <img id="photo">
        <span id="badge">New</span>
        <div id="shade"></div>
      </section>
      <div id="far"></div>
      <script id="code"></script>`;
    host = document.createElement("pilot-root");
    host.innerHTML = `<div id="pilot-ui"></div>`;
    document.body.append(page, host);
    for (const el of [page, host, host.firstElementChild!, document.querySelector("#code")!]) box(el, 0, 0, 400, 400);
    box(document.querySelector("#card")!, 0, 0, 200, 200);
    box(document.querySelector("#photo")!, 0, 0, 200, 100);
    box(document.querySelector("#badge")!, 10, 10, 40, 20);
    // An overlay a click goes through (`pointer-events: none`): the browser's list skips it.
    box(document.querySelector("#shade")!, 0, 0, 200, 100);
    // A backdrop under the photo, `visibility: hidden`: skipped too.
    box(document.querySelector("#back")!, 0, 0, 200, 200);
    box(document.querySelector("#far")!, 300, 300, 50, 50);
    const hits = ["#badge", "#photo", "#card", "#page"].map((s) => document.querySelector(s)!);
    document.elementsFromPoint = (() => [host, ...hits, document.body, document.documentElement]) as typeof document.elementsFromPoint;
  });
  afterEach(() => {
    page.remove();
    host.remove();
    vi.restoreAllMocks();
  });

  it("what a click reaches, in its order, with what it skips placed as the page paints it; the body last", () => {
    // The shade comes after the photo and the badge in the page, inside the card: above them all. The backdrop comes
    // before them: below them, above the card it's in.
    expect(ids(elementsAt(20, 20, host))).toEqual(["shade", "badge", "photo", "back", "card", "page", "body"]);
  });

  it("not what's elsewhere, nor <html>, Pilot's own UI, or what isn't drawn (a script)", () => {
    const list = elementsAt(20, 20, host);
    for (const id of ["far", "pilot-ui", "code"]) expect(ids(list)).not.toContain(id);
    expect(list).not.toContain(host);
    expect(list).not.toContain(document.documentElement);
  });

  it("not what the glass and progressive blur scripts add, nor glass's copies of the page's elements", () => {
    const card = document.querySelector("#card")!;
    const layer = document.createElement("glass-layer");
    layer.setAttribute("data-glass-own", "");
    layer.innerHTML = `<div id="copy"></div>`;
    card.prepend(layer);
    for (const el of [layer, layer.firstElementChild!]) box(el, 0, 0, 200, 200);
    const blur = document.createElement("progressive-blur");
    blur.setAttribute("data-progressive-blur-own", "");
    blur.innerHTML = `<progressive-blur-layer id="blur" data-progressive-blur-own></progressive-blur-layer>`;
    card.prepend(blur);
    for (const el of [blur, blur.firstElementChild!]) box(el, 0, 0, 200, 200);
    // One the browser's own list has, too.
    const hits = document.elementsFromPoint(20, 20);
    document.elementsFromPoint = (() => [layer.firstElementChild!, layer, ...hits]) as typeof document.elementsFromPoint;
    expect(ids(elementsAt(20, 20, host))).toEqual(["shade", "badge", "photo", "back", "card", "page", "body"]);
  });
});

/** A browser's hit test, as far as layersAt asks: which of the painted boxes under the point take the pointer, by the stylesheet that's on. */
describe("layersAt: the ::before and ::after under the pointer too, where they're painted", () => {
  let page: HTMLElement;
  // What's under the point, the top one first: `card::before` is the card's.
  let painted: string[];
  const el = (id: string) => (id === "body" ? document.body : id === "html" ? document.documentElement : document.getElementById(id)) as Element;
  const list = () => layersAt(20, 20).map((l) => `${l.element.id || l.element.localName}${l.pseudo ?? ""}`);

  beforeEach(() => {
    page = document.createElement("main");
    page.id = "page";
    page.innerHTML = `<a id="card"><img id="photo"><p id="title">Tokyo</p></a>`;
    document.body.append(page);
    const styles: Record<string, Partial<CSSStyleDeclaration>> = {};
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((e, pseudo) => {
      const id = `${e.id || e.localName}${pseudo ?? ""}`;
      const style = real(e);
      if (!pseudo) return { ...styles[id], display: style.display, position: styles[id]?.position ?? "static", isolation: styles[id]?.isolation ?? "auto", zIndex: "auto" } as CSSStyleDeclaration;
      const drawn = painted.includes(id);
      return { zIndex: styles[id]?.zIndex ?? "auto", getPropertyValue: (name: string) => (name === "content" && drawn ? '""' : "none") } as unknown as CSSStyleDeclaration;
    });
    set = (id, style) => (styles[id] = style);
    document.elementsFromPoint = (() => {
      const css = document.adoptedStyleSheets.at(-1) ? [...document.adoptedStyleSheets.at(-1)!.cssRules].map((r) => r.cssText).join("") : "";
      const only = /\*:not\([^)]*\)(::\w+)/.exec(css)?.[1];
      const alone = /pointer-events: ?none[^}]*\}([^{*]*?):not[^{]*(::\w+) ?\{/.exec(css);
      const hits = painted.filter((name) => {
        const [id, pseudo] = name.split("::") as [string, string?];
        if (alone) return pseudo ? document.querySelector(alone[1] as string) === el(id) && `::${pseudo}` === alone[2] : document.querySelector(alone[1] as string) !== el(id);
        if (/::before, ?\*/.test(css)) return !pseudo;
        if (only) return pseudo ? `::${pseudo}` === only : id === "html";
        return true;
      });
      return [...new Set(hits.map((name) => el(name.split("::")[0] as string)))];
    }) as typeof document.elementsFromPoint;
  });
  let set: (id: string, style: Partial<CSSStyleDeclaration>) => void;
  afterEach(() => {
    page.remove();
    vi.restoreAllMocks();
  });

  it("each on a row of its own: over its element, among what's in it as it's painted", () => {
    painted = ["card::after", "title", "photo", "card::before", "card", "page", "body", "html"];
    expect(list()).toEqual(["card::after", "title", "photo", "card::before", "card", "page", "body"]);
  });

  it("one that reaches out of its element is listed where the element isn't", () => {
    painted = ["card::before", "page", "body", "html"];
    expect(list()).toEqual(["card::before", "page", "body"]);
  });

  it("a negative z-index: under its element, or over it when the element holds it (isolation)", () => {
    set("card::before", { zIndex: "-1" });
    painted = ["title", "card", "card::before", "page", "body", "html"];
    expect(list()).toEqual(["title", "card", "card::before", "page", "body"]);
    set("card", { isolation: "isolate" });
    painted = ["title", "card::before", "card", "page", "body", "html"];
    expect(list()).toEqual(["title", "card::before", "card", "page", "body"]);
  });

  it("the body's own too (a page's grain), the body last; none where it draws none", () => {
    painted = ["body::after", "card", "page", "body", "html"];
    expect(list()).toEqual(["body::after", "card", "page", "body"]);
    painted = ["card", "page", "body", "html"];
    expect(list()).toEqual(["card", "page", "body"]);
  });

  it("leaves the page's stylesheets as they were", () => {
    const own = new CSSStyleSheet();
    document.adoptedStyleSheets = [own];
    painted = ["card::before", "card", "page", "body", "html"];
    list();
    expect(document.adoptedStyleSheets).toEqual([own]);
    document.adoptedStyleSheets = [];
  });
});
