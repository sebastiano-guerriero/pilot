import type { WidthCheck, WidthReport } from "@pilot/protocol";
import { describe } from "../dom/domTree.ts";
import { textRuns } from "../dom/text.ts";
import { isScriptOwn, SCRIPT_OWN } from "../dom/scriptOwn.ts";
import { isZoomNode, withoutZoom, ZOOM_ATTRIBUTE } from "../dom/pageZoom.ts";
import { writtenRule } from "../dom/written.ts";

/**
 * Pilot's width check, for a task about one element (Make responsive): Pilot
 * lays the page out at each viewport width in a hidden frame and measures
 * the element there, so the agent gets numbers instead of screenshots.
 * - The frame holds a **copy of the page as the designer has it** (its HTML
 *   and styles, an open modal included), with scripts off: no analytics,
 *   requests or sockets run, nothing reloads. Pilot's previews and UI are
 *   left out, so it measures the code. Layout that only changes through
 *   JavaScript (a menu a script toggles, components measuring themselves)
 *   doesn't respond in it.
 * - When the copy doesn't have the element (shadow DOM, say), the frame
 *   loads the page's URL instead, once.
 * - Either way it's one frame, resized from width to width: media queries
 *   follow the frame's width.
 *
 * It looks for:
 * - problems: the element (or something in it) sticking out of the viewport
 *   or out of its parent, clipping its content, overlapping a sibling;
 * - notes: content scrolling sideways in a scroll container (often the
 *   intended fix, for a table), tap targets under 24px on touch widths, the
 *   page scrolling sideways because of other elements.
 * Problems the element already has at the designer's width are left out:
 * the designer sees that width as it is. At that width Pilot also records
 * the computed styles of the element and what's in it, before the job
 * (`snapshotAt`) and after (in `checkWidths`), and lists what changed.
 *
 * The frame is named PROBE_NAME, so Pilot doesn't mount inside it when it
 * loads the URL (mount.tsx). Same origin only: the page the task was asked on.
 */

/** The name of the frames Pilot loads the page in: Pilot doesn't mount there. */
export const PROBE_NAME = "pilot-probe";

/** A narrow phone and a wide desktop: always checked. */
const PHONE = 375;
const DESKTOP = 1440;
/** The frames' height: a laptop's viewport. */
const FRAME_HEIGHT = 800;
/** Widths at most; past that, the "just below a breakpoint" ones go. */
const MAX_WIDTHS = 12;
/** Pilot's own element on the page (mount.tsx's HOST_TAG): left out of the copy. */
const PILOT_HOST = "pilot-root";
/** Pilot's preview stylesheet (dom/preview.ts' PREVIEW_ATTRIBUTE): left out of the copy, which measures the code. */
const PREVIEW_STYLES = "style[data-pilot-preview]";
/** Pilot's zoom (dom/pageZoom.ts): never in a copy, in either mode. A view, not the page. */
const ZOOM_STYLES = `style[${ZOOM_ATTRIBUTE}]`;
/** The elements measured at most (the element first, then what's in it, in document order). */
const MAX_ELEMENTS = 600;
/** Under this width, it's a touch screen: small tap targets get a note. */
const TOUCH_WIDTH = 768;
/** WCAG 2.2's minimum target size. */
const MIN_TARGET = 24;
/** What "changed at the designer's width" compares. */
const STYLE_PROPS = [
  "display",
  "position",
  "flex-direction",
  "flex-wrap",
  "grid-template-columns",
  "grid-template-rows",
  "column-gap",
  "row-gap",
  "justify-content",
  "align-items",
  "order",
  "width",
  "height",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "font-size",
  "line-height",
  "font-weight",
  "letter-spacing",
  "text-align",
  "visibility",
] as const;

/** The computed styles of the element and what's in it, in document order. */
export interface StyleSnapshot {
  width: number;
  elements: Array<{ label: string; styles: Record<string, string> }>;
}

