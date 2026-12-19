import { withoutZoom } from "../../dom/pageZoom.ts";
import { type PresetConfig, type PresetFunction, presetEditor } from "../preset/PresetEditor.tsx";

/** What the polygons write, as the clip kind writes them (css/values.ts, `normalizeClip()`): corner to corner. */
export const CLIP_POLYGONS: Record<string, string> = {
  triangle: "polygon(50% 0, 100% 100%, 0 100%)",
  diamond: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)",
  hexagon: "polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)",
};

/** An inset as typed (`1`, `1px`, `0.5rem`, `-2`): its length (a bare number is px), or "" for none (empty, zero). */
function insetLength(arg: string): string {
  const t = arg.trim();
  if (!t || /^-?0*\.?0+(?:px)?$/.test(t)) return "";
  return /^-?\d*\.?\d+$/.test(t) ? `${t}px` : t;
}

/** The radius `inset` in from the edges: `1px` → `calc(50% - 1px)`, `-1px` (out) → `calc(50% + 1px)`. */
function radius(inset: string): string {
  return inset.startsWith("-") ? `calc(50% + ${inset.slice(1)})` : `calc(50% - ${inset})`;
}

/** A radius's sign and length read back as its inset, with its unit as every length field shows it (`-`, `1px` → `1px`; `+` → `-1px`). */
function insetOf(sign: string, length: string): string {
  return sign === "+" ? `-${length}` : length;
}

const CENTER = String.raw`(?: ?at (?:50% 50%|center))?`;
const RADIUS = String.raw`calc\(50% ([-+]) ([^()]+)\)`;

/** `n` to 2 decimals, without trailing zeros. */
const round2 = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Half the element's shortest side (px), what `circle()` is as wide as, or null for a square (and an element that
 * can't be measured): there `calc(50% - …)` is exact. The border box, clip-path's: the layout's, which neither a
 * transform nor Pilot's zoom changes; read at 100% all the same, as all that's sent to the agent.
 */
export function closestSide(element: Element | undefined): number | null {
  if (!(element instanceof HTMLElement)) return null;
  return withoutZoom(() => {
    const style = getComputedStyle(element);
    const n = (v: string) => Number.parseFloat(v) || 0;
    let width = Number.parseFloat(style.width);
    let height = Number.parseFloat(style.height);
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      width = element.offsetWidth;
      height = element.offsetHeight;
    } else if (style.boxSizing !== "border-box") {
      width += n(style.paddingLeft) + n(style.paddingRight) + n(style.borderLeftWidth) + n(style.borderRightWidth);
      height += n(style.paddingTop) + n(style.paddingBottom) + n(style.borderTopWidth) + n(style.borderBottomWidth);
    }
    if (!(width > 0 && height > 0) || Math.abs(width - height) < 0.5) return null;
    return Math.min(width, height) / 2;
  });
}

/**
 * Circle and ellipse take an inset, a field beside the select: how far in from the element's edges the shape is
 * cut (`1` trims a pixel around a round photo; negative goes out). Empty, the shape the size of the element:
 * `circle()`, `ellipse()` (CSS's defaults, closest side, centered). Set, an ellipse's two radii are 50% less the
 * inset, shares of the width and the height, so it's exact on any box and follows it. A circle's 50% is of the
 * box's diagonal over √2, not its closest side: the same on a square (a round photo), where it's written so; on a
 * rectangle 27px more on a 344×450 box, a jump at the first step. There it's written from the closest side,
 * measured: `circle(171px)` (`calc(172px - 0.5rem)` for another unit), exact, but it doesn't follow the element
 * if its size changes (the owner's call, 2026-12-19; rejected: the field only on squares, and the jump).
 */
const INSET = { initial: "", label: "inset", step: 1, drag: 1, placeholder: "0px" };
const circle: PresetFunction = {
  ...INSET,
  write: (arg, element) => {
    const inset = insetLength(arg);
    if (!inset) return "circle()";
    const side = closestSide(element);
    if (side === null) return `circle(${radius(inset)})`;
    if (!/^-?\d*\.?\d+px$/.test(inset)) {
      const out = inset.startsWith("-");
      return `circle(calc(${round2(side)}px ${out ? "+" : "-"} ${out ? inset.slice(1) : inset}))`;
    }
    return `circle(${round2(Math.max(0, side - Number.parseFloat(inset)))}px)`;
  },
  read: (value, element) => {
    const m = value.match(new RegExp(`^circle\\((?:${RADIUS})?${CENTER}\\)$`));
    if (m) return m[1] ? insetOf(m[1], m[2] as string) : "";
    // Written from the closest side (a rectangle): its inset is what the radius is short of it, measured now.
    const side = closestSide(element);
    if (side === null) return null;
    const px = value.match(new RegExp(`^circle\\((-?\\d*\\.?\\d+)(?:px)?${CENTER}\\)$`));
    if (px) return `${round2(side - Number.parseFloat(px[1] as string))}px`;
    const calc = value.match(new RegExp(`^circle\\(calc\\((\\d*\\.?\\d+)px ([-+]) ([^()]+)\\)${CENTER}\\)$`));
    if (calc && Math.abs(Number(calc[1]) - side) < 0.01) return insetOf(calc[2] as string, calc[3] as string);
    return null;
  },
};
const ellipse: PresetFunction = {
  ...INSET,
  write: (arg) => {
    const inset = insetLength(arg);
    return inset ? `ellipse(${radius(inset)} ${radius(inset)})` : "ellipse()";
  },
  read: (value) => {
    const m = value.match(new RegExp(`^ellipse\\((?:${RADIUS} ${RADIUS})?${CENTER}\\)$`));
    if (!m) return null;
    if (!m[1]) return "";
    return m[1] === m[3] && m[2] === m[4] ? insetOf(m[1], m[2] as string) : null;
  },
};

/**
 * clip-path: one shape the element is cut to, so one row, not a list (a mask's chips and +: CSS takes a single
 * clip-path). A select with a few shapes by name: circle and ellipse with their inset beside them, then the
 * polygons; then custom, for any other value (`inset(0 0 20% 0)`, `polygon(…)`, `url(#clip)`), then none (to
 * take a clip off at a width). See PresetEditor. Tailwind has no classes for it.
 */
const config: PresetConfig = {
  property: "clip-path",
  label: "Clip path",
  presets: ["circle", "ellipse", ...Object.keys(CLIP_POLYGONS), "none"],
  values: CLIP_POLYGONS,
  functions: { circle, ellipse },
  placeholder: "polygon(…)",
  customLabel: "custom clip-path",
};

export const clipPathEditor = presetEditor(config);
