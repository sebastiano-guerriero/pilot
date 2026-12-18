import { splitTopLevel } from "../../dom/declared.ts";
import { easedColorStops, easingOfStops } from "../gradient-easing/easing.ts";
import { POSITIONS, type Position } from "../mask/mask.ts";

/**
 * background-image as layers the panel edits, and back
 * (BackgroundImageEditor): an image (`url(…)`), a linear or radial gradient
 * with its color stops and its interpolation (`in oklch`), as plain CSS. What isn't one of them (a conic or
 * repeating gradient, an image-set(), Tailwind's gradients, which are
 * `var(--tw-gradient-stops)`) is a custom layer: its CSS as text.
 */

/** A linear gradient's direction: a side or corner, or an angle (mask-image's, without its two-edge fades). */
export const BG_DIRECTIONS = [
  "to top",
  "to top right",
  "to right",
  "to bottom right",
  "to bottom",
  "to bottom left",
  "to left",
  "to top left",
  "angle",
] as const;
export type BgDirection = (typeof BG_DIRECTIONS)[number];

/** The panel's first select: what kind of layer. `none` declares no image at all (background-image: none). */
export const BG_TYPES = ["image", "linear-gradient", "radial-gradient", "noise", "custom", "none"] as const;
export type BgType = (typeof BG_TYPES)[number];

/**
 * The color space a gradient blends its colors in (`linear-gradient(to right in oklch, …)`, CSS's color
 * interpolation method): Tailwind's four (`bg-linear-to-r/oklch`). "" writes none: the browser's (sRGB, with hex
 * stops). Other spaces CSS has (lab, display-p3…) read as custom.
 */
export const BG_SPACES = ["srgb", "hsl", "oklab", "oklch"] as const;
export type BgSpace = (typeof BG_SPACES)[number];

/** Which way around the hue wheel a polar space (hsl, oklch) goes: "" is CSS's, the shorter. Tailwind's `/longer`… */
export const BG_HUES = ["shorter", "longer", "increasing", "decreasing"] as const;
export type BgHue = (typeof BG_HUES)[number];

/** The spaces that have a hue to go around. */
export const POLAR: readonly BgSpace[] = ["hsl", "oklch"];

/** A gradient's interpolation: its space ("" for none written) and, in a polar one, its hue ("" for the shorter). */
export interface Blend {
  space: BgSpace | "";
  hue: BgHue | "";
}

/** A color stop: its color, and where it sits (`""`: where the browser spreads it). */
export interface Stop {
  color: string;
  position: string;
}

/**
 * A noise layer's own values, written into its SVG, never as the element's opacity or filter (the owner's call,
 * 2026-12-15: rows with defaults that look right at once): the grain (feTurbulence's baseFrequency: more is finer),
 * and the opacity and saturation in percent (0: gray).
 */
export interface Noise {
  grain: number;
  opacity: number;
  saturation: number;
}

/**
 * How a gradient goes from each stop to the next: an easing (`ease-in-out`, a `cubic-bezier(…)`), written as the
 * stops it samples between them (gradient-easing/easing.ts), never shown; left out for linear, the gradient as CSS
 * draws it.
 */
export interface GradientEasing {
  easing?: string;
}

export type BgLayer =
  | { type: "image"; url: string }
  | ({ type: "noise" } & Noise)
  | ({ type: "linear-gradient"; direction: BgDirection; angle: string; stops: Stop[] } & Blend & GradientEasing)
  | ({ type: "radial-gradient"; at: Position; stops: Stop[] } & Blend & GradientEasing)
  | { type: "custom"; text: string };

/** A new gradient's stops: black to white, spread by the browser. */
export const NEW_STOPS: Stop[] = [
  { color: "#000000", position: "" },
  { color: "#ffffff", position: "" },
];

/** What + adds: an image, its url to type (the owner's call, 2026-12-02; a black to white gradient before). */
export const NEW_LAYER: BgLayer = { type: "image", url: "" };

/** A new noise layer: the owner's look, a fine gray grain, faint (`baseFrequency 0.8`, grayscale, 20%: 10% hardly showed). */
export const NEW_NOISE: Noise = { grain: 0.8, opacity: 20, saturation: 0 };

