import { parseValue } from "../../css/values.ts";
import { parseAxis as parseAngle } from "../rotate/rotate.ts";

/**
 * Progressive blur, backdrop-filter's blur that grows (filter/FilterEditor.tsx): its settings, its script's
 * `--progressive-blur-*` variables (packages/progressive-blur, its SETTINGS), with their defaults. progressiveBlur.test.ts checks they're the script's.
 */

export const PROGRESSIVE_BLUR = "--progressive-blur";
export const DIRECTION = "--progressive-blur-direction";

/** What turns it on: it blurs what's behind the element, and its own background, its content sharp. */
export const BACKGROUND = "background";
/** Declared to take off a blur that applies otherwise (the element's own under a hover, say). */
export const NONE = "none";

export interface BlurSetting {
  property: string;
  /** The row's label: for these, the variable's name after `--progressive-blur-`. */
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

/** Both edges of an axis, from the middle: words the setting takes as they are (no angle says it), and each one's angle one way. */
const BOTH: Record<string, string> = { "left-and-right": "90deg", "top-and-bottom": "180deg" };

/** Whether a direction's value goes to both edges. */
export const isBothWays = (direction: string): boolean => direction.trim() in BOTH;

/** A direction as an angle: its own, or one way along the axis of one to both edges. */
export const oneWay = (direction: string): string => BOTH[direction.trim()] ?? direction;

/** The directions with a name, a linear mask's, as the setting takes them: an angle (it transitions), but for both edges. */
const NAMED: Record<string, string> = {
  "to top": "0deg",
  "to top right": "45deg",
  "to right": "90deg",
  "to bottom right": "135deg",
  "to bottom": "180deg",
  "to bottom left": "225deg",
  "to left": "270deg",
  "to top left": "315deg",
  "left and right": "left-and-right",
  "top and bottom": "top-and-bottom",
};
export type BlurDirection = "to top" | "to top right" | "to right" | "to bottom right" | "to bottom" | "to bottom left" | "to left" | "to top left" | "left and right" | "top and bottom" | "angle";
export const BLUR_DIRECTIONS = [...Object.keys(NAMED), "angle"] as readonly BlurDirection[];

/** An angle as its direction: `angle` when it has no name. */
export function directionOf(angle: string): BlurDirection {
  return BLUR_DIRECTIONS.find((d) => NAMED[d] === angle.trim()) ?? "angle";
}

/** A named direction's value (none for `angle`). */
export function angleOf(direction: string): string | undefined {
  return NAMED[direction];
}
