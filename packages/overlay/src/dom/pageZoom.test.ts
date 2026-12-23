// @vitest-environment happy-dom
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageCopy } from "../checks/widths.ts";
import { buildChangeSet, buildRequest } from "../edits/changeSet.ts";
import { EditHistory } from "../edits/history.ts";
import { measureBoxModel } from "./boxModel.ts";
import { isPageMutation, isPilotSheet } from "./preview.ts";
import {
  _resetForTests,
  clampZoom,
  elementZoom,
  isZoomNode,
  keepPageZoom,
  onPageZoom,
  pageZoom,
  restorePageZoom,
  setPageZoom,
  stepZoom,
  stillThroughZoom,
  unzoomedPoint,
  withoutZoom,
  zoomedPoint,
  ZOOM_ATTRIBUTE,
} from "./pageZoom.ts";

const zoomSheet = () => document.querySelector<HTMLStyleElement>(`style[${ZOOM_ATTRIBUTE}]`);
/** Whether the zoom applies right now: its sheet there and on. */
const zoomedNow = () => !!zoomSheet()?.sheet && !zoomSheet()?.sheet?.disabled;
const bodyScale = () => (zoomSheet()?.sheet?.cssRules[0] as CSSStyleRule | undefined)?.style.getPropertyValue("scale") ?? "";

beforeEach(() => {
  _resetForTests();
  window.scrollTo(0, 0);
  sessionStorage.clear();
  localStorage.clear();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});
afterEach(() => {
  _resetForTests();
  vi.restoreAllMocks();
});

