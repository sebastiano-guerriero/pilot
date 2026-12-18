import { splitTopLevel } from "../../dom/declared.ts";
import { parseLayer as parseBgLayer, urlText } from "../background/background.ts";
import { optionList, optionsOf } from "../background/layers.ts";
import { easedSamples, fitEasing, gradientCurve, positionAt, progressOf } from "../gradient-easing/easing.ts";

/**
 * mask-image as masks the panel edits, and back (MaskImageEditor). The
 * shapes are Tailwind's mask utilities, written as plain CSS: a fade from
 * opaque (`black`, at `from`) to clear (`transparent`, at `to`), linear or
 * radial. What isn't one of them is a custom mask: its CSS as text.
 */

/** A linear mask's direction: a side or corner, both edges of an axis (Tailwind's mask-x, mask-y), or an angle. */
export const DIRECTIONS = [
  "to top",
  "to top right",
  "to right",
  "to bottom right",
  "to bottom",
  "to bottom left",
  "to left",
  "to top left",
  "left and right",
  "top and bottom",
  "angle",
] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** A radial mask's center, as `at …` writes it (Tailwind's mask-radial-at-*). */
export const POSITIONS = ["center", "top left", "top", "top right", "right", "bottom right", "bottom", "bottom left", "left"] as const;
export type Position = (typeof POSITIONS)[number];

/** The panel's first select: what kind of mask. `none` declares no mask at all (mask-image: none). */
export const MASK_TYPES = ["linear", "radial", "image", "padding-only", "border-only", "custom", "none"] as const;
export type MaskType = (typeof MASK_TYPES)[number];

/** padding-only and border-only: the element's own boxes as the mask (BOX_MASKS). */
export type BoxMaskType = "padding-only" | "border-only";

/** An image mask's own size, position and repeat ("" where it sets none), as a background layer's. */
export interface ImageOptions {
  size: string;
  position: string;
  repeat: string;
}

/**
 * How opaque a fade is at each end ("30%"), when it isn't the usual: fully shown at `from` (100%), gone at `to`
 * (0%). Left out at those: a fade written `black` to `transparent` (the owner's ask, 2026-12-15: a fade that doesn't
 * end fully clear).
 */
export interface StopOpacities {
  fromOpacity?: string;
  toOpacity?: string;
}

/**
 * How the fade goes from its from to its to: an easing (`ease-in-out`, a `cubic-bezier(…)`), written as the stops
 * it samples (gradient-easing/easing.ts); left out for linear, the fade as CSS draws it, two stops.
 */
export interface FadeEasing {
  easing?: string;
}

export type Mask =
  | ({ type: "linear"; direction: Direction; angle: string; from: string; to: string } & StopOpacities & FadeEasing)
  | ({ type: "radial"; at: Position; from: string; to: string } & StopOpacities & FadeEasing)
  | ({ type: "image"; url: string } & ImageOptions)
  | { type: BoxMaskType }
  | { type: "custom"; text: string };

/** The panel's footer, per type: what it does, in a line (box-shadow's TYPE_HINTS' way). */
export const TYPE_HINTS: Record<MaskType, string> = {
  linear: "Fades the element out in a direction, from where it starts to where it ends.",
  radial: "Fades the element out around a point, from where it starts to where it ends.",
  image: "Shows the element only where the image is. An SVG icon takes the background color.",
  "padding-only": "Hides the content area, keeping the padding and border.",
  "border-only": "Shows only the border. Over a gradient background, a gradient border.",
  custom: "Any mask, as CSS.",
  none: "Takes off a mask the page sets. × on the chip sets nothing instead.",
};

/**
 * padding-only and border-only: the element shows only its padding and border, or only its border: two solid
 * masks, the first clipped to the content box or the padding box, excluding each other (the owner's utility,
 * 2026-12-15: `mask: linear-gradient(black, black) content-box, linear-gradient(black, black); mask-composite:
 * exclude`; border-only the gradient-border trick, which follows border-radius, as border-image doesn't). The
 * whole mask, as `none` is: what they write besides mask-image would turn any fade added to them into something
 * else. Written as longhands, never the `mask` shorthand, which resets the mask properties it doesn't name.
 */
export const BOX_MASKS: Record<BoxMaskType, string> = { "padding-only": "content-box", "border-only": "padding-box" };
const BOX_IMAGE = "linear-gradient(black, black), linear-gradient(black, black)";

export const isBoxMask = (mask: Mask | "none"): mask is { type: BoxMaskType } =>
  mask !== "none" && (mask.type === "padding-only" || mask.type === "border-only");

