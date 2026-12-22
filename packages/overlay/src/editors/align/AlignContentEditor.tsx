import { ALIGN_CONTENT_VALUES } from "../../css/properties.ts";
import { keywordEditor } from "../keyword/KeywordEditor.tsx";
import { ALONG_ROW, DOWN_COLUMN, FLEX_FLOW, flexIcons } from "./flexIcons.ts";

/**
 * align-content, as a select with an icon per value: where the lines (a
 * grid's rows, a wrapping flex container's lines) sit across the container,
 * justify-content's values on the other axis, plus stretch. Nothing set
 * shows the crossed-out frame.
 */
export const alignContentEditor = keywordEditor({
  property: "align-content",
  label: "Align content",
  options: ALIGN_CONTENT_VALUES,
  icons: flexIcons({ axis: "cross", row: DOWN_COLUMN, column: ALONG_ROW }),
  follows: FLEX_FLOW,
  // Tailwind's content-* utilities.
  aliases: [
    "content-start",
    "content-end",
    "content-center",
    "content-between",
    "content-around",
    "content-evenly",
    "content-stretch",
  ],
});