describe("the zoom", () => {
  it("scales body from its corner, in a sheet of its own, there only while zoomed", () => {
    setPageZoom(2);
    expect(pageZoom()).toBe(2);
    expect(bodyScale()).toBe("2");
    setPageZoom(3);
    expect(document.querySelectorAll(`style[${ZOOM_ATTRIBUTE}]`)).toHaveLength(1);
    expect(bodyScale()).toBe("3");
    setPageZoom(1);
    expect(pageZoom()).toBe(1);
    expect(zoomSheet()).toBeNull();
  });

  it("is 100% to 800%, only in", () => {
    expect(clampZoom(0.5)).toBe(1);
    expect(clampZoom(12)).toBe(8);
    expect(clampZoom(1.0004)).toBe(1);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it("steps in and out through its levels", () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1.3, 1)).toBe(1.5);
    expect(stepZoom(1.3, -1)).toBe(1.25);
    expect(stepZoom(8, 1)).toBe(8);
    expect(stepZoom(1, -1)).toBe(1);
  });

  it("keeps the point under the pointer where it is, by scrolling the window", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    // Body at the window's corner, nothing scrolled: the page point under (100, 50) is (100, 50); at 2× it's at (200,
    // 100) in the document, so the window scrolls by (100, 50) to keep it under the pointer.
    setPageZoom(2, { x: 100, y: 50 });
    expect(scrollTo).toHaveBeenLastCalledWith(100, 50);
  });

  it("zooming out, the window goes no further sideways than the page reaches", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.spyOn(document.body, "scrollWidth", "get").mockReturnValue(1024);
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1024);
    vi.spyOn(document.body, "getBoundingClientRect").mockImplementation(() => new DOMRect(-window.scrollX, 0, 1024, 3000));
    // Zoomed in and scrolled to the far right, the pointer on the left: keeping its point under it would scroll past
    // the page's edge at the new scale (Pilot's layers still make the document wide enough to let it).
    setPageZoom(4, { x: 0, y: 0 });
    vi.spyOn(window, "scrollX", "get").mockReturnValue(3072);
    setPageZoom(2, { x: 0, y: 0 });
    expect(scrollTo).toHaveBeenLastCalledWith(1024, 0);
    setPageZoom(1, { x: 0, y: 0 });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it("tells who listens", () => {
    const changed = vi.fn();
    const stop = onPageZoom(changed);
    setPageZoom(2);
    setPageZoom(2);
    setPageZoom(1);
    stop();
    setPageZoom(2);
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

describe("withoutZoom", () => {
  it("measures with the zoom off, and puts it back", () => {
    setPageZoom(2);
    expect(zoomedNow()).toBe(true);
    expect(withoutZoom(() => zoomedNow())).toBe(false);
    expect(zoomedNow()).toBe(true);
  });

  it("puts it back when the measuring throws", () => {
    setPageZoom(2);
    expect(() =>
      withoutZoom(() => {
        throw new Error("x");
      }),
    ).toThrow();
    expect(zoomedNow()).toBe(true);
  });

  it("nests, and runs as is at 100%", () => {
    setPageZoom(2);
    expect(withoutZoom(() => withoutZoom(() => zoomedNow()) || zoomedNow())).toBe(false);
    expect(zoomedNow()).toBe(true);
    setPageZoom(1);
    expect(withoutZoom(() => 5)).toBe(5);
  });
});

describe("Pilot's own", () => {
  it("its sheet is Pilot's: not the page's CSS", () => {
    setPageZoom(2);
    // happy-dom gives a sheet no ownerNode: as a browser does.
    const sheet = { ownerNode: zoomSheet() } as unknown as CSSStyleSheet;
    expect(isPilotSheet(sheet)).toBe(true);
    expect(isZoomNode(zoomSheet())).toBe(true);
  });

  it("adding and removing its sheet isn't a change of the page", () => {
    const record = (type: MutationRecordType, target: Node, added: Node[] = [], removed: Node[] = []) => ({
      type,
      target,
      addedNodes: added as unknown as NodeList,
      removedNodes: removed as unknown as NodeList,
    });
    setPageZoom(2);
    const zoom = zoomSheet() as HTMLStyleElement;
    expect(isPageMutation(record("childList", document.head, [zoom]))).toBe(false);
    expect(isPageMutation(record("childList", document.head, [], [zoom]))).toBe(false);
    expect(isPageMutation(record("attributes", zoom))).toBe(false);
    // The page's own, beside it: still one.
    expect(isPageMutation(record("childList", document.head, [zoom, document.createElement("style")]))).toBe(true);
  });
});

describe("page copies never carry the zoom", () => {
  beforeEach(() => {
    document.head.innerHTML = `<style>.a { color: red; }</style><style>.b { color: blue; }</style>`;
    document.body.innerHTML = `<div class="a">A</div><div class="b">B</div>`;
  });

  it("a plain copy", () => {
    setPageZoom(2);
    const html = pageCopy(document);
    expect(html).not.toContain(ZOOM_ATTRIBUTE);
    expect(html).not.toMatch(/scale:\s*2/);
    expect(html).toContain(".a { color: red; }");
  });

  it("a live copy (versions, looks), its sheets still paired with the page's", () => {
    document.head.insertAdjacentHTML("beforeend", `<style>.c { color: green; }</style>`);
    setPageZoom(2);
    // The zoom's sheet sits between the page's: what's after it is still written from its own sheet.
    document.head.append(document.createElement("style"));
    (document.head.lastElementChild as HTMLStyleElement).textContent = ".d { color: pink; }";
    const html = pageCopy(document, { live: true });
    expect(html).not.toContain(ZOOM_ATTRIBUTE);
    expect(html).not.toMatch(/scale:\s*2/);
    for (const rule of [".a", ".b", ".c", ".d"]) expect(html).toContain(rule);
    expect(html.indexOf(".c")).toBeLessThan(html.indexOf(".d"));
  });

  it("copies are made at 100%", () => {
    setPageZoom(2);
    const seen: boolean[] = [];
    const original = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      seen.push(zoomedNow());
      return original(el, pseudo);
    });
    vi.spyOn(Element.prototype, "cloneNode").mockImplementation(function (this: Element, deep?: boolean) {
      seen.push(zoomedNow());
      return Node.prototype.cloneNode.call(this, deep);
    });
    pageCopy(document, { live: true });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((zoomed) => !zoomed)).toBe(true);
  });
});

