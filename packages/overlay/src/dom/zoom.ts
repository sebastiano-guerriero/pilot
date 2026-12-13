/**
 * Pinch-zoom: the browser magnifying the page (a trackpad pinch) without laying it out again. The page keeps its
 * width, its media queries and its rules; only the part shown on screen (the visual viewport) gets smaller and
 * moves around the page. Unlike the browser's own zoom (⌘+), which lays the page out narrower.
 *
 * Pilot draws in the screen's pixels (its `.root` follows the visual viewport, scaled back: mount.tsx), so its
 * toolbar, panels, outlines and labels keep their size, and the outlines stay on their elements. What the page
 * says in its own pixels (an element's box, a pointer's clientX) is turned into screen pixels here, at the one
 * place it comes into Pilot's drawing. At 100%, everything here gives back what it's given.
 */

import { elementZoom, onPageZoom, unzoomedPoint, zoomedPoint } from "./pageZoom.ts";

/** The visual viewport, at the moment it's read. */
export interface Zoom {
  /** How much the page is magnified: 1 when it isn't. */
  scale: number;
  /** Where the screen's top-left corner is in the window's layout (CSS px, as getBoundingClientRect measures). */
  x: number;
  y: number;
  /** The screen's size, in screen px (the visual viewport's CSS px, magnified). */
  width: number;
  height: number;
}

/** Closer to 100% than this counts as 100% (a pinch back out rarely lands on exactly 1). */
const EPSILON = 0.001;

/** The page's zoom now. Without a visual viewport (an old browser, tests), or at 100%: none. */
export function zoomOf(win: Window = window): Zoom {
  const vv = win.visualViewport;
  if (!vv || Math.abs(vv.scale - 1) < EPSILON) return { scale: 1, x: 0, y: 0, width: win.innerWidth, height: win.innerHeight };
  return { scale: vv.scale, x: vv.offsetLeft, y: vv.offsetTop, width: vv.width * vv.scale, height: vv.height * vv.scale };
}

export function isZoomed(zoom: Zoom): boolean {
  return zoom.scale !== 1;
}

/** A box measured in the page (getBoundingClientRect), in screen px. The same box at 100%. */
export function toScreen<T extends DOMRectReadOnly>(rect: T, zoom: Zoom): T | DOMRect {
  if (!isZoomed(zoom)) return rect;
  const { scale: s } = zoom;
  return new DOMRect((rect.left - zoom.x) * s, (rect.top - zoom.y) * s, rect.width * s, rect.height * s);
}

/** A point in the page's px (a pointer's clientX, clientY), in screen px. */
export function pointToScreen(point: { x: number; y: number }, zoom: Zoom): { x: number; y: number } {
  if (!isZoomed(zoom)) return point;
  return { x: (point.x - zoom.x) * zoom.scale, y: (point.y - zoom.y) * zoom.scale };
}

/** Where a pointer event is on screen (screen px): for what Pilot draws from it (a menu, a drag of its panels). */
export function pointerOnScreen(event: { clientX: number; clientY: number }, zoom: Zoom = zoomOf()): { x: number; y: number } {
  return pointToScreen({ x: event.clientX, y: event.clientY }, zoom);
}

/** An element's box in screen px: Pilot's own (a field, a panel) or the page's. */
export function screenRect(element: Element, zoom: Zoom = zoomOf()): DOMRect {
  return toScreen(element.getBoundingClientRect(), zoom);
}

/** The screen's size for what Pilot keeps on it: `unzoomed` at 100% (each place's own: the window's, without its scrollbar…). */
export function screenSize(zoom: Zoom, unzoomed: { width: number; height: number }): { width: number; height: number } {
  return isZoomed(zoom) ? { width: zoom.width, height: zoom.height } : unzoomed;
}

/**
 * The window's scroll, as what's placed in the page reads it (a panel's spot: the page point it's at, in the page
 * magnified): where the screen's corner is in the page, magnified. A spot `p` (page px) is then drawn at
 * `p × scale − scroll` on screen, as `p − scroll` at 100%. With `magnified`/`unmagnified`, the spots kept in page px.
 */
