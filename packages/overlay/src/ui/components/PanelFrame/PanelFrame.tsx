import type { ComponentChildren } from "preact";
import { Icon } from "../Icon/Icon.tsx";

/** The selection's two panels: Design (the property dialog) and Chat (the comment box). */
export type PanelTab = "design" | "chat";

const TABS: { id: PanelTab; label: string; shortcut: string }[] = [
  { id: "design", label: "Design", shortcut: "Alt+V" },
  { id: "chat", label: "Chat", shortcut: "Alt+C" },
];

/**
 * What both panels are drawn in (the owner's design, 2026-12-17): a dark frame with the Design and Chat tabs along
 * its top, wrapping the panel itself (`children`, in `.panel-body`) as it was before the tabs. The panel's root
 * (the property dialog's, the comment box's) carries the frame's class, `panel-frame`, and keeps its placement,
 * dragging and resizing; the frame is its look. One width for both, so switching tabs never changes the panel's size.
 * Without `onTab`, no header (the panel on its own, in tests). `onClose`: the × at the header's right, as the last
 * Esc (the selection cleared, the panel gone), for the mouse: before it, the only way out was Select's button (a
 * click on an empty spot selects the page) (the owner's call, 2026-12-18). Not a Tab stop: the keyboard has Esc.
 */
export function PanelFrame({
  active,
  onTab,
  onClose,
  children,
}: {
  active: PanelTab;
  onTab?(tab: PanelTab): void;
  onClose?(): void;
  children: ComponentChildren;
}) {
  return (
    <>
      {onTab && (
        <div class="panel-tabs" role="tablist" aria-label="Panel">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              class="panel-tab"
              role="tab"
              aria-selected={tab.id === active}
              aria-keyshortcuts={tab.shortcut}
              // The focus stays where it was (the search, the comment field): the panel that opens takes it.
              onMouseDown={(e) => e.preventDefault()}
              // The shown one too: the designer turning to the panel, which takes the focus (App's panelTab).
              onClick={() => onTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
          {onClose && (
            <button
              type="button"
              class="panel-frame-close"
              aria-label="Close"
              tabIndex={-1}
              // The focus stays where it was until the panel goes, as with Esc (a field's typed text isn't applied).
              onMouseDown={(e) => e.preventDefault()}
              onClick={onClose}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      )}
      <div class="panel-body">{children}</div>
    </>
  );
}
