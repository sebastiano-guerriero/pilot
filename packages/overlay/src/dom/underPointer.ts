import { pseudoElements } from "./domTree.ts";
import { SCRIPT_OWN } from "./scriptOwn.ts";
import { type EditableElement, isEditable, structuralSelector } from "./target.ts";

/**
 * The page's elements under a point (viewport px), the top one first, for the list Cmd/Ctrl+right-click opens (the
 * owner's ask, 2026-12-21, as Figma's Select layer menu): every element whose box is there, hidden ones too, so what
 * a click can't reach (`pointer-events: none`, `visibility: hidden`, `opacity: 0`, under another) can be picked.
 *
 * The browser's own list (`elementsFromPoint`) gives the order of what it would hit, exactly; the rest it skips are
 * placed among them the way the page paints them without z-index: above their ancestors and above what comes before
 * them in the page, below what comes after (a `z-index` can put one elsewhere: it's in the list all the same).
 * `<body>` is always last, the page itself; `<html>` and Pilot's own UI (`host`) never, nor what the
 * glass and progressive blur scripts add (their layers, and glass's copies of the page's elements: an edit on a copy
 * wouldn't be on the element).
 */

/** Not drawn: never listed. */
const SKIP = new Set(["script", "style", "link", "meta", "template", "noscript", "br", "wbr", "source", "track"]);

export function elementsAt(x: number, y: number, host?: Element | null, hits?: Element[]): EditableElement[] {
  const body = document.body;
  if (!body) return [];
  const listed = (el: Element): el is EditableElement =>
    isEditable(el) && el !== document.documentElement && el !== body && el !== host && !host?.contains(el) && !SKIP.has(el.localName) && !el.closest(SCRIPT_OWN);
  const hit = (hits ?? (typeof document.elementsFromPoint === "function" ? document.elementsFromPoint(x, y) : [])).filter(listed);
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

type Pseudo = "::before" | "::after";

/** A row of the list: an element, or its ::before or ::after. */
export interface Layer {
  element: EditableElement;
  pseudo?: Pseudo;
}

/**
 * `elementsAt`, with every ::before and ::after under the point as a row of its own (the owner's ask, 2026-12-22:
 * one often covers what you're after), where the page paints it.
 *
 * Asked of the browser, not worked out from the CSS (pseudoBox.ts, which can't tell for inline text or a grid): a
 * point on a pseudo-element hits its element, so with only the ::before take the pointer, what's hit is what has one
 * there. Exact: transforms, overflow, clip-path and all. Then one more question for each, its element and the other
 * pseudo-elements out of the way: what's above it.
 */
export function layersAt(x: number, y: number, host?: Element | null): Layer[] {
  // The elements by themselves: the browser lists one where its pseudo-element is painted (a card on top of what's in
  // it, for the ::after that covers it), and where only that reaches.
  const noPseudos = `${ANY}::before,${ANY}::after{pointer-events:none!important}`;
  const alone = hitsWith(noPseudos, x, y);
  const layers: Layer[] = elementsAt(x, y, host, alone ?? undefined).map((element) => ({ element }));
  if (!alone) return layers;
  const found = (["::before", "::after"] as const).flatMap((pseudo) =>
    (hitsWith(`${ANY}{pointer-events:none!important}${ANY}${pseudo}{pointer-events:auto!important}`, x, y) ?? [])
      .filter((el): el is EditableElement => isEditable(el) && el !== document.documentElement && el !== host && !el.closest(SCRIPT_OWN))
      // Not one hit for something else: a component's shadow content, a video's controls.
      .filter((el) => pseudoElements(el).includes(pseudo))
      .map((element) => ({ element, pseudo, z: Number.parseInt(getComputedStyle(element, pseudo).zIndex, 10) || 0 })),
  );
  // The lowest first (of one element's, the ::after is painted over the ::before): each goes over those before it.
  found.sort((a, b) => a.z - b.z);
  for (const { element, pseudo, z } of found) {
    const owner = structuralSelector(element);
    const stack = hitsWith(
      `${noPseudos}${ANY}{pointer-events:auto!important}${owner}${OVER}${OVER}{pointer-events:none!important}${owner}${OVER}${OVER}${pseudo}{pointer-events:auto!important}`,
      x,
      y,
    ) ?? [];
    const above = new Set<Element>(stack.slice(0, Math.max(0, stack.indexOf(element))));
    let at = layers.reduce((last, l, i) => (!l.pseudo && above.has(l.element) ? i : last), -1) + 1;
    // The browser says the same of an element and its pseudo-element: a negative z-index puts it under the element,
    // unless the element holds it (a stacking context).
    const own = layers.findIndex((l) => l.element === element && !l.pseudo);
    if (own >= 0) at = z < 0 && !holdsLayers(element) ? Math.max(at, own + 1) : Math.min(at, own);
    // The body stays last, but over its own.
    const last = layers.findIndex((l) => l.element === document.body && !l.pseudo);
    layers.splice(last >= 0 ? Math.min(at, last) : at, 0, { element, pseudo });
  }
  return layers;
}

/** Outweighs the page's own `!important` rules, matching everything (no element has that id). */
const OVER = ":not(#plt-none#plt-none)";
const ANY = `*${OVER}`;

/**
 * What the browser hits at a point with `css` on the page, on only while it's asked: nothing is painted in between,
 * and the page's DOM isn't touched (an adopted stylesheet). Null where the browser has none.
 */
function hitsWith(css: string, x: number, y: number): Element[] | null {
  if (typeof document.elementsFromPoint !== "function" || !document.adoptedStyleSheets || typeof CSSStyleSheet !== "function") return null;
  const before = [...document.adoptedStyleSheets];
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...before, sheet];
    return document.elementsFromPoint(x, y);
  } catch {
    return null;
  } finally {
    document.adoptedStyleSheets = before;
  }
}

/** Whether an element is a stacking context: a negative z-index inside it stays over its background. */
function holdsLayers(el: Element): boolean {
  const s = getComputedStyle(el);
  const set = (value: string | undefined, none = "none") => !!value && value !== none;
  const item = /flex|grid/.test(el.parentElement ? getComputedStyle(el.parentElement).display : "");
  return (
    s.isolation === "isolate" ||
    s.position === "fixed" ||
    s.position === "sticky" ||
    (set(s.zIndex, "auto") && (s.position !== "static" || item)) ||
    (set(s.opacity, "1") && Number(s.opacity) < 1) ||
    [s.transform, s.translate, s.rotate, s.scale, s.filter, s.backdropFilter, s.perspective, s.clipPath, s.maskImage].some((v) => set(v)) ||
    set(s.mixBlendMode, "normal") ||
    /layout|paint|strict|content/.test(s.contain ?? "") ||
    /transform|translate|rotate|scale|opacity|filter|perspective|clip-path|mask|isolation|z-index/.test(s.willChange ?? "")
  );
}
