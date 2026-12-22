import { JUSTIFY_CONTENT_VALUES } from "../../css/properties.ts";
import { ALONG_ROW, DOWN_COLUMN, FLEX_FLOW, flexIcons } from "../align/flexIcons.ts";
import { keywordEditor } from "../keyword/KeywordEditor.tsx";

/**
 * justify-content, as a select with an icon per value: where the content
 * sits along the row, or down a flex column (the icons turn with it).
 * Nothing set shows the crossed-out frame. A value set some other way still
 * shows: `flex-end` with end's icon, `normal` without.
 */
export const justifyContentEditor = keywordEditor({
  property: "justify-content",
  label: "Justify content",
  options: JUSTIFY_CONTENT_VALUES,
  icons: flexIcons({ axis: "main", row: ALONG_ROW, column: DOWN_COLUMN }),
  follows: FLEX_FLOW,
  // Tailwind's justify-* utilities.
  aliases: ["justify-start", "justify-end", "justify-center", "justify-between", "justify-around", "justify-evenly"],
});
