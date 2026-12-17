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
  functions?: Record<string, { initial: string; label: string; step: number; drag: number }>;
  /** The editor this one is shown with when the search lands on that one (corner-shape with border-radius). */
  family?: string;
}

export const CUSTOM = "custom";

/**
 * What the select shows for a value: "" (none), a preset, or custom. A value
 * written another way that means a preset (`16/9`, `1.0`) shows as it.
 */
export function presetOption(config: Pick<PresetConfig, "property" | "presets" | "functions">, value: string): string {
  const v = value.trim();
  if (!v) return "";
  const fn = functionOf(config, v);
  if (fn) return fn.name;
  const parsed = parseValue(config.property, v) ?? v;
  return config.presets.includes(parsed) ? parsed : CUSTOM;
}

/** A value that's one of the config's functions (`superellipse(2)`): its name and its number, as written. */
export function functionOf(config: Pick<PresetConfig, "functions">, value: string): { name: string; arg: string } | null {
  const m = value.trim().match(/^([a-z-]+)\((.+)\)$/i);
  const name = m?.[1]?.toLowerCase();
  return m && name && config.functions?.[name] ? { name, arg: (m[2] as string).trim() } : null;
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

  // Custom, picked before a value is typed. Any change of value clears it.
  const [pickedCustom, setPickedCustom] = useState(false);
  useEffect(() => setPickedCustom(false), [value]);
  const option = pickedCustom ? CUSTOM : presetOption(config, value);
  // A function's number (superellipse), shown in the field instead of the whole value.
  const fn = pickedCustom ? undefined : config.functions?.[option];
  const custom = option === CUSTOM || !!fn;

  const focusSelect = () => selectRef.current?.focus();
  const focusField = () => {
    fieldRef.current?.focus();
    fieldRef.current?.select();
  };
  useLayoutEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.edge === "last" && custom) focusField();
    else focusSelect();
  }, [focusRequest]);

  // Past the row: on to the next editor (or back to the search).
  const tabOut = (direction: 1 | -1) => (onTabOut ? onTabOut(direction) : onReturnToSearch?.());

  return (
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
            setPickedCustom(true);
            // Straight into the field, to type the value.
            requestAnimationFrame(focusField);
            return;
          }
          setPickedCustom(false);
          const picked = config.functions?.[next];
          if (picked) {
            // A function already set keeps its number.
            if (functionOf(config, value)?.name !== next) onChange(property, `${next}(${picked.initial})`);
            // Into its field, to tune the number, as custom does.
            requestAnimationFrame(focusField);
            return;
          }
          if (next !== value) onChange(property, next);
        }}
        onTab={(direction) => (direction > 0 && custom ? focusField() : tabOut(direction))}
      />
      {custom && (
        <PropertyInputText
          value={fn ? (functionOf(config, value)?.arg ?? "") : presetOption(config, value) === CUSTOM ? value : ""}
          placeholder={isMixed(props, property) ? MIXED : fn ? undefined : config.placeholder}
          label={fn ? fn.label : config.customLabel}
          inputRef={fieldRef}
          tokens={tokensFor(property)}
          computed={fn ? undefined : props.values?.[property]}
          math={mathFor(property)}
          onCommit={(text) => {
            if (!text.trim()) return onChange(property, "");
            const next = parseValue(property, fn ? `${option}(${text.trim()})` : text);
            if (next && next !== value) onChange(property, next);
          }}
          onStep={
            fn
              ? (delta, text, gesture) => {
                  const n = Number.parseFloat(text);
                  const next = round2((Number.isFinite(n) ? n : Number.parseFloat(fn.initial)) + delta * fn.step);
                  onChange(property, `${option}(${next})`, { gesture });
                }
              : undefined
          }
          // Its drag handle: from the number the drag started at, one undo step; back at the start, the
          // earlier value is restored (no fake edit).
          onScrub={
            fn
              ? (steps, startText, gesture) => {
                  if (steps === 0) return props.onRevert?.(property, gesture);
                  const n = Number.parseFloat(startText);
                  const next = round2((Number.isFinite(n) ? n : Number.parseFloat(fn.initial)) + steps * fn.drag);
                  onChange(property, `${option}(${next})`, { gesture });
                }
              : undefined
          }
          onSubmit={onReturnToSearch}
          onTab={(direction) => (direction < 0 ? focusSelect() : tabOut(1))}
        />
      )}
    </PropertyRow>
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