/** A solid layer: a gradient of one opaque color (`linear-gradient(black, black)`, `linear-gradient(#000 0 0)`). */
function isSolid(layer: string): boolean {
  const m = /^linear-gradient\((.*)\)$/is.exec(layer.trim());
  if (!m) return false;
  const args = splitTopLevel(m[1] as string, ",").map((a) => splitTopLevel(a.trim(), " "));
  return args.length > 0 && args.length <= 2 && args.every((words) => OPAQUE.test(words[0] ?? "") && words.slice(1).every((w) => /^0(%|px)?$/.test(w)));
}

/** Which box mask mask-image, mask-clip and mask-composite as declared are (written so or the page's own), if one. */
export function boxMaskOf(image: string, clip: string, composite: string): BoxMaskType | null {
  const layers = splitTopLevel(image.trim(), ",");
  if (layers.length !== 2 || !layers.every(isSolid)) return null;
  const clips = splitTopLevel(clip.trim(), ",").map((c) => c.trim());
  if ((clips[1] ?? "border-box") !== "border-box" || composite.trim().split(/\s*,\s*/)[0] !== "exclude") return null;
  return (Object.keys(BOX_MASKS) as BoxMaskType[]).find((t) => BOX_MASKS[t] === clips[0]) ?? null;
}

/** An image's options, the longhands they're written in, and the value each takes with nothing set. */
export const IMAGE_OPTIONS = {
  size: { property: "mask-size", initial: "auto" },
  position: { property: "mask-position", initial: "0% 0%" },
  repeat: { property: "mask-repeat", initial: "repeat" },
} as const;
const OPTION_NAMES = Object.keys(IMAGE_OPTIONS) as Array<keyof ImageOptions>;

/**
 * The element's masks, from what it declares: mask-image, with mask-clip and mask-composite for a box mask, and
 * an image's own size, position and repeat from their lists (an entry per layer, as background-image's).
 */
export function readMasks(declared: (property: string) => string): Mask[] | "none" | null {
  const image = declared("mask-image");
  const box = boxMaskOf(image, declared("mask-clip"), declared("mask-composite"));
  if (box) return [{ type: box }];
  const masks = parseMask(image);
  if (!Array.isArray(masks)) return masks;
  const count = masks.reduce((n, m) => n + maskLayers(m).length, 0);
  const lists = Object.fromEntries(OPTION_NAMES.map((o) => [o, optionsOf(o, declared(IMAGE_OPTIONS[o].property), count)]));
  let layer = 0;
  return masks.map((mask) => {
    const at = layer;
    layer += maskLayers(mask).length;
    if (mask.type !== "image") return mask;
    return { ...mask, ...Object.fromEntries(OPTION_NAMES.map((o) => [o, lists[o]?.[at] ?? ""])) };
  });
}

/**
 * What + adds: a fade to the bottom over the whole element (Tailwind's mask-b-from-0%), its from and to empty, so
 * they show their defaults, 0% and 100% (the owner's call, 2026-12-15; it was from 50%).
 */
export const NEW_MASK: Mask = { type: "linear", direction: "to bottom", angle: "", from: "", to: "" };

/** A value as masks: null when nothing is set, `none` when it says so. */
export function parseMask(value: string): Mask[] | "none" | null {
  const v = value.trim();
  if (!v) return null;
  if (v.toLowerCase() === "none") return "none";
  const layers = splitTopLevel(v, ",").map((l) => l.trim());
  const masks: Mask[] = [];
  for (let i = 0; i < layers.length; i++) {
    const layer = parseLayer(layers[i] as string);
    const next = i + 1 < layers.length ? parseLayer(layers[i + 1] as string) : null;
    // Two fades from opposite edges, the same stops: both edges of an axis.
    const pair = layer && next && axisOf(layer, next);
    if (pair && layer?.type === "linear") {
      masks.push({ ...layer, direction: pair });
      i++;
    } else masks.push(layer ?? { type: "custom", text: layers[i] as string });
  }
  return masks;
}

const OPPOSITE: Record<string, [string, Direction]> = {
  "to right": ["to left", "left and right"],
  "to left": ["to right", "left and right"],
  "to bottom": ["to top", "top and bottom"],
  "to top": ["to bottom", "top and bottom"],
};