/** The widths to check: a phone, each breakpoint and 1px below it, a wide desktop, and the designer's. */
export function widthsToCheck(breakpoints: readonly number[], designerWidth: number): number[] {
  const within = (w: number) => w >= 320 && w <= 2560;
  const sorted = (ws: number[]) => [...new Set(ws)].filter(within).sort((a, b) => a - b);
  const all = sorted([PHONE, DESKTOP, designerWidth, ...breakpoints.flatMap((b) => [b - 1, b])]);
  return all.length <= MAX_WIDTHS ? all : sorted([PHONE, DESKTOP, designerWidth, ...breakpoints]).slice(0, MAX_WIDTHS);
}

/** Whether this window is one of Pilot's frames (then Pilot doesn't mount). */
export function isProbeFrame(): boolean {
  try {
    return window.name === PROBE_NAME;
  } catch {
    return false;
  }
}

/** The element's styles at the designer's width, before the job (null when it can't find it). */
export async function snapshotAt(url: string, selector: string, width: number): Promise<StyleSnapshot | null> {
  const laid = await atWidths(url, selector, [width], (doc) => {
    const root = doc.querySelector(selector);
    return root ? snapshot(root, width) : null;
  });
  return laid?.results.get(width) ?? null;
}

/**
 * The width check of `selector` at `widths` (which include the designer's),
 * against the `baseline` taken before the job, when there's one.
 */
export async function checkWidths(
  url: string,
  selector: string,
  widths: readonly number[],
  designerWidth: number,
  baseline?: StyleSnapshot | null,
  html?: string,
): Promise<WidthCheck> {
  let after: StyleSnapshot | null = null;
  const laid = await atWidths(
    url,
    selector,
    widths,
    (doc, width) => {
      if (width === designerWidth) {
        const root = doc.querySelector(selector);
        if (root) after = snapshot(root, width);
      }
      return measure(doc, selector, width);
    },
    html,
  );
  const measured = new Map<number, Measured>(laid?.results ?? []);
  return buildCheck(selector, widths, designerWidth, measured, baseline ? compareSnapshots(baseline, after) : undefined, laid?.source);
}

/** One width, measured. Problems have a key (kind and element), to leave out the ones the designer's width has too. */
export interface Measured {
  found: boolean;
  size?: string;
  layout?: string;
  problems: Array<{ key: string; text: string }>;
  notes: string[];
}

/** The reports, without the problems the designer's width has too. */
export function buildCheck(
  selector: string,
  widths: readonly number[],
  designerWidth: number,
  measured: Map<number, Measured>,
  changedAtDesignerWidth?: string[],
  source?: PageSource,
): WidthCheck {
  const accepted = new Set(measured.get(designerWidth)?.problems.map((p) => p.key) ?? []);
  const reports: WidthReport[] = widths.map((width) => {
    const m = measured.get(width) ?? { found: false, problems: [], notes: [] };
    const issues = width === designerWidth ? [] : m.problems.filter((p) => !accepted.has(p.key)).map((p) => p.text);
    return { width, found: m.found, size: m.size, layout: m.layout, issues, notes: m.notes };
  });
  const missing = reports.filter((r) => !r.found).length;
  const problems = reports.reduce((n, r) => n + r.issues.length, 0) + (changedAtDesignerWidth?.length ?? 0) + missing;
  return {
    selector,
    designerWidth,
    widths: reports,
    ...(changedAtDesignerWidth?.length && { changedAtDesignerWidth }),
    ...(source && { source }),
    problems,
  };
}

/** The check's problems as lines, for a follow-up (`375px: …`). */
export function problemLines(check: WidthCheck): string[] {
  const lines: string[] = [];
  for (const r of check.widths) {
    if (!r.found) lines.push(`${r.width}px: the element isn't found at this width.`);
    for (const issue of r.issues) lines.push(`${r.width}px: ${issue}`);
  }
  for (const c of check.changedAtDesignerWidth ?? []) lines.push(`At the designer's width (${check.designerWidth}px), changed: ${c}`);
  return lines;
}

