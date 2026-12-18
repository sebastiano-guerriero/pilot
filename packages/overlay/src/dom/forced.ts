import type { ElementState } from "@pilot/protocol";
import { conditionKey } from "../edits/condition.ts";
import { stateSelector } from "../edits/states.ts";
import { type MatchedRule, conditionalRules, matchedRules, specificity } from "./declared.ts";
import { schemeOf, schemeParts } from "./scheme.ts";
import { skippedProperties } from "./excluded.ts";
import { forgetWritten, rememberWritten, withoutProperties, writtenDeclarations } from "./written.ts";

/**
 * A condition forced on (force state: the owner's call, 2026-11-29, as the browser's developer tools force a
 * state), in the page's own CSS: the project's rules for it hold for the element, as if the condition held, and
 * the cascade does the rest, with every value the project has under it, its breakpoints and its order. Each of
 * the project's rules for the condition that styles the element gets a copy right after it (after the piece of
 * the stylesheet it's in, in the same layer), for this element only, its condition taken out and its
 * specificity kept:
 *
 *     .group-hover\:text-violet-400 { &:is(:where(.group):hover *) { @media (hover: hover) { color: … } } }
 *     @media (hover: hover) { :where([data-pilot-edit="3"]):not(.pilot-never):not(.pilot-never) { color: … } }
 *
 * The condition's own media and container queries are left out too (it holds); its widths, the element's own
 * states and the device's capability (`hover: hover`) stay. A forced state is the same (the owner's call,
 * 2026-12-18: every pill's interaction states can be forced, not only its condition): the element's own rules for
 * it (`.btn:hover`, `md:hover:`) get a copy without it, its other states kept (`.btn:hover:focus`, hover forced,
 * still needs focus). Pilot's changes under the condition then sit beside
 * the copies (dom/anchored.ts), as they sit beside the project's rules when it isn't forced. Before, forced
 * changes went in Pilot's layer, `!important`, over every rule of the project's, its breakpoints too, and showed
 * nothing else of the project's under the condition. In the browser's copy of the stylesheet only (CSSOM),
 * never the project's files; a field the element clears there (dom/excluded.ts) is left out of the copy.
 */

/**
 * A pill forced on for an element (its preview id): its condition's CSS and its interaction states (hover, focus…).
 * The project's rules for them are copied.
 */
export interface ForcedRequest {
  element: Element;
  id: number;
  condition?: { selector?: string; media?: string; container?: string };
  states: readonly ElementState[];
}

interface Copy {
  element: Element;
  /** The project's declarations copied. */
  original: CSSStyleDeclaration;
  /** What Pilot inserted (to take it away), and the copy's declarations (what changes sit beside). */
  rule: CSSRule;
  style: CSSStyleDeclaration;
  text: string;
}

const copies = new Map<string, Copy>();
const styleIds = new WeakMap<CSSStyleDeclaration, number>();
let nextStyleId = 1;
const styleId = (style: CSSStyleDeclaration) => {
  let id = styleIds.get(style);
  if (id === undefined) styleIds.set(style, (id = nextStyleId++));
  return id;
};

/** The elements with a forced condition shown now (they carry their preview id). */
export function forcedElements(): Element[] {
  return [...new Set([...copies.values()].map((c) => c.element))];
}

/**
 * Show `requests` in the page's CSS and take away what's no longer asked for. With `check`, each copy is made
 * again when the project's rule changed under it (a hot reload). Returns whether anything changed (Pilot's
 * changes beside the copies are then placed again).
 */
