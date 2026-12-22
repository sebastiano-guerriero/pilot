import { ALIGN_ITEMS_VALUES } from "../../css/properties.ts";
import { keywordEditor } from "../keyword/KeywordEditor.tsx";
import { ACROSS_COLUMN, ACROSS_ROW, FLEX_FLOW, flexIcons } from "./flexIcons.ts";

/**
 * align-items, as a select with an icon per value: where the items sit
 * across the row (top, middle, bottom, full height, or on a shared baseline).
 * In a flex column, across it: left, middle, right, full width. Nothing set
 * shows the crossed-out frame.
 */
export const alignItemsEditor = keywordEditor({
  property: "align-items",
  label: "Align items",
  options: ALIGN_ITEMS_VALUES,
  icons: flexIcons({ axis: "cross", row: ACROSS_ROW, column: ACROSS_COLUMN }),
  follows: FLEX_FLOW,
  // Tailwind's items-* utilities.
  aliases: ["items-start", "items-center", "items-end", "items-stretch", "items-baseline"],
});
