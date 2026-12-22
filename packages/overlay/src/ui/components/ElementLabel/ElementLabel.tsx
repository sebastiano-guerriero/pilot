import type { DomRow } from "../../../dom/domTree.ts";
import { Icon } from "../Icon/Icon.tsx";

interface ElementLabelProps {
  /** What `domRows()` (or `describe()` and `fillOf()`) says of the element. */
  row: Pick<DomRow, "tag" | "identifiers" | "details" | "text" | "fill">;
  /** Cut with an ellipsis where the room ends (a menu's max-width), rather than as wide as it is (the tree scrolls). */
  truncate?: boolean;
  /** Its ::before or ::after, in a flat list (the tree dims those rows itself): the tag in italics, dimmed. */
  pseudo?: boolean;
}

/**
 * An element as the DOM tree tells it apart: its swatch (what it paints as its own background, the panel's color
 * preview made smaller; none: the color field's crossed-out square), then its tag, identifiers, details and a bit of
 * its text, as written in code. The tree's rows and the elements-under-the-pointer menu.
 */
export function ElementLabel({ row, truncate = false, pseudo = false }: ElementLabelProps) {
  return (
    <span class="element-label" data-truncate={truncate || undefined} data-pseudo={pseudo || undefined}>
      <span class="swatch" aria-hidden="true">
        {row.fill ? (
          <span class="fill color-preview" style={{ ...(row.fill.color ? { "--_color": row.fill.color } : {}), ...(row.fill.image ? { "--_image": row.fill.image } : {}) }} />
        ) : (
          <Icon name="swatch-empty" />
        )}
      </span>
      <span class="label">
        <span class="tag">{row.tag}</span>
        {row.identifiers && <span class="identifiers">{row.identifiers}</span>}
        {row.details && <span class="details">({row.details})</span>}
        {row.text && <span class="text">{row.text}</span>}
      </span>
    </span>
  );
}
