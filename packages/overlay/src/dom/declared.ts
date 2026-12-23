import { type Condition, conditionCss, conditionKey } from "../edits/condition.ts";
import { conditionOfSelector, needsInteraction, relaxSelector, variantName } from "./conditionSelectors.ts";
import { type ColorScheme, type ElementState, type WidthRange, STATES, isColorScheme, isPseudoElement, sortStates } from "@pilot/protocol";
import { cssProperty, GLOBAL_KEYWORDS } from "../css/properties.ts";
import { mediaRange } from "./breakpoints.ts";
import { mediaScheme, selectorScheme, withoutScheme } from "./scheme.ts";
import { EDIT_ATTRIBUTE, isPilotSheet } from "./preview.ts";
import { isScriptOwn } from "./scriptOwn.ts";
import { declaredIn } from "./written.ts";

/**
 * Declared values: the CSS that actually applies to an element for a
 * property, from any source (the page's stylesheets, Tailwind classes, the
 * app's inline styles; Pilot's own edits are added by the dialog, from the
 * edit history). Not computed values: `50%` stays
 * `50%`, `var(--space-4)` stays as written, and a property nothing declares
 * has no value (the field is empty).
 *
 * How: walk the stylesheets of the element's root in document order, keep the
 * style rules that match the element and whose conditions hold (@media,
 * @supports), and pick the winning declaration per property the way the
 * cascade does: importance, element-attached (inline) styles, @layer order,
 * specificity, then order of appearance.
 *
 * Known gaps: @container conditions can't be evaluated from script, so those
 * rules are skipped; @scope's end bound is ignored; cross-origin stylesheets
 * can't be read; the browser's own (user-agent) styles aren't visible to
 * script, so a <ul>'s default padding counts as nothing declared. Logical
 * properties are mapped for horizontal, left-to-right text.
 */

/** A declaration that applies to the element. */
/**
 * Which rules count, by the element states in their selector (`:hover`,
 * `:focus`, `:focus-visible`, `:active` on the element itself):
 * - none (the default): rules for the element as it is, without states, even
 *   while it happens to be hovered;
 * - `exact`: rules for exactly these states (what a field shows with state pills);
 * - `any`: rules for any states, none included, one entry per states a rule's
 *   selectors put on the element (`.a:hover, .a:focus` is two): what's used on
 *   it (search/used.ts).
 */
export interface StateFilter {
  states: readonly ElementState[];
  mode: "exact" | "any";
}

export interface Declared {
  value: string;
  important: boolean;
  /** Where it comes from: the style attribute, or the selector of the winning rule. */
  source: "inline" | { selector: string };
  /** The winning rule's declarations (for a rule source), to leave it out (see declaredWithout). */
  rule?: CSSStyleDeclaration;
}

/**
 * A selector that matches every element, as a CSS reset writes it: `*`
 * (`* { box-sizing: border-box }`; Tailwind's preflight is `*, ::before,
 * ::after…`, whose matching part is `*`), or `:where(*)` / `:is(*)`; and
 * every element's pseudo-element (`::before`, `*::after`, `::placeholder`),
 * the part that matches with a before or after pill. Without them, the
 * preflight's margin, padding, border and box-sizing listed on every ::after.
 */
const UNIVERSAL =
  /^(?:(?:\*|:(?:where|is)\(\s*\*\s*\))(?:::?(?:before|after)|::(?:placeholder|backdrop|marker|file-selector-button))?|::?(?:before|after)|::(?:placeholder|backdrop|marker|file-selector-button))$/;

/**
 * A selector of an element's name alone (`button`, `h1`, `:where(input)`, with a pseudo-element:
 * `input::file-selector-button`): what a reset writes for kinds of elements (Tailwind's preflight's
 * `button, input, select… { font: inherit; color: inherit }`, normalize.css's), the matching part of its list.
 */
const ELEMENT_ONLY = /^(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*|:(?:where|is)\(\s*[a-z][a-z0-9]*(?:-[a-z0-9]+)*\s*\))(?:::[a-z-]+)?$/i;

/**
 * Whether a declared value comes from a reset: its winning rule's selector
 * matches every element (`*`: any value), or names only an element and the
 * value sets nothing of its own: a CSS-wide keyword (`inherit`) or the
 * property's default (`border-radius: 0`, `background-color: transparent`,
 * `opacity: 1`). Tailwind's preflight's `button, input… { font: inherit;
 * color: inherit; border-radius: 0… }` so doesn't list on every button, while
 * a project's `h1 { font-size: 2rem }` and preflight's `img { display: block }`
 * do (the owner's call, 2026-11-27: every element-only rule hid the project's
 * own headings). The empty search's list leaves these out, so the reset's
 * box-sizing, margin: 0, padding: 0 don't list on every element
 * (PropertyDialog's editorsWithValues). An element's own rule
 * (`.card { box-sizing: border-box }`, a `box-border` class) still counts.
 */
export function isFromReset(declared: Declared | null | undefined, property: string): boolean {
  if (!declared || declared.source === "inline") return false;
  const selector = declared.source.selector.trim();
  if (isUniversal(selector)) return true;
  return ELEMENT_ONLY.test(selector) && setsNothing(property, declared.value);
}

/** A value that sets nothing of its own: a CSS-wide keyword, or the property's default (css/properties.ts; 0 in any unit). */
function setsNothing(property: string, value: string): boolean {
  const v = value.trim().toLowerCase();
  if ((GLOBAL_KEYWORDS as readonly string[]).includes(v)) return true;
  const initial = cssProperty(property).initial.toLowerCase();
  const zero = (x: string) => /^[-+]?0*\.?0+(?:[a-z]+|%)?$/.test(x);
  return !!initial && (v === initial || (zero(v) && zero(initial)));
}

/** The selector matches every element (see UNIVERSAL). */
export function isUniversal(selector: string): boolean {
  return UNIVERSAL.test(selector.trim());
}

/** A style rule that matches the element, with what the cascade needs to rank it. */
export interface MatchedRule {
  style: CSSStyleDeclaration;
  selector: string;
  /** [ids, classes/attributes/pseudo-classes, types/pseudo-elements]. */
  specificity: Specificity;
  /**
   * Its @layer position, outermost first: each entry is the layer's order
   * among its siblings, and Infinity for "not in a sub-layer" (unlayered
   * styles beat layered ones). Top-level unlayered rules are [Infinity].
   */
  layer: number[];
  /** Order of appearance across all the stylesheets. */
  order: number;
  /**
   * The states it's for, its scheme and pseudo-element included (from its
   * selector, or the `prefers-color-scheme` query it sits in), in STATES order.
   */
  states?: ElementState[];
}

export type Specificity = [number, number, number];

/**
 * The properties a declaration of `property` can come from, most specific
 * first: the property itself, then its logical equivalents and shorthands.
 * CSSOM already expands shorthands into longhands, except when they contain
 * var() (then only the shorthand has text), and logical properties are
 * separate properties that share the physical one's value.
 */
const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];
const LOGICAL: Record<Side, [string, string]> = {
  top: ["block-start", "block"],
  bottom: ["block-end", "block"],
  left: ["inline-start", "inline"],
  right: ["inline-end", "inline"],
};

interface Source {
  property: string;
  /** For a shorthand: which of its values belongs to `property` (see pickSide). */
  side?: { of: "box" | "pair"; index: number };
  /**
   * For a shorthand of different kinds of values (`background`): picks
   * `property`'s part out of its text, null when it can't tell (see
   * backgroundColor).
   */
  pick?: (text: string, holds?: Holds) => string | null;
  /** Reads the value from the declarations itself, when CSSOM's own reading of `property` is wrong (see positionOf). */
  read?: (style: CSSStyleDeclaration) => string;
}

