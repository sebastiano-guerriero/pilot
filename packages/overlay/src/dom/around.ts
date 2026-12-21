import { type AroundEntry, type AroundPaint, MAX_AROUND } from "@pilot/protocol";
import { type Declared, declaredValues, isFromReset } from "./declared.ts";
import { elementName } from "./name.ts";
import { withoutZoom } from "./pageZoom.ts";
import { describeElement, isEditable } from "./target.ts";
import { elementsAt } from "./underPointer.ts";

/**
 * pilot-find-element's list (FindRequest.around): the elements the designer may mean, around what they selected,
 * with what each paints as its CSS declares it, so the agent can say which one it is from the page, without reading
 * the code (the owner's call, 2026-12-21: the agent finds it, not Pilot from the words; this keeps it quick).
 *
 * In this order, numbered so: the selection's ancestors from the page (`<body>`) down, the selected ones, what's
 * inside them (an icon's shapes only when it's the one selected), the first one's siblings, and what else is on
 * screen at its middle (`elementsAt`: an overlay, a backdrop, what a click goes through). Up to `max`; what's inside
 * gives way first, counted.
 */

/** Not drawn: never listed. */
const SKIP = new Set(["script", "style", "link", "meta", "template", "noscript", "br", "wbr", "source", "track", "head", "pilot-root"]);
/** What an SVG defines rather than draws. */
const SVG_UNDRAWN = new Set(["defs", "title", "desc", "metadata", "clipPath", "mask", "linearGradient", "radialGradient", "pattern", "filter", "symbol", "marker"]);
/** What an element paints, the properties a designer looks for ("the shadow", "the gradient", "the rounded one"). */
const PAINT = [
  "background-color",
  "background-image",
  "box-shadow",
  "text-shadow",
  "filter",
  "backdrop-filter",
  "opacity",
  "border-radius",
  "border-top-width",
  "border-top-color",
  "outline-style",
  "mask-image",
  "clip-path",
  "color",
  "transform",
  "mix-blend-mode",
];
/** A line of text at most, for an element's own words and a value. */
const MAX_TEXT = 60;
const MAX_VALUE = 120;

export function aroundSelection(selected: readonly Element[], nameAttributes: readonly string[] = [], max = MAX_AROUND): { around: AroundEntry[]; more: number } {
  const first = selected[0];
  if (!first) return { around: [], more: 0 };
  const seen = new Set<Element>();
  // `walked`: found by walking down from a shown element, its own display checked on the way (a whole page's worth).
  const take = (elements: Iterable<Element>, relation: AroundEntry["relation"], walked = false) => {
    const out: Array<{ element: Element; relation: AroundEntry["relation"] }> = [];
    for (const element of elements) {
      if (seen.has(element) || !(walked || shown(element))) continue;
      seen.add(element);
      out.push({ element, relation });
    }
    return out;
  };
  const ancestors: Element[] = [];
  for (let el = first.parentElement; el && el !== document.documentElement; el = el.parentElement) ancestors.unshift(el);
  const a = take(ancestors, "ancestor");
  const s = take(selected, "selected");
  // Inside, in page order; an icon's shapes only inside a selected icon (as pilot-name-elements lists them).
  const inner: Element[] = [];
  const walk = (parent: Element, icon: boolean) => {
    if (parent.localName === "svg" && !icon) return;
    for (const child of parent.children) {
      if (selected.includes(child) || !drawn(child) || getComputedStyle(child).display === "none") continue;
      inner.push(child);
      walk(child, icon);
    }
  };
  for (const element of selected) walk(element, element instanceof SVGElement);
  const i = take(inner, "inside", true);
  const siblings = first.parentElement ? [...first.parentElement.children].filter((c) => c !== first) : [];
  const sib = take(siblings, "sibling");
  // At its middle, as the designer sees it (Pilot's zoom left out: dom/pageZoom.ts).
  const under = withoutZoom(() => {
    const box = first.getBoundingClientRect();
    return box.width && box.height ? elementsAt(box.left + box.width / 2, box.top + box.height / 2) : [];
  });
  const u = take(under, "under");
  // What's inside gives way, past the cap: the rest say where the selection is.
  const room = Math.max(0, max - a.length - s.length - sib.length - u.length);
  const listed = [...a, ...s, ...i.slice(0, room), ...sib, ...u].slice(0, max);
  const more = i.length - Math.min(i.length, room);
  return { around: listed.map(({ element, relation }) => entryOf(element, relation, nameAttributes)), more };
}

/** Something that can draw: not a script, a style, an SVG's definitions. */
function drawn(element: Element): boolean {
  return isEditable(element) && !SKIP.has(element.localName) && !SVG_UNDRAWN.has(element.localName);
}

/** Something to list: drawn, and shown (`display: none` isn't, nor its content). */
function shown(element: Element): boolean {
  if (!drawn(element)) return false;
  for (let el: Element | null = element; el; el = el.parentElement) if (getComputedStyle(el).display === "none") return false;
  return true;
}

function entryOf(element: Element, relation: AroundEntry["relation"], nameAttributes: readonly string[]): AroundEntry {
  const name = elementName(element, nameAttributes);
  const text = ownText(element);
  const paints = paintsOf(element);
  return {
    target: describeElement(element),
    relation,
    tag: element.localName,
    classes: [...element.classList],
    ...(name !== element.tagName.toLowerCase() ? { name } : {}),
    ...(text ? { text } : {}),
    ...(paints.length ? { paints } : {}),
  };
}

/** What it declares of PAINT: as it is now, then what hover changes, then its `::before` and `::after`, when they're there. */
export function paintsOf(element: Element): AroundPaint[] {
  const own = (found: Declared | null | undefined, property: string) => (found && !isFromReset(found, property) ? found.value.trim() : "");
  const base = declaredValues(element, PAINT);
  const out: AroundPaint[] = [];
  for (const property of PAINT) {
    const value = own(base[property], property);
    if (value) out.push({ property, value: cut(value) });
  }
  const hover = declaredValues(element, PAINT, ["hover"]);
  for (const property of PAINT) {
    const value = own(hover[property], property);
    if (value && value !== own(base[property], property)) out.push({ property, value: cut(value), state: "hover" });
  }
  for (const state of ["before", "after"] as const) {
    const pseudo = declaredValues(element, ["content", ...PAINT], [state]);
    if (!own(pseudo.content, "content") || own(pseudo.content, "content") === "none") continue;
    for (const property of PAINT) {
      const value = own(pseudo[property], property);
      if (value) out.push({ property, value: cut(value), state });
    }
  }
  return out;
}

const cut = (value: string) => (value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE - 1)}…` : value);

/** Its own words (its text nodes, not its children's), on one line. */
function ownText(element: Element): string | undefined {
  const text = [...element.childNodes]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return undefined;
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
}