export function screenScroll(scroll: { x: number; y: number }, zoom: Zoom): { x: number; y: number } {
  if (!isZoomed(zoom)) return scroll;
  return { x: (scroll.x + zoom.x) * zoom.scale, y: (scroll.y + zoom.y) * zoom.scale };
}

/**
 * A spot kept in page px (at 100% of Pilot's zoom too: dom/pageZoom.ts), in the magnified page screenScroll goes
 * with: where Pilot's zoom draws that page point, magnified by the pinch.
 */
export function magnified<T extends { left: number; top: number }>(spot: T, zoom: Zoom): T {
  const at = zoomedPoint(spot);
  const placed = at === spot ? spot : { ...spot, ...at };
  return isZoomed(zoom) ? { ...placed, left: placed.left * zoom.scale, top: placed.top * zoom.scale } : placed;
}

/** A spot in the magnified page, back in page px, to be kept: it means the same page point at any zoom. */
export function unmagnified<T extends { left: number; top: number }>(spot: T, zoom: Zoom): T {
  const unpinched = isZoomed(zoom) ? { ...spot, left: spot.left / zoom.scale, top: spot.top / zoom.scale } : spot;
  const at = unzoomedPoint(unpinched);
  return at === unpinched ? unpinched : { ...unpinched, ...at };
}

/**
 * How much a CSS length on `element` (a padding, a gap, a border) is magnified on screen: Pilot's zoom, for what it
 * scales (elementZoom), times the pinch. Its box is magnified both ways already (getBoundingClientRect under Pilot's
 * zoom, toScreen under a pinch).
 */
export function lengthScale(element: Element, zoom: Zoom = zoomOf()): number {
  return elementZoom(element) * zoom.scale;
}

/** Calls `onChange` whenever the zoom changes or the zoomed screen moves around the page (a pinch, a pan). */
export function onZoom(onChange: () => void, win: Window = window): () => void {
  // Pilot's own zoom (dom/pageZoom.ts): it moves the page's elements without a scroll or a resize.
  const stopPage = onPageZoom(onChange);
  const vv = win.visualViewport;
  if (!vv) return stopPage;
  vv.addEventListener("resize", onChange);
  vv.addEventListener("scroll", onChange);
  return () => {
    stopPage();
    vv.removeEventListener("resize", onChange);
    vv.removeEventListener("scroll", onChange);
  };
}

/**
 * How Pilot's `.root` follows the screen while the page is zoomed (mount.tsx): as large as the screen, in screen
 * px, at the screen's corner, scaled back so its px are the screen's. Null at 100% (Pilot draws as it always has).
 */
export function rootStyle(zoom: Zoom): { width: string; height: string; transform: string } | null {
  if (!isZoomed(zoom)) return null;
  return {
    width: `${zoom.width}px`,
    height: `${zoom.height}px`,
    transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${1 / zoom.scale})`,
  };
}

/**
 * The window's size, without its scrollbar, for what Pilot keeps inside it (its outlines' labels, its panels'
 * spots): the screen's while zoomed.
 */
export function windowSize(zoom: Zoom = zoomOf()): { width: number; height: number } {
  return screenSize(zoom, { width: document.documentElement.clientWidth, height: window.innerHeight });
}

/** The window's full size (scrollbar included, innerWidth), for what Pilot keeps on it: the screen's while zoomed. */
export function windowBox(zoom: Zoom = zoomOf()): { width: number; height: number } {
  return screenSize(zoom, { width: window.innerWidth, height: window.innerHeight });
}

/** A box (left, top, width, height, as getBoundingClientRect measures) in screen px, keeping its other fields. */
export function boxToScreen<T extends { left: number; top: number; width: number; height: number }>(box: T, zoom: Zoom): T {
  if (!isZoomed(zoom)) return box;
  const { scale: s } = zoom;
  return { ...box, left: (box.left - zoom.x) * s, top: (box.top - zoom.y) * s, width: box.width * s, height: box.height * s };
}

/** A point on the screen (screen px), in the page's px (as elementsFromPoint takes it). */
export function screenToPoint(point: { x: number; y: number }, zoom: Zoom): { x: number; y: number } {
  if (!isZoomed(zoom)) return point;
  return { x: zoom.x + point.x / zoom.scale, y: zoom.y + point.y / zoom.scale };
}
