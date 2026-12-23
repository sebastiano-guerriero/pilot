import { type ElementState, type WidthRange, isPseudoElement } from "@pilot/protocol";
import { conditionKey } from "../edits/condition.ts";
import { stateSelector } from "../edits/states.ts";
import { longhandsOf } from "../css/longhands.ts";
import { mediaRange } from "./breakpoints.ts";
import { type MatchedRule, type Placed, baseValue, beats, conditionalRules, declarationsOf, isFromReset, isUniversal, matchedRules, subjectStates, conditionFound, conditionValue, mediaOf } from "./declared.ts";
import { copyFor } from "./excluded.ts";
import { forcedCopyAfter, forcedCopyFor, padding } from "./forced.ts";
import { conditionOfSelector, staticSubject } from "./conditionSelectors.ts";
import { schemeOf, schemeParts } from "./scheme.ts";

/**
 * Pilot's changes shown in the page's own CSS (the owner's call, 2026-11-26):
 * not over it, in a layer of `!important` rules that beat every rule of the
 * project's, but among its rules, where the agent will write them, so the
 * browser's cascade shows what the code will. Pilot builds on what's there.
 *
 * - **Beside the project's own rule** for the same widths and states, when
 *   it has one: the base value (`pt-4`, no media query, no state), its
 *   `md:pt-3` for "from 768px", its `:hover` rule for hover. Nested in that
 *   rule (`&`: its selector and specificity), right after its declarations,
 *   so whatever came after it still does (`.md\:pt-3` after `.pt-4`, focus
 *   after hover):
 *
 *       .pt-4 { padding-top: 1rem; &:where([data-pilot-edit="3"]) { padding-top: 20px; } }
 *
 * - **A rule of its own** otherwise (a breakpoint or a state the project has
 *   no rule for here), placed where the project's would go: a "from" width
 *   after the project's smaller "from" breakpoints for the property and
 *   before its larger ones (mobile first), a "to" width after the larger
 *   "to" ones (desktop first), a range after every rule overlapping it (it's
 *   meant to win in it), a state right after the element's base rule (the
 *   project's other states, later, still win when they apply):
 *
 *       @media (min-width: 900px) { :is(.card):where([data-pilot-edit="3"]) { padding: 24px; } }
 *       :is(.btn):where([data-pilot-edit="3"]):hover { background: red; }
 *
 * - **By the element's own rules** when the project has nothing for the
 *   property (or the condition): right after the element's last rule, where
 *   the agent would add it (ownSpot, anchorOf).
 *
 * The browser's in-memory copy of the stylesheet only (CSSOM), never the
 * project's files. An element nothing of the page's matches, and a removal
 * for a state (`revert-layer`, which only means something in Pilot's layer),
 * have nothing to sit among: the caller shows them in its layer.
 *
 * The page can drop or move what Pilot leaned on: a hot reload replaces a
 * stylesheet (Pilot's rule goes with the old one), and a component restyled
 * with other props gets another class (CSS-in-JS). `check` looks for both,
 * and places the rule again.
 */

/** What to show: one change, with the element's preview id. */
export interface AnchorRequest {
  element: Element;
  property: string;
  /** The declaration, as written: `padding-top: 20px;`. */
  text: string;
  id: number;
  widths?: WidthRange;
  states?: ElementState[];
  /**
   * A condition's CSS (edits/condition.ts): beside the project's own rule for it, else a rule of its own by the
   * element's rules, written with the condition's CSS.
   */
  condition?: { selector?: string; media?: string; container?: string };
  /**
   * The condition forced on (force state, dom/forced.ts): beside the copy of the project's rule that holds for the
   * element, else a rule of its own by the element's rules, without the condition's CSS (it holds).
   */
  forced?: boolean;
  /**
   * Its states forced on (force state, dom/forced.ts), among `states`: as its condition, beside the copy of the
   * project's rule for them that holds for the element, else a rule of its own without them (at their weight).
   */
  forcedStates?: ElementState[];
}

/** Whether something of the request is forced: it goes beside the copies of the project's rules that hold (dom/forced.ts). */
const isForced = (r: AnchorRequest) => !!r.forced || !!r.forcedStates?.length;

/** The request's states that still have to hold on the page (the forced ones hold). */
const shownStates = (r: AnchorRequest) => (r.forcedStates?.length ? (r.states ?? []).filter((s) => !r.forcedStates?.includes(s)) : r.states);