/** A number as the SVG writes it, without float noise (0.1, not 0.10000000000000001). */
const num = (n: number) => String(Number(n.toFixed(4)));

/**
 * A noise layer's SVG: turbulence (the owner's snippet's), made gray as far as its saturation says, drawn at its
 * opacity over the whole box (no size of its own: it fills the element, its grain the same at any size). In an
 * image, so it's plain CSS: an SVG filter can't be a data URI in Chrome or Safari, and Pilot adds no elements.
 * Drawn the same in Chrome, Firefox and Safari's WebKit (checked, 2026-12-15).
 */
export function noiseSvg({ grain, opacity, saturation }: Noise): string {
  return (
    "<svg xmlns='http://www.w3.org/2000/svg'><filter id='n'>" +
    `<feTurbulence baseFrequency='${num(grain)}' stitchTiles='stitch'/>` +
    `<feColorMatrix type='saturate' values='${num(saturation / 100)}'/>` +
    `</filter><rect width='100%' height='100%' filter='url(%23n)' opacity='${num(opacity / 100)}'/></svg>`
  );
}

/** A noise layer's url: its SVG as a data URI, `#` written as `%23`, as a data URI needs. */
export const noiseUrl = (noise: Noise) => `data:image/svg+xml,${noiseSvg(noise)}`;