// Measuring

/** The element and what's in it at one width, in a document laid out at that width. */
export function measure(doc: Document, selector: string, width: number, keyOf?: (el: Element, index: number) => string): Measured {
  const root = doc.querySelector(selector);
  if (!root) return { found: false, problems: [], notes: [] };
  const win = doc.defaultView as Window;
  const style = (el: Element) => win.getComputedStyle(el);
  const elements = [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)];
  // A problem's element in its key: its place in the element by default; the stress test's own key (its content
  // changed, items added), so the same element's problem reads the same with any content.
  const index = new Map(elements.map((el, i) => [el, i]));
  const k = (el: Element) => (keyOf ? keyOf(el, index.get(el) as number) : String(index.get(el)));
  const label = (el: Element) => labelOf(el, el === root);
  const vw = doc.documentElement.clientWidth;
  const problems: Measured["problems"] = [];
  const notes: string[] = [];
  const shown = (el: Element) => el.getClientRects().length > 0 && style(el).display !== "contents";
  const outOfFlow = (el: Element) => ["absolute", "fixed"].includes(style(el).position);
  // An ancestor (up to the body) that clips or scrolls sideways: what's inside doesn't stick out.
  const clipper = (el: Element): Element | null => {
    for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
      if (style(p).overflowX !== "visible") return p;
    }
    return null;
  };
  // Report the outermost element only: what's inside an offender sticks out with it.
  const sticking = new Set<Element>();
  const spilling = new Set<Element>();

  for (const el of elements) {
    if (!shown(el)) continue;
    const i = index.get(el) as number;
    const cs = style(el);
    const rect = el.getBoundingClientRect();
    const parentIn = el.parentElement && index.has(el.parentElement) ? el.parentElement : null;

    // Sticking out of the viewport.
    if ((rect.right > vw + 1 || rect.left < -1) && !clipper(el) && cs.position !== "fixed") {
      if (!parentIn || !sticking.has(parentIn)) {
        const right = rect.right > vw + 1;
        const by = Math.round(right ? rect.right - vw : -rect.left);
        problems.push({
          key: `viewport:${k(el)}`,
          text: `${label(el)} sticks out of the viewport ${by}px on the ${right ? "right" : "left"} (it's ${Math.round(rect.width)}px wide, the viewport ${vw}px).`,
        });
      }
      sticking.add(el);
    } else if (parentIn && !outOfFlow(el) && style(parentIn).overflowX === "visible") {
      // Spilling out of its parent.
      const p = parentIn.getBoundingClientRect();
      const by = Math.round(Math.max(rect.right - p.right, p.left - rect.left));
      if (by > 1 && rect.width > 0 && !sticking.has(parentIn)) {
        if (!spilling.has(parentIn)) problems.push({ key: `parent:${k(el)}`, text: `${label(el)} spills ${by}px out of ${label(parentIn)}.` });
        spilling.add(el);
      }
    }

    // Clipped, or scrolling sideways inside.
    const hidden = el.scrollWidth - el.clientWidth;
    if (hidden > 1 && el.clientWidth > 0) {
      if (cs.overflowX === "hidden" || cs.overflowX === "clip") {
        const what = cs.textOverflow === "ellipsis" ? "cuts its text short (ellipsis)" : `clips ${hidden}px of its content`;
        problems.push({ key: `clip:${k(el)}`, text: `${label(el)} ${what}.` });
      } else if (cs.overflowX === "auto" || cs.overflowX === "scroll") {
        notes.push(`${label(el)} scrolls sideways: ${el.scrollWidth}px of content in ${el.clientWidth}px.`);
      }
    }

    // Overlapping siblings (in the flow).
    if (!outOfFlow(el)) {
      const kids = Array.from(el.children).filter((k) => index.has(k) && shown(k) && !outOfFlow(k)).slice(0, 40);
      for (let a = 0; a < kids.length; a++) {
        for (let b = a + 1; b < kids.length; b++) {
          const ka = kids[a] as Element;
          const kb = kids[b] as Element;
          const ra = ka.getBoundingClientRect();
          const rb = kb.getBoundingClientRect();
          const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (w > 2 && h > 2) {
            problems.push({ key: `overlap:${k(ka)}:${k(kb)}`, text: `${label(ka)} and ${label(kb)} overlap (${Math.round(w)}×${Math.round(h)}px).` });
          }
        }
      }
    }

    // Small tap targets on touch widths.
    if (width < TOUCH_WIDTH && isTarget(el) && (rect.width < MIN_TARGET || rect.height < MIN_TARGET)) {
      notes.push(`${label(el)} is a ${Math.round(rect.width)}×${Math.round(rect.height)}px tap target (under ${MIN_TARGET}px).`);
    }
  }

  if (doc.documentElement.scrollWidth > vw + 1 && !problems.some((p) => p.key.startsWith("viewport:"))) {
    notes.push(`The page scrolls sideways at this width because of other elements, not this one (${doc.documentElement.scrollWidth}px wide).`);
  }

  const rect = root.getBoundingClientRect();
  return { found: true, size: `${Math.round(rect.width)}×${Math.round(rect.height)}`, layout: layoutOf(style(root)), problems, notes };
}

