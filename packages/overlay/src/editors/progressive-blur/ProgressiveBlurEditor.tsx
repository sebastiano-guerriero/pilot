import { useState } from "preact/hooks";
import { displayValue } from "../../css/values.ts";
import { isProgressiveBlur } from "../../dom/progressiveBlur.ts";
import { Icon } from "../../ui/components/Icon/Icon.tsx";
import { LayerList } from "../../ui/components/LayerList/LayerList.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { tokensFor } from "../../ui/components/TokenMenu/tokens.ts";
import { declaredOf, isMixed, MIXED } from "../declared.ts";
import { useScrub } from "../length/useScrub.ts";
import { DIRECTION_ICONS } from "../mask/MaskImageEditor.tsx";
import { stepAngle } from "../rotate/rotate.ts";
import { stepField } from "../step.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import {
  angleOf,
  BACKGROUND,
  BLUR_DIRECTIONS,
  BLUR_PROPERTIES,
  BLUR_SETTINGS,
  BLUR_TYPES,
  type BlurDirection,
  type BlurSetting,
  type BlurType,
  CONTENT,
  DIRECTION,
  directionOf,
  NONE,
  onlyContent,
  parseSetting,
  PROGRESSIVE_BLUR,
} from "./progressiveBlur.ts";

/** What each type blurs: the panel's footer. */
const HINTS: Record<BlurType, string> = {
  content: "Blurs the element, its content included.",
  background: "Blurs its background and what's behind it; its content stays sharp.",
  none: "No blur, though the page sets it (at a width, say). × declares nothing.",
};

/** Its preview: the blur's direction, and whether it's under the content (ProgressiveBlurEditor.css). */
function BlurSwatch({ type, direction }: { type: string; direction: string }) {
  // A direction that isn't an angle here (a variable): the default's.
  const angle = /^-?\d*\.?\d+(deg|turn|rad|grad)$/.test(direction) ? direction : "180deg";
  return <span class="blur-swatch" data-type={type} style={{ "--direction": angle }} aria-hidden="true" />;
}

/**
 * Progressive blur (the owner's ask, 2026-12-23): a blur that grows along the element, box-shadow's row for one. A + adds
 * it, its chip opens the panel: the type (content, background, as Figma's layer and background blur, or none), then a
 * linear mask's rows (the owner's call): its direction, where it goes from and to along it, and the blur at each. +
 * sets the two blurs; the rest, not set, show their defaults, dimmed. Its script draws it (dom/progressiveBlur.ts): Pilot's copy until the project
 * has its own.
 */
function ProgressiveBlurEditor(props: PropertyEditorProps) {
  const value = declaredOf(props, PROGRESSIVE_BLUR).trim();
  const mixed = isMixed(props, PROGRESSIVE_BLUR);
  // set: a type, or none (declared, to take off the page's); on: it blurs
  const set = !mixed && value !== "";
  const on = set && isProgressiveBlur(value);
  const [open, setOpen] = useState<number | null>(null);
  const contentOnly = onlyContent(props.element);
  const direction = declaredOf(props, DIRECTION).trim();
  const swatch = (type: string) => (type === NONE ? <Icon name="mask-none" /> : <BlurSwatch type={type} direction={direction} />);

  const setType = (type: string) => {
    if (type === value) return;
    const gesture = {};
    props.onChange(PROGRESSIVE_BLUR, type, { gesture });
    // Turned on: the blur at each end is set too, in the same undo step (the owner's call: values, not defaults dimmed).
    if (on || type === NONE) return;
    for (const { property, unit, initial } of BLUR_SETTINGS) if (unit === "px" && !declaredOf(props, property) && !isMixed(props, property)) props.onChange(property, initial, { gesture });
  };
  // Content first: it shows on any element (behind one, there may be nothing to see blurred).
  const add = () => {
    setType(CONTENT);
    setOpen(0);
  };
  // The blur and its settings, in one undo step.
  const remove = () => {
    const gesture = {};
    for (const property of BLUR_PROPERTIES) if (declaredOf(props, property) || isMixed(props, property)) props.onChange(property, "", { gesture });
    setOpen(null);
  };

  return (
    <LayerList
      label="progressive-blur"
      items={set ? [{ name: value, swatch: swatch(value) }] : []}
      mixed={mixed}
      open={open}
      onOpen={setOpen}
      onAdd={add}
      // One per element (or none): nothing to add once it's there.
      noAdd={set}
      onRemove={remove}
      noun="progressive blur"
      panelTitle="Progressive Blur"
      focusRequest={props.focusRequest}
      footer={HINTS[value as BlurType]}
    >
      {open === 0 && set && (
        <>
          <PropertyRow label="type">
            <PropertySelect
              value={value === BACKGROUND && contentOnly ? CONTENT : value in HINTS ? value : ""}
              options={BLUR_TYPES}
              disabled={contentOnly ? [BACKGROUND] : undefined}
              label="progressive blur type"
              clearable={false}
              iconFor={swatch}
              onChange={setType}
            />
          </PropertyRow>
          {on &&
            BLUR_SETTINGS.map((setting) =>
              setting.property === DIRECTION ? (
                <DirectionRows key={setting.property} {...props} setting={setting} />
              ) : (
                <SettingRow key={setting.property} {...props} setting={setting} />
              ),
            )}
        </>
      )}
    </LayerList>
  );
}

