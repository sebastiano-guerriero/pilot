// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { elementsAt } from "./underPointer.ts";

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

  it("not what the glass script adds, nor its copies of the page's elements", () => {
    const card = document.querySelector("#card")!;
    const layer = document.createElement("glass-layer");
    layer.setAttribute("data-glass-own", "");
    layer.innerHTML = `<div id="copy"></div>`;
    card.prepend(layer);
    for (const el of [layer, layer.firstElementChild!]) box(el, 0, 0, 200, 200);
    // One the browser's own list has, too.
    const hits = document.elementsFromPoint(20, 20);
    document.elementsFromPoint = (() => [layer.firstElementChild!, layer, ...hits]) as typeof document.elementsFromPoint;
    expect(ids(elementsAt(20, 20, host))).toEqual(["shade", "badge", "photo", "back", "card", "page", "body"]);
  });
});
