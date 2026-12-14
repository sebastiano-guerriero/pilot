import { type PresetConfig, presetEditor } from "../preset/PresetEditor.tsx";

/**
 * corner-shape: the shape of the corners border-radius rounds. A select with the shapes, round (the browser's
 * own) first, then superellipse, whose number shows in a field beside it, with a drag handle (1.33 when picked: between round, 1,
 * and squircle, 2), then custom, for any other value (a shape per corner, `round bevel`). No `none`: CSS has
 * none (the owner's call, 2026-12-14: round instead). In border-radius's family: searching border-radius (or
 * `rounded`) shows it too, right below; searching corner-shape shows it alone. See PresetEditor.
 */
const config: PresetConfig = {
  property: "corner-shape",
  label: "Corner shape",
  presets: ["round", "scoop", "bevel", "notch", "square", "squircle", "superellipse"],
  customLabel: "custom corner shape",
  functions: { superellipse: { initial: "1.33", label: "superellipse", step: 0.1, drag: 0.01 } },
  family: "border-radius",
};

export const cornerShapeEditor = presetEditor(config);
