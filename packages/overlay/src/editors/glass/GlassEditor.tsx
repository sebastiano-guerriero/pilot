import { useState } from "preact/hooks";
import { Icon } from "../../ui/components/Icon/Icon.tsx";
import { LayerList } from "../../ui/components/LayerList/LayerList.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { isGlass } from "../../dom/glass.ts";
import { declaredOf, isMixed, MIXED } from "../declared.ts";
import { useHeldDrag } from "../heldDrag.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import { clampSetting, limitsOf, GLASS, GLASS_PROPERTIES, GLASS_SETTINGS, GLASS_TYPES, type GlassSetting, LIQUID, NONE, parseSetting, settingValue } from "./glass.ts";

/**
 * The glass's preview, for its chip and liquid in the type select: its light at the element's angle, highlight and backlight,
 * drawn by CSS alone (GlassEditor.css); the defaults where the element doesn't set them, or sets them in a way not
 * read here (a variable).
 */
function GlassSwatch(props: PropertyEditorProps) {
  const read = (property: string) => {
    const setting = GLASS_SETTINGS.find((s) => s.property === property)!;
    return parseSetting(setting, declaredOf(props, property)) ?? setting.initial;
  };
  const style = { "--angle": `${read("--glass-angle")}deg`, "--light": String(read("--glass-highlight")), "--back": String(read("--glass-backlight")) };
  return <span class="glass-swatch" style={style} aria-hidden="true" />;
}

/** The panel's footer: what glass does, and where its tint comes from. */
const HINT = "Bends what's behind it at the edges. Its background color is the tint.";
/** The footer for none: what it declares, as box-shadow's none says (boxShadow.ts, TYPE_HINTS). */
const NONE_HINT = "No glass, though the page sets it (at a width, say). × declares nothing.";

/**
 * Glass (the owner's design, 2026-12-14): box-shadow's row, for one glass. A + makes the element glass
 * (`--glass: liquid`, every setting at its default); its chip opens a panel of its settings, a field each, stepped by ↑/↓ and the wheel, and
 * dragged by its handle (the angle by a dial); emptied, the script's default applies. Its type, as box-shadow's: liquid, or none
 * (`--glass: none`, to take off glass the page sets, at a width say). × declares nothing: glass off, its settings with it. The
 * glass script draws it (dom/glass.ts): Pilot's copy until the project has its own.
 */
function GlassEditor(props: PropertyEditorProps) {
  const value = declaredOf(props, GLASS);
  const mixed = isMixed(props, GLASS);
  // set: liquid, or none (declared, to take off the page's glass); on: glass
  const set = !mixed && value.trim() !== "";
  const on = set && isGlass(value);
  const [open, setOpen] = useState<number | null>(null);

  // Glass with every setting at the script's default, in one undo step: the fields show what draws it, and the
  // project's CSS says it in full (box-shadow's + writes a whole shadow, filter's a blur; the owner's call, 2026-12-14).
  const add = () => {
    const gesture = {};
    props.onChange(GLASS, LIQUID, { gesture });
    for (const setting of GLASS_SETTINGS) props.onChange(setting.property, settingValue(setting, setting.initial), { gesture });
    setOpen(0);
  };
  // none: `--glass: none` alone (the settings it leaves draw nothing, and they're the page's at other widths);
  // back to liquid, the settings the element doesn't set at their defaults, as +.
  const retype = (type: string) => {
    if (type === value.trim()) return;
    const gesture = {};
    props.onChange(GLASS, type, { gesture });
    if (type === LIQUID) {
      for (const setting of GLASS_SETTINGS) {
        if (!declaredOf(props, setting.property)) props.onChange(setting.property, settingValue(setting, setting.initial), { gesture });
      }
    }
  };
  // Glass and its settings, in one undo step.
  const remove = () => {
    const gesture = {};
    for (const property of GLASS_PROPERTIES) if (declaredOf(props, property) || isMixed(props, property)) props.onChange(property, "", { gesture });
    setOpen(null);
  };

  return (
    <LayerList
      label="glass"
      class="glass-editor"
      items={set ? [{ name: value.trim(), swatch: on ? <GlassSwatch {...props} /> : <Icon name="mask-none" /> }] : []}
      mixed={mixed}
      open={open}
      onOpen={setOpen}
      onAdd={add}
      // One glass per element (or none): nothing to add once it's there.
      noAdd={set}
      onRemove={remove}
      noun="glass"
      panelTitle="Glass"
      focusRequest={props.focusRequest}
      footer={on ? HINT : NONE_HINT}
    >
      {open === 0 && set && (
        <>
          <PropertyRow label="type">
            <PropertySelect
              value={GLASS_TYPES.includes(value.trim() as (typeof GLASS_TYPES)[number]) ? value.trim() : ""}
              options={GLASS_TYPES}
              label="glass type"
              clearable={false}
              hintFor={(t) => (t === NONE ? "no glass" : undefined)}
              iconFor={(t) => (t === NONE ? <Icon name="mask-none" /> : <GlassSwatch {...props} />)}
              onChange={retype}
            />
          </PropertyRow>
          {on && GLASS_SETTINGS.map((setting) => <SettingRow key={setting.property} {...props} setting={setting} />)}
        </>
      )}
    </LayerList>
  );
}

/** One setting: its field, empty when the element doesn't set it (the script's default applies). */
function SettingRow(props: PropertyEditorProps & { setting: GlassSetting }) {
  const { setting, onChange, onRevert } = props;
  const value = declaredOf(props, setting.property);
  const held = useHeldDrag();
  const write = (n: number, gesture?: object) => onChange(setting.property, settingValue(setting, n), gesture ? { gesture } : undefined);
  // Where a step or a drag starts: the field's number, else the default.
  const from = (text: string) => parseSetting(setting, text) ?? setting.initial;
  return (
    <PropertyRow label={setting.label}>
      <PropertyInputText
        value={value}
        label={`glass ${setting.label.replace(/-/g, " ")}`}
        placeholder={isMixed(props, setting.property) ? MIXED : undefined}
        onCommit={(text) => {
          if (!text.trim()) return onChange(setting.property, "");
          const n = parseSetting(setting, text);
          if (n !== null) write(n);
        }}
        onStep={(delta, text, gesture) => write(clampSetting(setting, from(text) + delta * setting.step), gesture)}
        onScrub={(steps, startText, gesture) => {
          const start = from(startText);
          const { min, max } = limitsOf(setting);
          const { offset, overflow } = held(gesture, steps, start, setting.step, min, max);
          if (offset === 0) onRevert?.(setting.property, gesture);
          else write(clampSetting(setting, start + offset * setting.step), gesture);
          return overflow;
        }}
        dial={setting.unit === "deg"}
      />
    </PropertyRow>
  );
}

export const glassEditor: PropertyEditor = {
  id: "glass",
  label: "Glass",
  properties: GLASS_PROPERTIES,
  // The settings are edited in the panel: found by their names from three characters (`ref`).
  inPanel: GLASS_PROPERTIES.slice(1),
  component: GlassEditor,
};