export function renderForced(requests: ForcedRequest[], check: boolean): boolean {
  const wanted = new Map<string, { element: Element; rule: MatchedRule; states: readonly ElementState[]; text: string; remove: string[] }>();
  const want = (request: ForcedRequest, rule: MatchedRule, ruleStates: readonly ElementState[]) => {
    // The forced states hold: the copy keeps only the rule's other states (`.btn:hover:focus`, hover forced: `:focus`).
    const states = ruleStates.filter((s) => !request.states.includes(s));
    const { text, remove } = copyText(rule, request, states);
    wanted.set(`${request.id}|${styleId(rule.style)}|${states.join(",")}`, { element: request.element, rule, states, text, remove });
  };
  for (const request of requests) {
    if (!request.element.isConnected) continue;
    if (request.condition) {
      const key = conditionKey({ words: "", ...request.condition });
      for (const found of conditionalRules(request.element)) {
        if (conditionKey(found.condition) !== key) continue;
        for (const rule of found.rules) want(request, rule, found.states);
      }
    }
    // The element's own rules for a forced state (`.btn:hover`, `md:hover:`, `hover:before:`), at any width: the copy
    // keeps its widths.
    if (request.states.length)
      for (const rule of matchedRules(request.element, { states: [], mode: "any" }, { anyMedia: true }))
        if (rule.states?.some((s) => request.states.includes(s))) want(request, rule, rule.states ?? []);
  }
  let changed = false;
  for (const [key, copy] of copies) {
    const want = wanted.get(key);
    if (want && want.element === copy.element && want.text === copy.text && live(copy.rule) && live(unitOf(copy.original) ?? copy.rule)) continue;
    remove(copy.rule);
    copies.delete(key);
    changed = true;
  }
  for (const [key, want] of wanted) {
    if (copies.has(key)) continue;
    const unit = unitOf(want.rule.style);
    const container = unit && containerOf(unit);
    if (!unit || !container) continue;
    const placed = insert(container, want.text, indexIn(container, unit) + 1);
    if (!placed) continue;
    rememberWritten(placed.rule, want.text);
    for (const property of want.remove) placed.style.removeProperty(property);
    forgetWritten(placed.style, want.remove);
    copies.set(key, { element: want.element, original: want.rule.style, ...placed, text: want.text });
    changed = true;
  }
  void check;
  return changed;
}

/** The copy of the project's `declarations` that holds for `element` while its condition is forced, else null. */
export function forcedCopyFor(declarations: CSSStyleDeclaration, element: Element): CSSStyleDeclaration | null {
  for (const copy of copies.values()) if (copy.original === declarations && copy.element === element && live(copy.rule)) return copy.style;
  return null;
}

/**
 * The copy's text: the at-rules around the project's rule (its widths, the device's capability), the
 * condition's own left out; the element's selector, its own states after it, at the rule's specificity; and the
 * rule's declarations, without what the element clears there. Every one it clears, the copy is still made, empty:
 * Pilot's changes under the condition go beside it (dom/anchored.ts), and without it they went beside the rule's
 * condition, which doesn't hold, so forcing showed nothing (the owner hit it, 2026-12-15: a light's hover rule,
 * its `top` cleared and a translate set there).
 */
function copyText(rule: MatchedRule, request: ForcedRequest, states: readonly ElementState[]): { text: string; remove: string[] } {
  // As written: what CSSOM can't give back (a var() shorthand a longhand follows) goes into the copy too. What the
  // element clears is left out of that text, or, where it can't be (a var() shorthand setting it among others), taken
  // out through CSSOM once the copy is in.
  const written = writtenDeclarations(rule.style);
  const skipped = skippedProperties(rule.style, request.element);
  const without = withoutProperties(written, skipped);
  const declarations = (without ?? written).trim();
  const remove = without === null ? skipped : [];
  const selector = forcedSelector(rule.selector, request.id, states);
  let text = `${selector} { ${declarations} }`;
  const media = new Set(splitAnd(request.condition?.media ?? ""));
  for (const head of wrappersOf(rule.style)) {
    // The condition's own: it holds.
    if (head.kind === "container" && request.condition?.container) continue;
    if (head.kind === "media") {
      const parts = splitAnd(head.condition).filter((p) => !media.has(p));
      if (!parts.length) continue;
      text = `@media ${parts.join(" and ")} { ${text} }`;
      continue;
    }
    text = `${head.text} { ${text} }`;
  }
  return { text, remove };
}

/**
 * For the element only (its preview id), with its own states, at `original`'s specificity: what the project's
 * selector would weigh if its condition held, so the copy wins and loses where the rule would.
 */
export function forcedSelector(original: string, id: number, states: readonly ElementState[]): string {
  const own = `:where([data-pilot-edit="${id}"])`;
  // A color scheme the project writes as a class stays (`dark:group-hover:`: dark only); as a media query, it's
  // among the rule's at-rules. Without it, the copy applied in light mode too (the differential test, 2026-11-29).
  const scheme = schemeParts(schemeOf(states));
  const tail = `${scheme.media ? "" : scheme.selector}${stateSelector(states)}`;
  return `${own}${padding(original, `${own}${tail}`)}${tail}`;
}

