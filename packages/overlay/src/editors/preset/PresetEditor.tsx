import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { mathFor, parseValue } from "../../css/values.ts";
import { Icon, type IconName } from "../../ui/components/Icon/Icon.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { tokensFor } from "../../ui/components/TokenMenu/tokens.ts";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { declaredOf, isMixed, MIXED, resetValueOf } from "../declared.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";

/** A property picked from a few values, or typed (aspect-ratio, flex-grow). */
export interface PresetConfig {
  /** Editor id and the property it writes: `aspect-ratio`. */
  property: string;
  /** Search label: "Aspect ratio". */
  label: string;
  /** The values the select offers, as CSS writes them (parseValue's output), in menu order. */
  presets: readonly string[];
  /** The custom field's placeholder: `x/y`. */
  placeholder?: string;
  /** The custom field's accessible name: `custom aspect ratio`. */
  customLabel: string;
  /** Tailwind's class names for the presets. */
  aliases?: string[];
  /**
   * The select's icon variant: an icon per preset, for `custom`, and for ""
   * (nothing set), as in keywordEditor.
   */
  icons?: Record<string, IconName>;
  /** A word after each preset, dimmed (font-weight's 700 → bold). */
  hints?: Record<string, string>;
  /** The row's label, when the property's name doesn't fit (perspective-origin → persp-origin). */
  name?: string;
  /**
   * Presets that are a function of one number (corner-shape's `superellipse`): picked, the select writes the
   * function with `initial` (`superellipse(1.33)`), and a field beside it shows just the number, written back
   * in the function; ↑/↓ step it by `step` (Shift: ×10), and its drag handle by `drag` a pixel. Listed in
   * `presets` by the function's name.
   */
  functions?: Record<string, PresetFunction>;
  /** The editor this one is shown with when the search lands on that one (corner-shape with border-radius). */
  family?: string;
  /**
   * What a preset writes, where it isn't its name (clip-path's `triangle` → `polygon(50% 0, 100% 100%, 0 100%)`),
   * as parseValue writes it: the select shows the name, and the value, set any way, shows as it.
   */
  values?: Record<string, string>;
  /**
   * Presets that stand for any value they match, after those written exactly (clip-path's `polygon`: any polygon its
   * canvas draws; a triangle's is still `triangle`). Shown with no field; picked, they write nothing, as custom: what's
   * under the row (`below`) writes the value. A value set that they don't match is cleared (it would stay applied).
   */
  matches?: Record<string, (value: string) => boolean>;
  /**
   * What's drawn under the row for the option shown (clip-path's polygon canvas and its field), with the value and the
   * editor's props. Its fields are in the Tab order after the row's: `tab` moves on from them, back to the row's (-1)
   * or on to the next editor (1).
   */
  below?(option: string, value: string, props: PropertyEditorProps, tab: (direction: 1 | -1) => void): ComponentChildren;
}

/** A preset that's a function of one number (see PresetConfig's `functions`). */
export interface PresetFunction {
  /** The number it's picked with ("" for none: clip-path's circle, `circle()`). */
  initial: string;
  /** The field's accessible name. */
  label: string;
  step: number;
  drag: number;
  /** The field's placeholder, for "" (clip-path's inset: `0`). */
  placeholder?: string;
  /**
   * The value for a number, where it isn't `name(n)` (clip-path's circle, inset `1` → `circle(calc(50% - 1px))`);
   * given "" for none. A number's unit, typed or stepped, is kept (`1rem`). `element`, the one edited, for a value
   * that depends on its size (a circle's inset on a rectangle).
   */
  write?(arg: string, element?: Element): string;
  /** The number back from a value (parseValue's), "" for none, or null when the value isn't this preset. With `write`. */
  read?(value: string, element?: Element): string | null;
}

export const CUSTOM = "custom";

/**
 * What the select shows for a value: "" (none), a preset, or custom. A value
 * written another way that means a preset (`16/9`, `1.0`) shows as it.
 */
export function presetOption(
  config: Pick<PresetConfig, "property" | "presets" | "functions" | "values" | "matches">,
  value: string,
  element?: Element,
): string {
  const v = value.trim();
  if (!v) return "";
  const fn = functionOf(config, v, element);
  if (fn) return fn.name;
  const parsed = parseValue(config.property, v) ?? v;
  return (
    config.presets.find((p) => !config.matches?.[p] && presetValue(config, p) === parsed) ??
    Object.keys(config.matches ?? {}).find((p) => config.matches?.[p]?.(parsed)) ??
    CUSTOM
  );
}

