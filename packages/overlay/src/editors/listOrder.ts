import type { PropertyEditor } from "./types.ts";

/**
 * The order of the properties in the dialog's list when nothing is typed in
 * the search (the element's set properties), by editor id, in groups. Kept by
 * the project owner: update it with every new editor (a test fails for an
 * editor that can be listed but has no place here, editors/listOrder.test.ts).
 *
 * An entry can show other editors as rows below it, per value of its
 * property: display shows the grid rows for grid (and inline-grid), the flex
 * rows for flex (and inline-flex); `*` sets rows for any value, and for
 * none (position always shows inset). Their order is set here too. When one of
 * them shows on its own (gap on an element that isn't a grid), it's listed
 * right after the entry that would show it.
 */
export type ListEntry = string | { id: string; rows: Readonly<Record<string, readonly string[]>> };

export const LIST_ORDER: ReadonlyArray<{ group: string; entries: readonly ListEntry[] }> = [
  {
    // An `<img>`'s own: the image and what's said for it, first (the owner's ask, 2026-12-03). Only for images.
    group: "Image",
    entries: ["image-src", "image-alt"],
  },
  {
    // A ::before's or ::after's content, first: it's what makes one drawn (placed first, 2026-11-26, for the owner to move).
    group: "Content",
    entries: ["content"],
  },
  {
    group: "Layout",
    entries: [
      {
        id: "display",
        rows: {
          // Only the common ones (the owner's call, 2026-12-14): justify-items and align-content are editors of their
          // own, listed right after when set, and found by the search.
          grid: ["grid-columns", "grid-rows", "gap", "justify-content", "align-items"],
          flex: ["flex-direction", "flex-wrap", "gap", "justify-content", "align-items"],
        },
      },
      "justify-items",
      "align-content",
      "float",
      "width",
      "min-width",
      "max-width",
      "height",
      "min-height",
      "max-height",
      "aspect-ratio",
      "box-sizing",
      "padding",
      "margin",
      "overflow",
      "overscroll-behavior",
      "order",
      // where an item sits in its own area, over its parent's alignment
      "align-self",
      "justify-self",
      // a flex item's share of the space
      "flex-grow",
      "flex-shrink",
      "flex-basis",
      // a grid item's place on its parent's columns
      "grid-column",
      "grid-column-start",
      "grid-column-end",
      // and on its rows
      "grid-row",
      "grid-row-start",
      "grid-row-end",
      "object-fit",
      "object-position",
    ],
  },
  {
    group: "Position",
    entries: [
      // `*`: rows for every value, and for none.
      { id: "position", rows: { "*": ["inset"] } },
      "z-index",
      "isolation",
    ],
  },
  {
    group: "Appearance",
    // bg-clip after bg-image (placed for the owner to review, 2026-12-02): it clips the color too.
    entries: ["background-color", "background-image", "background-clip", "border", "border-radius", "corner-shape", "opacity"],
  },
  {
    // What's applied on top of how it looks.
    group: "Effects",
    entries: [
      "box-shadow",
      // the outline, as its longhands in the shorthand's order (width, style, color), then its offset: drawn over the box, like a shadow
      "outline-width",
      "outline-style",
      "outline-color",
      "outline-offset",
      "mix-blend-mode",
      "background-blend-mode",
      "filter",
      "backdrop-filter",
      // a blur that grows along the element, of what's behind it or of itself: with the filters (placed for the owner to move, 2026-12-23)
      "progressive-blur",
      // what's behind, bent at the edges: after backdrop-filter, which changes what's behind too (placed for the owner to move, 2026-12-14)
      "glass",
    ],
  },
  {
    // How the element is moved, turned, sized and slanted as a whole (Transform: translate, rotate, scale and skew in
    // its panel),
    // around its origin; then its 3D, and its children's depth.
    group: "Transform",
    entries: ["transform", "transform-origin", "transform-style", "backface-visibility", "perspective", "perspective-origin"],
  },
  {
    // How changes of value animate (placed after Transform for the owner to move, 2026-11-27): the properties, then
    // the timing every one of them shares.
    group: "Transition",
    entries: [{ id: "transition", rows: { "*": ["transition-duration", "transition-timing-function", "transition-delay"] } }],
  },
  {
    group: "Typography",
    entries: [
      "color",
      "font-family",
      "font-size",
      "font-style",
      "font-weight",
      "font-variant-numeric",
      "line-height",
      "letter-spacing",
      "text-align",
      // the text's decoration (underline…)
      "text-decoration-line",
      "text-decoration-color",
      "text-decoration-style",
      "text-decoration-thickness",
      "text-underline-offset",
      "text-transform",
      "text-indent",
      "vertical-align",
      "text-wrap",
      "white-space",
      "text-overflow",
      "line-clamp",
      // a list's markers
      "list-style-type",
      "list-style-position",
    ],
  },
  {
    // How the element responds to the pointer.
    group: "Interactivity",
    entries: ["cursor", "pointer-events", "user-select", "appearance", "will-change"],
  },
  {
    // An SVG's paint.
    group: "SVG",
    entries: ["fill", "stroke", "stroke-width"],
  },
  {
    // What's drawn of the element.
    group: "Visibility",
    entries: ["visibility", "mask-image", "mask-composite", "clip-path"],
  },
];

