/**
 * Before a drag on another control (a field's wheel or dial, the easing graph, the color picker): a field still being
 * edited keeps the focus, since the drag's pointerdown doesn't take it (so no text gets selected), and what was typed
 * in it (`1` in spread, no Enter yet) would never apply. It's blurred first, which commits it as leaving the field
 * does (PropertyInputText), so the drag starts with it applied. Not the field the drag is on: its own wheel commits it
 * and keeps the caret (PropertyInputText's onStart).
 */
export function commitTyped(from: Element): void {
  const active = (from.getRootNode() as Document | ShadowRoot).activeElement;
  if (!(active instanceof HTMLInputElement) || !active.classList.contains("property-input-text")) return;
  if (from.closest(".input-wrap")?.contains(active)) return;
  active.blur();
}
