/**
 * Where the designer dragged the selection's panel (the property dialog or
 * the comment box), in page px, so switching tools keeps it there: the other
 * panel opens at the same spot. Before, Select after dragging the comment box
 * opened the dialog back beside the element. For that selection only (the
 * element the spot was picked beside): selecting another element, or a
 * window resize, picks a spot beside it again, as for one panel.
 */
interface Dragged {
  beside: Element;
  spot: { left: number; top: number };
}

let dragged: Dragged | null = null;

/** The spot a panel was dragged to beside `beside`, if it was. */
export function draggedSpot(beside: Element): { left: number; top: number } | null {
  return dragged && dragged.beside === beside ? dragged.spot : null;
}

/** A panel dragged to `spot` beside `beside`. */
export function rememberDragged(beside: Element, spot: { left: number; top: number }): void {
  dragged = { beside, spot };
}

/**
 * The height the selection's panel was resized to by its bottom edge (null: not resized, as tall as what it shows,
 * up to the window's), kept while the page is open, for both panels: every selection's dialog and comment box
 * opens that tall at most (the comment box never below what it must show, its `least`).
 */
let resized: number | null = null;

/** The height a panel was resized to, if one was. */
export function resizedHeight(): number | null {
  return resized;
}

/** A panel resized to `height`. */
export function rememberHeight(height: number): void {
  resized = height;
}

/** Back to a spot beside the element: another selection, or a window resize. */
export function forgetDragged(): void {
  dragged = null;
}
