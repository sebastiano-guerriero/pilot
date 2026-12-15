import { BACKGROUND_CLIP_VALUES, BACKGROUND_REPEAT_VALUES, BACKGROUND_SIZE_VALUES, OBJECT_POSITION_VALUES } from "../../css/properties.ts";
import { tabInPanel } from "../../ui/focusable.ts";
import { keywordEditor, KeywordEditor } from "../keyword/KeywordEditor.tsx";
import { type PresetConfig, PresetEditor } from "../preset/PresetEditor.tsx";
import type { PropertyEditorProps } from "../types.ts";
import { type BgEntry, type LayerOption, OPTION_NAMES } from "./layers.ts";

/**
 * A background layer's own size, position and repeat, the last rows of its panel (the owner's call, 2026-12-02:
 * only there, per layer; layers.ts writes them as the longhands, one value or a list). bg-clip is a row of its
 * own in the dialog: it clips the color too.
 */

/** Whose layers: a background's, or a mask's images (the same rows, their own longhands: mask-size…). */
type Prefix = "background" | "mask";
const TITLES: Record<Prefix, string> = { background: "Background", mask: "Mask" };

const sizeConfig = (prefix: Prefix): PresetConfig => ({
  property: `${prefix}-size`,
  label: `${TITLES[prefix]} size`,
  presets: BACKGROUND_SIZE_VALUES,
  placeholder: "50% auto",
  customLabel: `custom ${prefix}-size`,
  name: "size",
  // object-fit's: cover and contain are theirs; auto, the image as it is, object-fit's none; custom, auto's in
  // contrast-high (the owner's call, 2026-12-02).
  icons: {
    "": "layout-empty",
    auto: "object-fit-none",
    cover: "object-fit-cover",
    contain: "object-fit-contain",
    custom: "bg-size-custom",
  },
});

const positionConfig = (prefix: Prefix): PresetConfig => ({
  property: `${prefix}-position`,
  label: `${TITLES[prefix]} position`,
  presets: OBJECT_POSITION_VALUES,
  placeholder: "25% 75%",
  customLabel: `custom ${prefix}-position`,
  name: "position",
  // object-position's nine.
  icons: {
    "": "layout-empty",
    "top left": "object-top-left",
    top: "object-top",
    "top right": "object-top-right",
    left: "object-left",
    center: "object-center",
    right: "object-right",
    "bottom left": "object-bottom-left",
    bottom: "object-bottom",
    "bottom right": "object-bottom-right",
    custom: "object-custom",
  },
});

const CONFIGS = {
  background: { size: sizeConfig("background"), position: positionConfig("background") },
  mask: { size: sizeConfig("mask"), position: positionConfig("mask") },
};

/**
 * Tailwind's classes for a layer's size, position and repeat: they find bg-image, whose panels set them (bg-cover,
 * bg-center, bg-no-repeat…).
 */
export const OPTION_ALIASES = [
  "bg-auto",
  "bg-cover",
  "bg-contain",
  "bg-size",
  "bg-top-left",
  "bg-top",
  "bg-top-right",
  "bg-left",
  "bg-center",
  "bg-right",
  "bg-bottom-left",
  "bg-bottom",
  "bg-bottom-right",
  "bg-position",
  "bg-repeat",
  "bg-no-repeat",
  "bg-repeat-x",
  "bg-repeat-y",
  "bg-repeat-space",
  "bg-repeat-round",
];

/** A layer's size, position and repeat: the shared controls (a preset select, a keyword select), for this layer alone. */
export function LayerOptionRows({
  element,
  values,
  mixed,
  entry,
  onOption,
  prefix = "background",
}: Pick<PropertyEditorProps, "element" | "values" | "mixed"> & {
  entry: Pick<BgEntry, LayerOption>;
  onOption(option: LayerOption, value: string): void;
  prefix?: Prefix;
}) {
  return (
    <>
      {OPTION_NAMES.map((option) => {
        const property = `${prefix}-${option}`;
        // Several selected whose values differ: the field says Mixed (the dialog's `mixed`). Tab past the last
        // goes on in the panel they sit in.
        const props = { element, values, mixed, declared: { [property]: entry[option] }, onChange: (_: string, value: string) => onOption(option, value), onTabOut: tabInPanel };
        if (option === "repeat") return <KeywordEditor key={option} {...props} property={property} config={{ options: BACKGROUND_REPEAT_VALUES, name: option }} />;
        return <PresetEditor key={option} {...props} config={CONFIGS[prefix][option]} />;
      })}
    </>
  );
}

/** bg-clip: how far the background reaches (the color too): the border's edge, the padding's, the content's, or the text. */
export const backgroundClipEditor = keywordEditor({
  property: "background-clip",
  label: "Background clip",
  options: BACKGROUND_CLIP_VALUES,
  name: "bg-clip",
  // Tailwind's bg-clip-*.
  aliases: ["bg-clip-border", "bg-clip-padding", "bg-clip-content", "bg-clip-text"],
});
