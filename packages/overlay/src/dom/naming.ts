import { MAX_NAMING, type NamingEntry } from "@pilot/protocol";
import { elementName } from "./name.ts";

/**
 * pilot-name-elements' outline (NameRequest.outline): the selected elements and what's inside them, in page order,
 * each with the name Pilot shows for it (`elementName()`: a component's, `#id`, a naming attribute, a field's
 * `name`), none where it shows just the tag: those the agent names. Up to `max`, the rest counted.
 *
 * An icon is one thing in what's around it: its shapes are listed only when it's what was selected (or a part of
 * one: a group, a path), so running it on an icon names its paths (the owner's ask, 2026-12-21), and running it on a
 * card doesn't list every icon's.
 */

/** Not markup the designer picks: never listed. */
const SKIP = new Set(["script", "style", "link", "meta", "template", "noscript", "br", "wbr", "source", "track", "pilot-root"]);
/** Inline text formatting: part of a sentence, not a thing to name. */
const PHRASING = new Set(["strong", "em", "b", "i", "u", "s", "small", "sub", "sup", "mark", "abbr", "code", "kbd"]);
/** What an SVG defines rather than draws (gradients, clips, masks…), and its text for readers: not named. */
const SVG_UNDRAWN = new Set(["defs", "title", "desc", "metadata", "clipPath", "mask", "linearGradient", "radialGradient", "pattern", "filter", "symbol", "marker"]);
/** A line of text at most, for an element's own words. */
const MAX_TEXT = 60;

export function namingOutline(
  selected: readonly Element[],
  nameAttributes: readonly string[] = [],
  max = MAX_NAMING,
): { outline: NamingEntry[]; more: number } {
  const outline: NamingEntry[] = [];
  let more = 0;
  const add = (element: Element, depth: number) => {
    if (outline.length >= max) {
      more += 1;
      return;
    }
    const name = elementName(element, nameAttributes);
    const text = ownText(element);
    outline.push({
      depth,
      tag: element.localName,
      classes: [...element.classList],
      ...(text ? { text } : {}),
      ...(name !== element.tagName.toLowerCase() ? { name } : {}),
    });
  };
  // `icon`: inside an SVG that was selected, or one a selected part is in, whose shapes are listed.
  const walk = (parent: Element, depth: number, icon: boolean) => {
    if (parent.localName === "svg" && !icon) return;
    for (const child of parent.children) {
      if (selected.includes(child) || !listed(child)) continue;
      add(child, depth);
      walk(child, depth + 1, icon);
    }
  };
  for (const element of selected) {
    add(element, 0);
    walk(element, 1, element instanceof SVGElement);
  }
  return { outline, more };
}

/** Shown, and something to name: `display: none` isn't (nor what's in it), nor a `<strong>` in a sentence. */
function listed(element: Element): boolean {
  return !SKIP.has(element.localName) && !PHRASING.has(element.localName) && !SVG_UNDRAWN.has(element.localName) && getComputedStyle(element).display !== "none";
}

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
