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
/**
 * Where Pilot moved the panel up to, beside `beside`, when what it shows didn't fit below its spot (raisedSpot in
 * PropertyDialog.tsx): the other tab opens there too, never back down (the owner's rule, 2026-12-17: switching
 * between Design and Chat never moves the panel).
 */
let lifted: Dragged | null = null;

/** The spot a panel was dragged to beside `beside`, if it was. */
export function draggedSpot(beside: Element): { left: number; top: number } | null {
  return dragged && dragged.beside === beside ? dragged.spot : null;
}

/** A panel dragged to `spot` beside `beside`. */
export function rememberDragged(beside: Element, spot: { left: number; top: number }): void {
  dragged = { beside, spot };
}

/**
 * The height each of the selection's panels was resized to by its bottom edge (null: not resized, as tall as what it
 * shows, up to the window's), until the panel closes (App): every selection's dialog, or comment box, opens that
 * tall, shorter than what it shows (it scrolls) or taller (room left below). Each its own (the owner's call,
 * 2026-12-21: resizing Design doesn't change Chat; they shared one height from 2026-12-17).
 */
export type Panel = "design" | "chat";
const resized: Record<Panel, number | null> = { design: null, chat: null };

/** The height `panel` was resized to, if it was. */
export function resizedHeight(panel: Panel): number | null {
  return resized[panel];
}

/** `panel` resized to `height`, or null: not resized. */
export function rememberHeight(panel: Panel, height: number | null): void {
  resized[panel] = height;
}

/** The panel closed: both back to as tall as what they show. */
export function forgetHeights(): void {
  resized.design = null;
  resized.chat = null;
}

/** The spot Pilot moved the panel up to beside `beside`, if it did. */
export function liftedSpot(beside: Element): { left: number; top: number } | null {
  return lifted && lifted.beside === beside ? lifted.spot : null;
}

/**
 * The panel moved up to `spot` beside `beside` (raisedSpot): kept for both tabs. A spot dragged by hand moves up with
 * it, still the designer's.
 */
export function rememberLifted(beside: Element, spot: { left: number; top: number }): void {
  if (draggedSpot(beside)) dragged = { beside, spot };
  else lifted = { beside, spot };
}

/** The panel's spot for `beside`, kept for both tabs: dragged there, or moved up by Pilot; null for one beside it. */
export function keptSpot(beside: Element): { left: number; top: number } | null {
  return draggedSpot(beside) ?? liftedSpot(beside);
}

/** Back to a spot beside the element: another selection, or a window resize. */
export function forgetDragged(): void {
  dragged = null;
  lifted = null;
}