/** What the forced states weighed (a pseudo-class each), so the rule wins and loses where the agent's would. */
const forcedWeight = (r: AnchorRequest) => ":not(.pilot-never)".repeat(r.forcedStates?.length ?? 0);

/** Where a change goes among the page's rules. */
type Spot = (
  | { kind: "beside"; declared: Placed["declared"]; media?: string }
  | { kind: "after"; unit: CSSRule; selector: string }
  | { kind: "before"; unit: CSSRule; selector: string }
) & {
  /** The project's value it competes with is `!important` (`!pt-4`, `padding: 1rem !important`): Pilot's is too. */
  important: boolean;
};

/** One change shown in the page's CSS. */
interface Shown {
  element: Element;
  /** The request's text, as asked for (without the `!important` Pilot may add). */
  text: string;
  important: boolean;
  /** What it's placed by: the declaration it sits beside, or the rule it comes after. */
  by: object;
  /** What Pilot inserted (to take it away), and the declarations it writes (to update in place). */
  rule: CSSRule;
  style: CSSStyleDeclaration;
}

const shown = new Map<string, Shown>();

const keyOf = (r: AnchorRequest) =>
  `${r.id}|${r.property}|${r.widths?.min ?? ""}-${r.widths?.max ?? ""}|${r.states?.join(",") ?? ""}|${r.condition ? conditionKey({ words: "", ...r.condition }) : ""}|${r.forced ? "forced" : ""}|${r.forcedStates?.join(",") ?? ""}`;

/** The elements with a change shown in the page's CSS now (their classes are watched). */
export function anchoredElements(): Element[] {
  return [...new Set([...shown.values()].map((a) => a.element))];
}

/**
 * Show `requests` in the page's CSS, in order, and take away those not asked
 * for anymore. With `check`, each one already shown is placed again if where
 * it belongs changed (its stylesheet replaced, its rule no longer the one,
 * its element's classes changed). Returns the requests it couldn't place.
 */
export function renderAnchored(requests: AnchorRequest[], check: boolean): AnchorRequest[] {
  const wanted = new Set(requests.map(keyOf));
  for (const [key, entry] of shown) {
    if (wanted.has(key)) continue;
    remove(entry.rule);
    shown.delete(key);
  }
  const left: AnchorRequest[] = [];
  // Several changes placed by the same rule (padding, then padding-top): in the order they were made.
  const lastBy = new Map<object, CSSRule>();
  for (const request of requests) {
    const key = keyOf(request);
    const entry = shown.get(key);
    const looked = !entry || check || !live(entry.rule);
    const spot = looked ? spotFor(request) : null;
    if (entry && live(entry.rule) && entry.element === request.element && (!looked || (spot && byOf(spot, request) === entry.by))) {
      const important = spot ? spot.important : entry.important;
      if (entry.text !== request.text || entry.important !== important) {
        entry.style.cssText = withImportance(request.text, important);
        entry.text = request.text;
        entry.important = important;
      }
      lastBy.set(entry.by, entry.rule);
      continue;
    }
    if (entry) {
      remove(entry.rule);
      shown.delete(key);
    }
    if (!spot) {
      left.push(request);
      continue;
    }
    const by = byOf(spot, request);
    const placed = place(spot, request, lastBy.get(by));
    if (!placed) {
      left.push(request);
      continue;
    }
    lastBy.set(by, placed.rule);
    shown.set(key, { element: request.element, text: request.text, important: spot.important, by, ...placed });
  }
  return left;
}

/**
 * What a change is placed by: beside a rule the element skips (a cleared field, dom/excluded.ts), its copy's
 * declarations; under a forced condition, the copy of the project's rule that holds for the element (dom/forced.ts).
 */
const byOf = (spot: Spot, request: AnchorRequest): object =>
  spot.kind === "beside" ? besideOf(spot.declared.rule, request) : spot.kind === "before" ? beforeKey(spot.unit) : spot.unit;

/**
 * Changes placed before a rule are kept in order apart from those placed after it: chained together, one placed
 * before Tailwind's `md:` block went after another's placed after it, and won there (the differential test).
 */
