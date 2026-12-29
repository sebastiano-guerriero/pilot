import { useState } from "preact/hooks";
import { LayerList } from "../../ui/components/LayerList/LayerList.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { PropertySwitch } from "../../ui/components/PropertySwitch/PropertySwitch.tsx";
import { closeParens } from "../../css/values.ts";
import { isMotionBlur } from "../../dom/motionBlur.ts";
import { isProgressiveBlur } from "../../dom/progressiveBlur.ts";
import { declaredOf, isMixed } from "../declared.ts";
import { useHeldDrag } from "../heldDrag.ts";
import { MOTION_ANGLE, MOTION_BLUR, MOTION_PROPERTIES, MOTION_START, NO_MOTION } from "../motion-blur/motionBlur.ts";
import { MotionBlurRows } from "../motion-blur/MotionBlurRows.tsx";
import { BACKGROUND, BLUR_PROPERTIES, NONE, PROGRESSIVE_BLUR } from "../progressive-blur/progressiveBlur.ts";
import { ProgressiveBlurRows } from "../progressive-blur/ProgressiveBlurRows.tsx";
import { BLUR, OFFSET, ShadowRows } from "../shadow/ShadowRows.tsx";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import {
  CUSTOM_HINT,
  type Filter,
  type FilterFunction,
  FILTERS,
  filterRange,
  type FilterType,
  formatFilter,
  formatShadow,
  NEW_FILTER,
  noneHint,
  OTHER_TAKES,
  parseFilter,
  parseFilterValue,
  parseShadow,
  type Shadow,
  stepFilterValue,
  supportedFilter,
  tailwindVars,
  withoutTailwindVars,
} from "./filter.ts";

/** What a filter editor edits: filter, backdrop-filter. */
interface FilterConfig {
  /** The property it writes, also the row's label. */
  property: string;
  /** Search label: "Backdrop filter". */
  label: string;
  /** The panel's title: "Backdrop Filter". */
  title: string;
  /** What one is called, for screen readers: "backdrop filter". */
  noun: string;
  /** The functions its select offers, in menu order (then none). */
  functions: readonly FilterFunction[];
  /** Tailwind's class names. */
  aliases: string[];
  /** A line before each function's own help in the footer: what the property applies to. */
  note?: string;
  /** The other kind of blur it has, besides uniform. */
  drawn?: DrawnBlur;
}

/**
 * A blur a script draws (the owner's ask, 2026-12-23: to the designer it's the property's blur, uniform or this kind;
 * what's written differs). It's in the list with the filters, but not in their value: a variable that turns it on and
 * its settings. One at most.
 */
interface DrawnBlur {
  /** Its kind in the blur's switch, and its label there (uniform is the other). */
  kind: "progressive" | "motion";
  label: string;
  /** The variable that turns it on, and every one it writes. */
  property: string;
  properties: readonly string[];
  /** What turns it off where another rule's still applies. */
  off: string;
  isOn(value: string | undefined): boolean;
  /** Whether it's before the filters in the list, or after them: where it's drawn. */
  first: boolean;
  /** Its chip. */
  chip(props: PropertyEditorProps): { name: string; hint: string };
  /** What it's written as, from a uniform blur's value; and that blur from it. */
  from(blur: string): Array<[property: string, value: string]>;
  toUniform(props: PropertyEditorProps): string;
  /** One another rule turns on, written here, to change. */
  again(props: PropertyEditorProps): Array<[property: string, value: string]>;
  /** The panel's footer. */
  hint: string;
  /** Search result of its own (PropertyEditor.types). */
  type: string;
  Rows(props: PropertyEditorProps): preact.JSX.Element;
}

const DRAWN = "drawn";
type Item = Filter | "none" | typeof DRAWN;

const isFilter = (item: Item): item is Filter => typeof item !== "string";
const isBlur = (item: Item) => isFilter(item) && item.fn === "blur";

/** A setting: what's set here, else what applies (a hover that changes one of them), else the script's default. */
const settingOf = (props: PropertyEditorProps, property: string, initial: string): string =>
  declaredOf(props, property).trim() || props.applied?.(property) || initial;

const BLUR_FROM = "--progressive-blur-from-blur";
const BLUR_TO = "--progressive-blur-to-blur";
/** A progressive blur's ends. */
const endsOf = (props: PropertyEditorProps) => ({ from: settingOf(props, BLUR_FROM, "0px"), to: settingOf(props, BLUR_TO, "16px") });