/** Selectors that always match, adding what `selector` weighs more than `than` (ids, classes, types). */
export function padding(selector: string, than: string): string {
  const [a, b, c] = specificity(selector);
  const [x, y, z] = specificity(than);
  return [
    ...Array<string>(Math.max(0, a - x)).fill(":not(#pilot-never)"),
    ...Array<string>(Math.max(0, b - y)).fill(":not(.pilot-never)"),
    ...Array<string>(Math.max(0, c - z)).fill(":not(pilot-never)"),
  ].join("");
}

/**
 * The copy for `element` placed right after `unit` (a piece of the stylesheet with one of the project's rules for
 * a forced condition), else null: a rule of Pilot's own that belongs after that rule goes after its copy too.
 */
export function forcedCopyAfter(unit: CSSRule, element: Element): CSSRule | null {
  for (const copy of copies.values()) if (copy.element === element && unitOf(copy.original) === unit && live(copy.rule)) return copy.rule;
  return null;
}

/** The at-rules between a declaration block and the stylesheet or layer, innermost first (nesting's style rules skipped: the selector is resolved). */
function wrappersOf(style: CSSStyleDeclaration): Array<{ kind: "media" | "container" | "other"; condition: string; text: string }> {
  const out: Array<{ kind: "media" | "container" | "other"; condition: string; text: string }> = [];
  let rule = style.parentRule as (CSSRule & { selectorText?: string; conditionText?: string; media?: MediaList }) | null;
  while (rule && rule.constructor.name !== "CSSLayerBlockRule") {
    if (rule.selectorText === undefined && rule.constructor.name !== "CSSNestedDeclarations") {
      const head = rule.cssText.slice(0, rule.cssText.indexOf("{")).trim();
      const kind = head.startsWith("@media") ? "media" : head.startsWith("@container") ? "container" : "other";
      const condition = kind === "media" ? (rule.media?.mediaText ?? head.replace(/^@media\s*/, "")) : head;
      out.push({ kind, condition, text: head });
    }
    rule = rule.parentRule as typeof rule;
  }
  return out;
}

/** A media condition's parts joined by a top-level `and`. */
function splitAnd(media: string): string[] {
  return media
    .split(/\s+and\s+(?![^(]*\))/i)
    .map((p) => p.trim())
    .filter(Boolean);
}

type Container = { cssRules: CSSRuleList; insertRule(text: string, index?: number): number; deleteRule(index: number): void };
const containerOf = (rule: CSSRule): Container | null => (rule.parentRule as unknown as Container | null) ?? (rule.parentStyleSheet as unknown as Container | null);
const indexIn = (container: Container, rule: CSSRule) => Array.from(container.cssRules).indexOf(rule);

/** The piece of the stylesheet a declaration block is in: its rule with what it's nested in, up to a layer (dom/anchored.ts's unitOf). */
function unitOf(declarations: CSSStyleDeclaration): CSSRule | null {
  let rule = declarations.parentRule;
  while (rule?.parentRule && rule.parentRule.constructor.name !== "CSSLayerBlockRule") rule = rule.parentRule;
  return rule ?? null;
}

function live(rule: CSSRule): boolean {
  const sheet = rule.parentStyleSheet;
  if (!sheet) return false;
  const owner = sheet.ownerNode as (Node & { sheet?: CSSStyleSheet | null }) | null;
  if (owner && (!owner.isConnected || owner.sheet !== sheet)) return false;
  const container = containerOf(rule);
  return !!container && indexIn(container, rule) >= 0;
}

function remove(rule: CSSRule) {
  const container = containerOf(rule);
  if (!container) return;
  const index = indexIn(container, rule);
  if (index < 0) return;
  try {
    container.deleteRule(index);
  } catch {
    // Its sheet went away meanwhile.
  }
}

function insert(container: Container, text: string, index: number): { rule: CSSRule; style: CSSStyleDeclaration } | null {
  try {
    const at = container.insertRule(text, index);
    let rule = container.cssRules[at] as (CSSRule & { style?: CSSStyleDeclaration; cssRules?: CSSRuleList }) | undefined;
    const outer = rule;
    // The style rule inside the at-rules written around it.
    while (rule && !rule.style && rule.cssRules?.length) rule = rule.cssRules[0] as typeof rule;
    return outer && rule?.style ? { rule: outer, style: rule.style } : null;
  } catch {
    return null;
  }
}
