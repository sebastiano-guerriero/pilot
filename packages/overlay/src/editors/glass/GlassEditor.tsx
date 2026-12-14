import { useState } from "preact/hooks";
import { LayerList } from "../../ui/components/LayerList/LayerList.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { isGlass } from "../../dom/glass.ts";
import { declaredOf, isMixed, MIXED } from "../declared.ts";
import { useHeldDrag } from "../heldDrag.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import { clampSetting, GLASS, GLASS_PROPERTIES, GLASS_SETTINGS, type GlassSetting, LIQUID, parseSetting, settingValue } from "./glass.ts";

/** The panel's footer: what glass does, and where its tint comes from. */
const HINT = "Bends what's behind it at the edges. Its background color is the tint.";

/**
 * Glass (the owner's design, 2026-12-14): box-shadow's row, for one glass. A + makes the element glass
 * (`--glass: liquid`, every setting at its default); its chip opens a panel of its settings, a field each, stepped by ↑/↓ and the wheel, and
 * dragged by its handle (the highlight's angle by a dial); emptied, the script's default applies. × takes glass off, its settings with it. The glass
 * script draws it (dom/glass.ts): Pilot's copy until the project has its own.
 */
function GlassEditor(props: PropertyEditorProps) {
  const value = declaredOf(props, GLASS);
  const mixed = isMixed(props, GLASS);
  const on = !mixed && isGlass(value);
  const [open, setOpen] = useState<number | null>(null);

  // Glass with every setting at the script's default, in one undo step: the fields show what draws it, and the
  // project's CSS says it in full (box-shadow's + writes a whole shadow, filter's a blur; the owner's call, 2026-12-14).
  const add = () => {
    const gesture = {};
    props.onChange(GLASS, LIQUID, { gesture });
    for (const setting of GLASS_SETTINGS) props.onChange(setting.property, settingValue(setting, setting.initial), { gesture });
    setOpen(0);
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
      items={on ? [{ name: value.trim() }] : []}
      mixed={mixed}
      open={open}
      onOpen={setOpen}
      onAdd={add}
      // One glass per element: nothing to add once it's there.
      noAdd={on}
      onRemove={remove}
      noun="glass"
      panelTitle="Glass"
      focusRequest={props.focusRequest}
      footer={HINT}
    >
      {open === 0 && on && GLASS_SETTINGS.map((setting) => <SettingRow key={setting.property} {...props} setting={setting} />)}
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
          const { offset, overflow } = held(gesture, steps, start, setting.step, setting.min, setting.max);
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
