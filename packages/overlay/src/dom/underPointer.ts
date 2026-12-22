import { GLASS_OWN } from "./glass.ts";
import { type EditableElement, isEditable } from "./target.ts";

/**
 * The page's elements under a point (viewport px), the top one first, for the list Cmd/Ctrl+right-click opens (the
 * owner's ask, 2026-12-21, as Figma's Select layer menu): every element whose box is there, hidden ones too, so what
 * a click can't reach (`pointer-events: none`, `visibility: hidden`, `opacity: 0`, under another) can be picked.
 *
 * The browser's own list (`elementsFromPoint`) gives the order of what it would hit, exactly; the rest it skips are
 * placed among them the way the page paints them without z-index: above their ancestors and above what comes before
 * them in the page, below what comes after (a `z-index` can put one elsewhere: it's in the list all the same).
 * `<body>` is always last, the page itself; `<html>` and Pilot's own UI (`host`) never, nor what the
 * glass script adds (its layers, and its copies of the page's elements: an edit on a copy wouldn't be on the element).
 */

/** Not drawn: never listed. */
const SKIP = new Set(["script", "style", "link", "meta", "template", "noscript", "br", "wbr", "source", "track"]);

export function elementsAt(x: number, y: number, host?: Element | null): EditableElement[] {
  const body = document.body;
  if (!body) return [];
  const listed = (el: Element): el is EditableElement =>
    isEditable(el) && el !== document.documentElement && el !== body && el !== host && !host?.contains(el) && !SKIP.has(el.localName) && !el.closest(`[${GLASS_OWN}]`);
  const hit = typeof document.elementsFromPoint === "function" ? document.elementsFromPoint(x, y).filter(listed) : [];
  const order: EditableElement[] = [...hit];
  const known = new Set<Element>(hit);
  for (const el of body.querySelectorAll("*")) {
    if (known.has(el) || !listed(el) || !covers(el, x, y)) continue;
    const below = order.findIndex((other) => other.contains(el) || precedes(other, el));
    order.splice(below < 0 ? order.length : below, 0, el);
    known.add(el);
  }
  if (isEditable(body)) order.push(body);
  return order;
}

/** One of its boxes (a wrapped link has one per line) has the point: its left and top edges in, its right and bottom out. */
function covers(el: Element, x: number, y: number): boolean {
  for (const box of el.getClientRects()) {
    if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) return true;
  }
  return false;
}

/** `a` comes before `b` in the page (and doesn't contain it). */
function precedes(a: Element, b: Element): boolean {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && !a.contains(b);
}