/** `grid, 3 columns`, `flex row, wraps`, `block`. */
function layoutOf(cs: CSSStyleDeclaration): string {
  if (cs.display.includes("grid")) {
    const columns = cs.gridTemplateColumns.split(/\s+(?![^(]*\))/).filter((t) => t && t !== "none").length;
    return columns ? `grid, ${columns} ${columns === 1 ? "column" : "columns"}` : "grid";
  }
  if (cs.display.includes("flex")) return `flex ${cs.flexDirection}${cs.flexWrap === "wrap" ? ", wraps" : ""}`;
  return cs.display;
}

/** The text inside an element, its pieces joined by spaces (`<li>` after `<li>` doesn't run together). */
function textInside(el: Element): string {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n && parts.join(" ").length < 60; n = walker.nextNode()) {
    const t = (n.nodeValue ?? "").replace(/\s+/g, " ").trim();
    if (t) parts.push(t);
  }
  return parts.join(" ");
}

function isTarget(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === "input") return (el as HTMLInputElement).type !== "hidden";
  return ["a", "button", "select", "textarea", "summary"].includes(tag) || el.getAttribute("role") === "button";
}

/**
 * How the agent finds an element: `` `a.rounded-lg.bg-brand` "Start free trial" ``,
 * with the text inside it when it has none of its own, and which one it is
 * when its siblings look the same (`2 of 3`). The selected one says so.
 */
export function labelOf(el: Element, isRoot: boolean): string {
  const { tag, identifiers, text } = describe(el);
  const classes = Array.from(el.classList).slice(0, 3).map((c) => `.${c}`).join("");
  const inside = text ?? textInside(el);
  const words = inside ? ` "${inside.length > 40 ? `${inside.slice(0, 39)}…` : inside}"` : "";
  const alike = el.parentElement ? Array.from(el.parentElement.children).filter((s) => s.tagName === el.tagName && s.className === el.className) : [];
  const which = alike.length > 1 ? ` (${alike.indexOf(el) + 1} of ${alike.length})` : "";
  return `\`${tag}${identifiers ?? ""}${classes}\`${words}${which}${isRoot ? " (the element)" : ""}`;
}

// Styles at the designer's width