/** The direction: a linear mask's select, and its angle's own row when it has no name, or `angle` was picked. */
function DirectionRows(props: PropertyEditorProps & { setting: BlurSetting }) {
  const { setting, onChange } = props;
  const mixed = isMixed(props, DIRECTION);
  const angle = declaredOf(props, DIRECTION).trim();
  // Picked, or its field used: `angle` while the panel's open, also at an angle with a name (the dial turned past 90deg).
  const [asAngle, setAsAngle] = useState(false);
  const direction = mixed ? "" : asAngle ? "angle" : directionOf(angle || setting.initial);
  return (
    <>
      <PropertyRow label="direction">
        <PropertySelect
          value={direction}
          options={BLUR_DIRECTIONS}
          label="progressive blur direction"
          placeholder={mixed ? MIXED : undefined}
          clearable={false}
          iconFor={(d) => (d ? <Icon name={DIRECTION_ICONS[d as BlurDirection]} /> : null)}
          onChange={(d) => {
            setAsAngle(d === "angle");
            const next = angleOf(d) ?? (angle || setting.initial);
            if (d !== direction && next !== angle) onChange(DIRECTION, next);
          }}
        />
      </PropertyRow>
      {direction === "angle" && (
        <SettingRow
          {...props}
          setting={{ ...setting, label: "angle" }}
          onChange={(property, value, options) => {
            setAsAngle(true);
            onChange(property, value, options);
          }}
        />
      )}
    </>
  );
}

/** One setting: its field, its default dimmed when the element doesn't set it (the script uses it: a step starts there). */
function SettingRow(props: PropertyEditorProps & { setting: BlurSetting }) {
  const { setting, onChange, onRevert } = props;
  const { property, unit, initial, label } = setting;
  const current = declaredOf(props, property);
  const scrub = useScrub({ onChange, onRevert });
  const angle = unit === "deg";
  // What a variable or math steps from.
  const base = () => getComputedStyle(props.element).getPropertyValue(property) || initial;
  return (
    <PropertyRow label={label}>
      <PropertyInputText
        value={current && !angle ? displayValue(current, property) : current}
        label={`progressive blur ${label}`}
        placeholder={isMixed(props, property) ? MIXED : initial}
        tokens={angle ? undefined : tokensFor(property)}
        onCommit={(text) => {
          const next = text.trim() ? parseSetting(setting, text) : "";
          if (next !== null && next !== current) onChange(property, next);
        }}
        onStep={(delta, text, gesture) => {
          const from = text.trim() || initial;
          const next = angle ? stepAngle(from, delta) : stepField(property, from, delta, base());
          if (next && next !== current) onChange(property, next, gesture && { gesture });
        }}
        onScrub={(steps, text, gesture, shift) => {
          const from = text.trim() || initial;
          if (!angle) return scrub({ property, base }, steps, from, gesture, shift);
          if (steps === 0) return void onRevert?.(property, gesture);
          const next = stepAngle(from, steps);
          if (next) onChange(property, next, { gesture });
        }}
        dial={angle}
      />
    </PropertyRow>
  );
}

export const progressiveBlurEditor: PropertyEditor = {
  id: "progressive-blur",
  label: "Progressive blur",
  properties: BLUR_PROPERTIES,
  // The settings are edited in the panel.
  inPanel: BLUR_PROPERTIES.slice(1),
  component: ProgressiveBlurEditor,
};