/** The uniform blur a progressive one turns into: as strong as its stronger end. */
function strongerEnd({ from, to }: { from: string; to: string }): string {
  const [a, b] = [from, to].map((v) => /^(\d*\.?\d+)([a-z]*)$/i.exec(v));
  return a && b && (a[2] === b[2] || Number(b[1]) === 0) && Number(a[1]) > Number(b[1]) ? from : to;
}

/** backdrop-filter's (dom/progressiveBlur.ts). First: its layers are under the element, so the filters work on what they blurred. */
const PROGRESSIVE: DrawnBlur = {
  kind: "progressive",
  label: "gradual",
  property: PROGRESSIVE_BLUR,
  properties: BLUR_PROPERTIES,
  off: NONE,
  isOn: isProgressiveBlur,
  first: true,
  chip: (props) => ({ name: "blur", hint: `${endsOf(props).from} → ${endsOf(props).to}` }),
  // The strong end of one that starts at 0.
  from: (blur) => [[PROGRESSIVE_BLUR, BACKGROUND], [BLUR_FROM, "0px"], [BLUR_TO, blur || FILTERS.blur.start]],
  toUniform: (props) => strongerEnd(endsOf(props)),
  again: (props) => [[PROGRESSIVE_BLUR, BACKGROUND], [BLUR_FROM, endsOf(props).from], [BLUR_TO, endsOf(props).to]],
  hint: "It grows along the direction, from one blur to the other.",
  type: "progressive-blur",
  Rows: ProgressiveBlurRows,
};

/** filter's (dom/motionBlur.ts). Last: the script puts it after the element's own filters. */
const MOTION: DrawnBlur = {
  kind: "motion",
  label: "motion",
  property: MOTION_BLUR,
  properties: MOTION_PROPERTIES,
  off: NO_MOTION,
  isOn: isMotionBlur,
  first: false,
  chip: (props) => ({ name: "blur", hint: `${settingOf(props, MOTION_BLUR, NO_MOTION)} ${settingOf(props, MOTION_ANGLE, "90deg")}` }),
  // The same amount, but for one nobody set: a new one has its own, and goes back to a new uniform one.
  from: (blur) => [[MOTION_BLUR, !blur || blur === FILTERS.blur.start ? MOTION_START : blur]],
  toUniform: (props) => {
    const distance = settingOf(props, MOTION_BLUR, MOTION_START);
    return distance === MOTION_START ? FILTERS.blur.start : distance;
  },
  again: (props) => [[MOTION_BLUR, settingOf(props, MOTION_BLUR, MOTION_START)]],
  hint: "A streak along the angle, as of something moving: 90deg is across, 0deg is up and down.",
  type: "motion-blur",
  Rows: MotionBlurRows,
};

const typeOf = (item: Item): FilterType => (item === DRAWN ? "blur" : item === "none" ? "none" : item.fn);

/** A filter of another type, from the function's start value. (Custom isn't offered: only read from the page.) */
function asType(type: Exclude<FilterType, "custom">): Filter | "none" {
  return type === "none" ? "none" : { fn: type, value: FILTERS[type].start };
}

/** What a filter's value means: the panel's footer. */
function hintOf(config: FilterConfig, type: FilterType): string {
  if (type === "none") return noneHint(config.property);
  const own = type === "custom" ? CUSTOM_HINT : FILTERS[type].hint;
  return config.note ? `${config.note} ${own}` : own;
}

/** A chip: the function's name, its value dimmed after it. */
function chipOf(filter: Filter | "none") {
  if (filter === "none") return { name: "none" };
  if (filter.fn === "custom") return { name: "custom", hint: filter.text };
  return { name: filter.fn, hint: filter.value || FILTERS[filter.fn].start };
}

/**
 * filter (and backdrop-filter, `config`), mask-image's way (LayerList): the row lists the element's filters
 * as chips (the function, its value dimmed, × to take it off) and a + that
 * adds one; several are applied in order. A filter is edited in a panel
 * beside the dialog: its function, then its value, with what the value takes
 * said three ways (the select's dimmed unit, the field's placeholder, the
 * panel's footer). A drop-shadow's value is split into rows: x, y, blur, color. × on the last chip clears the property (the element declares no
 * filter); `none` declares filter: none and is the whole value.
 *
 * A blur is uniform or the kind a script draws (`config.drawn`: backdrop-filter's progressive, filter's motion), switched
 * in its panel: one blur taken off and the other put in, in one undo step. Where another rule's still applies (the
 * element's own, under a hover's), it's turned off there too, so only the one picked shows.
 */
