import { type ElementTarget, type InnerElement, MAX_INNER } from "@pilot/protocol";
import { currentStyle } from "./currentStyle.ts";
import { domPath, structuralSelector, uniqueSelector } from "./target.ts";

/**
 * The elements inside the ones a `variants` job is about (pilot-variants), numbered after them: what a version
 * restyles, each on its own, as a designer would (the heading's size, the button's look), never the container
 * reaching in with a selector. Page order, each selected element's in turn; up to `max`, the rest counted.
 */

/** Not part of how it looks: never listed. */
const SKIP = new Set(["script", "style", "link", "meta", "template", "noscript", "br", "wbr", "source", "track", "pilot-root"]);
/** A line of text at most, for an element's own words. */
const MAX_TEXT = 60;

export function innerElements(selected: readonly Element[], max = MAX_INNER): { inside: InnerElement[]; more: number } {
  const inside: InnerElement[] = [];
  let more = 0;
  let next = selected.length + 1;
  const walk = (parent: Element, of: number) => {
    for (const child of parent.children) {
      // Selected too: numbered as a selected element, with its own.
      if (selected.includes(child) || SKIP.has(child.localName) || !shown(child)) continue;
      if (inside.length >= max) {
        more += 1 + countShown(child);
        continue;
      }
      const n = next++;
      inside.push({ n, in: of, target: innerTarget(child) });
      // An icon is one thing: its paths aren't styled apart.
      if (child.localName !== "svg") walk(child, n);
    }
  };
  selected.forEach((element, i) => walk(element, i + 1));
  return { inside, more };
}

/** Rendered: `display: none` isn't (nor what's in it). */
function shown(element: Element): boolean {
  return getComputedStyle(element).display !== "none";
}

function countShown(element: Element): number {
  if (element.localName === "svg") return 0;
  let n = 0;
  for (const child of element.children) if (!SKIP.has(child.localName) && shown(child)) n += 1 + countShown(child);
  return n;
}

/**
 * How to find an inner element again (its selector, where it is) and its style now, its own only (inherited type
 * is its parent's, said there), without where each value comes from: the job is to design, the code comes later.
 */
function innerTarget(element: Element): ElementTarget {
  const style = currentStyle(element)
    .filter((st) => st.source?.kind !== "inherited")
    .map(({ property, value, computed }) => ({ property, value, ...(computed ? { computed } : {}) }));
  const text = ownText(element);
  return {
    selector: uniqueSelector(element),
    at: structuralSelector(element),
    path: domPath(element),
    tag: element.localName,
    classes: [...element.classList],
    ...(text ? { text } : {}),
    ...(style.length ? { style } : {}),
  };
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