export function sourcesOf(property: string): Source[] {
  // `background: var(--color-brand)` (CSSOM leaves background-color empty, the var() unresolved). Each
  // background longhand gets its part this way as its editor comes (image, position, size…).
  if (property === "background-color") return [{ property }, { property: "background", pick: backgroundColor }];
  if (property in BACKGROUND_PARTS) {
    const part = BACKGROUND_PARTS[property] as BackgroundPart;
    const own: Source = part === "position" ? { property, read: positionOf } : { property };
    return [own, { property: "background", pick: (text, holds) => backgroundPart(text, part, holds) }];
  }
  const box = property.match(/^(padding|margin)-(top|right|bottom|left)$/);
  if (box) {
    const [, kind, side] = box as unknown as [string, string, Side];
    const [longhand, axis] = LOGICAL[side];
    const boxIndex = SIDES.indexOf(side);
    const pairIndex = side === "top" || side === "left" ? 0 : 1;
    return [
      { property },
      { property: `${kind}-${longhand}` },
      { property: `${kind}-${axis}`, side: { of: "pair", index: pairIndex } },
      { property: kind, side: { of: "box", index: boxIndex } },
    ];
  }
  // inset's sides are `top`, `right`… (no `inset-` prefix), from the same
  // kinds of sources: inset-block-start, inset-block, inset.
  if (SIDES.includes(property as Side)) {
    const side = property as Side;
    const [longhand, axis] = LOGICAL[side];
    return [
      { property },
      { property: `inset-${longhand}` },
      { property: `inset-${axis}`, side: { of: "pair", index: side === "top" || side === "left" ? 0 : 1 } },
      { property: "inset", side: { of: "box", index: SIDES.indexOf(side) } },
    ];
  }
  // row-gap and column-gap also come from `gap: <row> <column>` (or one value
  // for both), when CSSOM can't expand it (var()).
  if (property === "row-gap" || property === "column-gap") {
    return [{ property }, { property: "gap", side: { of: "pair", index: property === "row-gap" ? 0 : 1 } }];
  }
  // A corner of border-radius: its logical name (top left is start-start),
  // then the shorthand, whose values fill the corners as a box's sides do
  // (top-left, top-right, bottom-right, bottom-left).
  const corner = property.match(/^border-(top|bottom)-(left|right)-radius$/);
  if (corner) {
    const [, v, h] = corner as unknown as [string, "top" | "bottom", "left" | "right"];
    const index = ["top-left", "top-right", "bottom-right", "bottom-left"].indexOf(`${v}-${h}`);
    const logical = `border-${v === "top" ? "start" : "end"}-${h === "left" ? "start" : "end"}-radius`;
    return [{ property }, { property: logical }, { property: "border-radius", side: { of: "box", index } }];
  }
  // A side's width, style or color also comes from `border-width` / `-style` / `-color`, when CSSOM can't expand it
  // (var(): `border-color: var(--brand)` leaves border-top-color empty, and the page's own `currentcolor` won).
  const border = property.match(/^border-(top|right|bottom|left)-(width|style|color)$/);
  if (border) {
    const side = border[1] as Side;
    return [{ property }, { property: `border-${border[2]}`, side: { of: "box", index: SIDES.indexOf(side) } }];
  }
  return [{ property }];
}

/**
 * What a `var(--name)` holds on the element (its custom property's value there, other variables in it resolved),
 * undefined for anything else. Only to tell what a variable stands for in a shorthand the browser couldn't split:
 * the field still shows the var() as written.
 */
export type Holds = (token: string) => string | undefined;

/** What the element's variables hold (see Holds), read once it's asked. */
export function holdsOn(element: Element): Holds {
  let style: CSSStyleDeclaration | undefined;
  return (token) => {
    const name = token.match(/^var\(\s*(--[\w-]+)\s*(?:,[^]*)?\)$/)?.[1];
    if (!name) return undefined;
    style ??= element.ownerDocument.defaultView?.getComputedStyle(element);
    return style?.getPropertyValue(name).trim() || undefined;
  };
}

/** Whether a variable in a `background` shorthand holds an image or a color, or neither as far as Pilot can tell. */
function heldKind(token: string, holds?: Holds): "image" | "color" | undefined {
  const value = holds?.(token);
  if (!value) return undefined;
  if (IMAGE_FUNCTION.test(value)) return "image";
  return isColorLiteral(value) ? "color" : undefined;
}

/**
 * The color out of a `background` shorthand's text, when CSSOM couldn't
 * expand it (it holds a var()): the one color in its last layer (only the
 * last layer has one), else the one variable there that holds a color
 * (`var(--border) var(--photo) center`), or the last layer when it's a lone
 * var() holding no image, the way tokens set a background
 * (`var(--color-brand)`). Null when there's no telling (`var(--a) var(--b)`
 * with nothing to look up, no color).
 */