function FilterEditor({ config, ...props }: PropertyEditorProps & { config: FilterConfig }) {
  const PROPERTY = config.property;
  const drawn = config.drawn;
  const value = declaredOf(props, PROPERTY);
  const drawnValue = drawn ? declaredOf(props, drawn.property).trim() : "";
  const mixed = isMixed(props, PROPERTY) || (!!drawn && isMixed(props, drawn.property));
  // Under a hover's `backdrop-saturate-150`, the element's own `backdrop-blur-md` still applies.
  const filters = mixed ? null : parseFilter(withoutTailwindVars(value, (name) => declaredOf(props, name) || props.applied?.(name) || ""));
  const uniform = filters === "none" || (Array.isArray(filters) && filters.some(isBlur));
  // Also one another rule turns on, with some of its settings changed here: a hover's, usually just its blur.
  const changed = () => !drawnValue && !uniform && !!drawn?.properties.some((p) => declaredOf(props, p)) && drawn.isOn(props.applied?.(drawn.property));
  // A streak brought to 0 (a drag through it) is still there to bring back, unless it's off for a uniform one, or for none.
  const atZero = () => drawn === MOTION && !uniform && MOTION_PROPERTIES.some((p) => declaredOf(props, p));
  const hasDrawn = !mixed && !!drawn && (drawn.isOn(drawnValue) || changed() || atZero());
  /** The list with the drawn blur in its place. */
  const withDrawn = (others: Item[]): Item[] => (drawn?.first ? [DRAWN, ...others] : [...others, DRAWN]);
  const list: Item[] = hasDrawn
    ? withDrawn(Array.isArray(filters) ? filters : [])
    : filters === "none" || (!filters && !!drawn && drawnValue === drawn.off)
      ? ["none"]
      : (filters ?? []);
  const [open, setOpen] = useState<number | null>(null);

  const clearDrawn = (gesture: object) => {
    for (const p of drawn?.properties ?? []) if (declaredOf(props, p) || isMixed(props, p)) props.onChange(p, "", { gesture });
  };
  // Every write is the whole value.
  const write = (next: Item[], gesture: object = {}) => {
    const set = (property: string, v: string) => props.onChange(property, v, { gesture });
    const plain = next.filter(isFilter);
    if (next.includes(DRAWN)) {
      // No uniform blur besides, from any rule: what applies here without this one's value.
      if (plain.length || value) set(PROPERTY, formatFilter(plain));
      const applied = plain.length ? null : parseFilter(withoutTailwindVars(props.applied?.(PROPERTY) ?? "", (name) => props.applied?.(name) ?? ""));
      if (Array.isArray(applied) && applied.some(isBlur)) set(PROPERTY, formatFilter(applied.filter((f) => !isBlur(f))) || "none");
      return;
    }
    const off = next.includes("none");
    const blurs = off || next.some(isBlur);
    // The drawn one's off value stays while a uniform blur, or none, is in its place.
    const isOff = !!drawn && drawnValue === drawn.off;
    // The filters first: with the drawn one gone before them, the list was empty for a moment, and its panel closed.
    set(PROPERTY, off ? "none" : formatFilter(plain));
    if (!isOff || !blurs) clearDrawn(gesture);
    if (drawn && blurs && !isOff && drawn.isOn(props.applied?.(drawn.property))) set(drawn.property, drawn.off);
  };
  /** The drawn blur put in (`settings`), with the filters in `others`. */
  const draw = (others: Item[], settings: Array<[string, string]>) => {
    const gesture = {};
    const next = withDrawn(others);
    write(next, gesture);
    for (const [property, v] of settings) props.onChange(property, v, { gesture });
    setOpen(next.indexOf(DRAWN));
  };
  const add = () => {
    // Nothing set here, over a drawn blur from another rule (a hover, over the element's own): that one, to change.
    if (drawn && !list.length && !mixed && drawn.isOn(props.applied?.(drawn.property))) return draw([], drawn.again(props));
    const filled = [...list.filter(isFilter), NEW_FILTER];
    const next = hasDrawn ? withDrawn(filled) : filled;
    write(next);
    setOpen(next.lastIndexOf(NEW_FILTER));
  };
  const remove = (index: number) => {
    const next = list.filter((_, i) => i !== index);
    if (next.length) write(next);
    else {
      const gesture = {};
      if (value || !drawn || isMixed(props, PROPERTY)) props.onChange(PROPERTY, "", { gesture });
      clearDrawn(gesture);
    }
    setOpen(null);
  };
  const update = (index: number, filter: Filter | "none", gesture?: object) => {
    // `none` is the whole value: the other filters go.
    if (filter === "none") return write(["none"], gesture);
    write(list.map((f, i) => (i === index ? filter : f)).filter((f) => f !== "none"), gesture);
  };

  // The same blur the other way, as strong.
  const switchBlur = (index: number, to: BlurKind) => {
    const item = list[index];
    if (!drawn) return;
    if (to === "uniform") write(list.map((f) => (f === DRAWN ? { fn: "blur" as const, value: drawn.toUniform(props) } : f)));
    else if (item && isFilter(item) && item.fn === "blur") draw(list.filter((_, i) => i !== index), drawn.from(item.value.trim()));
  };

  const current = open !== null ? list[open] : undefined;
  const drawnHere = current === DRAWN;
  return (
    <LayerList
      label={PROPERTY}
      class="filter-editor"
      items={list.map((item) => (item === DRAWN && drawn ? drawn.chip(props) : chipOf(item as Filter | "none")))}
      mixed={mixed}
      open={open}
      onOpen={setOpen}
      onAdd={add}
      // `none` is the whole value: nothing can be added to it (× takes it off).
      noAdd={list.includes("none")}
      onRemove={remove}
      noun={config.noun}
      panelTitle={config.title}
      focusRequest={props.focusRequest}
      footer={current && (drawnHere && drawn ? [config.note, drawn.hint].filter(Boolean).join(" ") : hintOf(config, typeOf(current)))}
    >
      {open !== null && current && (
        <FilterRows
          {...props}
          config={config}
          filter={current}
          // Only for the one blur that can be (not a second one, nor a ::before's).
          onSwitch={drawn && typeOf(current) === "blur" && (drawnHere || (!hasDrawn && !props.pseudo)) ? (to) => switchBlur(open, to) : undefined}
          onUpdate={(filter, gesture) => update(open, filter, gesture)}
        />
      )}
    </LayerList>
  );
}