function snapshot(root: Element, width: number): StyleSnapshot {
  const win = root.ownerDocument.defaultView as Window;
  const elements = [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)];
  return {
    width,
    elements: elements.map((el) => {
      const cs = win.getComputedStyle(el);
      const styles: Record<string, string> = {};
      for (const p of STYLE_PROPS) styles[p] = cs.getPropertyValue(p);
      return { label: labelOf(el, el === root), styles };
    }),
  };
}

/** What changed between two snapshots at the same width: `` `div.grid` grid-template-columns: 1fr 1fr → 1fr ``. */
export function compareSnapshots(before: StyleSnapshot, after: StyleSnapshot | null): string[] {
  if (!after) return ["the element isn't found there anymore."];
  const out: string[] = [];
  if (before.elements.length !== after.elements.length) {
    out.push(`what's inside the element changed: ${before.elements.length} elements before, ${after.elements.length} now.`);
    return out;
  }
  before.elements.forEach((b, i) => {
    const a = after.elements[i];
    if (!a) return;
    for (const p of STYLE_PROPS) {
      if (b.styles[p] !== a.styles[p]) out.push(`${a.label} ${p}: ${b.styles[p] || "—"} → ${a.styles[p] || "—"}`);
    }
  });
  return out.slice(0, 20);
}

// The frame

/** How the check got the page: a copy of it as the designer has it (scripts off), or loaded from its URL (the fallback). */
export type PageSource = "copy" | "load";

/**
 * The page laid out at each of `widths` in one hidden frame, resized from
 * width to width, `fn` run at each: the copy of the page (see pageCopy), or,
 * when the copy doesn't have `selector`, the page loaded from `url`, once.
 * Null when neither has it in time.
 */
async function atWidths<T>(
  url: string,
  selector: string,
  widths: readonly number[],
  fn: (doc: Document, width: number) => T,
  html?: string,
): Promise<{ source: PageSource; results: Map<number, T> } | null> {
  return inFrame(
    url,
    selector,
    async (doc, at, source) => {
      const results = new Map<number, T>();
      for (const width of widths) {
        await at(width);
        results.set(width, fn(doc, width));
      }
      return { source, results };
    },
    html,
  );
}

/**
 * The page in one hidden frame (its copy, else loaded from `url`; see
 * atWidths), for `fn` to measure: `at(width)` lays it out at a width. The
 * frame goes when `fn` is done. Null when neither has `selector` in time.
 * For checks that change the copy as they go (the stress test puts odd
 * content in; the audit focuses elements and switches the color scheme).
 * `html`: a copy made already (a version of a `variants` job, see pageCopy's
 * `live`), the only one tried: loading the page wouldn't have the version.
 */
export async function inFrame<T>(
  url: string,
  selector: string,
  fn: (doc: Document, at: (width: number) => Promise<void>, source: PageSource) => Promise<T>,
  html?: string,
): Promise<T | null> {
  for (const source of html === undefined ? (["copy", "load"] as const) : (["copy"] as const)) {
    const frame = probeFrame(DESKTOP, source);
    try {
      const doc = await (source === "copy" ? openCopy(frame, selector, html) : openUrl(frame, url, selector));
      if (!doc) continue;
      const at = async (width: number) => {
        frame.style.width = `${width}px`;
        await settle(source);
      };
      return await fn(doc, at, source);
    } catch {
      // The next way, or none.
    } finally {
      frame.remove();
    }
  }
  return null;
}

/** A hidden frame, off screen, `width` wide; for the copy, with scripts off (sandboxed, same origin so Pilot can measure it). */
function probeFrame(width: number, source: PageSource): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.name = PROBE_NAME;
  if (source === "copy") frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: "fixed",
    top: "0",
    left: "-100000px",
    width: `${width}px`,
    height: `${FRAME_HEIGHT}px`,
    border: "0",
    visibility: "hidden",
    pointerEvents: "none",
  });
  return frame;
}