describe("what checks the page and what's sent read it at 100%", () => {
  /** Runs `fn` zoomed, and gives whether any of the page's computed styles or boxes were read while the zoom applied. */
  function readsZoomed(fn: () => void): { reads: number; zoomed: number } {
    setPageZoom(2);
    const counts = { reads: 0, zoomed: 0 };
    const count = () => {
      counts.reads++;
      if (zoomedNow()) counts.zoomed++;
    };
    const style = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => (count(), style(el, pseudo)));
    const rect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      count();
      return rect.call(this);
    });
    fn();
    return counts;
  }

  it("history.probe (verifying a job, the elements' looks, versions)", () => {
    document.body.innerHTML = `<div class="card">x</div>`;
    const el = document.querySelector(".card") as HTMLElement;
    const history = new EditHistory();
    history.apply(el, "padding-top", "20px");
    const counts = readsZoomed(() => history.probe(history.changes(), () => getComputedStyle(el).paddingTop));
    expect(counts.reads).toBeGreaterThan(0);
    expect(counts.zoomed).toBe(0);
  });

  it("the change set sent to the agent", () => {
    document.body.innerHTML = `<div class="card">x</div>`;
    const el = document.querySelector(".card") as HTMLElement;
    const history = new EditHistory();
    history.apply(el, "padding-top", "20px");
    const counts = readsZoomed(() => buildChangeSet(history));
    expect(counts.zoomed).toBe(0);
  });

  it("a comment or task: the elements' styles now", () => {
    document.body.innerHTML = `<div class="card">x</div>`;
    const el = document.querySelector(".card") as HTMLElement;
    const counts = readsZoomed(() => buildRequest(el, "comment", { thread: [] }));
    expect(counts.reads).toBeGreaterThan(0);
    expect(counts.zoomed).toBe(0);
  });
});

describe("kept for the tab's next load", () => {
  it("saved when the page goes, with its scroll; put back after a reload", () => {
    const stop = keepPageZoom();
    setPageZoom(3);
    window.dispatchEvent(new Event("pagehide"));
    stop();
    _resetForTests();
    expect(pageZoom()).toBe(1);
    restorePageZoom();
    expect(pageZoom()).toBe(3);
    expect(bodyScale()).toBe("3");
  });

  it("100% leaves nothing kept", () => {
    setPageZoom(2);
    setPageZoom(1);
    _resetForTests();
    restorePageZoom();
    expect(pageZoom()).toBe(1);
    expect(zoomSheet()).toBeNull();
  });
});

/**
 * Reading the live page from what checks it or tells the agent about it. Each read here is measured at 100%
 * (`withoutZoom()`, `history.probe()`) or in a page copy (`pageCopy()`, which leaves the zoom out). Pilot's zoom
 * scales body, which moves the page's fixed elements and magnifies every box: a read of the zoomed page would send
 * the agent a problem it didn't make. A new read fails here: measure it through one of those, then count it.
 */