function axisOf(a: Mask, b: Mask): Direction | null {
  if (a.type !== "linear" || b.type !== "linear" || a.from !== b.from || a.to !== b.to) return null;
  if (a.fromOpacity !== b.fromOpacity || a.toOpacity !== b.toOpacity || a.easing !== b.easing) return null;
  const pair = OPPOSITE[a.direction];
  return pair && pair[0] === b.direction ? pair[1] : null;
}

const OPAQUE = /^(black|white|#000(000)?(ff)?|#fff(fff)?(ff)?)$/i;
const CLEAR = /^transparent$/i;

/**
 * A stop color's opacity, as a percentage ("30%"): opaque black or white is 100%, transparent 0%, and black or white
 * with an alpha (`rgb(0 0 0 / 30%)`, `rgba(0, 0, 0, 0.3)`) its alpha. Null for any other color: not a fade Pilot reads.
 */
function opacityOf(color: string): string | null {
  if (OPAQUE.test(color)) return "100%";
  if (CLEAR.test(color)) return "0%";
  const m = /^rgba?\(\s*(0|255)[\s,]+\1[\s,]+\1\s*[/,]\s*([\d.]+)(%?)\s*\)$/i.exec(color);
  if (!m) return null;
  const n = m[3] ? Number(m[2]) : Number(m[2]) * 100;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? `${Number(n.toFixed(2))}%` : null;
}

/** A stop's color for an opacity: `black` and `transparent` at the usual, else black with that alpha. */
function stopColor(opacity: string | undefined, usual: "black" | "transparent"): string {
  if (!opacity) return usual;
  if (opacity === "100%") return "black";
  if (opacity === "0%") return "transparent";
  return `rgb(0 0 0 / ${opacity})`;
}

/** One gradient layer, when it's a fade Pilot writes; null otherwise. */
function parseLayer(layer: string): Mask | null {
  const bg = parseBgLayer(layer);
  if (bg && bg.type === "image") return { type: "image", url: bg.url, size: "", position: "", repeat: "" };
  const m = /^(linear|radial)-gradient\((.*)\)$/is.exec(layer);
  if (!m) return null;
  const args = splitTopLevel(m[2] as string, ",").map((a) => a.trim().replace(/\s+/g, " "));
  const fade = args.length > 3 ? easedFade(args) : twoStops(args);
  if (!fade) return null;
  const { lead, start, end, easing } = fade;
  const startOpacity = opacityOf(start[0] ?? "");
  const endOpacity = opacityOf(end[0] ?? "");
  if (startOpacity === null || endOpacity === null) return null;
  // Ends equally opaque are still a fade, one being dragged through (to-opacity up to from's): a box mask's layers
  // (`linear-gradient(black, black)`) are told apart before, by its clip and composite (boxMaskOf).
  const from = start[1] ?? "";
  const to = end[1] ?? "";
  // The opacities that aren't the usual, kept on the mask (StopOpacities).
  const opacities: StopOpacities & FadeEasing = {
    ...(startOpacity !== "100%" ? { fromOpacity: startOpacity } : {}),
    ...(endOpacity !== "0%" ? { toOpacity: endOpacity } : {}),
    ...(easing ? { easing } : {}),
  };
  const first = lead[0]?.toLowerCase();
  if (m[1]?.toLowerCase() === "linear") {
    if (!first) return { type: "linear", direction: "to bottom", angle: "", from, to, ...opacities };
    const side = normalizeSide(first);
    if (side) return { type: "linear", direction: side, angle: "", from, to, ...opacities };
    // An angle (45deg, 0.25turn, var(--a)): anything else that isn't a stop.
    return { type: "linear", direction: "angle", angle: lead[0] as string, from, to, ...opacities };
  }
  if (!first) return { type: "radial", at: "center", from, to, ...opacities };
  const at = /^at (.+)$/.exec(first);
  const position = at ? normalizePosition(at[1] as string) : null;
  return position ? { type: "radial", at: position, from, to, ...opacities } : null;
}

interface Fade {
  /** The direction or position before the stops, if any. */
  lead: string[];
  /** The first and last stops, as their words: a color and its position, if it has one. */
  start: string[];
  end: string[];
  easing?: string;
}

/** A gradient's two stops, after a direction or position, if any. */
function twoStops(args: string[]): Fade | null {
  const stops = args.slice(-2);
  const lead = args.slice(0, -2);
  if (stops.length !== 2 || lead.length > 1) return null;
  const [start, end] = stops.map((s) => splitTopLevel(s, " ")) as [string[], string[]];
  if (start.length > 2 || end.length > 2) return null;
  return { lead, start, end };
}

/**
 * An eased fade: stops that sample an easing between the first and the last (as `stops` writes them), each black
 * or white at an opacity, those in between with a position. Its two ends and the easing; null for stops on no
 * curve (a custom mask).
 */
function easedFade(args: string[]): Fade | null {
  const lead = opacityOf(splitTopLevel(args[0] as string, " ")[0] ?? "") === null ? args.slice(0, 1) : [];
  const words = args.slice(lead.length).map((s) => splitTopLevel(s, " "));
  if (words.some((w) => w.length > 2)) return null;
  const opacities = words.map((w) => opacityOf(w[0] ?? ""));
  if (opacities.some((o) => o === null)) return null;
  const alphas = opacities.map((o) => Number((o as string).slice(0, -1)));
  const last = words.length - 1;
  const start = words[0] as string[];
  const end = words[last] as string[];
  const span = (alphas[last] as number) - (alphas[0] as number);
  if (!span) return null;
  const from = start[1] || "0%";
  const to = end[1] || "100%";
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= last; i++) {
    const x = i === 0 ? 0 : i === last ? 1 : progressOf(words[i]?.[1] ?? "", from, to);
    if (x === null) return null;
    points.push([x, ((alphas[i] as number) - (alphas[0] as number)) / span]);
  }
  const easing = fitEasing(points);
  if (!easing) return null;
  return { lead, start, end, ...(easing !== "linear" ? { easing } : {}) };
}