const beforeKeys = new WeakMap<CSSRule, object>();
const beforeKey = (unit: CSSRule): object => {
  let key = beforeKeys.get(unit);
  if (!key) beforeKeys.set(unit, (key = {}));
  return key;
};

const besideOf = (rule: CSSStyleDeclaration, request: AnchorRequest): CSSStyleDeclaration =>
  (isForced(request) ? forcedCopyFor(rule, request.element) : null) ?? copyFor(rule, request.element) ?? rule;

const sameRange = (a: { min?: number; max?: number }, b: { min?: number; max?: number }) => a.min === b.min && a.max === b.max;
const overlaps = (a: { min?: number; max?: number }, b: { min?: number; max?: number }) =>
  (a.min ?? 0) <= (b.max ?? Number.POSITIVE_INFINITY) && (b.min ?? 0) <= (a.max ?? Number.POSITIVE_INFINITY);

/** Where a change goes among the page's rules (see the module's comment), or null: nothing to place it by. */
function spotFor(request: AnchorRequest): Spot | null {
  // Under a condition: beside the project's rule for it; one it doesn't have, a rule of its own by the element's.
  if (request.condition) return conditionSpot(request) ?? conditionKindSpot(request) ?? ownSpot(request.element, false);
  const { element, property, states } = request;
  const want = request.widths ?? {};
  const all = declarationsOf(element, property, states).flatMap((p) => {
    const range = p.media ? mediaRange(p.media) : {};
    return range ? [{ placed: p, range }] : [];
  });
  // A reset's (`*`, preflight's `padding: 0`) isn't the element's design (isFromReset, as the dialog's list): the agent
  // adds a rule of the element's own rather than change it, so Pilot doesn't place by it, nor write its selector,
  // which weighs nothing (`:is(*)` lost to the project's `md:pt-6` at lg: the differential test, 2026-11-29).
  const rules = all.filter((r) => !isFromReset(r.placed.declared, property));
  // The project's own rule for exactly these widths and states: beside the one that wins (the cascade's, `beats`).
  const exact = rules
    .filter((r) => sameRange(r.range, want))
    .reduce<(typeof rules)[number] | undefined>(
      (best, r) =>
        !best || beats({ important: r.placed.declared.important, rule: r.placed.match }, { important: best.placed.declared.important, rule: best.placed.match }) ? r : best,
      undefined,
    );
  // `!important` when what it competes with is: a declaration of the project's that applies where it does, for these
  // states or with none (the base applies in every state). Otherwise the project's `!pt-4` beats Pilot's change and
  // nothing happens on the page while the field shows the new value (the owner's call, 2026-11-27). The agent then
  // changes that declaration, keeping its `!important` (the prompt says so).
  const competing = states?.length ? [...all, ...declarationsOf(element, property).flatMap((p) => (p.media ? [] : [{ placed: p, range: {} }]))] : all;
  const important =
    competing.some((r) => r.placed.declared.important && overlaps(r.range, want)) ||
    // Its base value is in its `style` attribute, which the agent changes: shown over it.
    (!request.widths && !states?.length && setInline(element, property));
  if (exact) return { kind: "beside", declared: exact.placed.declared, ...(exact.placed.media ? { media: exact.placed.media } : {}), important };
  // A color scheme: where the project keeps its rules for it (Tailwind's `dark:` group comes after its breakpoints;
  // weighing nothing more than the element's class, its place decides what wins).
  const scheme = schemeOf(states);
  const schemed = scheme ? kindSpot(element, kindKey(states ?? [], null), want, important) : null;
  if (schemed) return schemed;
  // A rule of its own: the element's selector, as its base rule writes it.
  const found = baseValue(element, property);
  const base = found && !isFromReset(found, property) ? found : null;
  const written = base?.rule && base.source !== "inline" ? base.source.selector : rules[0] ? subjectStates(rules[0].placed.declared.source.selector).stripped : null;
  // A tag's rule (`h3 { … }`) weighs less than the class the agent will add: the element's own selector then.
  const selector = written && !isOwnSelector(written) ? (anchorOf(element)?.selector ?? written) : written;
  // Nothing of the project's sets the property: by the element's own rules, where the agent would add it.
  if (!selector) return ownSpot(element, important);
  // After which rule: among the project's breakpoints for it, else after its rule without one (the state's), else the base.
  const plain = rules.filter((r) => r.range.min === undefined && r.range.max === undefined).at(-1);
  let after = plain;
  if (want.min !== undefined && want.max === undefined) {
    after = rules.filter((r) => r.range.max === undefined && r.range.min !== undefined && r.range.min <= (want.min as number)).at(-1) ?? plain;
  } else if (want.max !== undefined && want.min === undefined) {
    after = rules.filter((r) => r.range.min === undefined && r.range.max !== undefined && r.range.max >= (want.max as number)).at(-1) ?? plain;
  } else if (want.min !== undefined && want.max !== undefined) {
    after = rules.filter((r) => (r.range.min !== undefined || r.range.max !== undefined) && overlaps(r.range, want)).at(-1) ?? plain;
  }
  const by = after?.placed.declared.rule ?? (base?.rule && base.source !== "inline" ? base.rule : null);
  const unit = by && unitOf(by);
  return unit ? { kind: "after", unit, selector, important } : ownSpot(element, important);
}

