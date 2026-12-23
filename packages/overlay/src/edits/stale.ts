import type { ElementState, StaleChange, WidthRange } from "@pilot/protocol";
import { relaxSelector } from "../dom/conditionSelectors.ts";
import { conditionFound, declarationsOf } from "../dom/declared.ts";
import { textRunOf } from "../dom/text.ts";
import { fileTokensNow } from "../dom/tokens.ts";
import { attributeOf } from "../dom/attributes.ts";
import type { Condition } from "./condition.ts";

/**
 * A change that can't work anymore: the code took away what it relied on while it wasn't sent (a sync, another
 * branch). The grid it set the `gap` of, the modifier's parent, the token it uses. The agent is told, or it writes
 * CSS that does nothing, or brings the old layout back for it (the owner's ask, 2026-12-23).
 */

/** What a change relied on when it was made (Entry.made). Plain data, saved with the history. */
export interface Made {
  /** The layout its property needs, as it was: `display: grid`. */
  layout?: string;
  /** What the tokens it uses came to: `{ "--color-brand": "#e11d48" }`. */
  tokens?: Record<string, string>;
  /** Its modifier fitted the element: its parent was there. */
  fits?: true;
  /** A base value's: the values the project set for some widths (bandsOf). */
  bands?: string;
  /** A text's: how many elements were among the element's words (partsOf). */
  parts?: number;
}

type Change = { property: string; value: string; removal?: unknown; widths?: WidthRange; states?: ElementState[]; condition?: Condition };

const names = (text: string) => new Set(text.split(" "));
const FLEX_OR_GRID = names("gap row-gap column-gap align-items justify-content");
const GRID = names("justify-items grid-template grid-template-columns grid-template-rows grid-template-areas grid-auto-flow grid-auto-columns grid-auto-rows");
const FLEX = names("flex-direction flex-wrap flex-flow");
const FLEX_OR_GRID_ITEM = names("align-self order");
const GRID_ITEM = names("justify-self grid-area grid-column grid-column-start grid-column-end grid-row grid-row-start grid-row-end");
const FLEX_ITEM = names("flex flex-grow flex-shrink flex-basis");
const POSITIONED = names("top right bottom left inset inset-block inset-inline inset-block-start inset-block-end inset-inline-start inset-inline-end");

/** The layout `property` needs to do anything, as the element has it now, and whether it does; null when it needs none, or it isn't shown. */
export function layoutFor(element: Element, property: string): { now: string; works: boolean } | null {
  // Pilot's zoom changes neither of the three read.
  const read = (e: Element | null) => (e ? getComputedStyle(e) : null);
  const inside = (style: CSSStyleDeclaration | null, kinds: RegExp, whose: string) => {
    if (!style || style.display === "none" || style.display === "contents" || !style.display) return null;
    return { now: `${whose}\`display: ${style.display}\``, works: kinds.test(style.display) };
  };
  if (FLEX_OR_GRID.has(property)) {
    const style = read(element);
    // Columns have a gap too.
    if (/gap/.test(property) && style && (/\d/.test(style.columnCount) || /\d/.test(style.columnWidth))) return { now: "columns", works: true };
    return inside(style, /flex|grid/, "");
  }
  if (GRID.has(property)) return inside(read(element), /grid/, "");
  if (FLEX.has(property)) return inside(read(element), /flex/, "");
  if (FLEX_OR_GRID_ITEM.has(property)) return inside(read(element.parentElement), /flex|grid/, "its parent ");
  if (GRID_ITEM.has(property)) return inside(read(element.parentElement), /grid/, "its parent ");
  if (FLEX_ITEM.has(property)) return inside(read(element.parentElement), /flex/, "its parent ");
  if (POSITIONED.has(property)) {
    const style = read(element);
    return style?.position && style.display !== "none" ? { now: `\`position: ${style.position}\``, works: style.position !== "static" } : null;
  }
  return null;
}

/** The variables `value` uses that the page defines, with what they come to; the project's file tokens aside (Pilot defines those). */
function tokensIn(element: Element, value: string): Record<string, string> {
  const files = new Set(fileTokensNow().map((t) => t.name));
  const used = [...new Set([...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string))].filter((n) => !files.has(n));
  if (!used.length) return {};
  const style = getComputedStyle(element);
  return Object.fromEntries(used.flatMap((n) => { const v = style.getPropertyValue(n).trim(); return v ? [[n, v]] : []; }));
}

