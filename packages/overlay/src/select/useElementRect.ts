import { useLayoutEffect, useState } from "preact/hooks";
import { type At, anchorAt, sameAt } from "../dom/anchor.ts";
import { pseudoRect } from "../dom/pseudoBox.ts";
import { isZoomed, lengthScale, toScreen, zoomOf } from "../dom/zoom.ts";

/**
 * An element's box where Pilot draws it (viewport px; screen px when the page is pinch-zoomed, dom/zoom.ts), and
 * where what follows it is drawn (dom/anchor.ts; PageAnchor). `scale`: the zoom it was measured at, when zoomed: its
 * size in the page's px is its size divided by it (cssSize).
 */
export type PlacedRect = DOMRect & { at?: At | null; scale?: number };

/** A measured box's size in the page's own px (what its label says), at any zoom. */
export function cssSize(rect: PlacedRect): { width: number; height: number } {
  const s = rect.scale ?? 1;
  return { width: rect.width / s, height: rect.height / s };
}

/**
 * Live viewport rect of `element`, re-measured every frame so highlights and
 * the property search follow scrolling, resizes, animations and Pilot's own
 * inline-style edits. Only re-renders when the rect actually changes. With
 * it, `at`: the scroll it was measured at, so what follows the element is
 * drawn in the page (anchorAt), and scrolls with it.
 * Returns null when there's no element or it left the DOM (e.g. after HMR).
 * With `pseudo`, its ::before's or ::after's box (dom/pseudoBox.ts), null
 * where that can't be told.
 */
export function useElementRect(element: Element | null, pseudo?: "::before" | "::after"): PlacedRect | null {
  const [state, setState] = useState<{ element: Element | null; pseudo?: string; rect: PlacedRect | null }>(() => ({
    element,
    pseudo,
    rect: measure(element, pseudo),
  }));

  useLayoutEffect(() => {
    if (!element) return;
    let frame = 0;
    let last: PlacedRect | null = null;
    const tick = () => {
      const next = measure(element, pseudo);
      if (!sameRect(last, next)) {
        last = next;
        setState({ element, pseudo, rect: next });
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [element, pseudo]);

  // On the render where `element` changes, the stored rect still belongs to the
  // previous element: measure the new one directly so nothing draws stale.
  return state.element === element && state.pseudo === pseudo ? state.rect : measure(element, pseudo);
}

/**
 * useElementRect for several elements at once (the other selected elements' corner dots, and the holes they make
 * in the lines under them: ui/dotHoles.ts): their boxes in the same order, null for one that left the page.
 * Re-measured every frame, re-rendering only when one changes.
 */
export function useElementRects(elements: readonly Element[]): (PlacedRect | null)[] {
  const [state, setState] = useState<{ elements: readonly Element[]; rects: (PlacedRect | null)[] }>(() => ({
    elements,
    rects: elements.map((e) => measure(e)),
  }));
  useLayoutEffect(() => {
    if (!elements.length) return;
    let frame = 0;
    let last: (PlacedRect | null)[] = [];
    const tick = () => {
      const next = elements.map((e) => measure(e));
      if (next.length !== last.length || next.some((r, i) => !sameRect(r, last[i] ?? null))) {
        last = next;
        setState({ elements, rects: next });
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [elements]);
  return state.elements === elements ? state.rects : elements.map((e) => measure(e));
}

function measure(element: Element | null, pseudo?: "::before" | "::after"): PlacedRect | null {
  if (!element?.isConnected) return null;
  const rect = pseudo ? pseudoRect(element, pseudo) : shownRect(element);
  if (!rect) return null;
  // Pinch-zoomed: on the screen, in its px, drawn in the window (PageAnchor draws nothing in the page then).
  const zoom = zoomOf();
  const scale = lengthScale(element, zoom);
  if (isZoomed(zoom)) return Object.assign(toScreen(rect, zoom), { at: null, scale });
  // Zoomed by Pilot (dom/pageZoom.ts): already on the screen, magnified, and drawn in the page as at 100%.
  return Object.assign(rect, { at: anchorAt(element, rect), ...(scale !== 1 ? { scale } : {}) });
}

/**
 * The box Pilot draws for an element: its own, but the window's for a body
 * with no height (an empty page, or all its content positioned: a line at the
 * top), so the highlight reads as the page itself. The owner's call, 2026-12-03;
 * a body with a height shows it, short of the window or not (2026-12-07).
 */
export function shownRect(element: Element): DOMRect {
  const rect = element.getBoundingClientRect();
  const doc = element.ownerDocument;
  if (element !== doc.body) return rect;
  const view = doc.documentElement;
  return rect.height > 0 ? rect : new DOMRect(0, 0, view.clientWidth, view.clientHeight);
}

function sameRect(a: PlacedRect | null, b: PlacedRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.scale === b.scale && sameAt(a.at ?? null, b.at ?? null);
}