/** What picking a preset writes: its value (`values`), or its name. */
export function presetValue(config: Pick<PresetConfig, "values">, preset: string): string {
  return config.values?.[preset] ?? preset;
}

/** A value that's one of the config's functions (`superellipse(2)`): its name and its number, as written. */
export function functionOf(
  config: Pick<PresetConfig, "property" | "functions">,
  value: string,
  element?: Element,
): { name: string; arg: string } | null {
  const v = value.trim();
  const parsed = config.property ? (parseValue(config.property, v) ?? v) : v;
  for (const [name, fn] of Object.entries(config.functions ?? {})) {
    const arg = fn.read?.(parsed, element);
    if (arg != null) return { name, arg };
  }
  const m = v.match(/^([a-z-]+)\((.+)\)$/i);
  const name = m?.[1]?.toLowerCase();
  return m && name && config.functions?.[name] && !config.functions[name].read ? { name, arg: (m[2] as string).trim() } : null;
}

/** A function preset's value for a number (`write`, or `name(n)`). */
export function functionValue(config: Pick<PresetConfig, "functions">, name: string, arg: string, element?: Element): string {
  const fn = config.functions?.[name];
  return fn?.write ? fn.write(arg.trim(), element) : `${name}(${arg.trim()})`;
}

/** `text`'s number moved by `by`, its unit kept (`1rem` → `2rem`); from `from` when it has none. */
function movedBy(text: string, by: number, from: string): string {
  const n = Number.parseFloat(text);
  const unit = Number.isFinite(n) ? (text.trim().match(/[a-z%]+$/i)?.[0] ?? "") : "";
  return `${round2((Number.isFinite(n) ? n : Number.parseFloat(from) || 0) + by)}${unit}`;
}

/** `n` to 2 decimals, without trailing zeros. */
const round2 = (n: number) => String(Math.round(n * 100) / 100);

/**
 * A select with the presets and `custom`, which adds a field next to it for
 * any other value (what every Pilot field accepts for the property, see
 * css/values.ts). With the field, the two share the value area (67px each),
 * like grid-columns.
 * - A value set some other way that means a preset shows as that option;
 *   anything else shows as custom, with its value in the field.
 * - Picking custom writes nothing until a value is typed: the row remembers
 *   it until then (or until the value changes, e.g. undo).
 * - "Select" (no value) clears it, like an emptied field.
 * - A function preset (`functions`: superellipse) writes its initial number, and the field beside it holds just
 *   the number: the designer tunes `1.33`, not `superellipse(1.33)`.
 * Tab goes select → field → next editor.
 */