/** Whether something on the page is as the condition's selector wants it, its states and attributes aside: `.card:hover &` needs a `.card` around the element. */
function fitsNow(element: Element, condition: Condition): boolean {
  if (!condition.selector) return true;
  try {
    return element.matches(relaxSelector(condition.selector.replace(/&/g, ":is(*)")));
  } catch {
    return true; // a selector this browser can't read: not said gone
  }
}

/** The project's values of `property` for some widths, as text to compare: one added, changed or gone is the code changing it too. */
function bandsOf(element: Element, property: string, states?: readonly ElementState[]): string {
  return declarationsOf(element, property, states)
    .filter((d) => d.media && /width/.test(d.media))
    .map((d) => `${d.media}: ${d.declared.value}`)
    .join("; ");
}

/** How many elements are among an element's words: with another number, its text is cut up otherwise (`the <b>week</b>`). */
export const partsOf = (element: Element): number => element.children.length;

/** What `change` relies on, for Entry.made. `layout`: not with layout changes of Pilot's own around, that undoing would take away. */
export function madeWith(element: Element, change: Change, layout: boolean): Made | undefined {
  const { property, value, condition, widths, states } = change;
  if (textRunOf(property) !== null) return { parts: partsOf(element) };
  if (attributeOf(property) || change.removal) return undefined;
  const at = layout ? layoutFor(element, property) : null;
  const tokens = tokensIn(element, value);
  const bands = widths || condition ? "" : bandsOf(element, property, states);
  const made: Made = {
    ...(at?.works ? { layout: at.now } : {}),
    ...(Object.keys(tokens).length ? { tokens } : {}),
    ...(condition?.selector && fitsNow(element, condition) ? { fits: true as const } : {}),
    ...(bands ? { bands } : {}),
  };
  return Object.keys(made).length ? made : undefined;
}

/** Whether the project's values for some widths changed since `made` (a base value's). */
export function bandsChanged(element: Element, change: Change & { was?: unknown; made?: Made }): boolean {
  if (change.widths || change.condition || change.removal || change.was === undefined) return false;
  return bandsOf(element, change.property, change.states) !== (change.made?.bands ?? "");
}

/** The tokens it uses that the page doesn't define anymore, with what they came to. */
export function lostTokens(element: Element, made: Made | undefined): Record<string, string> | null {
  if (!made?.tokens) return null;
  const style = getComputedStyle(element);
  const lost = Object.entries(made.tokens).filter(([name]) => !style.getPropertyValue(name).trim());
  return lost.length ? Object.fromEntries(lost) : null;
}

/** `value` with what its lost tokens came to as their fallbacks: the page keeps showing what the designer picked. */
export function withLost(value: string, made: Made | undefined): string {
  return value.replace(/var\(\s*(--[\w-]+)\s*\)/g, (all, name: string) => (made?.tokens?.[name] ? `var(${name}, ${made.tokens[name]})` : all));
}

/** Whether a text's element is cut up otherwise than when it was edited. */
export function cutOtherwise(element: Element, made: Made | undefined): boolean {
  return made?.parts !== undefined && partsOf(element) !== made.parts;
}

/** What the code took away from under `change`, for the agent; undefined when it still can work. */
export function staleNow(element: Element, change: Change & { made?: Made }): StaleChange | undefined {
  const { made, property, condition } = change;
  const at = made?.layout ? layoutFor(element, property) : null;
  const gone = !!condition?.selector && !!made?.fits && !fitsNow(element, condition);
  const unused = !gone && !!condition?.project && !conditionFound(element, condition, change.states, change.widths);
  const tokens = lostTokens(element, made);
  const stale: StaleChange = {
    ...(at && !at.works ? { layout: { was: made?.layout as string, now: at.now } } : {}),
    ...(gone ? { condition: "gone" as const } : unused ? { condition: "unused" as const } : {}),
    ...(tokens ? { tokens } : {}),
  };
  return Object.keys(stale).length ? stale : undefined;
}