/** `to right top` as the list names it (`to top right`); null for anything else. */
function normalizeSide(text: string): Direction | null {
  const words = text.split(" ");
  if (words[0] !== "to" || words.length < 2 || words.length > 3) return null;
  const sides = words.slice(1);
  const vertical = sides.find((s) => s === "top" || s === "bottom");
  const horizontal = sides.find((s) => s === "left" || s === "right");
  if ((vertical ? 1 : 0) + (horizontal ? 1 : 0) !== sides.length) return null;
  const name = ["to", vertical, horizontal].filter(Boolean).join(" ");
  return (DIRECTIONS as readonly string[]).includes(name) ? (name as Direction) : null;
}

/** `left top`, `center center`, `50% 50%`… as the list names it; null for one it doesn't have. */
function normalizePosition(text: string): Position | null {
  const words = text.split(" ").filter((w) => w !== "center");
  if (!words.length || text === "50% 50%") return "center";
  const vertical = words.find((w) => w === "top" || w === "bottom");
  const horizontal = words.find((w) => w === "left" || w === "right");
  if ((vertical ? 1 : 0) + (horizontal ? 1 : 0) !== words.length) return null;
  return [vertical, horizontal].filter(Boolean).join(" ") as Position;
}

/**
 * The fade's stops: opaque at `from`, clear at `to` (none: the gradient's own ends), or as opaque as each says.
 * Eased, the stops in between too: the easing sampled, each at its x between from and to, its opacity at its y.
 */
function stops(from: string, to: string, { fromOpacity, toOpacity, easing }: StopOpacities & FadeEasing = {}): string {
  const first = `${stopColor(fromOpacity, "black")}${from ? ` ${from}` : ""}`;
  const last = `${stopColor(toOpacity, "transparent")}${to ? ` ${to}` : ""}`;
  const curve = gradientCurve(easing);
  if (!curve) return `${first}, ${last}`;
  const alpha = (opacity: string | undefined, usual: number) => (opacity ? Number(opacity.slice(0, -1)) : usual) / 100;
  const a = alpha(fromOpacity, 100);
  const b = alpha(toOpacity, 0);
  // Ends as opaque as each other: nothing changes, nothing to ease.
  if (a === b) return `${first}, ${last}`;
  const samples = easedSamples(curve);
  const between = samples.slice(1, -1).map(([x, y]) => {
    const opacity = Number((a + (b - a) * y).toFixed(3));
    const color = opacity >= 1 ? "black" : opacity <= 0 ? "transparent" : `rgb(0 0 0 / ${opacity})`;
    return `${color} ${positionAt(from || "0%", to || "100%", x)}`;
  });
  return [first, ...between, last].join(", ");
}

