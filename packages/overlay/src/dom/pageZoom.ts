/**
 * Pilot's zoom: the page magnified for a closer look (Cmd/Ctrl + the wheel, a pinch, Cmd+= / − / 0), without laying
 * it out again, so its width, its media queries and its rules stay as they are. A `<style data-pilot-zoom>` scales
 * `body` from its corner (the CSS `scale` property, which composes with a transform the page sets on body), there
 * only while zoomed; the window scrolls to keep the point under the pointer where it was, so panning is scrolling.
 * Only in, from 100%: zooming out would need body shifted sideways, where the window can't scroll.
 *
 * A view, never an edit: never recorded or sent, and never measured. A scaled body is also what the page's fixed
 * elements are placed against (they scroll with it, `inset: 0` covers the page), so the zoom changes the page's
 * layout, not only its size on screen: everything that checks the page or tells the agent about it measures
 * `withoutZoom()`, and page copies leave the zoom's sheet out (checks/widths.ts, pageCopy). Its sheet is Pilot's
 * (`isPilotSheet`, `isPageMutation`), and each step is written in the CSSOM, which no MutationObserver sees.
 */

export const ZOOM_ATTRIBUTE = "data-pilot-zoom";
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
/** The steps Cmd+= and Cmd+− go through. */
export const ZOOM_STEPS = [1, 1.25, 1.5, 2, 3, 4, 6, 8];
/** Closer to 100% than this is 100%. */
const EPSILON = 0.001;
const STORE_KEY = "pilot:zoom";

let sheet: HTMLStyleElement | null = null;
let current = 1;
/** The last zoom step: the scale and scroll before and after it, and body's corner (stillThroughZoom). */
let lastStep: { from: { scale: number; x: number; y: number }; to: { scale: number; x: number; y: number }; corner: { x: number; y: number } } | null =
  null;
const listeners = new Set<() => void>();

/** How much Pilot's zoom magnifies the page: 1 when it doesn't. */
export function pageZoom(): number {
  return current;
}

/** Whether `node` is the zoom's `<style>`. */
export function isZoomNode(node: Node | null | undefined): boolean {
  return node instanceof Element && node.hasAttribute(ZOOM_ATTRIBUTE);
}

/** Calls `onChange` after every change of Pilot's zoom. */
export function onPageZoom(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
  return Math.abs(clamped - 1) < EPSILON ? 1 : clamped;
}

/** The next step in (`1`) or out (`-1`) from `scale`. */
export function stepZoom(scale: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((s) => s > scale + EPSILON) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < scale - EPSILON) ?? MIN_ZOOM;
}

/**
 * Zooms to `scale` (clamped to 100%–800%), keeping the page point under `at` (a point in the window, clientX/Y; the
 * window's middle by default) where it is on screen, by scrolling the window. 100% removes the zoom's sheet.
 */
export function setPageZoom(scale: number, at?: { x: number; y: number }, doc: Document = document): void {
  const next = clampZoom(scale);
  const win = doc.defaultView;
  const body = doc.body;
  if (next === current || !win || !body) return;
  const point = at ?? { x: win.innerWidth / 2, y: win.innerHeight / 2 };
  // Body's corner, where it's scaled from: it stays put at any scale (in the document: its box plus the scroll).
  const box = body.getBoundingClientRect();
  const corner = { x: box.left + win.scrollX, y: box.top + win.scrollY };
  // The page point under `at`, unzoomed, then where it is at the new scale.
  const unzoomed = {
    x: corner.x + (win.scrollX + point.x - corner.x) / current,
    y: corner.y + (win.scrollY + point.y - corner.y) / current,
  };
  const from = { scale: current, x: win.scrollX, y: win.scrollY };
  // No further sideways than the page reaches at the new scale: zooming out, the document is still as wide as before
  // (Pilot's layers drawn in the page, at the old scroll, until they're drawn again), so the browser would let the
  // window stay past the page's edge, and those layers, drawn again there, would keep it there (at 100%, the page
  // shifted aside for good). Body's width doesn't change with its scale: its content's, from its corner, at least
  // the window's.
  const view = doc.documentElement.clientWidth || win.innerWidth;
  const wide = Math.max(body.scrollWidth, view - corner.x);
  const farthest = Math.max(0, corner.x + wide * next - view);
  write(next, doc);
  win.scrollTo(
    Math.min(farthest, corner.x + (unzoomed.x - corner.x) * next - point.x),
    corner.y + (unzoomed.y - corner.y) * next - point.y,
  );
  lastStep = { from, to: { scale: next, x: win.scrollX, y: win.scrollY }, corner };
  store(win);
  for (const listener of listeners) listener();
}

/** Back to 100%, the page as it is (Pilot closed or hidden): the zoom's sheet removed. */
export function resetPageZoom(doc: Document = document): void {
  setPageZoom(1, undefined, doc);
}

/**
 * Runs `measure` with the zoom off, then puts it back, in the same task: nothing is painted in between, and switching
 * a sheet off isn't a DOM change, so no MutationObserver sees it. Everything that checks the page or tells the agent
 * about it measures through here, at 100%.
 */
export function withoutZoom<T>(measure: () => T): T {
  const zoomed = sheet?.sheet;
  const win = sheet?.ownerDocument.defaultView;
  if (!zoomed || zoomed.disabled || !win) return measure();
  // The page is shorter at 100%: measuring there can pull the window's scroll back, which the zoom's return
  // doesn't undo. Put back as it was.
  const scroll = { x: win.scrollX, y: win.scrollY };
  zoomed.disabled = true;
  try {
    return measure();
  } finally {
    zoomed.disabled = false;
    if (win.scrollX !== scroll.x || win.scrollY !== scroll.y) win.scrollTo(scroll.x, scroll.y);
  }
}

