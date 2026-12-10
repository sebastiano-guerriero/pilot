import { inFrame, labelOf, measure } from "./widths.ts";

/**
 * Pilot's stress test (pilot-break-and-fix): odd but realistic content put
 * into its copy of the page (scripts off: the page itself never changes), the
 * element measured at each width with it, as the width check measures (sticking
 * out of the viewport, spilling out of its parent, clipped, overlapping), plus
 * what images do (a frame that changes size, a stretched image). Only what the
 * odd content breaks: problems the usual content has at that width too are
 * left out, and an ellipsis is the fix working (truncation, a line clamp).
 *
 * Run before the job (what the agent starts from: BreakFixRequest.found) and
 * after it (what's left goes back once). Each kind of content is tried on its
 * own, on a fresh clone of the element, so one doesn't hide another.
 */

/** A kind of odd content, and what it does to the element (in the copy). */
interface Scenario {
  id: string;
  /** How a problem's line starts: "With long text". */
  name: string;
  /** In Pilot's line in the reply, short: "long words". */
  short: string;
  /** Only when the element has what it changes (images). */
  applies(root: Element): boolean;
  apply(root: Element, doc: Document): void;
}

/** A long word with no spaces, as URLs, emails and IDs are. */
const LONG_WORD = "https://example.com/products/2026/an-unusually-long-product-name-without-any-spaces";
/** Images of odd shapes: plain SVGs of that size (load at once, no network). */
const svg = (w: number, h: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#8a8f98"/></svg>`)}`;
const WIDE = svg(2400, 300);
const TALL = svg(300, 2400);
/** A source that fails to load, as a broken or missing image does. */
const BROKEN = "data:image/png;base64,broken";
/** Most items a list gets in all (as many again as it has, twice, up to this many added). */
const MAX_ADDED = 120;

/**
 * The text nodes the element shows as content (not in scripts or styles), with something in them. Not the
 * interface's own words: a button's, a label's, an option's, a navigation's links are written for the space they
 * have, not content that varies (a "Follow" button made 80 characters long broke a row that was fine). A menu's
 * items can grow in number though: many more items still applies there.
 */
function textNodes(root: Element): Text[] {
  const out: Text[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    const tag = parent?.tagName.toLowerCase();
    if (tag === "script" || tag === "style") continue;
    if (parent?.closest("button, label, summary, option, select, nav, [role=button], [role=tab], [role=menuitem], [role=navigation]")) continue;
    if ((n.nodeValue ?? "").trim()) out.push(n as Text);
  }
  return out;
}

/** `text` made at least three times as long, 80 characters at least: its own words again (400 at most). */
function lengthen(text: string): string {
  const t = text.trim();
  const target = Math.min(400, Math.max(t.length * 3, 80));
  let out = t;
  while (out.length < target) out = `${out} ${t}`;
  return out;
}

const images = (root: Element) => Array.from(root.querySelectorAll("img")).concat(root.tagName === "IMG" ? [root as HTMLImageElement] : []);

/** Elements with a background image from a URL (not a gradient). */
function backgrounds(root: Element): HTMLElement[] {
  const win = root.ownerDocument.defaultView as Window;
  return [root, ...Array.from(root.querySelectorAll("*"))].filter((el) => /url\(/.test(win.getComputedStyle(el).backgroundImage)) as HTMLElement[];
}

function swapImages(root: Element, src: string): void {
  for (const img of images(root)) {
    img.removeAttribute("srcset");
    img.removeAttribute("sizes");
    img.closest("picture")?.querySelectorAll("source").forEach((s) => s.remove());
    img.setAttribute("src", src);
  }
  for (const el of backgrounds(root)) el.style.backgroundImage = `url("${src}")`;
}

const SCENARIOS: Scenario[] = [
  {
    id: "long-text",
    name: "long text",
    short: "long text",
    applies: (root) => textNodes(root).length > 0,
    apply: (root) => {
      for (const node of textNodes(root)) node.nodeValue = lengthen(node.nodeValue ?? "");
    },
  },
  {
    id: "long-word",
    name: "a long word with no spaces (a URL)",
    short: "long words",
    applies: (root) => textNodes(root).length > 0,
    apply: (root) => {
      for (const node of textNodes(root)) node.nodeValue = `${(node.nodeValue ?? "").trim()} ${LONG_WORD}`;
    },
  },
  {
    id: "many-items",
    name: "many more items",
    short: "many items",
    applies: (root) => lists(root).length > 0,
    apply: (root) => {
      let added = 0;
      for (const { items } of lists(root)) {
        const last = items.at(-1) as Element;
        const more = Math.min(items.length * 2, MAX_ADDED - added);
        for (let i = 0; i < more; i++) last.after(items[i % items.length]?.cloneNode(true) as Element);
        added += more;
        if (added >= MAX_ADDED) break;
      }
    },
  },
  {
    id: "broken-images",
    name: "images that fail to load",
    short: "broken images",
    applies: (root) => images(root).length + backgrounds(root).length > 0,
    apply: (root) => swapImages(root, BROKEN),
  },
  {
    id: "wide-images",
    name: "very wide images",
    short: "wide images",
    applies: (root) => images(root).length + backgrounds(root).length > 0,
    apply: (root) => swapImages(root, WIDE),
  },
  {
    id: "tall-images",
    name: "very tall images",
    short: "tall images",
    applies: (root) => images(root).length + backgrounds(root).length > 0,
    apply: (root) => swapImages(root, TALL),
  },
];

/**
 * One kind of odd content put into `root` (a look's `content`, LookRequest), as the stress test puts it in, then its
 * images given time to load. False when the element has nothing it changes (no text, no list, no images).
 */
export async function withContent(root: Element, id: string): Promise<boolean> {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario?.applies(root)) return false;
  scenario.apply(root, root.ownerDocument);
  await imagesSettled(root);
  return true;
}

/** Repeated items: two or more children alike (same tag and classes), the element's own lists and those inside it. */
function lists(root: Element): Array<{ items: Element[] }> {
  const out: Array<{ items: Element[] }> = [];
  for (const parent of [root, ...Array.from(root.querySelectorAll("*"))]) {
    const groups = new Map<string, Element[]>();
    for (const child of Array.from(parent.children)) {
      const key = `${child.tagName}.${child.className}`;
      groups.set(key, [...(groups.get(key) ?? []), child]);
    }
    const biggest = [...groups.values()].sort((a, b) => b.length - a.length)[0];
    if (biggest && biggest.length >= 2) out.push({ items: biggest });
  }
  return out;
}

/** What Pilot's stress test found: each problem at each width, and what it tried. */
export interface StressResult {
  /** `With long text, at 375 and 768px: …`, the same problem's widths together. */
  lines: string[];
  /** How many problems (lines leave some out, counted). */
  count: number;
  /** For the agent and the designer: what it put in, at which widths. */
  tested: string;
  /** What it put in, short, for Pilot's line in the reply: "long text", "long words"… */
  kinds: string[];
}

/** Most problems listed (the rest counted), and per kind of content. */
const MAX_LINES = 24;
const PER_SCENARIO = 4;
/** A frame changing size by more than this, and this share, with odd images: the layout jumps. */
const JUMP_PX = 8;
const JUMP_SHARE = 0.1;

/** An image's frame (an `<img>`'s box, or an element with a background image) at one width: to tell what odd images do to it. */
interface Frame {
  w: number;
  h: number;
  stretched: boolean;
}

/** The stress test of `selector` at `widths` (see the module's comment). Null when the copy doesn't have it. */
export async function stressTest(url: string, selector: string, widths: readonly number[], html?: string): Promise<StressResult | null> {
  return inFrame(url, selector, async (doc, at) => {
    const first = doc.querySelector(selector);
    if (!first) return null;
    // Each element's own key, carried by its clones (an item added has its model's): a problem reads the same with any content.
    const all = [first, ...Array.from(first.querySelectorAll("*"))];
    all.forEach((el, i) => el.setAttribute(KEY, String(i)));
    const pristine = first.cloneNode(true) as Element;
    const keyOf = (el: Element, i: number) => el.getAttribute(KEY) ?? `+${i}`;
    // The usual content's problems and image frames, at each width: what odd content doesn't add.
    const usual = new Map<number, { problems: Set<string>; frames: Map<string, Frame> }>();
    for (const width of widths) {
      await at(width);
      const m = measure(doc, selector, width, keyOf);
      usual.set(width, { problems: new Set(m.problems.map((p) => p.key)), frames: framesOf(doc.querySelector(selector) as Element) });
    }
    // Each problem once, with the widths it shows at.
    const found = new Map<string, { scenario: Scenario; text: string; widths: number[] }>();
    const add = (scenario: Scenario, key: string, text: string, width: number) => {
      const id = `${scenario.id}|${key}`;
      const there = found.get(id);
      if (there) there.widths.push(width);
      else found.set(id, { scenario, text, widths: [width] });
    };
    const tried: Scenario[] = [];
    for (const scenario of SCENARIOS) {
      const root = doc.querySelector(selector) as Element;
      if (!scenario.applies(root)) continue;
      tried.push(scenario);
      const fresh = pristine.cloneNode(true) as Element;
      root.replaceWith(fresh);
      scenario.apply(fresh, doc);
      await imagesSettled(fresh);
      for (const width of widths) {
        await at(width);
        const before = usual.get(width);
        const m = measure(doc, selector, width, keyOf);
        for (const p of m.problems) {
          // Text cut short with an ellipsis: the fix working.
          if (p.text.includes("(ellipsis)") || before?.problems.has(p.key)) continue;
          add(scenario, p.key, p.text, width);
        }
        const now = framesOf(doc.querySelector(selector) as Element);
        for (const [key, frame] of now) {
          const was = before?.frames.get(key);
          const label = labelOf(frameElement(doc, key) ?? fresh, false);
          if (was && jumps(was, frame))
            add(scenario, `jump:${key}`, `${label}'s frame changes size (${was.w}×${was.h} → ${frame.w}×${frame.h}): give it a fixed size or aspect ratio.`, width);
          if (frame.stretched && !was?.stretched) add(scenario, `stretch:${key}`, `${label} stretches the image out of shape (object-fit: fill).`, width);
        }
      }
    }
    // The element as it was, for whatever runs next in this frame.
    (doc.querySelector(selector) as Element).replaceWith(pristine.cloneNode(true));
    // A few per kind of content (many items spilling read alike), the rest counted.
    const lines: string[] = [];
    for (const scenario of SCENARIOS) {
      const mine = [...found.values()].filter((f) => f.scenario === scenario);
      for (const { text, widths: ws } of mine.slice(0, PER_SCENARIO)) lines.push(`With ${scenario.name}, at ${widthList(ws)}: ${text}`);
      if (mine.length > PER_SCENARIO) lines.push(`With ${scenario.name}: ${mine.length - PER_SCENARIO} more like these.`);
    }
    const listed = lines.slice(0, MAX_LINES);
    if (lines.length > MAX_LINES) listed.push(`…and ${lines.length - MAX_LINES} more.`);
    return { lines: listed, count: found.size, kinds: tried.map((s) => s.short), tested: `${tried.map((s) => s.name).join(", ")}; at ${widthList([...widths])}` };
  }, html);
}

const KEY = "data-pilot-stress";

/** `375px`, `375 and 768px`, `375, 768 and 1440px`. */
function widthList(widths: number[]): string {
  const ws = [...new Set(widths)].sort((a, b) => a - b);
  if (ws.length === 1) return `${ws[0]}px`;
  return `${ws.slice(0, -1).join(", ")} and ${ws.at(-1)}px`;
}

function frameElement(doc: Document, key: string): Element | null {
  return doc.querySelector(`[${KEY}="${key}"]`);
}

/** The image frames in the element (by key): their size, and whether an `<img>` is drawn out of its shape. */
function framesOf(root: Element): Map<string, Frame> {
  const out = new Map<string, Frame>();
  const win = root.ownerDocument.defaultView as Window;
  const shown = (el: Element) => el.getClientRects().length > 0;
  for (const img of images(root)) {
    const key = img.getAttribute(KEY);
    if (!key || !shown(img)) continue;
    const r = img.getBoundingClientRect();
    const fit = win.getComputedStyle(img).objectFit;
    const natural = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0;
    const box = r.height ? r.width / r.height : 0;
    const stretched = fit === "fill" && natural > 0 && box > 0 && Math.abs(box - natural) / natural > 0.05;
    if (!out.has(key)) out.set(key, { w: Math.round(r.width), h: Math.round(r.height), stretched });
  }
  for (const el of backgrounds(root)) {
    const key = el.getAttribute(KEY);
    if (!key || !shown(el) || out.has(key)) continue;
    const r = el.getBoundingClientRect();
    out.set(key, { w: Math.round(r.width), h: Math.round(r.height), stretched: false });
  }
  return out;
}

function jumps(a: Frame, b: Frame): boolean {
  const d = (x: number, y: number) => Math.abs(x - y) > JUMP_PX && Math.abs(x - y) > Math.max(x, y) * JUMP_SHARE;
  return d(a.w, b.w) || d(a.h, b.h);
}

/** The element's images loaded or failed (data URIs: at once), half a second at most. */
async function imagesSettled(root: Element): Promise<void> {
  const pending = images(root).filter((img) => !img.complete);
  if (!pending.length) return;
  await Promise.race([
    Promise.all(pending.map((img) => new Promise<void>((r) => (img.addEventListener("load", () => r(), { once: true }), img.addEventListener("error", () => r(), { once: true }))))),
    new Promise((r) => setTimeout(r, 500)),
  ]);
}