type BlurKind = "uniform" | DrawnBlur["kind"];

/** A drop-shadow's length rows. */
const DROP_SHADOW_LENGTHS = [
  { part: "x", kind: OFFSET },
  { part: "y", kind: OFFSET },
  { part: "blur", kind: BLUR },
] as const;

/** The panel's rows for one filter: its function, its value (a drop-shadow's parts, each a row), and what the value means. */
function FilterRows(
  props: PropertyEditorProps & {
    config: FilterConfig;
    filter: Item;
    onUpdate(filter: Filter | "none", gesture?: object): void;
    /** The blur can be uniform or the kind a script draws. */
    onSwitch?(to: BlurKind): void;
  },
) {
  const { config, onUpdate, onRevert, onSwitch } = props;
  const drawn = config.drawn;
  const isDrawn = props.filter === DRAWN;
  // A drawn blur has rows of its own, no filter's.
  const filter: Filter | "none" = props.filter === DRAWN ? "none" : props.filter;
  const PROPERTY = config.property;
  const type = typeOf(props.filter);
  const held = useHeldDrag();
  const shadow = filter !== "none" && filter.fn === "drop-shadow" ? parseShadow(filter.value || FILTERS["drop-shadow"].start) : null;
  const setPart = (part: keyof Shadow, next: string, gesture?: object) => {
    if (shadow && filter !== "none" && filter.fn === "drop-shadow") onUpdate({ ...filter, value: formatShadow({ ...shadow, [part]: next }) }, gesture);
  };

  /** A filter's CSS as text: a custom one, or a drop-shadow that doesn't split into parts. */
  const textRow = (text: string, check: (t: string) => string | null, write: (t: string) => void) => (
    <PropertyRow label="value">
      <PropertyInputText
        value={text}
        label="filter value"
        placeholder={type === "custom" ? "url(#noise)" : FILTERS["drop-shadow"].start}
        onCommit={(typed) => {
          const t = closeParens(typed.trim().replace(/\s+/g, " "));
          const next = t ? check(t) : "";
          if (next !== null && next !== text) write(next);
        }}
      />
    </PropertyRow>
  );

  return (
    <>
      <PropertyRow label="function">
        <PropertySelect
          value={type}
          options={[...config.functions, "none"]}
          label="filter function"
          clearable={false}
          hintFor={(t) => (t === "custom" || t === "none" ? OTHER_TAKES[t] : FILTERS[t as FilterFunction]?.takes)}
          onChange={(t) => t !== type && t !== "custom" && onUpdate(asType(t as Exclude<FilterType, "custom">))}
        />
      </PropertyRow>
      {onSwitch && drawn && (
        <PropertyRow label="type">
          <PropertySwitch<BlurKind> options={[{ value: "uniform", label: "uniform" }, { value: drawn.kind, label: drawn.label }]} value={isDrawn ? drawn.kind : "uniform"} label="blur type" onChange={onSwitch} />
        </PropertyRow>
      )}
      {isDrawn && drawn && <drawn.Rows {...props} />}
      {filter !== "none" && filter.fn !== "custom" && filter.fn !== "drop-shadow" && (
        <PropertyRow label="value">
          <PropertyInputText
            value={filter.value}
            label="filter value"
            placeholder={FILTERS[filter.fn].start}
            onCommit={(text) => {
              const next = text.trim() ? parseFilterValue(filter.fn, text) : "";
              if (next !== null && next !== filter.value) onUpdate({ ...filter, value: next });
            }}
            onStep={(delta, text, gesture) => {
              const next = stepFilterValue(filter.fn, text, delta);
              if (next) onUpdate({ ...filter, value: next }, gesture);
            }}
            onScrub={(steps, startText, gesture) => {
              // Held in the function's range (grayscale's 0–100%): past it, the handle stretches.
              const { min, max } = filterRange(filter.fn);
              const start = Number.parseFloat(stepFilterValue(filter.fn, startText, 0) ?? "");
              const { offset, overflow } = held(gesture, steps, start, 1, min, max);
              // Back where the drag started: the earlier value, not a fake edit.
              if (offset === 0) onRevert?.(PROPERTY, gesture);
              else {
                const next = stepFilterValue(filter.fn, startText, offset);
                if (next) onUpdate({ ...filter, value: next }, gesture);
              }
              return overflow;
            }}
          />
        </PropertyRow>
      )}
      {shadow && (
        <ShadowRows
          element={props.element}
          lengths={DROP_SHADOW_LENGTHS}
          values={{ ...shadow }}
          onChange={(part, next, gesture) => setPart(part as keyof Shadow, next, gesture)}
          onRevert={(gesture) => onRevert?.(PROPERTY, gesture)}
        />
      )}
      {filter !== "none" && filter.fn === "drop-shadow" && !shadow &&
        textRow(filter.value, (t) => (supportedFilter(`drop-shadow(${t})`) ? t : null), (t) => onUpdate({ ...filter, value: t }))}
      {filter !== "none" && filter.fn === "custom" &&
        textRow(filter.text, (t) => (supportedFilter(t) ? t : null), (t) => onUpdate({ fn: "custom", text: t }))}
    </>
  );
}