/**
 * A rule of Pilot's own where the project has none to sit beside (the property set nowhere for the element, a
 * condition it doesn't have yet): where the agent would add it, a normal declaration (the owner's call, 2026-11-29:
 * Pilot fakes the code the agent will write; before, these went in Pilot's layer, `!important`, over every rule of
 * the project's, its breakpoints and states too). Right after the element's own last rule (its classes', not a
 * reset's for every element, unless that's all there is), at that rule's specificity: it wins over the rules before
 * it, and the project's breakpoints, states and conditions after it still win where they apply, as Tailwind's
 * variants come after its utilities and a stylesheet's `.card:hover` after `.card`. An element with no rule without
 * a breakpoint or a state: right before its first one. Null when nothing of the page's matches it (Pilot's layer).
 */
function ownSpot(element: Element, important: boolean): Spot | null {
  const anchor = anchorOf(element);
  return anchor ? { ...anchor, important } : null;
}

/**
 * The rule a rule of Pilot's own goes by (ownSpot), and the element's own selector as the project writes it (its
 * weight is what the agent's rule will weigh: one class for a utility). In order: after the element's last rule
 * without a breakpoint, state or condition (its classes', not a reset's for every element); else before its first
 * rule with one (Tailwind's `md:`, `hover:`, `group-hover:` classes: the agent's new utility comes before its
 * variants); else after a reset's rule for every element (`*`); null when nothing of the page's matches it. A reset
 * isn't the element's own: by `*`, a rule weighs nothing and loses where the agent's class wouldn't (found by the
 * differential test, 2026-11-29).
 */
export function anchorOf(element: Element): { kind: "after" | "before"; unit: CSSRule; selector: string } | null {
  const isOwn = isOwnSelector;
  const base = matchedRules(element, undefined, { base: true });
  const last = base.filter((r) => isOwn(r.selector)).reduce<MatchedRule | undefined>((a, r) => (!a || later(r, a) ? r : a), undefined);
  const lastUnit = last && unitOf(last.style);
  if (last && lastUnit) return { kind: "after", unit: lastUnit, selector: subjectStates(last.selector).stripped };
  // Its rules for breakpoints and states, and under conditions: before the first.
  const any = matchedRules(element, { states: [], mode: "any" }, { anyMedia: true })
    .filter((r) => isOwn(r.selector))
    .map((r) => ({ rule: r, selector: subjectStates(r.selector).stripped }));
  const conditional = conditionalRules(element)
    .flatMap((f) => f.rules)
    .map((r) => ({ rule: r, selector: staticSubject(subjectStates(r.selector).stripped) }))
    .filter((r) => r.selector !== "*");
  const first = [...any, ...conditional].reduce<(typeof any)[number] | undefined>((a, r) => (!a || later(a.rule, r.rule) ? r : a), undefined);
  const firstUnit = first && unitOf(first.rule.style);
  if (first && firstUnit) return { kind: "before", unit: firstUnit, selector: first.selector };
  const reset = base.reduce<MatchedRule | undefined>((a, r) => (!a || later(r, a) ? r : a), undefined);
  const resetUnit = reset && unitOf(reset.style);
  return reset && resetUnit ? { kind: "after", unit: resetUnit, selector: subjectStates(reset.selector).stripped } : null;
}