describe("every live-page read in the checking code is accounted for", () => {
  const READS: Record<string, number> = {
    "checks/a11y.ts": 15, // in a page copy (auditAccessibility's frame)
    "checks/craft.ts": 16, // in a page copy, or the live page through withoutZoom (PilotSession.craftOf)
    "checks/stress.ts": 5, // in a page copy
    "checks/widths.ts": 8, // in a page copy
    "dom/currentStyle.ts": 1, // buildChangeSet, through withoutZoom
    "dom/inside.ts": 1, // buildChangeSet, through withoutZoom
    "dom/picture.ts": 4, // elementPicture, through withoutZoom (the box; a glass's window and what shows through it), and the copy's backdrop color
    "dom/tokens.ts": 1, // the :root custom properties: not lengths, not moved by the zoom
    "edits/condition.ts": 1, // a container's size: its layout, which the zoom doesn't change
    "edits/stale.ts": 3, // display, position and variables: the zoom changes none
    "edits/drift.ts": 1, // looks, through history.probe
    "edits/look.ts": 1, // looksOf, through history.probe
    "edits/variants.ts": 1, // custom properties
    "edits/verify.ts": 1, // checkJob, through history.probe
  };
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const READ = /getComputedStyle\(|getBoundingClientRect\(|getClientRects\(/g;
  for (const [file, count] of Object.entries(READS)) {
    it(file, () => {
      const source = readFileSync(join(root, file), "utf8");
      expect(source.match(READ)?.length ?? 0, `${file}: a live-page read was added or removed. Measure it at 100% (withoutZoom, history.probe, or a page copy), then update its count here.`).toBe(count);
    });
  }
  it("no other file of bridge/ or edits/ reads the page's boxes or styles", () => {
    const listed = new Set(Object.keys(READS));
    for (const dir of ["bridge", "edits"]) {
      const files = readdirSync(join(root, dir)).filter((f) => /\.tsx?$/.test(f));
      for (const file of files) {
        const relative = `${dir}/${file}`;
        if (listed.has(relative) || file.endsWith(".test.ts")) continue;
        expect(readFileSync(join(root, relative), "utf8").match(READ), relative).toBeNull();
      }
    }
  });
});


describe("drawing under the zoom", () => {
  it("magnifies what's in body; not Pilot's own or what's beside body", () => {
    document.body.innerHTML = `<div class="a"></div>`;
    const inBody = document.querySelector(".a") as Element;
    const beside = document.createElement("div");
    document.documentElement.append(beside);
    setPageZoom(2);
    expect(elementZoom(inBody)).toBe(2);
    expect(elementZoom(document.body)).toBe(2);
    expect(elementZoom(beside)).toBe(1);
    setPageZoom(1);
    expect(elementZoom(inBody)).toBe(1);
    beside.remove();
  });

  it("a box's lengths are as large as they're drawn", () => {
    document.body.innerHTML = `<div class="a" style="padding: 10px 4px; margin-top: 6px; border-left: 2px solid"></div>`;
    const el = document.querySelector(".a") as Element;
    setPageZoom(2);
    const model = measureBoxModel(el);
    expect(model?.padding).toEqual({ top: 20, right: 8, bottom: 20, left: 8 });
    expect(model?.margin.top).toBe(12);
    expect(model?.border.left).toBe(4);
  });

  it("a kept spot is the same page point at any zoom", () => {
    setPageZoom(3);
    // happy-dom's boxes don't move with the scroll: back at the top, body's corner is (0, 0).
    window.scrollTo(0, 0);
    const spot = { left: 120, top: 400 };
    // Body at the document's corner: the point is drawn three times as far from it.
    expect(zoomedPoint(spot)).toEqual({ left: 360, top: 1200 });
    expect(unzoomedPoint(zoomedPoint(spot))).toEqual(spot);
    setPageZoom(1);
    expect(zoomedPoint(spot)).toBe(spot);
  });

  it("measuring at 100% leaves the window's scroll where it was", () => {
    setPageZoom(2);
    let scroll = { x: 0, y: 3000 };
    vi.spyOn(window, "scrollX", "get").mockImplementation(() => scroll.x);
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => scroll.y);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(((x: number, y: number) => {
      scroll = { x, y };
    }) as typeof window.scrollTo);
    // The page shorter at 100%: the browser pulls the scroll back while measuring.
    withoutZoom(() => {
      scroll = { x: 0, y: 1200 };
    });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 3000);
    expect(scroll.y).toBe(3000);
  });
});

describe("a panel through a zoom", () => {
  it("stays where it is on screen: its spot re-kept after each step", () => {
    // A window that scrolls: body's box moves with the scroll, as in a browser.
    let scroll = { x: 0, y: 0 };
    vi.spyOn(window, "scrollX", "get").mockImplementation(() => scroll.x);
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => scroll.y);
    vi.spyOn(window, "scrollTo").mockImplementation(((x: number, y: number) => {
      scroll = { x: Math.max(0, x), y: Math.max(0, y) };
    }) as typeof window.scrollTo);
    vi.spyOn(document.body, "getBoundingClientRect").mockImplementation(() => new DOMRect(-scroll.x, -scroll.y, 1000, 3000));
    const onScreen = (spot: { left: number; top: number }) => {
      const at = zoomedPoint(spot);
      return { x: at.left - scroll.x, y: at.top - scroll.y };
    };
    let spot = { left: 700, top: 300 };
    const before = onScreen(spot);
    for (const [scale, at] of [
      [2, { x: 200, y: 150 }],
      [3.5, { x: 40, y: 600 }],
      [1.25, { x: 500, y: 10 }],
      [1, undefined],
    ] as const) {
      setPageZoom(scale, at);
      spot = stillThroughZoom(spot);
      const now = onScreen(spot);
      expect(now.x).toBeCloseTo(before.x);
      expect(now.y).toBeCloseTo(before.y);
    }
  });
});
