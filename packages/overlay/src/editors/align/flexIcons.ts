import type { IconName } from "../../ui/components/Icon/Icon.tsx";
import type { PropertyEditorProps } from "../types.ts";

type Icons = Record<string, IconName>;

/**
 * What the icons follow: the element's own (an editor's `follows`), never its
 * parent's or its children's; for align-self, which places the element in its
 * parent, the parent's (`followsParent`).
 */
export const FLEX_FLOW = ["display", "flex-direction", "flex-wrap"];

/** Along a row: justify-content's icons, and align-content's in a flex column (its lines stand side by side). */
export const ALONG_ROW: Icons = {
  "": "layout-empty",
  start: "justify-start",
  end: "justify-end",
  center: "justify-center",
  "space-between": "justify-between",
  "space-around": "justify-around",
  "space-evenly": "justify-evenly",
  stretch: "justify-stretch",
};

/** Down a column: align-content's icons, and justify-content's in a flex column. */
export const DOWN_COLUMN: Icons = {
  "": "layout-empty",
  start: "align-content-start",
  end: "align-content-end",
  center: "align-content-center",
  "space-between": "align-content-between",
  "space-around": "align-content-around",
  "space-evenly": "align-content-evenly",
  stretch: "align-content-stretch",
};

/** Items across a row: align-items' icons. */
export const ACROSS_ROW: Icons = {
  "": "layout-empty",
  start: "align-start",
  center: "align-center",
  end: "align-end",
  stretch: "align-stretch",
  baseline: "align-baseline",
};

/** Items across a column: justify-items' icons (a baseline is a row's: its icon stays). */
export const ACROSS_COLUMN: Icons = {
  "": "layout-empty",
  start: "justify-items-start",
  center: "justify-items-center",
  end: "justify-items-end",
  stretch: "justify-items-stretch",
  baseline: "align-baseline",
};

/** One item across a row: align-self's icons (auto: the centered one, dimmed). */
export const SELF_IN_ROW: Icons = {
  "": "layout-empty",
  auto: "align-self-auto",
  start: "align-self-start",
  center: "align-self-center",
  end: "align-self-end",
  stretch: "align-self-stretch",
  baseline: "align-baseline",
};

/** One item across a column: justify-self's icons (baseline's stays). */
export const SELF_IN_COLUMN: Icons = {
  "": "layout-empty",
  auto: "justify-self-auto",
  start: "justify-self-start",
  center: "justify-self-center",
  end: "justify-self-end",
  stretch: "justify-self-stretch",
  baseline: "align-baseline",
};

/**
 * An alignment property's icons, by the way the element lays out its items
 * (the owner's ask, 2026-12-22): `column` in a flex column, else `row` (a flex
 * row; a grid, or a block, where flex-direction does nothing). `axis`: along
 * the direction (main: justify-content) or across it; `of`: whose layout, the
 * element's own or its parent's (align-self). A reversed direction
 * swaps flex-start and flex-end along it, `wrap-reverse` across it; start and
 * end stay where they are.
 */
export function flexIcons({ axis, of = "self", row, column }: { axis: "main" | "cross"; of?: "self" | "parent"; row: Icons; column: Icons }) {
  return (props: Pick<PropertyEditorProps, "followed" | "followedParent">): Icons => {
    const layout = (of === "parent" ? props.followedParent : props.followed) ?? {};
    if (!/\bflex$/.test(layout.display ?? "")) return row;
    const direction = layout["flex-direction"] ?? "";
    const down = direction.startsWith("column");
    const icons = { ...(down ? column : row) };
    const reversed = axis === "main" ? direction.endsWith("-reverse") : layout["flex-wrap"] === "wrap-reverse";
    if (reversed) Object.assign(icons, { "flex-start": icons.end, "flex-end": icons.start });
    // down a column there's no left or right to go to: both are its start
    if (down && axis === "main") Object.assign(icons, { left: icons.start, right: icons.start });
    return icons;
  };
}
