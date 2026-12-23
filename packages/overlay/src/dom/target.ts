import { GLASS_OWN } from "./glass.ts";
import { isScriptOwn, SCRIPT_OWN } from "./scriptOwn.ts";
import type { ElementTarget } from "@pilot/protocol";
import { componentSource } from "./component.ts";
import { samePage } from "./pages.ts";
import { pageTextContent } from "./text.ts";

/** An element Pilot can edit: anything with an inline `style`. */
export type EditableElement = HTMLElement | SVGElement;

export function isEditable(node: unknown): node is EditableElement {
  return node instanceof HTMLElement || node instanceof SVGElement;
}

const MAX_CLASSES = 2;
const MAX_PATH_SEGMENTS = 5;
const MAX_TEXT = 60;

/** Describe an element so the agent can find it again in the source. */
export function describeElement(el: Element): ElementTarget {
  const target: ElementTarget = {
    selector: uniqueSelector(el),
    at: structuralSelector(el),
    place: { ...placeOf(el), ...(hasTwin(el) ? { twin: true as const } : {}) },
    page: location.pathname,
    path: domPath(el),
    tag: el.tagName.toLowerCase(),
    classes: [...el.classList],
  };
  if (el.id) target.id = el.id;
  const text = textSnippet(el);
  if (text) target.text = text;
  const source = componentSource(el);
  if (source) target.source = source;
  const context = elementContext(el);
  if (context) target.context = context;
  if (hasGlass(el)) target.glass = true;
  if (hasProgressiveBlur(el)) target.progressiveBlur = true;
  return target;
}

/** Whether it's glass (the glass script marks each glass it draws), or has glass in it, outside the script's own copies. */
function hasGlass(el: Element): boolean {
  if (el.hasAttribute("data-glass")) return true;
  for (const glass of el.querySelectorAll("[data-glass]")) if (!glass.closest(`[${GLASS_OWN}]`)) return true;
  return false;
}

/** Whether it has the progressive blur (its script marks each element it blurs), or something in it does. */
function hasProgressiveBlur(el: Element): boolean {
  if (el.hasAttribute("data-progressive-blur")) return true;
  for (const blur of el.querySelectorAll("[data-progressive-blur]")) if (!blur.closest(`[${GLASS_OWN}]`)) return true;
  return false;
}

/** Texts, attribute values and parents at most (see ElementContext): enough to tell, small to send. */
const CONTEXT_TEXTS = 8;
const CONTEXT_ATTRS = 8;
const CONTEXT_PARENTS = 3;
/** Attributes that say what an element is (never `class`, `id`: sent apart; `style` is the page's own, never Pilot's: it doesn't touch it). */
const NAMING_ATTRS = ["href", "src", "alt", "aria-label", "title", "name", "placeholder", "for", "style"];

/**
 * What Pilot's code search finds the element by, besides its own tag,
 * classes, id and text (ElementTarget.context): the texts inside it, each on
 * its own (a nav's text is its links' labels, never one string in the code),
 * attribute values that say what it is (an `href`, an `alt`), its own and its
 * descendants', and its parents' tags and classes. No one detail is enough
 * (classes repeat across a project, text comes from data); several together are.
 */
export function elementContext(el: Element): ElementTarget["context"] | undefined {
  const texts: string[] = [];
  const attrs: string[] = [];
  const addText = (t: string) => {
    const text = t.replace(/\s+/g, " ").trim();
    if (text.length >= 2 && text.length <= 80 && !texts.includes(text) && texts.length < CONTEXT_TEXTS) texts.push(text);
  };
  const addAttrs = (node: Element) => {
    for (const a of [...node.attributes]) {
      if (attrs.length >= CONTEXT_ATTRS) return;
      const named = NAMING_ATTRS.includes(a.name) || (a.name.startsWith("data-") && !a.name.startsWith("data-pilot"));
      const value = a.value.trim();
      if (named && value.length >= 2 && value.length <= 80 && !/^(#|\/|true|false|null|undefined|\d+)$/.test(value) && !attrs.includes(value)) attrs.push(value);
    }
  };
  // In page order: the element, then its descendants (its own text nodes, each element's direct text).
  const walk = (node: Element, depth: number) => {
    addAttrs(node);
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) addText(child.textContent ?? "");
      // a glass's layer (its copy of what's behind), a blur's: the scripts', not the element's
      else if (child instanceof Element && !isScriptOwn(child) && depth < 4 && texts.length < CONTEXT_TEXTS) walk(child, depth + 1);
    }
  };
  walk(el, 0);
  const parents: Array<{ tag: string; id?: string; classes: string[] }> = [];
  for (let p = el.parentElement; p && parents.length < CONTEXT_PARENTS && p !== el.ownerDocument.body; p = p.parentElement) {
    parents.push({ tag: p.tagName.toLowerCase(), ...(p.id ? { id: p.id } : {}), classes: [...p.classList].slice(0, 12) });
  }
  const before = textBeside(el, false);
  const after = textBeside(el, true);
  const heading = headingAbove(el);
  if (!texts.length && !attrs.length && !parents.length && !before && !after && !heading) return undefined;
  return {
    ...(texts.length ? { texts } : {}),
    ...(attrs.length ? { attrs } : {}),
    ...(parents.length ? { parents } : {}),
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
    ...(heading ? { heading } : {}),
  };
}

