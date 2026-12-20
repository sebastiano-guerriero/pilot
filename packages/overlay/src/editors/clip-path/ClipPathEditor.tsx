import { useState } from "preact/hooks";
import { parseValue } from "../../css/values.ts";
import { withoutZoom } from "../../dom/pageZoom.ts";
import { PolygonCanvas } from "../../ui/components/PolygonCanvas/PolygonCanvas.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { type PresetConfig, type PresetFunction, presetEditor } from "../preset/PresetEditor.tsx";
import type { PropertyEditorProps } from "../types.ts";
import { parseInset } from "./inset.ts";
import { InsetRows } from "./InsetRows.tsx";
import { addPoint, formatPolygon, type Point, parsePolygon } from "./polygon.ts";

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
 * The element's border box, clip-path's (px), or null when it can't be measured: the layout's, which neither a
 * transform nor Pilot's zoom changes; read at 100% all the same, as all that's sent to the agent.
 */
export function borderBox(element: Element | undefined): { width: number; height: number } | null {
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
    return width > 0 && height > 0 ? { width, height } : null;
  });
}

/**
 * Half the element's shortest side (px), what `circle()` is as wide as, or null for a square (and an element that
 * can't be measured): there `calc(50% - …)` is exact.
 */
export function closestSide(element: Element | undefined): number | null {
  const box = borderBox(element);
  if (!box || Math.abs(box.width - box.height) < 0.5) return null;
  return Math.min(box.width, box.height) / 2;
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
 * The polygon's canvas, under the row for `polygon` and the shapes that are polygons (triangle…): their corners,
 * to add, drag and remove (PolygonCanvas), written as a polygon in percent, so it follows the element. Picked with
 * no polygon set, it starts empty: corners clicked are kept here, not written, until there are three (fewer clip the
 * whole element away); from then on it keeps three at least. Under it, the polygon as CSS, to read and type, as the
 * easing curve's numbers under its graph (the owner's ask, 2026-12-19): any clip-path typed there is taken (a
 * polygon in px goes to custom, the canvas with it); emptied, the element sets none.
 */
function PolygonRows({
  value,
  tab,
  element,
  onChange,
  onHint,
  onReturnToSearch,
}: { value: string; tab(direction: 1 | -1): void } & PropertyEditorProps) {
  const written = value ? (parseValue(PROPERTY, value) ?? value) : "";
  const polygon = parsePolygon(written);
  const [draft, setDraft] = useState<Point[]>([]);
  const box = borderBox(element);
  return (
    <>
      <PolygonCanvas
        points={polygon?.points ?? draft}
        aspect={box ? box.width / box.height : null}
        add={addPoint}
        min={polygon ? 3 : 0}
        label="clip-path polygon"
        onHint={onHint}
        onPoints={(points, gesture) => {
          if (points.length < 3) return setDraft(points);
          setDraft([]);
          onChange(PROPERTY, formatPolygon({ ...polygon, points }), { gesture });
        }}
      />
      <PropertyRow label="clip-function">
        <PropertyInputText
          value={polygon ? written : ""}
          label="clip-function"
          placeholder="polygon(…)"
          onCommit={(text) => {
            if (!text.trim()) return polygon && onChange(PROPERTY, "");
            const next = parseValue(PROPERTY, text);
            if (next && next !== written) onChange(PROPERTY, next);
          }}
          onSubmit={onReturnToSearch}
          onTab={tab}
        />
      </PropertyRow>
    </>
  );
}

const PROPERTY = "clip-path";

/**
 * The boxes, each the whole value: the element cut to its border box (its border-radius's curves too, with its
 * shadow and outline cut off), its padding box (the border cut off) or its content box (the padding too). A shape
 * with a box after it (`inset(1px) padding-box`) is custom.
 */
const BOXES = ["border-box", "padding-box", "content-box"];

/**
 * clip-path: one shape the element is cut to, so one row, not a list (a mask's chips and +: CSS takes a single
 * clip-path). A select with a few shapes by name: circle and ellipse with their inset beside them, then the
 * polygons, `polygon` first, any of them drawn on a canvas under the row (PolygonRows), with inset before them, its sides and
 * radius in rows under it (InsetRows); then the boxes; then custom, for any other value (`inset(0 0 20% 0)`, `polygon(…)`, `url(#clip)`), then none (to
 * take a clip off at a width). See PresetEditor. Tailwind has no classes for it.
 */
const config: PresetConfig = {
  property: PROPERTY,
  label: "Clip path",
  presets: ["circle", "ellipse", "inset", "polygon", ...Object.keys(CLIP_POLYGONS), ...BOXES, "none"],
  values: CLIP_POLYGONS,
  functions: { circle, ellipse },
  matches: { inset: (value) => parseInset(value) !== null, polygon: (value) => parsePolygon(value) !== null },
  below: (option, value, props, tab) =>
    option === "inset" ? (
      <InsetRows {...props} value={value} tab={tab} />
    ) : option === "polygon" || option in CLIP_POLYGONS ? (
      <PolygonRows {...props} value={value} tab={tab} />
    ) : null,
  placeholder: "polygon(…)",
  customLabel: "custom clip-path",
};

export const clipPathEditor = presetEditor(config);