/** The rows an entry shows for a value of its property, by editor id (`display`, `inline-grid` → grid's). */
export function rowsOf(id: string, value: string): readonly string[] {
  const entry = LIST_ORDER.flatMap((g) => g.entries).find((e) => typeof e !== "string" && e.id === id);
  if (!entry || typeof entry === "string") return [];
  const key = value.replace(/^inline-/, "");
  return entry.rows[key] ?? entry.rows["*"] ?? [];
}

/** Every id in list order: each entry, then its rows (once each). */
export function listedIds(): string[] {
  const ids: string[] = [];
  for (const entry of LIST_ORDER.flatMap((g) => g.entries)) {
    if (typeof entry === "string") ids.push(entry);
    else ids.push(entry.id, ...Object.values(entry.rows).flat());
  }
  return [...new Set(ids)];
}

const position = new Map(listedIds().map((id, i) => [id, i]));

/** From how many letters a group's name is matched by its start (`eff` → Effects), as the search's other later matches. */
export const GROUP_FROM = 3;

/**
 * The editors listed in the groups whose name starts with `query` (`eff`, `effects`, any case; from GROUP_FROM
 * letters), in their order: a revealing editor's rows aren't (they show inside it). Undefined when no group's does.
 * The search lists them all (the owner's ask, 2026-12-14).
 */
export function groupEntries(query: string): string[] | undefined {
  const q = query.trim().toLowerCase();
  if (q.length < GROUP_FROM) return undefined;
  const groups = LIST_ORDER.filter((g) => g.group.toLowerCase().startsWith(q));
  if (groups.length === 0) return undefined;
  return groups.flatMap((g) => g.entries.map((e) => (typeof e === "string" ? e : e.id)));
}

/**
 * Groups whose properties are about how the element looks: while one of
 * their editors is in use, the page hides every highlight on the selection
 * (outline, dots, grid lines and numbers, the hover), so the element shows
 * clear, as it will be. The owner's call, per group.
 */
const CLEAR_VIEW_GROUPS = new Set(["Appearance", "Effects", "Transform"]);
/** Editors that do too, outside those groups: the mask's and clip-path (in Visibility, which `visibility` itself shares). */
const CLEAR_VIEW_EDITORS = new Set(["mask-image", "mask-composite", "clip-path"]);

/** Whether using this editor hides the page's highlights (CLEAR_VIEW_GROUPS, CLEAR_VIEW_EDITORS). */
export function clearsView(id: string): boolean {
  if (CLEAR_VIEW_EDITORS.has(id)) return true;
  const group = groupOf(id);
  return !!group && CLEAR_VIEW_GROUPS.has(group);
}

/** The group an editor is listed in (`Layout`), its rows included; undefined when it has no place. */
export function groupOf(id: string): string | undefined {
  for (const { group, entries } of LIST_ORDER) {
    for (const entry of entries) {
      if (entry === id) return group;
      if (typeof entry !== "string" && (entry.id === id || Object.values(entry.rows).some((r) => r.includes(id)))) {
        return group;
      }
    }
  }
  return undefined;
}

/**
 * `editors` in LIST_ORDER. One with no place (a missing entry, caught by the
 * test) goes last, in the order given.
 */
export function inListOrder(editors: PropertyEditor[]): PropertyEditor[] {
  const at = (e: PropertyEditor) => position.get(e.id) ?? Number.POSITIVE_INFINITY;
  return editors
    .map((editor, i) => ({ editor, i }))
    .sort((a, b) => at(a.editor) - at(b.editor) || a.i - b.i)
    .map((x) => x.editor);
}