export function backgroundColor(text: string, holds?: Holds): string | null {
  const last = splitTopLevel(text, ",").at(-1)?.trim() ?? "";
  const parts = splitTopLevel(last, " ").filter(Boolean);
  const colors = parts.filter(isColorLiteral);
  if (colors.length === 1) return colors[0] as string;
  if (colors.length) return null;
  const held = parts.filter((p) => heldKind(p, holds) === "color");
  if (held.length === 1) return held[0] as string;
  const lone = parts.length === 1 ? (parts[0] as string) : "";
  return /^var\(/.test(lone) && heldKind(lone, holds) !== "image" ? lone : null;
}

/** The `background` longhands a layer sets, read out of the shorthand's text by backgroundPart(), and their initial values. */
type BackgroundPart = "image" | "size" | "position" | "repeat";
const BACKGROUND_PARTS: Record<string, BackgroundPart> = {
  "background-image": "image",
  "background-size": "size",
  "background-position": "position",
  "background-repeat": "repeat",
};
const PART_INITIAL: Record<Exclude<BackgroundPart, "image">, string> = { size: "auto", position: "0% 0%", repeat: "repeat" };

/**
 * background-position as declared, from its -x and -y lists: Chrome reads the longhand wrong when a layer of the
 * page's `background` shorthand doesn't set one (`url(a) center, url(b)` reads as `center center`, the -x and -y
 * lists `center, initial`). A layer's `initial` in both stays `initial`; one reset in both alone is the shorthand's
 * implicit reset (`initial`, isImplicitReset).
 */
function positionOf(style: CSSStyleDeclaration): string {
  const x = style.getPropertyValue("background-position-x").trim();
  const y = style.getPropertyValue("background-position-y").trim();
  if (!x || !y) return style.getPropertyValue("background-position");
  const xs = splitTopLevel(x, ",").map((v) => v.trim());
  const ys = splitTopLevel(y, ",").map((v) => v.trim());
  if (xs.length !== ys.length) return style.getPropertyValue("background-position");
  return xs.map((v, i) => (v === "initial" && ys[i] === "initial" ? "initial" : `${v} ${ys[i]}`)).join(", ");
}

const IMAGE_FUNCTION = /^(?:url|(?:repeating-)?(?:linear|radial|conic)-gradient|-webkit-image-set|image-set|cross-fade|element|paint)\(/i;
const REPEAT = /^(?:repeat-x|repeat-y|repeat|space|round|no-repeat)$/i;
const POSITION_PART = /^(?:left|right|top|bottom|center|-?\d*\.?\d+(?:[a-z]+|%)?|(?:calc|min|max|clamp)\(.*\))$/is;

/**
 * A layer longhand's part of a `background` shorthand's text, when CSSOM couldn't expand it (it holds a var()):
 * the images, or the size, position or repeat of each layer that has one (a list, CSS's own value where a layer
 * writes none). A layer's image is written out, or a variable that holds one (`var(--photo) center / cover`). A
 * layer with no image it can tell (the color, a variable holding a color or nothing known) isn't one. Null when no
 * layer has the part.
 */
export function backgroundPart(text: string, part: BackgroundPart, holds?: Holds): string | null {
  const values: string[] = [];
  for (const layer of splitTopLevel(text.trim(), ",")) {
    const tokens = splitTopLevel(layer.trim(), " ")
      .flatMap((t) => (t.includes("(") ? [t] : t.split(/(\/)/)))
      .map((t) => t.trim())
      .filter(Boolean);
    const image = tokens.find((t) => IMAGE_FUNCTION.test(t) || /^none$/i.test(t)) ?? tokens.find((t) => heldKind(t, holds) === "image");
    if (!image) continue;
    const rest = tokens.filter((t) => t !== image);
    const slash = rest.indexOf("/");
    const before = slash < 0 ? rest : rest.slice(0, slash);
    const after = slash < 0 ? [] : rest.slice(slash + 1);
    if (part === "image") values.push(image);
    else if (part === "position") values.push(before.filter((t) => POSITION_PART.test(t)).join(" "));
    else if (part === "size") values.push(after.filter((t) => /^(?:auto|cover|contain)$/i.test(t) || POSITION_PART.test(t)).join(" "));
    else values.push(rest.filter((t) => REPEAT.test(t)).join(" "));
  }
  if (!values.some(Boolean)) return null;
  return part === "image" ? values.join(", ") : values.map((v) => v || PART_INITIAL[part]).join(", ");
}

/**
 * A color written out: a hex, a color function (`rgb(…)`, `oklch(…)`), or a
 * name the browser takes as a color (`red`, not `center` or `no-repeat`).
 * Not a var(), which `CSS.supports` takes as anything.
 */
function isColorLiteral(text: string): boolean {
  if (/^#[\da-f]{3,8}$/i.test(text)) return true;
  if (/^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i.test(text)) return true;
  if (!/^[a-z]+$/i.test(text)) return false;
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("color", text);
  } catch {
    return false;
  }
}

/**
 * One side's value from a shorthand's text, when it splits cleanly into
 * top-level values: a box shorthand (`10px 18px` → right is `18px`) or a
 * logical pair (`padding-inline: 8px 12px` → end is `12px`). The whole text
 * when it's one value (`var(--space)` applies to every side), null when it
 * can't be split (a var() standing for several values, or too many parts).
 */
export function pickSide(text: string, side: { of: "box" | "pair"; index: number }): string | null {
  // A radius's elliptical form (`10px / 20px`): not one value per corner.
  if (text.includes("/")) return null;
  const parts = splitTopLevel(text, " ");
  if (parts.length === 1) return parts[0] as string;
  if (side.of === "pair") return parts.length === 2 ? (parts[side.index] as string) : null;
  if (parts.length > 4) return null;
  const [t, r = t, b = t, l = r] = parts as [string, string?, string?, string?];
  return [t, r, b, l][side.index] ?? null;
}

/** The declared value of each property, or null where nothing declares it. */
export function declaredValues(element: Element, properties: string[], states?: readonly ElementState[]): Record<string, Declared | null> {
  const rules = matchedRules(element, states?.length ? { states, mode: "exact" } : undefined);
  const inline = (element as HTMLElement).style as CSSStyleDeclaration | undefined;
  return Object.fromEntries(properties.map((p) => [p, resolve(p, inline, rules, element)]));
}

/** The declared value of one property, or null. */
export function declaredValue(element: Element, property: string, states?: readonly ElementState[]): Declared | null {
  return declaredValues(element, [property], states)[property] ?? null;
}

/**
 * The base value of each property: what the element declares without a
 * media query or a state (`pt-4`, `.card { padding: 40px }`, its style
 * attribute), whatever the window's width: the value an edit without the
 * width chip or a state pill changes, the project's breakpoint, state and
 * condition rules keeping theirs (the owner's call, 2026-11-26). Rules in
 * `@media` (nested ones too, Tailwind v4's `md:`) and `@container` don't
 * count; `@supports` does (it's the browser's, not a modifier). Conditions on
 * an ancestor that hold right now count as base (not told apart yet).
 * With `states`: those states' rules without a media query (`.btn:hover`,
 * `hover:bg-…`), never one inside a breakpoint: a pill reads like CSS, the
 * hover pill alone is the hover rule, hover at a breakpoint takes both
 * pills (the owner's call, 2026-11-26). The style attribute has no states.
 */
export function baseValues(element: Element, properties: string[], states?: readonly ElementState[]): Record<string, Declared | null> {
  const rules = matchedRules(element, states?.length ? { states, mode: "exact" } : undefined, { base: true });
  const inline = states?.length ? undefined : ((element as HTMLElement).style as CSSStyleDeclaration | undefined);
  return Object.fromEntries(properties.map((p) => [p, resolve(p, inline, rules, element)]));
}

/** The base value of one property (see baseValues), or null. */
export function baseValue(element: Element, property: string, states?: readonly ElementState[]): Declared | null {
  return baseValues(element, [property], states)[property] ?? null;
}

/**
 * The page's value for exactly a width range (and states): its rule for that
 * breakpoint (`@media (min-width: 768px)` for "from 768px", nested or not),
 * the cascade's winner when several, whatever the window's width; null when
 * the project sets nothing for those widths. What a field shows with the
 * width chip set: what an edit there changes (the owner's call, 2026-11-26).
 */
export function rangeValues(
  element: Element,
  properties: string[],
  widths: { min?: number; max?: number },
  states?: readonly ElementState[],
): Record<string, Declared | null> {
  return Object.fromEntries(
    properties.map((p) => {
      let best: Placed | null = null;
      for (const placed of declarationsOf(element, p, states)) {
        const range = placed.media ? mediaRange(placed.media) : null;
        if (!range || range.min !== widths.min || range.max !== widths.max) continue;
        if (!best || beats({ important: placed.declared.important, rule: placed.match }, { important: best.declared.important, rule: best.match })) best = placed;
      }
      return [p, best?.declared ?? null];
    }),
  );
}

/** The page's value of one property for exactly a width range (see rangeValues), or null. */
export function rangeValue(element: Element, property: string, widths: { min?: number; max?: number }, states?: readonly ElementState[]): Declared | null {
  return rangeValues(element, [property], widths, states)[property] ?? null;
}

/** One of the page's declarations of a property for an element, wherever it applies. */
export interface Placed {
  declared: Declared & { rule: CSSStyleDeclaration; source: { selector: string } };
  /** Its `@media` conditions (nested ones joined with `and`), none for a rule without. */
  media?: string;
  /** Its place in the cascade (layer, specificity, order), to tell which of several wins (`beats`). */
  match: MatchedRule;
}

/**
 * Every declaration of `property` the page makes for the element in exactly
 * `states` (none: the element as it is), whatever the window's width: each
 * with its media query, in the order the stylesheets give them. Where a
 * change for some widths or a state goes among the project's own rules
 * (dom/anchored.ts). Rules for conditions that never hold now (`print`) come
 * too: their media says so.
 */
export function declarationsOf(element: Element, property: string, states?: readonly ElementState[]): Placed[] {
  const rules = matchedRules(element, states?.length ? { states, mode: "exact" } : undefined, { anyMedia: true });
  const out: Placed[] = [];
  for (const rule of rules) {
    const found = resolve(property, undefined, [rule], element);
    if (!found?.rule || found.source === "inline") continue;
    const media = mediaOf(found.rule);
    out.push({ declared: found as Placed["declared"], ...(media ? { media } : {}), match: rule });
  }
  return out;
}

/**
 * What would apply to `property` without some of its declarations: without
 * the style attribute (`inline: false`), and without the rules in `skip`
 * (their `rule`, from a Declared). How Pilot previews a removed value: the
 * next declaration in the cascade, or null when nothing else declares it.
 */
export function declaredWithout(
  element: Element,
  property: string,
  without: { inline: boolean; skip?: CSSStyleDeclaration[]; base?: boolean },
  states?: readonly ElementState[],
): Declared | null {
  const rules = matchedRules(element, states?.length ? { states, mode: "exact" } : undefined, { base: !!without.base }).filter(
    (r) => !without.skip?.includes(r.style),
  );
  // A state's rules come on top of the element's own: without them, it's the
  // element's value (not "nothing"), so no inline style for a state.
  const inline = without.inline || states?.length ? undefined : ((element as HTMLElement).style as CSSStyleDeclaration | undefined);
  return resolve(property, inline, rules, element);
}

/**
 * Whether `value` is a longhand a shorthand reset without naming it: CSSOM
 * reads it as `initial`, and the declaration's text doesn't name the
 * longhand (it does when the page wrote `initial` itself).
 */
function isImplicitReset(style: CSSStyleDeclaration, property: string, value: string): boolean {
  if (value !== "initial") return false;
  const named = new RegExp(`(?:^|[;{\\s])${property.replace(/-/g, "\\-")}\\s*:`);
  return !named.test(style.cssText ?? "");
}

/** The winner for `property` among the inline style and the matched rules. */
export function resolve(
  property: string,
  inline: CSSStyleDeclaration | undefined,
  rules: MatchedRule[],
  element?: Element,
): Declared | null {
  const sources = sourcesOf(property);
  const holds = element && sources.some((s) => s.pick) ? holdsOn(element) : undefined;
  const read = (style: CSSStyleDeclaration) => {
    // Tailwind's "none" is its variable set to nothing (`backdrop-blur-none`: `--tw-backdrop-blur: ;`): a value, so it wins over another rule's.
    if (property.startsWith("--tw-") && !style.getPropertyValue(property).trim() && Array.from(style).includes(property)) {
      return { value: " ", important: style.getPropertyPriority(property) === "important", implicit: false };
    }
    for (const source of sources) {
      // CSSOM's reading, or the block as written where CSSOM lost it (a var() shorthand a longhand follows: dom/written.ts).
      const own = source.read ? source.read(style).trim() : "";
      const found = own ? { value: own, important: style.getPropertyPriority(source.property) === "important" } : declaredIn(style, source.property, property);
      const text = found?.value.trim();
      if (!found || !text) continue;
      const value = source.pick ? source.pick(text, holds) : source.side ? pickSide(text, source.side) : text;
      if (value) return { value, important: found.important, implicit: isImplicitReset(style, source.property, value) };
    }
    return null;
  };

  const fromInline = inline ? read(inline) : null;
  let best: { rule: MatchedRule; value: string; important: boolean; implicit: boolean } | null = null;
  for (const rule of rules) {
    const found = read(rule.style);
    if (found && (!best || beats({ ...found, rule }, best))) best = { ...found, rule };
  }
  // A shorthand's implicit reset (`text-decoration: none` sets the color to
  // its initial value) wins the cascade like any value, but the page didn't
  // set this property: nothing declared, so the field shows the initial value
  // dimmed and the empty search doesn't list it.
  const winner =
    fromInline?.important ? fromInline : best?.important ? best : fromInline ?? best;
  if (winner?.implicit) return null;
  // Important declarations beat normal ones; within the same importance,
  // inline (element-attached) styles beat any rule.
  if (fromInline?.important) return { ...fromInline, source: "inline" };
  const fromRule = (r: NonNullable<typeof best>): Declared => ({
    value: r.value,
    important: r.important,
    source: { selector: r.rule.selector },
    rule: r.rule.style,
  });
  if (best?.important) return fromRule(best);
  if (fromInline) return { ...fromInline, source: "inline" };
  if (best) return fromRule(best);
  return null;
}

/**
 * The `@media` conditions a rule's declarations sit in, joined with `and`
 * when nested (`(min-width: 768px) and (hover: hover)`), or undefined.
 */
export function mediaOf(style: CSSStyleDeclaration): string | undefined {
  const conditions: string[] = [];
  let rule: CSSRule | null = style.parentRule;
  while (rule) {
    const text = (rule as CSSRule & { media?: MediaList }).media?.mediaText;
    if (text && "cssRules" in rule) conditions.unshift(text);
    rule = rule.parentRule;
  }
  return conditions.length ? conditions.join(" and ") : undefined;
}

/** Whether declaration `a` wins over `b` in the cascade (both from rules). */
export function beats(
  a: { important: boolean; rule: Pick<MatchedRule, "layer" | "specificity" | "order"> },
  b: { important: boolean; rule: Pick<MatchedRule, "layer" | "specificity" | "order"> },
): boolean {
  if (a.important !== b.important) return a.important;
  // Layers: for normal declarations later layers (and unlayered styles) win;
  // for important ones the order flips.
  const layer = compare(a.rule.layer, b.rule.layer);
  if (layer !== 0) return a.important ? layer < 0 : layer > 0;
  const specificity = compare(a.rule.specificity, b.rule.specificity);
  if (specificity !== 0) return specificity > 0;
  return a.rule.order > b.rule.order;
}

/** Lexicographic comparison; a missing entry counts as Infinity (not in a sub-layer). */
function compare(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? Number.POSITIVE_INFINITY;
    const y = b[i] ?? Number.POSITIVE_INFINITY;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// --- Collecting the rules that match -------------------------------------

/**
 * Matched rules are cached for the rest of the current task, so every editor
 * in the dialog (they render in the same pass) shares one walk of the
 * stylesheets per element and kind of walk (filter, base, any media). Every
 * kind is kept: a pass over the properties asks for several in turn (where
 * an edit goes, then the value there), and one entry made each re-walk the
 * sheets, about 2ms a property, most of a second to open the dialog. The cache
 * also checks a cheap signature (the stylesheets and their rule counts, the
 * element's classes and id), so a change within the same task isn't missed.
 */
let cache: Map<Element, Map<string, MatchedRule[]>> | null = null;

export function matchedRules(element: Element, filter?: StateFilter, options: { base?: boolean; anyMedia?: boolean } = {}): MatchedRule[] {
  const signature = `${cssStamp(element)}|${filter ? `${filter.mode}:${filter.states.join(",")}` : ""}|${options.base ? "base" : ""}|${options.anyMedia ? "any" : ""}`;
  if (!cache) {
    cache = new Map();
    queueMicrotask(() => {
      cache = null;
    });
  }
  let walks = cache.get(element);
  if (!walks) cache.set(element, (walks = new Map()));
  const cached = walks.get(signature);
  if (cached) return cached;
  const rules = collect(element, filter, !!options.base, !!options.anyMedia);
  walks.set(signature, rules);
  return rules;
}

/** A stable id per stylesheet object: replacing a <style>'s text makes a new one. */
const sheetIds = new WeakMap<CSSStyleSheet, number>();
let nextSheetId = 0;

/** What tells whether the page's CSS for `element` may have changed: its classes, and the page's stylesheets (matchedRules). */
export function cssStamp(element: Element): string {
  const parts = [element.className, element.id];
  for (const sheet of sheetsOf(element)) {
    let id = sheetIds.get(sheet);
    if (id === undefined) sheetIds.set(sheet, (id = nextSheetId++));
    let count = -1;
    try {
      count = sheet.cssRules.length;
    } catch {
      // cross-origin
    }
    parts.push(`${id}:${count}`);
  }
  return parts.join("|");
}

/**
 * The page's stylesheets for the element's root, without Pilot's own
 * (the preview sheets, select mode's cursor): declared values are the page's own. Pilot's edits are read from
 * the edit history instead (EditHistory.valueOf), which also works where the
 * preview's @layer can't be parsed.
 */
function sheetsOf(element: Element): CSSStyleSheet[] {
  const root = element.getRootNode() as Document | ShadowRoot;
  return [
    ...Array.from(root.styleSheets ?? []),
    ...Array.from((root as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? []),
  ].filter((sheet) => !isPilotSheet(sheet) && !isScriptSheet(sheet));
}

/**
 * A stylesheet of the glass or progressive blur script's (dom/scriptOwn.ts): it places the script's own elements, by
 * `[data-glass]`, an attribute the script sets while the element is glass. Not the project's CSS: Pilot's rules anchored
 * to it stopped matching once `--glass: none` took the attribute off, and couldn't turn glass back on.
 */
function isScriptSheet(sheet: CSSStyleSheet): boolean {
  const owner = sheet.ownerNode;
  return owner instanceof Element && isScriptOwn(owner);
}

interface Walk {
  element: Element;
  /** Which rules count by their states (see StateFilter); none: rules without states. */
  filter?: StateFilter;
  out: MatchedRule[];
  order: number;
  /** Layer order per parent layer name ("" = top level): name → index. */
  layers: Map<string, Map<string, number>>;
  anonymous: number;
  /** Media query results, so repeated queries (`@media (min-width: 768px)`) are evaluated once. */
  media: Map<string, boolean>;
  /** Only the rules without a media query, whatever the width (see baseValues). */
  base: boolean;
  /** The rules in every media query, whether it holds now or not (see declarationsOf). */
  anyMedia: boolean;
  /** The color scheme of the `@media (prefers-color-scheme: …)` being walked, if any: its rules are for that scheme. */
  scheme?: ColorScheme;
  /** Collecting the project's conditional rules (see conditionalRules) instead of the matching ones. */
  conditional?: {
    found: Map<string, FoundCondition>;
    media: string[];
    container: string[];
    widths: WidthRange[];
    /** Collecting the conditions from around the element instead (see nearbyConditions). */
    nearby?: Map<string, NearbyCondition>;
  };
}

/** A condition the project's CSS puts on the element (see conditionalRules), with its rules. */
export interface FoundCondition {
  condition: Condition;
  /** The element's own states with it (`group-hover:hover:`): its pills, beside the condition's. */
  states: ElementState[];
  /** The widths it's for (`md:group-hover:`, in a width media query): the width chip's, beside it. None: every width. */
  widths?: WidthRange;
  rules: MatchedRule[];
}

const conditionalCache = new WeakMap<Element, { signature: string; found: FoundCondition[] }>();

/**
 * The project's own conditions on `element` (the owner's call, 2026-11-28: the code is where a condition lives,
 * not Pilot's memory): rules that apply to it only under something that isn't one of Pilot's other modifiers
 * (widths, its own states, the scheme, pseudo-elements), whether it holds right now or not:
 * - an ancestor's or a sibling's state, an attribute, what it contains (`.card:hover .title`, Tailwind's
 *   `group-hover:`, `peer-*`, `data-*`, `has-*`), read relative to the element (dom/conditionSelectors.ts);
 * - a media query that isn't a width or a capability true now (print, reduced motion), a container query.
 * One per condition (its CSS) and the element's own states with it (`group-hover:hover:`), with every rule under
 * them; named the way Tailwind writes it when the element's class says so (`group-hover/hero`), else by its CSS.
 */
export function conditionalRules(element: Element): FoundCondition[] {
  const signature = cssStamp(element);
  const cached = conditionalCache.get(element);
  if (cached?.signature === signature) return cached.found;
  const walk: Walk = {
    element,
    out: [],
    order: 0,
    layers: new Map(),
    anonymous: 0,
    media: new Map(),
    base: false,
    anyMedia: true,
    conditional: { found: new Map(), media: [], container: [], widths: [] },
  };
  for (const sheet of sheetsOf(element)) walkSheet(walk, sheet, "", null);
  const found = [...(walk.conditional as NonNullable<Walk["conditional"]>).found.values()];
  conditionalCache.set(element, { signature, found });
  return found;
}

/** A condition the project uses on an element near this one, that CSS lets apply to this one too (see nearbyConditions). */
export interface NearbyCondition {
  /** Its CSS, named as on the element it's used on, with `usedOn`: that rule's selector. */
  condition: Condition;
  /** The element it's used on, the nearest one. */
  source: Element;
  /** How far: the steps up from the element to an ancestor holding the source; page-wide media queries last. */
  distance: number;
}

/** The most conditions from around an element the `/` menu lists, nearest first: a big page's components have many. */
export const NEARBY_MAX = 6;

const nearbyCache = new WeakMap<Element, { signature: string; found: NearbyCondition[] }>();

/**
 * The project's conditions from around `element` (the owner's ask, 2026-12-18: the agent made "when the parent
 * .card is hovered" for a card's title; the card's other elements should have it too, not be asked again): those
 * it uses on other elements, read from the code as conditionalRules reads the element's own, that CSS lets apply
 * to this one:
 * - an ancestor's state, attribute or what it contains (`.card:hover &`, `group-hover/hero`,
 *   `.field:has(:invalid) &`): for the elements inside such an ancestor;
 * - a sibling's (`.peer:checked ~ &`, `peer-checked`): for the siblings after it only, the ones CSS reaches;
 * - a container query: for the elements inside a container (that container, when the query names one);
 * - a media query that isn't a width (print, reduced motion): every element.
 * Not a condition on the element itself (`&[data-active]`, `&:has(svg)`: about that element), nor one around an
 * element of any kind (`[data-state=open] > *` would be every element's), nor the element's own (conditionalRules).
 * The nearest NEARBY_MAX.
 */
export function nearbyConditions(element: Element): NearbyCondition[] {
  const signature = cssStamp(element);
  const cached = nearbyCache.get(element);
  if (cached?.signature === signature) return cached.found;
  const nearby = new Map<string, NearbyCondition>();
  const walk: Walk = {
    element,
    out: [],
    order: 0,
    layers: new Map(),
    anonymous: 0,
    media: new Map(),
    base: false,
    anyMedia: true,
    conditional: { found: new Map(), media: [], container: [], widths: [], nearby },
  };
  for (const sheet of sheetsOf(element)) walkSheet(walk, sheet, "", null);
  const own = new Set(conditionalRules(element).map((f) => conditionKey(f.condition)));
  const found = [...nearby.entries()]
    .filter(([key]) => !own.has(key))
    .map(([, n]) => n)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, NEARBY_MAX);
  nearbyCache.set(element, { signature, found });
  return found;
}

/** A selector that's every element: nothing left but `*`, combinators and `:is(*)`. */
const anyElement = (selector: string) => !selector.replace(/:(?:where|is)\(\s*\*\s*\)|[*\s>+~]/g, "");

/** A rule's selectors, collected as a condition from around the element when one reaches it (see nearbyConditions). */
function addNearby(walk: Walk, selectors: string[]) {
  const c = walk.conditional as NonNullable<Walk["conditional"]>;
  const nearby = c.nearby as Map<string, NearbyCondition>;
  if (walk.scheme) return;
  const element = walk.element;
  for (const selector of selectors) {
    const subject = subjectStates(selector);
    const relative = conditionOfSelector(subject.stripped);
    if (!relative && !c.media.length && !c.container.length) continue;
    // On the element itself (`&[data-active]`): about the element it's on, not one to share.
    if (relative && !relative.endsWith("&")) continue;
    const relaxed = relaxSelector(subject.stripped);
    if (anyElement(relaxed)) continue;
    // Where it reaches: under what's around it, whatever its state (`.card:hover &` → `.card *`).
    if (relative) {
      const reach = relaxSelector(`${relative.slice(0, -1)}*`);
      if (anyElement(reach) || !matchesSafely(element, reach)) continue;
    }
    if (c.container.length && !c.container.every((q) => inContainer(element, q))) continue;
    const css: Omit<Condition, "words"> = {
      ...(relative ? { selector: relative } : {}),
      ...(c.media.length ? { media: c.media.join(" and ") } : {}),
      ...(c.container.length ? { container: c.container.join(" and ") } : {}),
    };
    const key = conditionKey({ words: "", ...css });
    const source = nearestStyled(element, relaxed);
    if (!source) continue;
    // Page-wide (a media query only): after everything around the element.
    const distance = source.distance + (relative || c.container.length ? 0 : 1000);
    const known = nearby.get(key);
    if (known && known.distance <= distance) continue;
    const name = withoutBreakpoints(variantName(selector), !!c.widths.length) ?? conditionCss({ words: "", ...css });
    nearby.set(key, { condition: { words: name, label: name, ...css, usedOn: selector }, source: source.element, distance });
    return;
  }
}

function matchesSafely(element: Element, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    // A selector this browser can't parse.
    return false;
  }
}

/** Whether `element` is inside a container a query can be about: the one it names, else any. */
function inContainer(element: Element, query: string): boolean {
  const name = /^\s*(?!not\b|and\b|or\b|style\b|scroll-state\b)([a-zA-Z_-][\w-]*)\s*(?:\(|$)/.exec(query)?.[1];
  const view = element.ownerDocument.defaultView;
  for (let a = element.parentElement; a; a = a.parentElement) {
    const style = view?.getComputedStyle(a);
    if (!style || !style.containerType || style.containerType === "normal") continue;
    if (!name || style.containerName.split(/\s+/).includes(name)) return true;
  }
  return false;
}

/** The element `selector` styles nearest to `element` (not it), and how far: the steps up to an ancestor holding both. */
function nearestStyled(element: Element, selector: string): { element: Element; distance: number } | null {
  let all: NodeListOf<Element>;
  try {
    all = (element.getRootNode() as Document | ShadowRoot).querySelectorAll(selector);
  } catch {
    return null;
  }
  let best: { element: Element; distance: number } | null = null;
  for (const other of Array.from(all).slice(0, 200)) {
    if (other === element || element.contains(other)) continue;
    let distance = 0;
    let a = element.parentElement;
    while (a && !a.contains(other)) {
      a = a.parentElement;
      distance++;
    }
    if (!best || distance < best.distance) best = { element: other, distance };
    if (distance === 0) break;
  }
  return best;
}

/** The project's rules for `condition` with exactly `states` on `element` (see conditionalRules), or null. */
export function conditionFound(
  element: Element,
  condition: Condition,
  states: readonly ElementState[] = [],
  widths?: WidthRange,
): FoundCondition | null {
  const key = conditionKey(condition);
  const sameWidths = (w?: WidthRange) => w?.min === widths?.min && w?.max === widths?.max;
  return conditionalRules(element).find((f) => conditionKey(f.condition) === key && sameStateSet(f.states, states) && sameWidths(f.widths)) ?? null;
}

/** The project's value of `property` on `element` under `condition` (and `states`, `widths`): its own rules for them, or null. */
export function conditionValue(
  element: Element,
  property: string,
  condition: Condition,
  states: readonly ElementState[] = [],
  widths?: WidthRange,
): Declared | null {
  const found = conditionFound(element, condition, states, widths);
  return found ? resolve(property, undefined, found.rules, element) : null;
}

/** A Tailwind variant name without its breakpoints (`md:group-hover/hero` → `group-hover/hero`), when the width chip says them. */
function withoutBreakpoints(name: string | null, widths: boolean): string | null {
  if (!name || !widths) return name;
  const parts = name.split(/:(?![^[]*\])/).filter((p) => !/^(?:max-|min-)?(?:sm|md|lg|xl|\d?xl)$|^(?:max|min)-\[[^\]]+\]$/.test(p));
  return parts.length ? parts.join(":") : name;
}

/** A rule's selectors, collected as a condition when one puts the element under one (see conditionalRules). */
function addConditional(walk: Walk, style: CSSStyleDeclaration, selectors: string[], layer: string) {
  const order = walk.order++;
  const c = walk.conditional as NonNullable<Walk["conditional"]>;
  if (c.nearby) return addNearby(walk, selectors);
  // A scheme's rules are a state's (dark:), the pills'.
  if (walk.scheme) return;
  for (const selector of selectors) {
    const subject = subjectStates(selector);
    const relative = conditionOfSelector(subject.stripped);
    if (!relative && !c.media.length && !c.container.length) continue;
    const relaxed = relaxSelector(subject.stripped);
    // For every element (a reset's `[hidden]`, `:focus-visible` on anything): not a condition of this one's design.
    if (!relaxed.replace(/:(?:where|is)\(\s*\*\s*\)|\*|\s/g, "")) continue;
    let fits = false;
    try {
      fits = walk.element.matches(relaxed);
    } catch {
      // A selector this browser can't parse.
    }
    if (!fits) continue;
    const css: Omit<Condition, "words"> = {
      ...(relative ? { selector: relative } : {}),
      ...(c.media.length ? { media: c.media.join(" and ") } : {}),
      ...(c.container.length ? { container: c.container.join(" and ") } : {}),
    };
    // Its widths: the width media queries it's in, together (`md:` and `max-lg:` inside it: from 768 to 1023).
    const widths = c.widths.reduce<WidthRange | undefined>(
      (all, w) => ({
        ...(w.min !== undefined || all?.min !== undefined ? { min: Math.max(w.min ?? 0, all?.min ?? 0) } : {}),
        ...(w.max !== undefined || all?.max !== undefined ? { max: Math.min(w.max ?? Number.POSITIVE_INFINITY, all?.max ?? Number.POSITIVE_INFINITY) } : {}),
      }),
      undefined,
    );
    const key = `${subject.states.join(",")}|${widths?.min ?? ""}-${widths?.max ?? ""}|${conditionKey({ words: "", ...css })}`;
    // Named by the class (its variants, the element's own states among them: `group-hover:hover`; a breakpoint's
    // left to the width chip: `md:`), else by its CSS.
    const name = withoutBreakpoints(variantName(selector), !!widths) ?? conditionCss({ words: "", ...css });
    const entry: FoundCondition = c.found.get(key) ?? {
      condition: { words: name, label: name, ...css, project: true },
      states: subject.states,
      ...(widths ? { widths } : {}),
      rules: [],
    };
    c.found.set(key, entry);
    entry.rules.push({ style, selector, specificity: specificity(selector), layer: layerPath(walk, layer), order, states: subject.states });
    return;
  }
}

function collect(element: Element, filter?: StateFilter, base = false, anyMedia = false): MatchedRule[] {
  const walk: Walk = { element, filter, out: [], order: 0, layers: new Map(), anonymous: 0, media: new Map(), base, anyMedia };
  for (const sheet of sheetsOf(element)) walkSheet(walk, sheet, "", null);
  return walk.out;
}

function walkSheet(walk: Walk, sheet: CSSStyleSheet, layer: string, parents: string[] | null) {
  if (sheet.disabled) return;
  if (sheet.media?.mediaText && !conditionHolds(walk, sheet.media.mediaText)) return;
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return; // cross-origin: can't be read
  }
  walkRules(walk, rules, layer, parents);
}

function walkRules(walk: Walk, rules: CSSRuleList, layer: string, parents: string[] | null) {
  for (const rule of Array.from(rules)) walkRule(walk, rule, layer, parents);
}

function walkRule(walk: Walk, rule: CSSRule, layer: string, parents: string[] | null) {
  const r = rule as CSSRule & {
    selectorText?: string;
    style?: CSSStyleDeclaration;
    cssRules?: CSSRuleList;
    media?: MediaList;
    conditionText?: string;
    name?: string;
    nameList?: string[];
    styleSheet?: CSSStyleSheet | null;
    layerName?: string | null;
    start?: string | null;
  };
  const kind = rule.constructor?.name ?? "";

  // A style rule (possibly nested: its selector is relative to the parents').
  if (typeof r.selectorText === "string" && r.style) {
    // Pilot's own preview of a base edit, beside the page's rule (preview.ts): not the page's.
    if (r.selectorText.includes(`[${EDIT_ATTRIBUTE}`)) return;
    // A rule an element skips for a cleared field (dom/excluded.ts): read as the project wrote it.
    const selectors = resolveNesting(splitTopLevel(r.selectorText.replace(SKIP_CLAUSE, ""), ","), parents);
    if (walk.conditional) addConditional(walk, r.style, selectors, layer);
    else addIfMatching(walk, r.style, selectors, layer);
    if (r.cssRules?.length) walkRules(walk, r.cssRules, layer, selectors);
    return;
  }
  // Declarations nested in a group rule inside a style rule: the parents' selector.
  if (r.style && parents && !r.cssRules) {
    if (walk.conditional) addConditional(walk, r.style, parents, layer);
    else addIfMatching(walk, r.style, parents, layer);
    return;
  }
  if (kind === "CSSImportRule" || (r.styleSheet !== undefined && "href" in r)) {
    if (r.media?.mediaText && !conditionHolds(walk, r.media.mediaText)) return;
    const importLayer = r.layerName == null ? layer : declareLayer(walk, layer, r.layerName);
    if (r.styleSheet) walkSheet(walk, r.styleSheet, importLayer, parents);
    return;
  }
  if (kind === "CSSLayerStatementRule" || (r.nameList && !r.cssRules)) {
    for (const name of r.nameList ?? []) declareLayer(walk, layer, name);
    return;
  }
  if (kind === "CSSLayerBlockRule") {
    const inner = declareLayer(walk, layer, r.name ?? "");
    if (r.cssRules) walkRules(walk, r.cssRules, inner, parents);
    return;
  }
  if (kind === "CSSMediaRule" || (r.media && r.cssRules)) {
    // A color scheme isn't a condition that holds or not here: it's the rules' scheme, a state (dom/scheme.ts).
    const text = r.media?.mediaText ?? "";
    // Collecting conditions: a width or a capability true now isn't one (the width chip's); anything else is.
    if (walk.conditional && r.cssRules) {
      const own = withoutScheme(text);
      const outer = walk.scheme;
      walk.scheme = mediaScheme(text) ?? outer;
      const range = own ? mediaRange(own) : null;
      const condition = own && !range ? own : "";
      // A width: kept with the condition (the width chip's), not the condition itself.
      const width = range && (range.min !== undefined || range.max !== undefined) ? range : null;
      if (condition) walk.conditional.media.push(condition);
      if (width) walk.conditional.widths.push(width);
      walkRules(walk, r.cssRules, layer, parents);
      if (condition) walk.conditional.media.pop();
      if (width) walk.conditional.widths.pop();
      walk.scheme = outer;
      return;
    }
    if (conditionHolds(walk, withoutScheme(text)) && r.cssRules) {
      const outer = walk.scheme;
      walk.scheme = mediaScheme(text) ?? outer;
      walkRules(walk, r.cssRules, layer, parents);
      walk.scheme = outer;
    }
    return;
  }
  if (kind === "CSSSupportsRule") {
    if (supports(r.conditionText ?? "") && r.cssRules) walkRules(walk, r.cssRules, layer, parents);
    return;
  }
  if (kind === "CSSScopeRule") {
    if ((!r.start || walk.element.closest(r.start)) && r.cssRules) walkRules(walk, r.cssRules, layer, parents);
    return;
  }
  // A container query: a condition, when collecting them (it can't be evaluated otherwise).
  if (walk.conditional && kind === "CSSContainerRule" && r.cssRules) {
    walk.conditional.container.push(r.conditionText ?? "");
    walkRules(walk, r.cssRules, layer, parents);
    walk.conditional.container.pop();
    return;
  }
  // @container (can't be evaluated), @keyframes, @font-face, @page,
  // @starting-style…: nothing that applies to the element here.
}

/** The clause Pilot adds to a project's rule an element skips (dom/excluded.ts), left out when reading it. */
const SKIP_CLAUSE = /:where\(:not\(\[data-pilot-skip~="[^"]*"\]\)\)|:not\(\[data-pilot-skip~="[^"]*"\]\)/g;

/** Register a layer under `parent`, in order of first appearance; returns its full name. */
function declareLayer(walk: Walk, parent: string, name: string): string {
  let full = parent;
  const parts = name ? name.split(".").map((p) => p.trim()) : [`\0anonymous-${walk.anonymous++}`];
  for (const part of parts) {
    const siblings = walk.layers.get(full) ?? new Map<string, number>();
    walk.layers.set(full, siblings);
    if (!siblings.has(part)) siblings.set(part, siblings.size);
    full = full ? `${full}.${part}` : part;
  }
  return full;
}

/** A layer's position, outermost first, ending in Infinity (see MatchedRule.layer). */
function layerPath(walk: Walk, layer: string): number[] {
  if (!layer) return [Number.POSITIVE_INFINITY];
  const path: number[] = [];
  let parent = "";
  for (const part of layer.split(".")) {
    path.push(walk.layers.get(parent)?.get(part) ?? 0);
    parent = parent ? `${parent}.${part}` : part;
  }
  path.push(Number.POSITIVE_INFINITY);
  return path;
}

function addIfMatching(walk: Walk, style: CSSStyleDeclaration, selectors: string[], layer: string) {
  const order = walk.order++;
  let best: { selector: string; specificity: Specificity; states: ElementState[] } | null = null;
  // `any`: the best selector for each states the rule's selectors put on the element.
  const bestByStates = new Map<string, { selector: string; specificity: Specificity; states: ElementState[] }>();
  for (const selector of selectors) {
    // The states on the element itself decide whether the rule counts (its
    // scheme and pseudo-element too); the rest of the selector must match the
    // element as it is.
    const subject = subjectStates(selector);
    const states = walk.scheme && !subject.states.some(isColorScheme) ? sortStates([...subject.states, walk.scheme]) : subject.states;
    const filter = walk.filter;
    if (!filter && states.length) continue;
    // Under an ancestor's or a sibling's hover or focus: a condition (conditionalRules), even while it holds.
    if (needsInteraction(subject.stripped)) continue;
    if (filter?.mode === "exact" && !sameStateSet(states, filter.states)) continue;
    let matches = false;
    try {
      matches = walk.element.matches(filter ? subject.stripped : selector);
    } catch {
      // A selector this browser can't parse: it can't apply either.
    }
    if (!matches) continue;
    const s = specificity(selector);
    if (filter?.mode === "any") {
      const key = states.join(",");
      const there = bestByStates.get(key);
      if (!there || compare(s, there.specificity) > 0) bestByStates.set(key, { selector, specificity: s, states });
      continue;
    }
    if (!best || compare(s, best.specificity) > 0) best = { selector, specificity: s, states };
  }
  for (const b of bestByStates.values()) walk.out.push({ style, selector: b.selector, specificity: b.specificity, layer: layerPath(walk, layer), order, states: b.states });
  if (best) walk.out.push({ style, selector: best.selector, specificity: best.specificity, layer: layerPath(walk, layer), order, states: best.states });
}

const STATE_NAMES: readonly ElementState[] = STATES;

/**
 * The element states a selector puts on its subject (the last compound):
 * `.btn:hover:active` → hover, active, and the selector without them
 * (`.btn`). Pseudo-classes inside :not(), :is()… or on an ancestor
 * (`.card:hover .title`) aren't the element's own state.
 */
export function subjectStates(full: string): { states: ElementState[]; stripped: string } {
  // A color scheme on the root (`.dark .card`, `:where(.dark, .dark *)`): a state too (dom/scheme.ts).
  const { scheme, stripped: selector } = selectorScheme(full);
  // The last compound starts after the last combinator outside brackets and quotes.
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i] as string;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (depth === 0 && (ch === " " || ch === ">" || ch === "+" || ch === "~")) start = i + 1;
  }
  const head = selector.slice(0, start);
  const compound = selector.slice(start);
  const states: ElementState[] = [];
  let rest = "";
  depth = 0;
  for (let i = 0; i < compound.length; i++) {
    const ch = compound[i] as string;
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (depth === 0 && ch === ":") {
      // `:hover` (a pseudo-class), `::before` (a pseudo-element; `:before` is its old spelling).
      const colons = compound[i + 1] === ":" ? 2 : 1;
      const name = /^[\w-]+/.exec(compound.slice(i + colons))?.[0] ?? "";
      const after = compound[i + colons + name.length];
      const known = (STATE_NAMES as readonly string[]).includes(name) && !isColorScheme(name as ElementState);
      if (known && after !== "(" && (colons === 1 || isPseudoElement(name as ElementState))) {
        states.push(name as ElementState);
        i += name.length + colons - 1;
        continue;
      }
    }
    rest += ch;
  }
  if (scheme) states.push(scheme);
  return { states: sortStates(states), stripped: `${head}${rest || "*"}` };
}