/** A selector of the element's own: a class, an id or an attribute in its subject, not `*` or a tag for every element. */
function isOwnSelector(selector: string): boolean {
  return !isUniversal(selector) && /[.#[]/.test(lastCompound(subjectStates(selector).stripped));
}

/** Whether `a` comes after `b` in the cascade's order: a later layer (unlayered last), else later in the sheets. */
function later(a: Pick<MatchedRule, "layer" | "order">, b: Pick<MatchedRule, "layer" | "order">): boolean {
  for (let i = 0; i < Math.max(a.layer.length, b.layer.length); i++) {
    const [x, y] = [a.layer[i] ?? -1, b.layer[i] ?? -1];
    if (x !== y) return x > y;
  }
  return a.order > b.order;
}

/** A selector's last compound (its subject), its first selector's when it's a list. */
function lastCompound(selector: string): string {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && c === ",") return selector.slice(start, i);
    else if (depth === 0 && /[\s>+~]/.test(c as string)) start = i + 1;
  }
  return selector.slice(start);
}

/** `padding-top: 20px;` → `padding-top: 20px !important;` when `important` (each declaration, as the browser writes them). */
function withImportance(text: string, important: boolean): string {
  if (!important) return text;
  // On the text: a shorthand with a variable (`padding: var(--space-4)`) has no longhands to read one by one, and setting
  // them again dropped it, so a token on a `p-4!` showed nothing (2026-12-23).
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    if (i < text.length && (c !== ";" || depth || quote)) continue;
    const declaration = text.slice(start, i).trim();
    if (declaration) out.push(`${declaration.replace(/\s*!\s*important$/i, "")} !important;`);
    start = i + 1;
  }
  return out.join(" ");
}

/** Whether the element's own `style` attribute sets `property` (or part of it): only an `!important` rule shows over that. */
export function setInline(element: Element, property: string): boolean {
  const style = (element as HTMLElement).style as CSSStyleDeclaration | undefined;
  return !!style?.length && [property, ...longhandsOf(property)].some((p) => style.getPropertyValue(p) !== "" && style.getPropertyPriority(p) !== "important");
}

/**
 * Under a condition the project has (dom/declared.ts conditionalRules): beside its own rule for the property, else
 * beside any of its rules for that condition (`group-hover/hero:` adding a color where it set a background), so the
 * change sits where the agent's will. None of the project's: null, Pilot's layer (preview.ts). Never beside the
 * element's rule without the condition: there it would apply all the time.
 */
function conditionSpot(request: AnchorRequest): Spot | null {
  const condition = { words: "", ...request.condition };
  const found = conditionFound(request.element, condition, request.states ?? [], request.widths);
  const first = found?.rules[0];
  if (!found || !first) return otherWidthsSpot(request);
  const own = conditionValue(request.element, request.property, condition, request.states ?? [], request.widths);
  const declared: Placed["declared"] =
    own?.rule && own.source !== "inline"
      ? (own as Placed["declared"])
      : { value: "", important: false, source: { selector: first.selector }, rule: first.style };
  const media = mediaOf(declared.rule);
  return { kind: "beside", declared, ...(media ? { media } : {}), important: !!own?.important };
}

/**
 * The project has the condition (for these states), only not for these widths (`group-hover:` and no
 * `md:group-hover:`): a rule of Pilot's own right after its last rule for it, where `md:group-hover:` comes after
 * `group-hover:` in Tailwind's order and in a stylesheet's. After the element's own rules instead, the project's
 * `group-hover:` came later and won at md (found by the differential test, 2026-11-29). Null when it has none.
 */
