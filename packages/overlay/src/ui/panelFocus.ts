/**
 * Whether a press in a selection's panel (the property dialog, the comment box) takes the focus to its field (the
 * search, the comment field): the designer turning to the panel, to type there (the owner's call, 2026-12-21). Only
 * while the focus is outside the panel (an element picked in the DOM tree keeps the focus there, its typing passed
 * on), and only where nothing takes the focus itself: its background, a label, a row's name. A control keeps its own
 * (a field, a select, a button), and moving, resizing or closing the panel isn't turning to it. The Design and Chat
 * tabs are the App's (PanelFrame's `onTab`).
 */
export function claimsFocus(e: MouseEvent, panel: Element): boolean {
  if (e.button !== 0) return false;
  const target = e.target instanceof Element ? e.target : null;
  if (!target || target.closest(".drag-handle, .resize-handle")) return false;
  if (target.closest("button, a[href], input, textarea, select, [contenteditable], [tabindex], [role]:not([role=dialog]):not([role=group]):not([role=tablist])")) return false;
  const root = panel.getRootNode() as Document | ShadowRoot;
  const active = root.activeElement;
  return !active || !panel.contains(active);
}
