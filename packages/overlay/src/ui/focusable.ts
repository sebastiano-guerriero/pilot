/** What Tab reaches in Pilot's own UI: the property panels' trap, and the dialog's Tab between an editor's controls. */
export const FOCUSABLE = 'button:not([tabindex="-1"]):not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

/** The focusable controls inside `root`, in the order Tab goes through them (rendered ones only). */
export function focusablesIn(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.getClientRects().length > 0);
}

/** Tab inside a property panel: the panel's next (or previous) control from `from`, going round. For the
 *  editors a panel embeds, whose "next editor" would leave for the dialog's rows. */
export function tabInPanel(direction: 1 | -1, from: Element | null = deepActive()): void {
  const panel = from?.closest(".property-panel");
  if (!panel) return;
  const all = focusablesIn(panel);
  if (!all.length) return;
  const at = all.indexOf(from as HTMLElement);
  const next = at < 0 ? (direction > 0 ? 0 : all.length - 1) : (at + direction + all.length) % all.length;
  all[next]?.focus({ preventScroll: true });
}

/** The focused element, inside shadow roots (Pilot's UI is in one). */
export function deepActive(): Element | null {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at;
}