/** The copy of the page in `frame`, once its stylesheets, images and fonts are in; null when it doesn't have `selector`. */
async function openCopy(frame: HTMLIFrameElement, selector: string, html?: string): Promise<Document | null> {
  const loaded = loadOf(frame);
  frame.srcdoc = html ?? pageCopy();
  document.documentElement.append(frame);
  if (!(await within(loaded, 15_000))) return null;
  const doc = frame.contentDocument;
  if (!doc?.querySelector(selector)) return null;
  await within(doc.fonts?.ready ?? Promise.resolve(), 2_000);
  return doc;
}

/** The page loaded from `url` in `frame` (scripts on), once `selector` is there (the app may render after load). */
async function openUrl(frame: HTMLIFrameElement, url: string, selector: string): Promise<Document | null> {
  const loaded = loadOf(frame);
  frame.src = url;
  document.documentElement.append(frame);
  if (!(await within(loaded, 15_000))) return null;
  const doc = frame.contentDocument;
  if (!doc) return null;
  for (let t = 0; t < 40 && !doc.querySelector(selector); t++) await sleep(100);
  if (!doc.querySelector(selector)) return null;
  await within(doc.fonts?.ready ?? Promise.resolve(), 2_000);
  return doc;
}

/**
 * The page as the designer has it now, as an HTML document to put in a
 * frame: its elements (state included: an open modal, classes and inline
 * styles set by scripts), without scripts, Pilot's UI, its previews (the
 * check measures the code), Pilot's other frames or the nodes the glass
 * script adds (a look puts the live ones back, dom/look.ts). Styles a script added
 * through the CSSOM (CSS-in-JS), which a `<style>`'s text doesn't hold, are
 * written out, and so are adopted stylesheets. A `<base>` keeps relative
 * URLs (stylesheets, images, fonts) pointing where they did.
 *
 * `live`: the page as it shows now, Pilot's previews included (a version of a
 * `variants` job, drawn for the moment the copy is made: see
 * PilotSession.versionCopy). Every stylesheet Pilot can read is written out
 * from the CSSOM, where Pilot's rules sit beside the project's (a `<link>`'s
 * relative URLs made absolute), and `texts` are written into the copy's text
 * runs (the text preview's own aren't the version's).
 */
export function pageCopy(source: Document = document, options: CopyOptions = {}): string {
  // At 100%: the computed values copied below (a picture's) are the page's, not the zoomed one's.
  return withoutZoom(() => copyOf(source, options));
}

function copyOf(source: Document, options: CopyOptions): string {
  const root = source.documentElement.cloneNode(true) as HTMLElement;
  if (options.live) {
    // Every readable sheet, from the CSSOM: paired with the copy's nodes before anything is removed (same order).
    const sheets = `style, link[rel~="stylesheet"]`;
    const live = Array.from(source.querySelectorAll<HTMLStyleElement | HTMLLinkElement>(sheets));
    const copied = Array.from(root.querySelectorAll(sheets));
    live.forEach((node, i) => {
      const target = copied[i];
      // The zoom's sheet and the glass and blur scripts': removed with Pilot's other nodes below (their attribute is kept: not
      // rewritten here).
      if (isZoomNode(node) || isScriptOwn(node)) return;
      const href = node instanceof HTMLLinkElement ? node.href : undefined;
      const text = rulesOf(node.sheet, href);
      if (!target || (!text && href)) return;
      const style = source.createElement("style");
      style.textContent = text;
      const media = node.getAttribute("media");
      if (media) style.setAttribute("media", media);
      target.replaceWith(style);
    });
    for (const { element, run, text } of options.texts ?? []) {
      const copy = sameNode(source.documentElement, root, element);
      const nodes = copy ? textRuns(copy)[run] : undefined;
      nodes?.forEach((node, i) => (node.nodeValue = i === 0 ? text : ""));
    }
  } else {
    // CSSOM rules: paired with the copy's <style>s before anything is removed (same order).
    const live = Array.from(source.querySelectorAll("style"));
    const copied = Array.from(root.querySelectorAll("style"));
    live.forEach((style, i) => {
      const target = copied[i];
      const text = rulesOf(style.sheet);
      if (target && text && !style.textContent?.trim()) target.textContent = text;
    });
  }
  // Glass's own nodes too (its copy of what's behind each glass): written out as HTML, they don't come back as they
  // were (a copy holding a button, in a glass button, is closed by the parser where it starts, and spills into the page).
  // And a progressive blur's layers and a motion blur's filters: with Pilot's previews out, they'd be of a blur that isn't there.
  for (const el of root.querySelectorAll(`script, noscript, ${PILOT_HOST}, ${ZOOM_STYLES}, iframe[name="${PROBE_NAME}"], ${SCRIPT_OWN}${options.live ? "" : `, ${PREVIEW_STYLES}`}`)) el.remove();
  const head = root.querySelector("head") ?? root.insertBefore(source.createElement("head"), root.firstChild);
  const adopted = (source.adoptedStyleSheets ?? []).map((sheet) => rulesOf(sheet)).filter(Boolean).join("\n");
  if (adopted) {
    const style = source.createElement("style");
    style.textContent = adopted;
    head.append(style);
  }
  if (options.css) {
    const style = source.createElement("style");
    style.textContent = options.css;
    head.append(style);
  }
  if (!head.querySelector("base")) {
    const base = source.createElement("base");
    base.href = source.location?.href ?? "";
    head.prepend(base);
  }
  return `<!doctype html>${root.outerHTML}`;
}