/** The text of the nearest heading before `el` on the page, outside it (2 to 80 characters). */
function headingAbove(el: Element): string | undefined {
  const headings = el.ownerDocument.querySelectorAll("h1, h2, h3, h4, h5, h6");
  for (let i = headings.length - 1; i >= 0; i--) {
    const h = headings[i] as Element;
    if (h.contains(el) || h.closest(SCRIPT_OWN) || !(h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    const text = (h.textContent ?? "").replace(/\s+/g, " ").trim();
    return text.length >= 2 && text.length <= 80 ? text : undefined;
  }
  return undefined;
}

/** How many text nodes Pilot looks through for the texts beside an element. */
const BESIDE_STEPS = 50;

/** The page's nearest text before `el` (or after it, `forward`), outside it: 2 to 80 characters, not a script's or a style's. */
function textBeside(el: Element, forward: boolean): string | undefined {
  const doc = el.ownerDocument;
  if (!doc.body?.contains(el)) return undefined;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  if (forward) {
    // The first node after `el` and all it holds.
    let node: Node | null = el;
    while (node && node !== doc.body && !node.nextSibling) node = node.parentNode;
    if (!node || node === doc.body || !node.nextSibling) return undefined;
    walker.currentNode = node.nextSibling;
    if (node.nextSibling.nodeType !== Node.TEXT_NODE && !walker.nextNode()) return undefined;
  } else {
    walker.currentNode = el;
    if (!walker.previousNode()) return undefined;
  }
  for (let i = 0; i < BESIDE_STEPS; i++) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    if (parent && !parent.closest(`script, style, noscript, template, ${SCRIPT_OWN}`) && text.length >= 2 && text.length <= 80) return text;
    if (!(forward ? walker.nextNode() : walker.previousNode())) return undefined;
  }
  return undefined;
}

/** Short label for the selection overlay, e.g. `button.button--primary`. */
export function shortName(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (el.id) return `${tag}#${el.id}`;
  const cls = el.classList[0];
  return cls ? `${tag}.${cls}` : tag;
}

/**
 * A selector that matches only `el` in its document: `#id` when unique,
 * otherwise tag + a couple of classes per level, with `:nth-of-type()` where
 * siblings would be ambiguous, climbing until the selector is unique.
 */
export function uniqueSelector(el: Element): string {
  const doc = el.ownerDocument;
  const root = el.getRootNode();
  const scope: ParentNode = root instanceof ShadowRoot ? root : doc;
  const isUnique = (selector: string) => {
    try {
      return scope.querySelectorAll(selector).length === 1;
    } catch {
      return false;
    }
  };

  if (el.id && isUnique(`#${CSS.escape(el.id)}`)) return `#${CSS.escape(el.id)}`;

  const parts: string[] = [];
  let current: Element | null = el;
  while (current && current !== doc.documentElement) {
    const parent: Element | null = current.parentElement;
    if (current !== el && current.id && isUnique(`#${CSS.escape(current.id)}`)) {
      parts.unshift(`#${CSS.escape(current.id)}`);
      break;
    }
    parts.unshift(segment(current, parent));
    const selector = parts.join(" > ");
    if (isUnique(selector)) return selector;
    current = parent;
  }
  return parts.join(" > ");
}

function segment(el: Element, parent: Element | null): string {
  const tag = el.tagName.toLowerCase();
  const classes = [...el.classList].slice(0, MAX_CLASSES).map((c) => `.${CSS.escape(c)}`).join("");
  let seg = tag + classes;
  if (parent) {
    const matching = [...parent.children].filter((c) => c.matches(seg));
    if (matching.length > 1) {
      const sameTag = [...parent.children].filter((c) => c.tagName === el.tagName);
      seg += `:nth-of-type(${sameTag.indexOf(el) + 1})`;
    }
  }
  return seg;
}

/**
 * Where `el` is by tags and positions only, from the nearest ancestor with
 * a unique id (else the body): `#react > main > div > article:nth-of-type(1)`
 * (a position where siblings share the tag). Classes left out: they change
 * with a variant, a prop, a state class, and the element is still the one.
 */
export function structuralSelector(el: Element): string {
  const doc = el.ownerDocument;
  const parts: string[] = [];
  let current: Element | null = el;
  while (current && current !== doc.body && current !== doc.documentElement) {
    if (current.id && doc.querySelectorAll(`#${CSS.escape(current.id)}`).length === 1) {
      parts.unshift(`#${CSS.escape(current.id)}`);
      return parts.join(" > ");
    }
    const tag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    const sameTag = parent ? [...parent.children].filter((c) => c.tagName === current?.tagName) : [];
    parts.unshift(sameTag.length > 1 ? `${tag}:nth-of-type(${sameTag.indexOf(current) + 1})` : tag);
    current = parent;
  }
  return ["body", ...parts].join(" > ");
}

/** How far up the copy an element is in is looked for, and how much of its text is kept. */
const MAX_UNIT_LEVELS = 8;
const MAX_UNIT_TEXT = 200;

/** What tells `el` from the others like it (ElementTarget.place). */
export function placeOf(el: Element): NonNullable<ElementTarget["place"]> {
  const doc = el.ownerDocument;
  const counts: number[] = [];
  let unit: { up: number; text: string } | undefined;
  let up = 0;
  for (let e: Element | null = el; e && e !== doc.body && e !== doc.documentElement; e = e.parentElement, up++) {
    const node = e;
    const alike = [...(node.parentElement?.children ?? [])].filter((c) => c.tagName === node.tagName);
    // The nearest copy: one of several made the same (the cards of a list), whatever variant each is.
    if (!unit && up < MAX_UNIT_LEVELS && alike.some((c) => c !== node && madeAlike(c, node))) unit = { up, text: unitText(node) };
    if (node.id && doc.querySelectorAll(`#${CSS.escape(node.id)}`).length === 1) break;
    counts.push(alike.length);
  }
  return { counts: counts.join(), ...(unit ? { unit } : {}) };
}

/** Whether another element on the page is just like `el`: its tag, its classes, its words and those of the copy it's in. */
function hasTwin(el: Element): boolean {
  const classes = [...el.classList];
  const text = textSnippet(el);
  if (!classes.length || !text) return false;
  const like = { tag: el.tagName.toLowerCase(), classes, text, place: placeOf(el) } as ElementTarget;
  return withClasses(el.ownerDocument, classes).some((e) => e !== el && e.tagName === el.tagName && saysTheSame(like, e));
}

/** The elements with these classes and no other. */
function withClasses(doc: Document, classes: readonly string[]): Element[] {
  return [...doc.querySelectorAll(`.${CSS.escape(classes[0] as string)}`)].filter((e) => e.classList.length === classes.length && classes.every((c) => e.classList.contains(c)));
}

function madeAlike(a: Element, b: Element): boolean {
  return (!a.classList.length && !b.classList.length) || [...a.classList].some((c) => b.classList.contains(c));
}

function unitText(el: Element): string {
  return pageTextContent(el).replace(/\s+/g, " ").trim().slice(0, MAX_UNIT_TEXT);
}

/**
 * Whether `e` says what `target` did: its text (its image or link, with none), and the text of the copy it's in
 * (`wrapped`: a level or two higher too, something added around it).
 */
function saysTheSame(target: ElementTarget, e: Element, wrapped = false): boolean {
  const text = textSnippet(e);
  if (text !== target.text) return false;
  const unit = target.place?.unit;
  if (unit) {
    let copy: Element | null = e;
    for (let i = 0; i < unit.up; i++) copy = copy?.parentElement ?? null;
    for (let i = 0; wrapped && i < 2 && copy && unitText(copy) !== unit.text; i++) copy = copy.parentElement;
    if (!copy || unitText(copy) !== unit.text) return false;
  }
  return !!text || !target.context?.attrs || target.context.attrs.join("\n") === (elementContext(e)?.attrs ?? []).join("\n");
}

/**
 * The element a saved target names, on the page now (after a reload, a hot
 * reload, or code synced from elsewhere). Null when none clearly is: a wrong
 * element would be worse than none.
 *
 * 1. By its selector or at its place (`at`, tags and positions only: its
 *    classes changed, a variant picked), saying what it said.
 * 2. Else the one that says it now at another position: a card added before
 *    it, or two swapped. By position alone, an edit went to the next card
 *    (2026-12-23), or stayed there for the card that took its place.
 * 3. Else its words changed. Its place, while nothing was added or removed
 *    around it (`place.counts`), or its selector when it needs no position
 *    (the page's one `h1`). With both changed, it's gone, or not told apart.
 *
 * On another page than the one it was on, none is: `/pricing`'s `main > h1`
 * isn't `/about`'s, though the selector finds it (a comment showed on it, a
 * selection opened there).
 */
export function findTarget(target: ElementTarget, doc: Document = document): Element | null {
  if (!onItsPage(target)) return null;
  const query = (selector: string | undefined): Element[] => {
    if (!selector) return [];
    try {
      return [...doc.querySelectorAll(selector)].filter((e) => e.tagName.toLowerCase() === target.tag);
    } catch {
      return []; // a selector this document can't parse
    }
  };
  const component = target.source?.component;
  const sameText = (e: Element) => !target.text || textSnippet(e) === target.text;
  const sameComponent = (e: Element) => !!component && componentSource(e)?.component === component;
  // Its selector matching several (another element made like it since: the icon above swapped for the same one):
  // the one at its place, as the first would be another's.
  const byPlace = query(target.at)[0];
  const matching = query(target.selector);
  const bySelector = matching.length > 1 && byPlace && matching.includes(byPlace) ? byPlace : matching[0];
  const { place } = target;
  if (place) {
    const says = (e: Element) => saysTheSame(target, e);
    if (bySelector && says(bySelector)) return bySelector;
    if (byPlace && says(byPlace)) return byPlace;
    // At another position: the same path without them, then without its last levels (something wraps it now).
    for (const path of [target.at?.replace(/:nth-of-type\(\d+\)/g, ""), withoutClasses(target.path)]) {
      const saying = query(path).filter((e) => says(e) && (!component || sameComponent(e)));
      if (saying.length === 1) return saying[0] as Element;
    }
    const other = rebuilt(target, doc);
    if (other) return other;
    const held = (e: Element) => placeOf(e).counts === place.counts;
    if (byPlace && held(byPlace) && (byPlace === bySelector || sameText(byPlace) || sameComponent(byPlace))) return byPlace;
    if (bySelector && matching.length === 1 && (held(bySelector) || (!place.unit && !target.selector.includes(":nth-")))) return bySelector;
    return null;
  }
  // Saved before places were kept.
  if (bySelector && sameText(bySelector)) return bySelector;
  if (byPlace && (sameText(byPlace) || sameComponent(byPlace))) return byPlace;
  const candidates = query(withoutClasses(target.path)).filter((e) => sameText(e) && (!component || sameComponent(e)));
  if (candidates.length === 1) return candidates[0] as Element;
  return bySelector ?? null;
}

/**
 * The element `target` was, given another tag (`h2` → `h3`) or wrapped in something since: the only one with its very
 * classes that says what it said; with no classes, the only one in its old parent. Taken as gone, its edit showed
 * nowhere (2026-12-23). Not one with a twin on the page: removed, its edit would go to the twin.
 */
function rebuilt(target: ElementTarget, doc: Document): Element | null {
  if (!target.text || target.place?.twin) return null;
  const says = (e: Element) => saysTheSame(target, e, true);
  const only = (list: Element[]) => (list.length === 1 ? (list[0] as Element) : null);
  if (target.classes.length) {
    const found = withClasses(doc, target.classes).filter(says);
    return only(found.filter((e) => e.tagName.toLowerCase() === target.tag)) ?? only(found);
  }
  const parent = target.at?.split(" > ").slice(0, -1).join(" > ");
  if (!parent) return null;
  try {
    return only([...(doc.querySelector(parent)?.children ?? [])].filter(says));
  } catch {
    return null;
  }
}

/** A path's segments without their classes (`div.row` → `div`), ids kept. */
const withoutClasses = (path: string) =>
  path
    .split(" > ")
    .map((s) => s.replace(/\..*$/, ""))
    .join(" > ");

/** What each followed element last said, and its place (follow), for each target: an edit's and a comment's cross when their cards swap. */
type Seen = Pick<ElementTarget, "text" | "place"> & { next?: string[] };
const lastSeen = new WeakMap<Element, Map<string, Seen>>();

/** How many of the copies after an element's are remembered: removed, one of them is written into its element. */
const NEXT = 3;

/** What the copies after the one `el` is in say. */
function nextTexts(el: Element, place: ElementTarget["place"]): string[] {
  if (!place?.unit) return [];
  let copy: Element | null = el;
  for (let i = 0; i < place.unit.up; i++) copy = copy?.parentElement ?? null;
  const out: string[] = [];
  for (let e = copy?.nextElementSibling; e && out.length < NEXT; e = e.nextElementSibling) if (e.tagName === copy?.tagName) out.push(unitText(e));
  return out;
}

/**
 * The element `target` names now, given the one it was (`element`, still on
 * the page): mostly itself. A framework reuses the elements of a list with no
 * keys: a card added first, React writes it into the first card's element,
 * and an edit on that one is on the new card. So once it says something else:
 * the one that says it now; else itself, while nothing was added or removed
 * around it (its words changed); else none. `own`: an agent of Pilot's is on
 * it, which may do both: still itself then, unless it's clearly another now,
 * the code synced while the agent works: another says what it said, or it says
 * what the next one did (its own was removed).
 */
export function follow(target: ElementTarget, element: Element, own = false): Element | null {
  if (!target.place) return element;
  const now = { text: textSnippet(element), place: placeOf(element) };
  const key = `${target.selector}|${target.at}|${target.text}`;
  const seen = lastSeen.get(element) ?? new Map<string, Seen>();
  const last: ElementTarget & Seen = { ...target, ...(seen.get(key) ?? { text: target.text, place: target.place }) };
  const same = saysTheSame({ ...last, context: undefined }, element);
  let found: Element | null = same ? element : findTarget(last);
  if (own && !same && !(found && found !== element && saysTheSame(last, found, true)))
    found = now.place.unit && last.next?.includes(now.place.unit.text) && now.place.unit.text !== last.place?.unit?.text ? null : element;
  if (found === element) lastSeen.set(element, seen.set(key, { ...now, next: nextTexts(element, now.place) }));
  return found;
}

/** `target`, its element known to be gone (follow): found again by what it says only, never by its place, another's now. */
export function goneFrom(target: ElementTarget): ElementTarget {
  return target.place ? { ...target, place: { ...target.place, counts: "gone" } } : target;
}

/** Whether this is the page `target` was on (one described before pages were kept: taken as such). */
export function onItsPage(target: ElementTarget): boolean {
  return target.page === undefined || samePage(target.page);
}

/**
 * Whether `element`, known as `target`'s and still on the page, still is: on
 * its page, yes; on another, only while it says the same. A framework keeps
 * an element from one page to the next (React reuses `/product/1`'s h1 for
 * `/product/2`), and an app may change the address with the same page showing
 * (a dialog with an address of its own).
 */
export function stillIs(target: ElementTarget, element: Element): boolean {
  return onItsPage(target) || textSnippet(element) === target.text;
}

/**
 * `target` as `element`, known as its, is now, when the elements around it changed; null when they didn't. Kept as it
 * was, a card added and another removed gave the first count again, and its old place was trusted for another card.
 */
export function kept(target: ElementTarget, element: Element): ElementTarget | null {
  if (!target.place) return null;
  const at = structuralSelector(element);
  const place = placeOf(element);
  if (at === target.at && place.counts === target.place.counts) return null;
  const { text: _, ...rest } = target;
  const text = textSnippet(element);
  return {
    ...rest,
    selector: uniqueSelector(element),
    at,
    place: { ...place, ...(target.place.twin ? { twin: true as const } : {}) },
    path: domPath(element),
    tag: element.tagName.toLowerCase(),
    ...(text ? { text } : {}),
  };
}

/** Human-readable path such as `main > section.hero > h1`, last few levels only. */
export function domPath(el: Element): string {
  const segments: string[] = [];
  let current: Element | null = el;
  while (current && current.tagName !== "HTML" && current.tagName !== "BODY") {
    segments.unshift(shortName(current));
    current = current.parentElement;
  }
  if (segments.length === 0) return el.tagName.toLowerCase();
  return segments.slice(-MAX_PATH_SEGMENTS).join(" > ");
}

/** The element's text as the page has it (Pilot's text changes left out: the agent greps the source for it). */
function textSnippet(el: Element): string | undefined {
  const text = pageTextContent(el).replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
}