/** A mask's CSS: one layer, or two for both edges of an axis (as Tailwind's mask-x). */
export function maskLayers(mask: Mask): string[] {
  if (isBoxMask(mask)) return splitTopLevel(BOX_IMAGE, ",").map((l) => l.trim());
  if (mask.type === "image") return [urlText(mask.url)];
  if (mask.type === "custom") return mask.text.trim() ? [mask.text.trim()] : [];
  if (mask.type === "radial") {
    return [`radial-gradient(${mask.at === "center" ? "" : `at ${mask.at}, `}${stops(mask.from, mask.to, mask)})`];
  }
  const fade = (direction: string) => `linear-gradient(${direction}, ${stops(mask.from, mask.to, mask)})`;
  if (mask.direction === "left and right") return [fade("to right"), fade("to left")];
  if (mask.direction === "top and bottom") return [fade("to bottom"), fade("to top")];
  if (mask.direction === "angle") return [fade(mask.angle.trim() || "180deg")];
  return [fade(mask.direction)];
}

/** The masks as mask-image's value ("" for none left). */
export function formatMask(masks: Mask[] | "none"): string {
  if (masks === "none") return "none";
  return masks.flatMap(maskLayers).join(", ");
}

/**
 * The changes for these masks (null: none left), with what the element declares now, as one step:
 * - mask-image, always;
 * - a box mask's clip and `exclude`, taken off again when it goes;
 * - `mask-composite: intersect` with a linear or radial mask (stacked fades keep only what every one keeps, as
 *   Tailwind's mask utilities write); cleared (or `none`), an `intersect` goes with it; custom masks and images
 *   leave it as it is;
 * - an image's size, position and repeat, as lists with an entry per layer (background-image's way), touched only
 *   while an image is or was there.
 * An image with no url yet isn't written: an empty url hides the whole element.
 */
export function maskChanges(next: Mask[] | "none" | null, declared: (property: string) => string): Array<[string, string]> {
  const masks = Array.isArray(next) ? next.filter((m) => m.type !== "image" || m.url) : next;
  const box = Array.isArray(masks) ? masks.find(isBoxMask) : undefined;
  const was = readMasks(declared);
  const wasBox = Array.isArray(was) && was.some(isBoxMask);
  const want: Record<string, string> = {};
  if (box) {
    want["mask-image"] = BOX_IMAGE;
    want["mask-clip"] = `${BOX_MASKS[box.type]}, border-box`;
    want["mask-composite"] = "exclude";
  } else {
    want["mask-image"] = masks === "none" ? "none" : masks?.length ? formatMask(masks) : "";
    if (wasBox) want["mask-clip"] = "";
    const composite = declared("mask-composite");
    if (Array.isArray(masks) && masks.some((m) => m.type === "linear" || m.type === "radial")) want["mask-composite"] = "intersect";
    else if ((!Array.isArray(masks) || !masks.length) && composite === "intersect") want["mask-composite"] = "";
    else if (wasBox) want["mask-composite"] = "";
  }
  const images = (list: typeof masks) => (Array.isArray(list) ? list.filter((m) => m.type === "image") : []);
  if (images(masks).length || images(was).length) {
    const layers = Array.isArray(masks) && !box ? masks.flatMap((m) => maskLayers(m).map(() => m)) : [];
    for (const o of OPTION_NAMES) {
      const values = layers.map((m) => (m.type === "image" ? m[o] : ""));
      want[IMAGE_OPTIONS[o].property] = optionList(values, IMAGE_OPTIONS[o].initial);
    }
  }
  return Object.entries(want).filter(([p, v]) => p === "mask-image" || v !== declared(p));
}

/** A from/to field's text as a stop: a bare number is a percentage (`50` → `50%`). */
export function stopText(text: string): string {
  const t = text.trim();
  return /^-?\d*\.?\d+$/.test(t) ? `${t}%` : t;
}

/** An angle field's text: a bare number is in degrees (`45` → `45deg`); null when it isn't an angle. */
export function angleText(text: string): string | null {
  const t = text.trim().replace(/\s+/g, " ");
  if (!t) return null;
  const angle = /^-?\d*\.?\d+$/.test(t) ? `${t}deg` : t;
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") return CSS.supports("rotate", angle) ? angle : null;
  return /^-?\d*\.?\d+(deg|turn|rad|grad)$|^(var|calc)\(/.test(angle) ? angle : null;
}

/** An angle field's text one step on (`delta` degrees; a hundredth of a turn or a radian per degree), its unit kept; null when it isn't a number with a unit. */
export function stepAngle(text: string, delta: number): string | null {
  const m = /^(-?\d*\.?\d+)(deg|turn|rad|grad)?$/.exec(text.trim());
  if (!m) return null;
  const unit = m[2] ?? "deg";
  const step = unit === "deg" || unit === "grad" ? delta : delta / 100;
  return `${Math.round((Number(m[1]) + step) * 100) / 100}${unit}`;
}
