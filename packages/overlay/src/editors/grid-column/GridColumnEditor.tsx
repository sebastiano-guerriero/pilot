import { lengthEditor } from "../length/LengthEditor.tsx";

/**
 * Where a grid item sits on the columns, Tailwind-style: col-span, col-start
 * and col-end. Plain fields, no drag handle. Their values (css/values.ts):
 * - col-span writes the `grid-column` shorthand: `3` → `span 3 / span 3`,
 *   `full` → `1 / -1` (first line to last); shown back as `3` and `full`.
 * - col-start / col-end take a line (`2`, `-1`, never 0), `span 2`, or `auto`.
 * They share the item's grid-column, so the latest one wins where they
 * overlap: col-span after col-start replaces the start.
 */
export const colSpanEditor = lengthEditor({
  property: "grid-column",
  name: "col-span",
  label: "Column span",
  aliases: ["col-span", "col-span-full"],
});

export const colStartEditor = lengthEditor({
  property: "grid-column-start",
  name: "col-start",
  label: "Column start",
  aliases: ["col-start"],
  // Shown with the span when it's searched (the owner's call, 2026-12-14); searched itself, alone.
  family: "grid-column",
});

export const colEndEditor = lengthEditor({
  property: "grid-column-end",
  name: "col-end",
  label: "Column end",
  aliases: ["col-end"],
  // Shown with the span when it's searched (the owner's call, 2026-12-14); searched itself, alone.
  family: "grid-column",
});

/**
 * The same for the rows: row-span (the `grid-row` shorthand), row-start and
 * row-end, Tailwind's names.
 */
export const rowSpanEditor = lengthEditor({
  property: "grid-row",
  name: "row-span",
  label: "Row span",
  aliases: ["row-span", "row-span-full"],
});

export const rowStartEditor = lengthEditor({
  property: "grid-row-start",
  name: "row-start",
  label: "Row start",
  aliases: ["row-start"],
  // Shown with the span when it's searched (the owner's call, 2026-12-14); searched itself, alone.
  family: "grid-row",
});

export const rowEndEditor = lengthEditor({
  property: "grid-row-end",
  name: "row-end",
  label: "Row end",
  aliases: ["row-end"],
  // Shown with the span when it's searched (the owner's call, 2026-12-14); searched itself, alone.
  family: "grid-row",
});
