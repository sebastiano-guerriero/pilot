import { parseValue } from "../../css/values.ts";
import { parseAxis as parseAngle } from "../rotate/rotate.ts";

/**
 * Progressive blur's settings: its script's `--progressive-blur-*` variables (packages/progressive-blur, its
 * SETTINGS), with their defaults. progressiveBlur.test.ts checks they're the script's.
 */

export const PROGRESSIVE_BLUR = "--progressive-blur";
export const DIRECTION = "--progressive-blur-direction";

/** The element itself, its content included. */
export const CONTENT = "content";
/** What's behind the element (and its own background): its content stays sharp. */
export const BACKGROUND = "background";
/** Declared to take off a blur the page sets (at a width, say): box-shadow's none. */
export const NONE = "none";

export type BlurType = typeof CONTENT | typeof BACKGROUND | typeof NONE;

export interface BlurSetting {
  property: string;
  /** The row's label: the variable's name after `--progressive-blur-`. */
  label: string;
  /** What the script uses when it isn't set. */
  initial: string;
  /** What a bare number is in: % for a place along the direction, px for a blur. */
  unit: "px" | "%" | "deg";
}

/** In the panel's order: a linear mask's, each end's blur where the mask has its opacity. */
export const BLUR_SETTINGS: readonly BlurSetting[] = [
  { property: DIRECTION, label: "direction", initial: "180deg", unit: "deg" },
  { property: "--progressive-blur-from", label: "from", initial: "0%", unit: "%" },
  { property: "--progressive-blur-from-blur", label: "from-blur", initial: "0px", unit: "px" },
  { property: "--progressive-blur-to", label: "to", initial: "100%", unit: "%" },
  { property: "--progressive-blur-to-blur", label: "to-blur", initial: "16px", unit: "px" },
];

/** Every property progressive blur writes: `--progressive-blur`, then its settings. */
export const BLUR_PROPERTIES = [PROGRESSIVE_BLUR, ...BLUR_SETTINGS.map((s) => s.property)];

/**
 * What's typed in a setting's field as its value, or null when it isn't one. A browser says yes to anything for a
 * variable, so it's asked of a property that takes the same: a blur has no percentage (`from-blur: 20%` was taken, and
 * drew no blur), a place has.
 */
export function parseSetting({ property, unit }: BlurSetting, text: string): string | null {
  if (unit === "deg") return parseAngle(text);
  const t = text.trim();
  const value = parseValue(property, /^-?\d*\.?\d+$/.test(t) ? `${t}${unit}` : t);
  if (value === null || typeof CSS === "undefined" || typeof CSS.supports !== "function") return value;
  return (unit === "px" ? CSS.supports("filter", `blur(${value})`) : CSS.supports("text-indent", value)) ? value : null;
}

/** The directions with a name, a linear mask's, as the angle the setting takes (typed as one, it transitions). */
const NAMED: Record<string, string> = {
  "to top": "0deg",
  "to top right": "45deg",
  "to right": "90deg",
  "to bottom right": "135deg",
  "to bottom": "180deg",
  "to bottom left": "225deg",
  "to left": "270deg",
  "to top left": "315deg",
};
export type BlurDirection = "to top" | "to top right" | "to right" | "to bottom right" | "to bottom" | "to bottom left" | "to left" | "to top left" | "angle";
export const BLUR_DIRECTIONS = [...Object.keys(NAMED), "angle"] as readonly BlurDirection[];

/** An angle as its direction: `angle` when it has no name. */
export function directionOf(angle: string): BlurDirection {
  return BLUR_DIRECTIONS.find((d) => NAMED[d] === angle.trim()) ?? "angle";
}

/** A named direction's angle (none for `angle`). */
export function angleOf(direction: string): string | undefined {
  return NAMED[direction];
}

/** Elements that hold no others (the script's HOLDS_NONE): they've no content over a background, so they only blur themselves. */
const HOLDS_NONE = new Set(["img", "video", "canvas", "iframe", "embed", "object", "input", "textarea", "select", "svg", "hr"]);

/** The panel's types. */
export const BLUR_TYPES: readonly BlurType[] = [CONTENT, BACKGROUND, NONE];

/** Whether an element can only blur itself: background is shown, but not to pick (the owner's call: hidden, it seemed missing). */
export function onlyContent(element: Element): boolean {
  return HOLDS_NONE.has(element.localName);
}