/** Define a filter editor (see FilterEditor). */
function filterEditorFor(config: FilterConfig): PropertyEditor {
  return {
    id: config.property,
    label: config.label,
    properties: [config.property, ...(config.drawn?.properties ?? [])],
    // Tailwind's own per function, which the property only points at.
    reads: tailwindVars(config.property),
    aliases: config.aliases,
    // The functions, each edited in its panel: every class but the one taking them all off.
    inPanel: [...config.aliases.filter((a) => !a.endsWith("filter-none")), ...(config.drawn?.properties ?? [])],
    ...(config.drawn && { types: [config.drawn.type] }),
    component: (props: PropertyEditorProps) => <FilterEditor {...props} config={config} />,
  };
}

const FUNCTIONS = Object.keys(FILTERS) as FilterFunction[];

export const filterEditor = filterEditorFor({
  property: "filter",
  label: "Filter",
  title: "Filter",
  noun: "filter",
  drawn: MOTION,
  functions: FUNCTIONS,
  // Tailwind's filter utilities: the classes that exist on their own, and one of each scale.
  aliases: [
    "blur",
    "brightness-150",
    "contrast-150",
    "drop-shadow",
    "grayscale",
    "hue-rotate-90",
    "invert",
    "saturate-150",
    "sepia",
    "filter-none",
  ],
});

/**
 * backdrop-filter: the same editor, on what's behind the element (seen
 * through its background, so the background needs to be see-through). The
 * same functions but drop-shadow, which Tailwind has no backdrop version of
 * (a shadow of what's behind means little). Its blur is uniform or progressive.
 */
export const backdropFilterEditor = filterEditorFor({
  property: "backdrop-filter",
  label: "Backdrop filter",
  title: "Backdrop Filter",
  noun: "backdrop filter",
  drawn: PROGRESSIVE,
  functions: FUNCTIONS.filter((f) => f !== "drop-shadow"),
  note: "On what's behind, seen through a see-through background.",
  // Tailwind's backdrop-* utilities: the classes that exist on their own, and one of each scale.
  aliases: [
    "backdrop-blur",
    "backdrop-brightness-150",
    "backdrop-contrast-150",
    "backdrop-grayscale",
    "backdrop-hue-rotate-90",
    "backdrop-invert",
    "backdrop-opacity-50",
    "backdrop-saturate-150",
    "backdrop-sepia",
    "backdrop-filter-none",
  ],
});