/** Body's corner in the document (px), where the zoom scales from: it stays put at any scale. */
export function zoomCorner(doc: Document = document): { x: number; y: number } {
  const win = doc.defaultView;
  const box = doc.body?.getBoundingClientRect();
  return box && win ? { x: box.left + win.scrollX, y: box.top + win.scrollY } : { x: 0, y: 0 };
}

/**
 * How much the zoom magnifies `element` on screen: its scale for what's in body, 1 for what isn't (Pilot's own, what's
 * appended beside body) and for the top layer (a modal dialog, a popover, full screen: drawn over the page, unscaled).
 * What adds CSS lengths (a padding, a gap) to an element's box multiplies them by it: the box is magnified, they aren't.
 */
export function elementZoom(element: Element): number {
  if (current === 1) return 1;
  const body = element.ownerDocument.body;
  let at: Element | null = element;
  while (at && at !== body) at = at.parentElement ?? ((at.getRootNode() as ShadowRoot).host || null);
  if (!at) return 1;
  try {
    if (element.closest(":modal, :popover-open, :fullscreen")) return 1;
  } catch {
    // A browser without one of these selectors: none of its elements are there.
  }
  return current;
}

/**
 * A spot kept in page px (at 100%, as zoomedPoint takes it) re-kept after the last zoom step so it's where it was on
 * the screen: a panel holds still while the page zooms under it, as if dragged there (the dialog, the comment box).
 * Called by onPageZoom's listeners, right after the step.
 */
export function stillThroughZoom(spot: { left: number; top: number }): { left: number; top: number } {
  if (!lastStep) return spot;
  const { from, to, corner: c } = lastStep;
  const onScreen = { x: c.x + (spot.left - c.x) * from.scale - from.x, y: c.y + (spot.top - c.y) * from.scale - from.y };
  return { left: c.x + (onScreen.x + to.x - c.x) / to.scale, top: c.y + (onScreen.y + to.y - c.y) / to.scale };
}

/** The scale and the window's scroll right before the last zoom step (the scroll the step started from). */
export function zoomStepFrom(): { scale: number; x: number; y: number } | null {
  return lastStep?.from ?? null;
}

/** A point in the document at 100% (page px), where the zoom draws it in the document. */
export function zoomedPoint(point: { left: number; top: number }, doc: Document = document): { left: number; top: number } {
  if (current === 1) return point;
  const c = zoomCorner(doc);
  return { left: c.x + (point.left - c.x) * current, top: c.y + (point.top - c.y) * current };
}

/** A point in the zoomed document, where it is at 100%: what's kept, so it means the same page point at any zoom. */
export function unzoomedPoint(point: { left: number; top: number }, doc: Document = document): { left: number; top: number } {
  if (current === 1) return point;
  const c = zoomCorner(doc);
  return { left: c.x + (point.left - c.x) / current, top: c.y + (point.top - c.y) / current };
}

/** The zoom this tab had before a reload, with its scroll, put back (mountPilot, after its own checks). */
export function restorePageZoom(doc: Document = document): void {
  const win = doc.defaultView;
  if (!win) return;
  let saved: { scale?: number; x?: number; y?: number } | null = null;
  try {
    saved = JSON.parse(win.sessionStorage.getItem(STORE_KEY) ?? "null");
  } catch {
    return;
  }
  const scale = clampZoom(saved?.scale ?? 1);
  if (scale === 1 || !doc.body) return;
  write(scale, doc);
  const scroll = () => win.scrollTo(saved?.x ?? 0, saved?.y ?? 0);
  scroll();
  // The page may grow as it loads (and the browser restores its own, unzoomed, scroll): again once it's loaded.
  if (doc.readyState !== "complete") win.addEventListener("load", () => requestAnimationFrame(scroll), { once: true });
  for (const listener of listeners) listener();
}

/** Keeps the zoom and its scroll for this tab's next load. */
export function keepPageZoom(win: Window = window): () => void {
  const save = () => store(win);
  win.addEventListener("pagehide", save);
  return () => win.removeEventListener("pagehide", save);
}

function store(win: Window): void {
  try {
    if (current === 1) win.sessionStorage.removeItem(STORE_KEY);
    else win.sessionStorage.setItem(STORE_KEY, JSON.stringify({ scale: current, x: win.scrollX, y: win.scrollY }));
  } catch {
    // Storage off: the zoom isn't kept.
  }
}

/** The zoom's sheet at `scale`: added when zooming in from 100%, changed in the CSSOM after that, removed at 100%. */
function write(scale: number, doc: Document): void {
  current = scale;
  if (scale === 1) {
    sheet?.remove();
    sheet = null;
    return;
  }
  if (!sheet?.isConnected) {
    sheet = doc.createElement("style");
    sheet.setAttribute(ZOOM_ATTRIBUTE, "");
    sheet.textContent = "body{}";
    doc.head.append(sheet);
  }
  const rule = sheet.sheet?.cssRules[0] as CSSStyleRule | undefined;
  rule?.style.setProperty("scale", String(scale), "important");
  rule?.style.setProperty("transform-origin", "0 0", "important");
}

/** For tests: forget the zoom without touching storage. */
export function _resetForTests(): void {
  sheet?.remove();
  sheet = null;
  current = 1;
  lastStep = null;
  listeners.clear();
}