/** A data URI's escapes undone (`%23` → `#`), only where they're escapes: `100%'` stays. */
const unescapeData = (text: string) => text.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
const sameSvg = (text: string) => unescapeData(text).replace(/"/g, "'").replace(/\s+/g, " ").replace(/>\s+</g, "><").trim();

/**
 * The noise in an image's url, when it's one Pilot writes (its values read back and written again, the same SVG,
 * quotes and escapes aside); null otherwise, an image as it is.
 */
export function noiseOf(url: string): Noise | null {
  const m = /^data:image\/svg\+xml(?:;(?:charset=)?utf-?8)?,(.*)$/is.exec(url.trim());
  if (!m) return null;
  const svg = sameSvg(m[1] as string);
  const value = (pattern: RegExp) => Number(pattern.exec(svg)?.[1] ?? NaN);
  const noise = {
    grain: value(/baseFrequency='([\d.]+)'/),
    saturation: Math.round(value(/type='saturate' values='([\d.]+)'/) * 10000) / 100,
    opacity: Math.round(value(/ opacity='([\d.]+)'/) * 10000) / 100,
  };
  if (Object.values(noise).some((n) => !Number.isFinite(n))) return null;
  return sameSvg(noiseSvg(noise)) === svg ? noise : null;
}

/** A value as layers: null when nothing is set, `none` when it says so. */
export function parseBackground(value: string): BgLayer[] | "none" | null {
  const v = value.trim();
  if (!v) return null;
  if (v.toLowerCase() === "none") return "none";
  return splitTopLevel(v, ",").map((l) => {
    const layer = l.trim();
    return parseLayer(layer) ?? { type: "custom", text: layer };
  });
}

/** One layer, when it's one Pilot writes; null otherwise. */
export function parseLayer(layer: string): BgLayer | null {
  const url = /^url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^"'()\s]*))\s*\)$/is.exec(layer);
  if (url) {
    const text = unescape(url[1] ?? url[2] ?? url[3] ?? "");
    const noise = noiseOf(text);
    return noise ? { type: "noise", ...noise } : { type: "image", url: text };
  }
  const m = /^(linear|radial)-gradient\((.*)\)$/is.exec(layer);
  if (!m) return null;
  const args = splitTopLevel(m[2] as string, ",").map((a) => a.trim().replace(/\s+/g, " "));
  // Its interpolation (`in oklch longer hue`), before or after the direction or `at`: taken out of the first part.
  const blend = blendOf(args[0] ?? "");
  if (blend === null) return null;
  const lineText = blend ? blend.rest : (args[0] ?? "");
  const first = lineText.toLowerCase();
  const linear = m[1]?.toLowerCase() === "linear";
  // The gradient's line (a direction, or `at …`), when its first part is one: else every part is a stop.
  let lead: { direction: BgDirection; angle: string } | { at: Position } | null = null;
  if (linear) {
    const side = normalizeSide(first);
    if (side) lead = { direction: side, angle: "" };
    else if (isAngle(first)) lead = { direction: "angle", angle: lineText };
    else if (blend && !first) lead = { direction: "to bottom", angle: "" };
    else if (blend) return null;
  } else if (/^at /.test(first)) {
    const at = normalizePosition(first.slice(3));
    if (!at) return null;
    lead = { at };
    // A shape or a size (`circle`, `closest-side at top`): not one Pilot writes.
  } else if (/\b(circle|ellipse|closest|farthest)|\sat\s/.test(first)) return null;
  else if (blend && !first) lead = { at: "center" };
  else if (blend) return null;
  const stops = (lead ? args.slice(1) : args).map(parseStop);
  // Two stops at least, each a color with one position at most (no hints, no double positions).
  if (stops.length < 2 || stops.some((s) => !s)) return null;
  const how: Blend = { space: blend?.space ?? "", hue: blend?.hue ?? "" };
  // Eased: the designer's stops and the easing, the stops sampled between them left out.
  const eased = easingOfStops(stops as Stop[], mixSpace(how, stops as Stop[]));
  const parsed = eased?.stops ?? (stops as Stop[]);
  const ease: GradientEasing = eased ? { easing: eased.easing } : {};
  if (linear) {
    const line = lead && "direction" in lead ? lead : { direction: "to bottom" as const, angle: "" };
    return { type: "linear-gradient", ...line, stops: parsed, ...how, ...ease };
  }
  return { type: "radial-gradient", at: lead && "at" in lead ? lead.at : "center", stops: parsed, ...how, ...ease };
}

/**
 * A gradient's first part's interpolation (`to right in oklch longer hue`): its space and hue, and the rest of
 * the part (`to right`). Undefined when it has none; null when it's one Pilot doesn't write (another space, a
 * hue on a space without one): the layer is then custom.
 */
export function blendOf(part: string): (Blend & { rest: string }) | null | undefined {
  const words = part.trim().split(" ").filter(Boolean);
  const lower = words.map((w) => w.toLowerCase());
  const at = lower.indexOf("in");
  if (at < 0) return undefined;
  const space = lower[at + 1] ?? "";
  let end = at + 2;
  let hue = "";
  if (lower[at + 3] === "hue") {
    hue = lower[at + 2] ?? "";
    end = at + 4;
  }
  if (!(BG_SPACES as readonly string[]).includes(space)) return null;
  if (hue && (!(BG_HUES as readonly string[]).includes(hue) || !POLAR.includes(space as BgSpace))) return null;
  return { space: space as BgSpace, hue: hue as BgHue | "", rest: [...words.slice(0, at), ...words.slice(end)].join(" ") };
}

/** The interpolation as CSS, after the gradient's line (` in oklch longer hue`; "" for none). */
export function blendText({ space, hue }: Blend): string {
  if (!space) return "";
  return ` in ${space}${hue && POLAR.includes(space) ? ` ${hue} hue` : ""}`;
}

/** Colors CSS blends in sRGB when a gradient names no space; any other makes it oklab (CSS Images 4). */
const LEGACY = /^(#|rgba?\(|hsla?\(|[a-z]+$|var\()/i;

/**
 * The space an eased gradient's stops are mixed in, as color-mix() names it: the gradient's own (`in oklch longer
 * hue`), else the one CSS blends it in, so the stops in between look as the gradient would.
 */
export function mixSpace(blend: Blend, stops: readonly Stop[]): string {
  if (blend.space) return blendText(blend).trim();
  // The designer's stops: those an easing wrote between them are color-mix()es of them.
  const own = stops.filter((s) => !/^color-mix\(/i.test(s.color.trim()));
  return own.every((s) => LEGACY.test(s.color.trim())) ? "in srgb" : "in oklab";
}

/** A stop as `color [position]`; null for anything else (a hint, two positions). */
function parseStop(text: string): Stop | null {
  const parts = splitTopLevel(text.trim(), " ").filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  const [color, position = ""] = parts as [string, string?];
  if (isLength(color) || (position && !isLength(position) && !/^var\(/i.test(position))) return null;
  return { color, position };
}

/** A length or percentage, or a var() / calc() that may be one. */
function isLength(text: string): boolean {
  return /^-?\d*\.?\d+([a-z%]+)?$/i.test(text) || /^(calc|min|max|clamp)\(/i.test(text);
}

function isAngle(text: string): boolean {
  return /^-?\d*\.?\d+(deg|turn|rad|grad)$/i.test(text) || /^(var|calc)\(/i.test(text);
}

/** `to right top` as the list names it (`to top right`); null for anything else. */
function normalizeSide(text: string): BgDirection | null {
  const words = text.split(" ");
  if (words[0] !== "to" || words.length < 2 || words.length > 3) return null;
  const sides = words.slice(1);
  const vertical = sides.find((s) => s === "top" || s === "bottom");
  const horizontal = sides.find((s) => s === "left" || s === "right");
  if ((vertical ? 1 : 0) + (horizontal ? 1 : 0) !== sides.length) return null;
  const name = ["to", vertical, horizontal].filter(Boolean).join(" ");
  return (BG_DIRECTIONS as readonly string[]).includes(name) ? (name as BgDirection) : null;
}

/** `left top`, `center center`, `50% 50%`… as the list names it; null for one it doesn't have. */
function normalizePosition(text: string): Position | null {
  const words = text.split(" ").filter((w) => w !== "center");
  if (!words.length || text === "50% 50%") return "center";
  const vertical = words.find((w) => w === "top" || w === "bottom");
  const horizontal = words.find((w) => w === "left" || w === "right");
  if ((vertical ? 1 : 0) + (horizontal ? 1 : 0) !== words.length) return null;
  const name = [vertical, horizontal].filter(Boolean).join(" ");
  return (POSITIONS as readonly string[]).includes(name) ? (name as Position) : null;
}

function unescape(text: string): string {
  return text.replace(/\\(.)/g, "$1");
}

/** A url typed with its `url(…)` and quotes: the url alone (bg-image's and the mask's url fields). */
export function urlOf(text: string): string {
  const t = text.trim();
  const inner = /^url\(\s*(.*?)\s*\)$/is.exec(t)?.[1] ?? t;
  return /^(["']).*\1$/s.test(inner) ? inner.slice(1, -1) : inner;
}

/** A url as CSS, quoted (an empty one too: the layer stays, drawing nothing, while its url is typed). */
export function urlText(url: string): string {
  return `url("${url.replace(/["\\]/g, "\\$&")}")`;
}

const stopText = (s: Stop) => (s.position ? `${s.color} ${s.position}` : s.color);

/** A layer's CSS ("" for a custom one with no text: it's left out). */
export function layerText(layer: BgLayer): string {
  if (layer.type === "custom") return layer.text.trim();
  if (layer.type === "image") return urlText(layer.url);
  if (layer.type === "noise") return urlText(noiseUrl(layer));
  const stops = easedColorStops(layer.stops, layer.easing, mixSpace(layer, layer.stops)).map(stopText).join(", ");
  const blend = blendText(layer);
  if (layer.type === "radial-gradient") {
    // Its center (`at top`) and its interpolation, before the stops; neither when it's the default.
    const lead = `${layer.at === "center" ? "" : `at ${layer.at}`}${blend}`.trim();
    return `radial-gradient(${lead ? `${lead}, ` : ""}${stops})`;
  }
  const line = layer.direction === "angle" ? layer.angle.trim() || "180deg" : layer.direction;
  return `linear-gradient(${line}${blend}, ${stops})`;
}

/** The layers as background-image's value ("" for none left). */
export function formatBackground(layers: BgLayer[] | "none"): string {
  if (layers === "none") return "none";
  return layers.map(layerText).filter(Boolean).join(", ");
}

/** The layer as another type: a gradient keeps its stops, custom starts from its CSS, an image from no url. */
export function asType(layer: BgLayer | "none", type: BgType): BgLayer | "none" {
  if (type === "none") return "none";
  const gradient = layer !== "none" && (layer.type === "linear-gradient" || layer.type === "radial-gradient") ? layer : null;
  // A gradient keeps its stops, its interpolation and its easing.
  const stops = gradient?.stops ?? NEW_STOPS;
  const how: Blend & GradientEasing = { space: gradient?.space ?? "", hue: gradient?.hue ?? "", ...(gradient?.easing ? { easing: gradient.easing } : {}) };
  if (type === "linear-gradient") return { type: "linear-gradient", direction: "to bottom", angle: "", stops, ...how };
  if (type === "radial-gradient") return { type: "radial-gradient", at: "center", stops, ...how };
  if (type === "image") return { type: "image", url: layer !== "none" && layer.type === "image" ? layer.url : "" };
  if (type === "noise") return { type: "noise", ...NEW_NOISE };
  return { type: "custom", text: layer === "none" ? "" : layerText(layer) };
}

/** The file an image's url names, for its chip (`/images/hero.jpg` → `hero.jpg`). */
export function fileName(url: string): string {
  const path = url.split(/[?#]/)[0] ?? "";
  return path.split("/").filter(Boolean).pop() ?? url;
}

/** What + under the stops adds: a copy of the last stop, at the end. */
export function withStop(stops: Stop[]): Stop[] {
  const last = stops[stops.length - 1] ?? { color: "#000000", position: "" };
  return [...stops, { color: last.color, position: "" }];
}

/**
 * The stops with stop `index` at `position`, moved to where it now falls (the owner's ask: typed out of order, a
 * stop takes its place): before the first other stop that sits further along, where the others sit with it in
 * place (their positions, or where the browser puts them, impliedPositions()), else last. Only a percentage
 * moves it, past only the stops placed in percentages: a length or a variable can't be told apart from them
 * without the gradient's size, and an empty position is the browser's.
 */
export function placeStop(stops: Stop[], index: number, position: string): Stop[] {
  const stop = { ...(stops[index] as Stop), position };
  const placed = stops.map((s, i) => (i === index ? stop : s));
  const at = percentOf(position);
  if (at === null) return placed;
  const where = impliedPositions(placed).map((implied, i) => percentOf(placed[i]?.position || implied));
  const others = placed.filter((_, i) => i !== index);
  const otherAt = where.filter((_, i) => i !== index);
  const to = otherAt.findIndex((p) => p !== null && p > at);
  others.splice(to < 0 ? others.length : to, 0, stop);
  return others;
}

function percentOf(position: string): number | null {
  const m = /^(-?\d*\.?\d+)%$/.exec(position.trim());
  return m ? Number(m[1]) : null;
}

/**
 * Where the browser puts the stops that have no position, as percentages (their fields' placeholders): the first
 * at 0%, the last at 100%, the ones between two placed stops spread evenly between them. "" where it can't say
 * (a neighbour placed in px, or by a variable), and for the stops that have a position.
 */
export function impliedPositions(stops: Stop[]): string[] {
  const percent = (p: string) => {
    const m = /^(-?\d*\.?\d+)%$/.exec(p.trim());
    return m ? Number(m[1]) : null;
  };
  // A number where it's known, null where it's placed some other way, undefined where it's left to the browser.
  const at: Array<number | null | undefined> = stops.map((s, i) =>
    s.position ? percent(s.position) : i === 0 ? 0 : i === stops.length - 1 ? 100 : undefined,
  );
  const placeholders = stops.map(() => "");
  const show = (n: number) => `${Math.round(n * 100) / 100}%`;
  for (let i = 0; i < stops.length; i++) {
    if (stops[i]?.position) continue;
    if (at[i] !== undefined) {
      placeholders[i] = at[i] === null ? "" : show(at[i] as number);
      continue;
    }
    // A run of stops left to the browser, between two placed ones: spread evenly.
    let end = i;
    while (at[end] === undefined) end++;
    const from = at[i - 1];
    const to = at[end];
    for (let k = i; k < end; k++) {
      placeholders[k] = typeof from === "number" && typeof to === "number" ? show(from + ((to - from) * (k - i + 1)) / (end - i + 1)) : "";
    }
    i = end - 1;
  }
  return placeholders;
}
