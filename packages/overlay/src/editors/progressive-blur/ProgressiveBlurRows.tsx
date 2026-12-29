import { useState } from "preact/hooks";
import { displayValue } from "../../css/values.ts";
import { Icon } from "../../ui/components/Icon/Icon.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { tokensFor } from "../../ui/components/TokenMenu/tokens.ts";
import { declaredOf, isMixed, MIXED } from "../declared.ts";
import { useScrub } from "../length/useScrub.ts";
import { DIRECTION_ICONS } from "../mask/MaskImageEditor.tsx";
import { stepAngle } from "../rotate/rotate.ts";
import { stepField } from "../step.ts";
import type { PropertyEditorProps } from "../types.ts";
import { angleOf, BLUR_DIRECTIONS, BLUR_SETTINGS, type BlurDirection, type BlurSetting, DIRECTION, directionOf, isBothWays, oneWay, parseSetting } from "./progressiveBlur.ts";

/**
 * A progressive blur's rows, in backdrop-filter's panel (FilterEditor.tsx): a linear mask's (the owner's call,
 * 2026-12-23), its direction, where it goes from and to along it, and the blur at each. What isn't set shows its
 * default, dimmed.
 */
export function ProgressiveBlurRows(props: PropertyEditorProps) {
  const both = isBothWays(declaredOf(props, DIRECTION));
  return (
    <>
      {BLUR_SETTINGS.map((setting) =>
        setting.property === DIRECTION ? (
          <DirectionRows key={setting.property} {...props} setting={setting} />
        ) : (
          // to both edges it starts from the middle, whatever comes before it (the script's MIDDLE)
          <SettingRow key={setting.property} {...props} setting={setting.label === "from" && both ? { ...setting, initial: "50%" } : setting} />
        ),
      )}
    </>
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
            const next = angleOf(d) ?? (oneWay(angle) || setting.initial);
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

/**
 * One setting of a blur a script draws (motion blur's too): its field, its default dimmed when the element doesn't set it
 * (the script uses it: a step starts there).
 */
export function SettingRow(props: PropertyEditorProps & { setting: BlurSetting; name?: string }) {
  const { setting, onChange, onRevert, name = "progressive blur" } = props;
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
        label={`${name} ${label}`}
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