function otherWidthsSpot(request: AnchorRequest): Spot | null {
  const key = conditionKey({ words: "", ...request.condition });
  const states = request.states ?? [];
  const want = request.widths ?? {};
  const found = conditionalRules(request.element)
    .filter((f) => conditionKey(f.condition) === key && f.states.length === states.length && f.states.every((s) => states.includes(s)))
    .map((f) => ({ range: f.widths ?? {}, rules: f.rules }));
  if (!found.length) return null;
  const selector = anchorOf(request.element)?.selector;
  if (!selector) return null;
  const latest = (list: typeof found) => list.flatMap((f) => f.rules).reduce<MatchedRule | undefined>((a, r) => (!a || later(r, a) ? r : a), undefined);
  // Among its rules for other widths as among the project's breakpoints (spotFor): mobile first, desktop first.
  const plain = found.filter((f) => f.range.min === undefined && f.range.max === undefined);
  let after: typeof found = [];
  if (want.min !== undefined && want.max === undefined) after = found.filter((f) => f.range.max === undefined && f.range.min !== undefined && f.range.min <= (want.min as number));
  else if (want.max !== undefined && want.min === undefined) after = found.filter((f) => f.range.min === undefined && f.range.max !== undefined && f.range.max >= (want.max as number));
  else if (want.min !== undefined && want.max !== undefined) after = found.filter((f) => (f.range.min !== undefined || f.range.max !== undefined) && overlaps(f.range, want));
  let by = latest(after.length ? after : want.min === undefined && want.max === undefined ? [] : plain);
  // For a width: after the element's own rules for it too, when later (a stylesheet's `@media` rules come after its
  // others; the agent's goes with them, the differential test's plain CSS, 2026-11-29).
  if (want.min !== undefined || want.max !== undefined) {
    const own = matchedRules(request.element, undefined, { anyMedia: true }).filter((r) => {
      const media = mediaOf(r.style);
      const range = media ? mediaRange(media) : null;
      return !!range && sameRange(range, want);
    });
    const ownLast = own.reduce<MatchedRule | undefined>((a, r) => (!a || later(r, a) ? r : a), undefined);
    if (ownLast && (!by || later(ownLast, by))) by = ownLast;
  }
  const byUnit = by && unitOf(by.style);
  if (byUnit) return { kind: "after", unit: byUnit, selector, important: false };
  // The base among its breakpoints (or a width before all of them): before the first.
  const first = found.flatMap((f) => f.rules).reduce<MatchedRule | undefined>((a, r) => (!a || later(a, r) ? r : a), undefined);
  const firstUnit = first && unitOf(first.style);
  return firstUnit ? { kind: "before", unit: firstUnit, selector, important: false } : null;
}

/**
 * A rule of Pilot's own among the project's rules of the same kind (a color scheme's, a condition's), when the
 * element has none of its own for it: after the last piece of the element's stylesheet (its layer) that has one,
 * for the same widths (a breakpoint's block for a width, outside any for none). That's where the agent's rule
 * goes: Tailwind keeps each variant's rules together (`dark:` after `md:`, `group-data-*:` after `group-aria-*:`),
 * and their order decides between rules that weigh the same (the differential test, 2026-11-29). Null when the
 * project has none of that kind there.
 */
function kindSpot(element: Element, kind: Kind, want: WidthRange, important: boolean): Spot | null {
  const anchor = anchorOf(element);
  const container = anchor && containerOf(anchor.unit);
  if (!anchor || !container) return null;
  const units = Array.from(container.cssRules) as Array<RuleLike & { media?: MediaList }>;
  const last = units
    .filter((u) => {
      if (!hasKind(u, kind)) return false;
      const range = u.media ? mediaRange(u.media.mediaText) : null;
      // A width's block for a width; anything else (no media, a device's capability) for none.
      return range && (range.min !== undefined || range.max !== undefined) ? sameRange(range, want) : want.min === undefined && want.max === undefined;
    })
    .at(-1);
  return last ? { kind: "after", unit: last, selector: anchor.selector, important } : null;
}

/** A rule's modifiers besides widths: its subject's states (a color scheme among them), and the condition it puts on it. */
interface Kind {
  states: string;
  condition: string;
}

const kindKey = (states: readonly string[], condition: string | null | undefined): Kind => ({
  states: [...states].sort().join(","),
  condition: (condition ?? "").replace(/\s+/g, " ").trim(),
});

/** Whether a piece of the stylesheet has a rule of exactly `kind` (not Pilot's): one of the project's rules of that kind. */
function hasKind(rule: RuleLike, kind: Kind): boolean {
  if (rule.selectorText !== undefined) {
    if (rule.selectorText.includes("data-pilot-edit")) return false;
    for (const selector of splitTopLevelCommas(rule.selectorText)) {
      const subject = subjectStates(selector);
      const k = kindKey(subject.states, conditionOfSelector(subject.stripped));
      if (k.states === kind.states && k.condition === kind.condition) return true;
    }
  }
  return Array.from(rule.cssRules ?? []).some((r) => hasKind(r as RuleLike, kind));
}

function splitTopLevelCommas(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      out.push(selector.slice(from, i));
      from = i + 1;
    }
  }
  out.push(selector.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}

