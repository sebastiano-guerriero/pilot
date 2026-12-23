/**
 * Whether an element shows on the page now: drawn, not `display: none` or `visibility: hidden` (its own, or a
 * parent's: a closed dialog). Scrolled out of view, or see-through (`opacity: 0`, a section that fades in once it's
 * scrolled to), it does: the designer can get to it. A `display: contents` element has no box, its children show.
 */
export function isShown(element: Element): boolean {
  if (!element.isConnected) return false;
  if (!element.checkVisibility || element.checkVisibility({ visibilityProperty: true })) return true;
  return getComputedStyle(element).display === "contents" && [...element.children].some(isShown);
}
