import { closeParens, displayValue, parseValue } from "../../css/values.ts";
import { splitTopLevel } from "../../dom/declared.ts";

/**
 * translate and scale, as one value (the property: `10px 20px`, `1.5`,
 * `none`) or split into their axes, each its own entry so it can change on
 * its own at a width or in a state (hover: only Y). As rotate's, the axes
 * are variables (`--pilot-translate-x`); unlike rotate's, the property itself
 * combines them, since it takes all three (Tailwind's way:
 * `translate: var(--tw-translate-x) var(--tw-translate-y)`). An axis Pilot
 * doesn't set falls back to the page's own (Tailwind's `--tw-translate-y`,
 * a plain `0 8px`'s 8px), so editing X keeps the page's Y.
 */

export const AXES = ["x", "y", "z"] as const;
export type Axis = (typeof AXES)[number];

export type TransformProperty = "translate" | "scale";

/** An axis's variable: `--pilot-translate-x`. */
export const axisVar = (property: TransformProperty, axis: Axis) => `--pilot-${property}-${axis}`;

/** Whether a value is the one the axes write (so it isn't the page's). */
export const isAxesValue = (property: TransformProperty, value: string) => value.includes(`--pilot-${property}-`);

/** What an axis is when nothing sets it: no move, no scaling. */
const NEUTRAL: Record<TransformProperty, string> = { translate: "0px", scale: "1" };

/**
 * The page's value of `property` split into its axes (what each falls back
 * to): `translate: 8px` is 8px 0 0; `scale: 1.5` is 1.5 on X and Y, 1 on Z;
 * `none` or nothing, the neutral values.
 */
export function pageAxes(property: TransformProperty, pageValue: string): Record<Axis, string> {
  const value = pageValue.trim();
  const parts = value && value !== "none" ? splitTopLevel(value, " ").map((p) => p.trim()).filter(Boolean) : [];
  const neutral = NEUTRAL[property];
  const x = parts[0] ?? neutral;
  // One part: translate moves on X only; scale scales X and Y alike.
  const y = parts[1] ?? (property === "scale" && parts.length === 1 ? x : neutral);
  return { x, y, z: parts[2] ?? neutral };
}

/** Tailwind's own variable for an axis: `translate-y-4` sets `--tw-translate-y`, and `translate: var(--tw-translate-x) var(--tw-translate-y)`. */
export const tailwindVar = (property: TransformProperty, axis: Axis) => `--tw-${property}-${axis}`;

/** Whether an axis's value does nothing: no move (`0`, `0px`, `0%`), no scaling (`1`, `100%`). */
function isNeutral(property: TransformProperty, value: string): boolean {
  return property === "translate" ? /^[-+]?0*\.?0+([a-z]+|%)?$/i.test(value) : /^(1(\.0+)?|100(\.0+)?%)$/.test(value);
}

/** The page's axes under a value: a plain one's parts, or, once the axes wrote theirs, what each falls back to. */
function underlying(property: TransformProperty, current: string): Record<Axis, string> {
  const parts = pageAxes(property, current);
  for (const axis of AXES) {
    const fallback = /^var\(\s*--pilot-[\w-]+\s*,\s*(.*)\)$/s.exec(parts[axis]);
    if (fallback) parts[axis] = (fallback[1] as string).trim();
  }
  return parts;
}

/**
 * What the property itself gives each axis, for the split fields: `0px 22px` is 22px on Y. "" when it does nothing
 * there: the 0px that `translate` needs before a Y says nothing about X, so X shows it dimmed, as unset. Tailwind's
 * variables are read for what they hold (`tailwind`, by name).
 */
export function shownAxes(property: TransformProperty, value: string, tailwind: (name: string) => string = () => ""): Record<Axis, string> {
  const parts = underlying(property, value);
  for (const axis of AXES) {
    const own = /^var\(\s*(--tw-[\w-]+)\s*(?:,.*)?\)$/s.exec(parts[axis]);
    const part = own ? displayValue(tailwind(own[1] as string).trim(), property) : parts[axis];
    parts[axis] = isNeutral(property, part) ? "" : part;
  }
  return parts;
}

/**
 * Whether a value reads better split: its parts say more than one part can (`0px 22px`; not `8px`, nor a scale
 * the same on X and Y). Not when a part has no field to show it (scale's Z, `1 1 2`).
 */
export function opensSplit(property: TransformProperty, value: string, shown: Record<Axis, string>, axes: readonly Axis[] = AXES): boolean {
  if (splitTopLevel(value.trim(), " ").filter((p) => p.trim()).length < 2) return false;
  if (AXES.some((a) => !axes.includes(a) && shown[a])) return false;
  return property === "scale" ? shown.x !== shown.y : axes.some((a) => shown[a]);
}

/**
 * The value with an axis emptied: the other axes' parts stay. While Pilot sets one of them (`combined`), still the
 * value combining them; otherwise a plain one. "" when no part is left.
 */
export function withoutAxis(property: TransformProperty, current: string, axis: Axis, combined: boolean, axes: readonly Axis[] = AXES): string {
  const page = { ...underlying(property, current), [axis]: NEUTRAL[property] };
  const parts = AXES.map((a) => page[a]);
  while (parts.length > 2 && isNeutral(property, parts.at(-1) as string)) parts.pop();
  if (combined) return axesValue(property, parts.join(" "), axes);
  if (parts.every((p) => isNeutral(property, p))) return "";
  // translate's one part is X alone; scale's one part would be both.
  if (property === "translate" && parts.length === 2 && isNeutral(property, parts[1] as string)) parts.pop();
  return parts.join(" ");
}

/**
 * The value the axes write: each axis's variable, falling back to the
 * page's own for it. Once written, it's kept as it is (its fallbacks are the
 * page's, read the first time).
 */
export function axesValue(property: TransformProperty, current: string, axes: readonly Axis[] = AXES): string {
  if (isAxesValue(property, current)) return current;
  const page = pageAxes(property, current);
  // An axis without a field (scale's Z) keeps the page's value as it is; left out when it's the neutral one.
  const parts = AXES.map((a) => (axes.includes(a) ? `var(${axisVar(property, a)}, ${page[a]})` : page[a]));
  if (!axes.includes("z") && page.z === NEUTRAL[property]) parts.pop();
  return parts.join(" ");
}

/**
 * What's typed in the one-value field → a value of `property`, or null: up
 * to three parts, each an axis's (a bare number is px for translate, a
 * factor for scale), or `none`; checked by the browser.
 */
export function parseTransform(property: TransformProperty, text: string): string | null {
  const t = closeParens(text.trim().replace(/\s+/g, " "));
  if (!t) return null;
  if (t.toLowerCase() === "none") return "none";
  const parts = splitTopLevel(t, " ").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 3) return null;
  const parsed = parts.map((p) => parseAxis(property, p));
  if (parsed.some((p) => p === null)) return null;
  const value = parsed.join(" ");
  const supported = typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports(property, value);
  return supported ? value : null;
}

/** One axis's value: a length (translate; a bare number is px) or a factor (scale), the shared parser's (css/values.ts). */
export function parseAxis(property: TransformProperty, text: string): string | null {
  return parseValue(property, text);
}