/** A condition the element has no rule for: among the project's rules for it on other elements (kindSpot). */
function conditionKindSpot(request: AnchorRequest): Spot | null {
  const selector = request.condition?.selector;
  return selector ? kindSpot(request.element, kindKey(request.states ?? [], selector), request.widths ?? {}, false) : null;
}

/**
 * The rule a declaration belongs to, as one piece of its stylesheet: the
 * style rule, with any rule it's nested in (`.md\:p-8 { @media { … } }`), or
 * the `@media` around it (`@media { .card { … } }`). What a rule of Pilot's own goes after.
 */
function unitOf(declarations: CSSStyleDeclaration): CSSRule | null {
  let rule = declarations.parentRule;
  while (rule?.parentRule && rule.parentRule.constructor.name !== "CSSLayerBlockRule") rule = rule.parentRule;
  return rule ?? null;
}

type Container = { cssRules: CSSRuleList; insertRule(text: string, index?: number): number; deleteRule(index: number): void };
type RuleLike = CSSRule & { cssRules?: CSSRuleList; insertRule?: Container["insertRule"]; selectorText?: string };

const containerOf = (rule: CSSRule): Container | null => (rule.parentRule as unknown as Container | null) ?? (rule.parentStyleSheet as unknown as Container | null);
const indexIn = (container: Container, rule: CSSRule) => Array.from(container.cssRules).indexOf(rule);

