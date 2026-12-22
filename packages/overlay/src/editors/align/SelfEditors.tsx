import { ALIGN_SELF_VALUES, JUSTIFY_SELF_VALUES } from "../../css/properties.ts";
import { keywordEditor } from "../keyword/KeywordEditor.tsx";
import { FLEX_FLOW, flexIcons, SELF_IN_COLUMN, SELF_IN_ROW } from "./flexIcons.ts";

/**
 * align-self and justify-self: where one item sits in its own area, over
 * its parent's align-items / justify-items. Selects with an icon per value;
 * auto (follow the parent) is the centered one, dimmed. In a flex column,
 * align-self moves the item left and right, and its icons say so.
 * justify-self only works in a grid.
 */
export const alignSelfEditor = keywordEditor({
  property: "align-self",
  label: "Align self",
  options: ALIGN_SELF_VALUES,
  icons: flexIcons({ axis: "cross", of: "parent", row: SELF_IN_ROW, column: SELF_IN_COLUMN }),
  followsParent: FLEX_FLOW,
  // Tailwind's self-* utilities.
  aliases: ["self-auto", "self-start", "self-center", "self-end", "self-stretch", "self-baseline"],
});

export const justifySelfEditor = keywordEditor({
  property: "justify-self",
  label: "Justify self",
  options: JUSTIFY_SELF_VALUES,
  icons: {
    "": "layout-empty",
    auto: "justify-self-auto",
    start: "justify-self-start",
    center: "justify-self-center",
    end: "justify-self-end",
    stretch: "justify-self-stretch",
  },
  // Tailwind's justify-self-* utilities.
  aliases: ["justify-self-auto", "justify-self-start", "justify-self-center", "justify-self-end", "justify-self-stretch"],
});