/** How pageCopy copies the page (see it). */
export interface CopyOptions {
  live?: boolean;
  /** Text runs to write into the copy (`live` only): the element on the page, its run, the text. */
  texts?: Array<{ element: Element; run: number; text: string }>;
  /** More CSS for the copy, after the page's (a version's typefaces, as `@font-face`: see WebFonts). */
  css?: string;
}

/**
 * A stylesheet's rules as text ("" when they can't be read: another origin's). `href`: the sheet's own address, for
 * its relative URLs once its text is moved into the page (a `<link>`'s).
 */
function rulesOf(sheet: CSSStyleSheet | null | undefined, href?: string): string {
  try {
    const text = sheet ? Array.from(sheet.cssRules, (r) => writtenRule(r)).join("\n") : "";
    return href ? absoluteUrls(text, href) : text;
  } catch {
    return "";
  }
}

/** `url(…)`s in CSS made absolute against `base` (data and absolute URLs as they are). */
export function absoluteUrls(css: string, base: string): string {
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (whole, quote: string, url: string) => {
    if (/^(data:|[a-z][a-z0-9+.-]*:|#)/i.test(url.trim())) return whole;
    try {
      return `url(${quote}${new URL(url.trim(), base).href}${quote})`;
    } catch {
      return whole;
    }
  });
}

/** In `copy`, a clone of `root`, the node at the same place as `node` in `root`. */
function sameNode(root: Element, copy: Element, node: Element): Element | null {
  const path: number[] = [];
  for (let el: Element | null = node; el && el !== root; el = el.parentElement) {
    const parent: Element | null = el.parentElement;
    if (!parent) return null;
    path.unshift(Array.prototype.indexOf.call(parent.children, el));
  }
  let at: Element | undefined = copy;
  for (const i of path) at = at?.children[i];
  return at ?? null;
}

/** After a resize: the frame laid out at its new width (and, with scripts on, a moment for them to react). */
async function settle(source: PageSource): Promise<void> {
  await within(new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), 100);
  if (source === "load") await sleep(100);
}

function loadOf(frame: HTMLIFrameElement): Promise<void> {
  return new Promise<void>((resolve) => frame.addEventListener("load", () => resolve(), { once: true }));
}

function within(promise: Promise<unknown>, ms: number): Promise<boolean> {
  return Promise.race([promise.then(() => true), sleep(ms).then(() => false)]);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