/** Whether a rule Pilot inserted is still in a stylesheet the page uses. */
function live(rule: CSSRule): boolean {
  const sheet = rule.parentStyleSheet;
  if (!sheet) return false;
  const owner = sheet.ownerNode as (Node & { sheet?: CSSStyleSheet | null }) | null;
  // A <style> or <link>: still on the page, and still holding this sheet (a hot reload makes a new one).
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

/**
 * Insert the request's rule at `spot` (or right after `after`, an earlier
 * change placed by the same rule). Null when the page's stylesheet can't take
 * it (not readable, or the browser refuses).
 */
function place(spot: Spot, asked: AnchorRequest, after?: CSSRule): { rule: CSSRule; style: CSSStyleDeclaration } | null {
  const request = { ...asked, text: withImportance(asked.text, spot.important) };
  const where = `[data-pilot-edit="${request.id}"]`;
  const own = (selector: string) => {
    // A color scheme the project's way: a class on the root after the subject, or a media condition.
    const scheme = schemeParts(schemeOf(request.states));
    const subject = `:is(${selector}):where(${where})`;
    // A condition the project doesn't have (not forced: forced, it holds): its selector around the element, its media
    // with the rest, as the agent will write it. Forced, the element alone at the condition's weight: it wins and
    // loses where the agent's rule would (without it, the project's `md:pt-6` beat a forced `group-hover:` value).
    const condition = request.forced ? undefined : request.condition;
    const forcedOn = request.forced ? request.condition?.selector : undefined;
    const around = condition?.selector
      ? condition.selector.replace(/&/g, subject)
      : forcedOn
        ? `${subject}${padding(forcedOn.replace(/&/g, subject), subject)}`
        : subject;
    const body = `${around}${forcedWeight(request)}${scheme.selector}${stateSelector(shownStates(request))} { ${request.text} }`;
    const rule = condition?.container ? `@container ${condition.container} { ${body} }` : body;
    // A media type (`print`) first, as CSS wants it.
    const its = condition?.media ? wrapMedia(condition.media) : "";
    const type = /^[a-z]+$/i.test(its);
    const media = [type && its, request.widths && mediaFor(request.widths), scheme.media, !type && its].filter(Boolean).join(" and ");
    return media ? `@media ${media} { ${rule} }` : rule;
  };
  // For a pseudo-element, never nested in the project's rule: `.q::before { &:where(…) }` would put
  // `:where()` after the pseudo-element, which matches nothing. Beside it instead, the pseudo-element last.
  const pseudo = !!request.states?.some(isPseudoElement);
  const beside = (s: Extract<Spot, { kind: "beside" }>) => (pseudo ? besidePseudo(s, where, request) : besideOutside(s, where, request));
  if (after) {
    const container = containerOf(after);
    if (!container) return null;
    const nested = !pseudo && (after as RuleLike).selectorText?.startsWith("&");
    const text = nested ? `&:where(${where}) { ${request.text} }` : spot.kind === "beside" ? beside(spot) : own(spot.selector);
    return insert(container, text, indexIn(container, after) + 1);
  }
  if (spot.kind === "after" || spot.kind === "before") {
    // After a rule of the project's whose condition is forced: after its copy too (dom/forced.ts), as after the rule.
    const unit = (spot.kind === "after" && isForced(request) && forcedCopyAfter(spot.unit, request.element)) || spot.unit;
    const container = containerOf(unit);
    return container ? insert(container, own(spot.selector), indexIn(container, unit) + (spot.kind === "after" ? 1 : 0)) : null;
  }
  // Beside: nested in the rule the declarations belong to, right after them (the copy's, when the element skips the rule).
  const by = besideOf(spot.declared.rule, request);
  const owner = by.parentRule as RuleLike | null;
  if (!owner) return null;
  const nested = `&:where(${where}) { ${request.text} }`;
  // The rule's own declarations: first among its nested rules. A block of declarations after some (CSSNestedDeclarations): right after it.
  const target = (owner.selectorText !== undefined ? owner : owner.parentRule) as RuleLike | null;
  if (!pseudo && target && typeof target.insertRule === "function") {
    const placed = insert(target as unknown as Container, nested, owner === target ? 0 : indexIn(target as unknown as Container, owner) + 1);
    if (placed) return placed;
  }
  // No nesting: right after the rule's piece of the stylesheet, its selector and media spelled out.
  const unit = unitOf(by);
  const container = unit && containerOf(unit);
  return unit && container ? insert(container, beside(spot), indexIn(container, unit) + 1) : null;
}

/** A media condition to join others with ` and `: a media type (`print`) as it is, a feature in parentheses. */
function wrapMedia(media: string): string {
  const m = media.trim();
  return /^[a-z]+$/i.test(m) || m.startsWith("(") || /^not\s/i.test(m) ? m : `(${m})`;
}

/**
 * A rule beside a pseudo-element's declaration, right after the project's:
 * its element's selector (`:is()` can't hold a pseudo-element), the scheme
 * the project's way when it's a class, then the states and the
 * pseudo-element; its media (widths, a scheme's query) as the project's rule.
 */
function besidePseudo(spot: Extract<Spot, { kind: "beside" }>, where: string, request: AnchorRequest): string {
  const scheme = schemeParts(schemeOf(request.states));
  const rule = `:is(${subjectStates(spot.declared.source.selector).stripped}):where(${where})${forcedWeight(request)}${scheme.selector}${stateSelector(shownStates(request))} { ${request.text} }`;
  return spot.media ? `@media ${spot.media} { ${rule} }` : rule;
}

/**
 * A rule beside a declaration, written out at the top: its selector (states included) and media. Its states forced
 * on: the selector without them, at their weight (they hold).
 */
function besideOutside(spot: Extract<Spot, { kind: "beside" }>, where: string, request: AnchorRequest): string {
  const selector = request.forcedStates?.length
    ? `:is(${subjectStates(spot.declared.source.selector).stripped}):where(${where})${forcedWeight(request)}${schemeParts(schemeOf(request.states)).selector}${stateSelector(shownStates(request))}`
    : `:is(${spot.declared.source.selector}):where(${where})`;
  const rule = `${selector} { ${request.text} }`;
  return spot.media ? `@media ${spot.media} { ${rule} }` : rule;
}

/** The media query for a width range, both ends included (preview.ts's mediaQuery, not imported: preview imports this module). */
function mediaFor({ min, max }: WidthRange): string | undefined {
  const parts = [min !== undefined && `(min-width: ${min}px)`, max !== undefined && `(max-width: ${max}px)`];
  return parts.filter(Boolean).join(" and ") || undefined;
}

function insert(container: Container, text: string, index: number): { rule: CSSRule; style: CSSStyleDeclaration } | null {
  try {
    const at = container.insertRule(text, index);
    const rule = container.cssRules[at] as RuleLike | undefined;
    if (!rule) return null;
    const style = (rule as CSSRule & { style?: CSSStyleDeclaration }).style ?? (rule.cssRules?.[0] as CSSStyleRule | undefined)?.style;
    return style ? { rule, style } : null;
  } catch {
    return null;
  }
}
