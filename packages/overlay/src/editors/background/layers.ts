import { splitTopLevel } from "../../dom/declared.ts";
import { type BgLayer, formatBackground, parseBackground } from "./background.ts";

/**
 * A background's layers as the background-image panels read and write them (the owner's call, 2026-12-02): each
 * layer is its image and its own size, position and repeat, all set in its panel, nowhere else. Written as the
 * longhands, never the `background` shorthand (which would reset bg-color): background-image lists the images,
 * and each of the others is one value when every layer has the same (`background-size: cover`, Tailwind's
 * `bg-cover`), else a list, an entry per layer (`cover, auto`). Read from the same longhands (a page's shorthand
 * comes as them too, its text read when the browser doesn't take it apart, dom/declared.ts). The panel's ×
 * clears: every longhand "", never `none` (the type select's).
 */

export const IMAGE = "background-image";

/** The longhands of a layer's own values, and the value each takes with nothing set (what a list fills in). */
export const OPTIONS = {
  size: { property: "background-size", initial: "auto" },
  position: { property: "background-position", initial: "0% 0%" },
  repeat: { property: "background-repeat", initial: "repeat" },
} as const;
export type LayerOption = keyof typeof OPTIONS;
export const OPTION_NAMES = Object.keys(OPTIONS) as LayerOption[];
export const LONGHANDS = OPTION_NAMES.map((o) => OPTIONS[o].property);

/** One layer: its image and its own values ("" where it sets none). */
export interface BgEntry {
  image: BgLayer;
  size: string;
  position: string;
  repeat: string;
}

/** A layer of an image alone. */
export const entryOf = (image: BgLayer): BgEntry => ({ image, size: "", position: "", repeat: "" });

/**
 * What reads as set nothing: `initial`, which Chrome reads for a layer the page's `background` shorthand leaves out
 * (`cover, initial`). CSS's own value written (`auto`, `repeat`, `0% 0%`) is a value: picked, it shows.
 */
function isUnset(value: string): boolean {
  const v = value.trim().toLowerCase().replace(/\s+/g, " ");
  return v === "initial" || v === "initial initial";
}

/**
 * A position as the select names it: the browser writes keywords in pairs (`center center`, `left top`); the
 * presets are Tailwind's (`center`, `top left`, `left`).
 */
export function presetPosition(value: string): string {
  const words = value.trim().toLowerCase().split(/\s+/);
  if (words.length !== 2 || !words.every((w) => /^(?:left|right|top|bottom|center)$/.test(w))) return value.trim();
  const vertical = words.find((w) => w === "top" || w === "bottom");
  const horizontal = words.find((w) => w === "left" || w === "right");
  return [vertical, horizontal].filter(Boolean).join(" ") || "center";
}

/** Each layer's own value of `option`, from its longhand's list (CSS repeats a shorter one). Also the mask's images'. */
export function optionsOf(option: LayerOption, list: string, count: number): string[] {
  const parts = list.trim() ? splitTopLevel(list, ",").map((p) => p.trim()) : [];
  return Array.from({ length: count }, (_, i) => {
    const v = parts.length ? (parts[i % parts.length] as string) : "";
    if (!v || isUnset(v)) return "";
    return option === "position" ? presetPosition(v) : v;
  });
}

/**
 * The layers, from what the element declares: background-image and the option longhands (a page's `background`
 * shorthand comes as them, dom/declared.ts). `none`: background-image: none.
 */
export function readLayers(declared: (property: string) => string): BgEntry[] | "none" {
  const lists = Object.fromEntries(OPTION_NAMES.map((o) => [o, declared(OPTIONS[o].property)])) as Record<LayerOption, string>;
  const layers = parseBackground(declared(IMAGE));
  if (layers === "none") return "none";
  if (!layers) return [];
  const per = Object.fromEntries(OPTION_NAMES.map((o) => [o, optionsOf(o, lists[o], layers.length)])) as Record<LayerOption, string[]>;
  return layers.map((image, i) => ({ image, size: per.size[i] ?? "", position: per.position[i] ?? "", repeat: per.repeat[i] ?? "" }));
}

/**
 * The longhands' values for these layers: background-image's list, and each option as one value when every layer
 * has the same, else a list with CSS's own value where a layer sets none. "" for an option no layer sets.
 */
export function writeLayers(entries: BgEntry[] | "none"): Record<string, string> {
  if (entries === "none") return { [IMAGE]: "none", ...Object.fromEntries(LONGHANDS.map((p) => [p, ""])) };
  const out: Record<string, string> = { [IMAGE]: formatBackground(entries.map((e) => e.image)) };
  for (const option of OPTION_NAMES) out[OPTIONS[option].property] = optionList(entries.map((e) => e[option]), OPTIONS[option].initial);
  return out;
}

/**
 * An option's longhand for layers' own values: "" when none sets one, one value when all are the same, else a list
 * with CSS's own value (`initial`) where a layer sets none (`cover, auto`). Also the mask's images'.
 */
export function optionList(values: string[], initial: string): string {
  const filled = values.map((v) => v || initial);
  return values.every((v) => !v) ? "" : filled.every((v) => v === filled[0]) ? (filled[0] as string) : filled.join(", ");
}
