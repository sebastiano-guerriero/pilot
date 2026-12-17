/**
 * The right-click menus open now (ContextMenu), each by how it closes. Pilot's own handlers that take the page's
 * presses or keys first (the element picker, the comment box's click-away, App's Esc) ask here: a press while a menu
 * is open only closes it, as a click outside a native menu does; an Esc is the menu's.
 */
const open = new Set<() => void>();

/** A menu opened, `close` closing it; returns what to call once it's gone. */
export function menuOpened(close: () => void): () => void {
  open.add(close);
  return () => open.delete(close);
}

export function menuOpen(): boolean {
  return open.size > 0;
}

/** Closes every open menu; whether there was one (the press that did it then does nothing else). */
export function closeMenus(): boolean {
  if (!open.size) return false;
  for (const close of [...open]) close();
  return true;
}