export function PresetEditor({ config, ...props }: PropertyEditorProps & { config: PresetConfig }) {
  const { onChange, focusRequest, onReturnToSearch, onTabOut } = props;
  const { property } = config;
  // A value only a reset gives shows dimmed, as the placeholder.
  const fromReset = resetValueOf(props, property);
  const value = fromReset ? "" : declaredOf(props, property);
  const selectRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);

  // Custom (or a `matches` preset), picked before a value is written. Any change of value clears it.
  const [picked, setPicked] = useState<string | null>(null);
  // A `matches` preset picked over another shape clears it, and stays picked through that change (`keepPicked`).
  const keepPicked = useRef(false);
  useEffect(() => {
    if (keepPicked.current) keepPicked.current = false;
    else setPicked(null);
  }, [value]);
  const option = picked ?? presetOption(config, value, props.element);
  // A function's number (superellipse), shown in the field instead of the whole value.
  const fn = picked ? undefined : config.functions?.[option];
  const custom = option === CUSTOM || !!fn;

  const focusSelect = () => selectRef.current?.focus();
  const focusField = () => {
    fieldRef.current?.focus();
    fieldRef.current?.select();
  };
  useLayoutEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.edge === "last" && belowField()) belowField()?.focus();
    else if (focusRequest.edge === "last" && custom) focusField();
    else focusSelect();
  }, [focusRequest]);

  // Past the row: on to the next editor (or back to the search).
  const tabOut = (direction: 1 | -1) => (onTabOut ? onTabOut(direction) : onReturnToSearch?.());
  // Past the row's last control: into what's under it (its first field), else on to the next editor.
  const wrapperRef = useRef<HTMLDivElement>(null);
  const belowField = () => wrapperRef.current?.querySelector<HTMLInputElement>(":scope > :not(:first-child) input") ?? null;
  const pastRow = () => {
    const field = belowField();
    if (!field) return tabOut(1);
    field.focus();
    field.select();
  };

  const below = config.below?.(option, value, props, (direction) => (direction > 0 ? tabOut(1) : custom ? focusField() : focusSelect()));
  const row = (
    <PropertyRow label={config.name ?? property}>
      <PropertySelect
        value={option}
        // none last, after custom too (the rule for every select).
        options={[...config.presets.filter((p) => p !== "none"), CUSTOM, ...(config.presets.includes("none") ? ["none"] : [])]}
        label={config.name ?? property}
        placeholder={isMixed(props, property) ? MIXED : fromReset || undefined}
        triggerRef={selectRef}
        iconFor={
          config.icons
            ? (v) => {
                const name = config.icons?.[v];
                return name ? <Icon name={name} /> : null;
              }
            : undefined
        }
        hintFor={config.hints ? (v) => config.hints?.[v] : undefined}
        onChange={(next) => {
          if (next === CUSTOM) {
            setPicked(CUSTOM);
            // Straight into the field, to type the value.
            requestAnimationFrame(focusField);
            return;
          }
          // What's under the row writes it. Another value set (clip-path's ellipse) is cleared, so it doesn't stay
          // applied under an empty canvas (the owner's report, 2026-12-19); one it matches (a triangle) is kept.
          if (config.matches?.[next]) {
            const parsed = value ? (parseValue(property, value) ?? value) : "";
            if (parsed && !config.matches[next]?.(parsed)) {
              keepPicked.current = true;
              onChange(property, "");
            }
            return setPicked(next);
          }
          setPicked(null);
          const picked = config.functions?.[next];
          if (picked) {
            // A function already set keeps its number.
            if (functionOf(config, value, props.element)?.name !== next) onChange(property, functionValue(config, next, picked.initial, props.element));
            // Into its field, to tune the number, as custom does.
            requestAnimationFrame(focusField);
            return;
          }
          if (presetOption(config, value, props.element) !== next) onChange(property, presetValue(config, next));
        }}
        onTab={(direction) => (direction > 0 ? (custom ? focusField() : pastRow()) : tabOut(direction))}
      />
      {custom && (
        <PropertyInputText
          value={fn ? (functionOf(config, value, props.element)?.arg ?? "") : presetOption(config, value, props.element) === CUSTOM ? value : ""}
          placeholder={isMixed(props, property) ? MIXED : fn ? fn.placeholder : config.placeholder}
          label={fn ? fn.label : config.customLabel}
          inputRef={fieldRef}
          tokens={tokensFor(property)}
          computed={fn ? undefined : props.values?.[property]}
          math={mathFor(property)}
          onCommit={(text) => {
            // Emptied, a function with its own form is written without its number (`circle()`); else it's cleared.
            if (!text.trim() && !fn?.write) return onChange(property, "");
            const next = parseValue(property, fn ? functionValue(config, option, text, props.element) : text);
            if (next && next !== value) onChange(property, next);
          }}
          onStep={
            fn
              ? (delta, text, gesture) => {
                  const next = parseValue(property, functionValue(config, option, movedBy(text, delta * fn.step, fn.initial), props.element));
                  if (next) onChange(property, next, { gesture });
                }
              : undefined
          }
          // Its drag handle: from the number the drag started at, one undo step; back at the start, the
          // earlier value is restored (no fake edit).
          onScrub={
            fn
              ? (steps, startText, gesture) => {
                  if (steps === 0) return props.onRevert?.(property, gesture);
                  const next = parseValue(property, functionValue(config, option, movedBy(startText, steps * fn.drag, fn.initial), props.element));
                  if (next) onChange(property, next, { gesture });
                }
              : undefined
          }
          onSubmit={onReturnToSearch}
          onTab={(direction) => (direction < 0 ? focusSelect() : pastRow())}
        />
      )}
    </PropertyRow>
  );
  return below ? (
    <div class="preset-editor" ref={wrapperRef}>
      {row}
      {below}
    </div>
  ) : (
    row
  );
}

/** Define a preset editor (see PresetEditor). */
export function presetEditor(config: PresetConfig): PropertyEditor {
  return {
    id: config.property,
    label: config.label,
    properties: [config.property],
    aliases: config.aliases,
    // Only when given: an editor spread over one (`{ family, ...presetEditor(…) }`) keeps its own.
    ...(config.family ? { family: config.family } : {}),
    component: (props: PropertyEditorProps) => <PresetEditor {...props} config={config} />,
  };
}