function sameStateSet(a: readonly ElementState[], b: readonly ElementState[]): boolean {
  return a.length === b.length && a.every((s) => b.includes(s));
}

/**
 * Nested selectors made absolute: `&` stands for the parents (`&:hover`),
 * and a selector without `&` is a descendant of them (`.title`).
 */
function resolveNesting(selectors: string[], parents: string[] | null): string[] {
  if (!parents) return selectors;
  // A single simple selector (`.card`) can stand in as is; anything else is
  // wrapped in :is(), which also gives `&` the parents' highest specificity.
  const only = parents.length === 1 ? (parents[0] as string) : null;
  const wrapped = only && /^[\w-]*(?:[.#][\w-]+)*$/.test(only) ? only : `:is(${parents.join(", ")})`;
  return selectors.map((s) => (s.includes("&") ? s.replaceAll("&", wrapped) : `${wrapped} ${s}`));
}

/** Whether a media condition counts: for the base value, only none (or `all`); else whether it matches now. */
function conditionHolds(walk: Walk, text: string): boolean {
  const t = text.trim();
  // Base: no condition, or only a device capability true now (`(hover: hover)`, mediaRange).
  if (walk.base) {
    const range = mediaRange(t);
    return !!range && range.min === undefined && range.max === undefined;
  }
  if (walk.anyMedia) return true;
  return mediaMatches(walk, t);
}

function mediaMatches(walk: Walk, text: string): boolean {
  const t = text.trim();
  if (!t || t === "all") return true;
  let result = walk.media.get(t);
  if (result === undefined) {
    try {
      result = typeof matchMedia === "function" ? matchMedia(t).matches : true;
    } catch {
      result = false;
    }
    walk.media.set(t, result);
  }
  return result;
}

function supports(condition: string): boolean {
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function" ? CSS.supports(condition) : true;
  } catch {
    return false;
  }
}

// --- Selectors -------------------------------------------------------------

/**
 * Split at top-level `separator`s (commas between selectors, spaces between
 * values), ignoring the ones inside parentheses, brackets and quotes.
 */
export function splitTopLevel(text: string, separator: "," | " "): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === "\\") {
      current += ch + (text[i + 1] ?? "");
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (depth === 0 && (separator === "," ? ch === "," : /\s/.test(ch))) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const PSEUDO_ELEMENTS_LEGACY = ["before", "after", "first-line", "first-letter"];
const TAKES_ARGUMENT_SPECIFICITY = ["is", "not", "has", "matches", "-webkit-any", "-moz-any"];

/** The specificity of one complex selector (no commas at the top level). */
export function specificity(selector: string): Specificity {
  let a = 0;
  let b = 0;
  let c = 0;
  const add = (s: Specificity) => {
    a += s[0];
    b += s[1];
    c += s[2];
  };
  const maxOf = (list: string) =>
    splitTopLevel(list, ",").reduce<Specificity>((best, s) => {
      const sp = specificity(s);
      return compare(sp, best) > 0 ? sp : best;
    }, [0, 0, 0]);

  let i = 0;
  const ident = () => {
    let out = "";
    while (i < selector.length) {
      const ch = selector[i] as string;
      if (ch === "\\") {
        out += selector.slice(i, i + 2);
        i += 2;
      } else if (/[\w-]/.test(ch) || ch.charCodeAt(0) > 127) {
        out += ch;
        i++;
      } else break;
    }
    return out;
  };
  const argument = () => {
    // At "(": return what's inside the matching ")".
    let depth = 0;
    const start = i + 1;
    for (; i < selector.length; i++) {
      if (selector[i] === "(") depth++;
      else if (selector[i] === ")" && --depth === 0) break;
    }
    const inner = selector.slice(start, i);
    i++;
    return inner;
  };

  while (i < selector.length) {
    const ch = selector[i] as string;
    if (ch === "#") {
      i++;
      ident();
      a++;
    } else if (ch === ".") {
      i++;
      ident();
      b++;
    } else if (ch === "[") {
      let quote = "";
      for (; i < selector.length; i++) {
        const q = selector[i];
        if (quote) {
          if (q === quote) quote = "";
        } else if (q === '"' || q === "'") quote = q;
        else if (q === "]") break;
      }
      i++;
      b++;
    } else if (ch === ":") {
      const element = selector[i + 1] === ":";
      i += element ? 2 : 1;
      const name = ident().toLowerCase();
      const arg = selector[i] === "(" ? argument() : null;
      if (element || PSEUDO_ELEMENTS_LEGACY.includes(name)) c++;
      else if (name === "where") {
        // zero specificity
      } else if (TAKES_ARGUMENT_SPECIFICITY.includes(name) && arg !== null) add(maxOf(arg));
      else if ((name === "nth-child" || name === "nth-last-child") && arg && /\sof\s/i.test(arg)) {
        b++;
        add(maxOf(arg.split(/\sof\s/i)[1] ?? ""));
      } else b++;
    } else if (/[a-zA-Z_-]/.test(ch) || ch.charCodeAt(0) > 127) {
      ident();
      c++; // type selector
    } else if (ch === "\\") {
      ident();
      c++;
    } else {
      i++; // combinators, whitespace, `*`, `|`
    }
  }
  return [a, b, c];
}
