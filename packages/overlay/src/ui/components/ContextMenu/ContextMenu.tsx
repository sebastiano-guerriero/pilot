import { type ComponentChildren, Fragment } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { scrollWithin } from "../../../dom/reveal.ts";
import { useCloseOnScroll } from "../../useCloseOnScroll.ts";
import { px } from "../../px.ts";
import { windowBox } from "../../../dom/zoom.ts";
import { Icon } from "../Icon/Icon.tsx";
import { menuOpened } from "../../openMenus.ts";

export interface ContextMenuItem {
  label: string;
  /** Nothing to do now (nothing copied to paste): shown dimmed, not picked. */
  disabled?: boolean;
  /**
   * A choice, as a select's options are (the elements under the pointer): checked or not, a check before the ones
   * that are, a column for it on every item. Without, an action.
   */
  checked?: boolean;
  /** Shown instead of the label (which still names it for screen readers): an element's swatch and description. */
  content?: ComponentChildren;
  /** The first of another kind of items (the pages to go to, after the actions): a line before it. */
  divided?: boolean;
  /** Tells items with the same label apart (two `div`s): the label by default. */
  key?: string;
  onSelect(): void;
}

interface ContextMenuProps {
  /** Where it was opened: the pointer, in viewport px. */
  x: number;
  y: number;
  items: ContextMenuItem[];
  /**
   * A band it mustn't cover (the toolbar it was opened on, viewport px): above it, `gap` away, or below it where
   * there's no room above. Without, it goes down from the pointer (up near the window's bottom).
   */
  clear?: { top: number; bottom: number; gap: number };
  /** `x` is its center (a toolbar button's), not its left edge (the pointer). */
  centered?: boolean;
  /** As wide as its items (the toolbar's menus: one item is the whole menu, several get a wrapper), without the minimum width a list of actions keeps. */
  hug?: boolean;
  /** Extra class names (the elements menu's max-width). */
  class?: string;
  /** The item hovered or moved to with the keys changed (null: none): the elements menu highlights its element. */
  onActive?(index: number | null): void;
  /** Closed: picked, Esc, a click elsewhere, a scroll. */
  onClose(): void;
}

/** The closest it gets to the window's edges. */
const EDGE = 8;


/**
 * A menu at the pointer (a right-click on a property's name): actions, the
 * variables list's look (TokenMenu.css), placeholder pending the design.
 * ↑/↓ move, Enter picks, Esc closes (only it); the focus goes back where it
 * was.
 */
export function ContextMenu({ x, y, items, clear, centered, hug, class: className, onActive, onClose }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState(-1);
  const enabled = items.flatMap((item, i) => (item.disabled ? [] : [i]));

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && (el.offsetWidth !== size.width || el.offsetHeight !== size.height)) setSize({ width: el.offsetWidth, height: el.offsetHeight });
  });
  useEffect(() => {
    const before = (ref.current?.getRootNode() as ShadowRoot | Document | undefined)?.activeElement as HTMLElement | null;
    ref.current?.focus();
    // A click anywhere else closes it (a scroll too: useCloseOnScroll, below).
    const away = (e: Event) => {
      if (!ref.current || !e.composedPath().includes(ref.current)) onClose();
    };
    // Esc closes it, and only that, wherever the focus is (taken back by a panel's search, on the page): nothing
    // else gets the key (App's Esc waits, menuOpen; the property dialog's own is stopped here).
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    // Known as open: a press on the page that Pilot takes first (Select on: the picker) closes it too (openMenus.ts).
    const gone = menuOpened(onClose);
    window.addEventListener("keydown", esc, true);
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("resize", onClose);
    return () => {
      gone();
      window.removeEventListener("keydown", esc, true);
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("resize", onClose);
      if (before?.isConnected) before.focus();
    };
  }, []);

  useCloseOnScroll(ref, true, onClose);

  // The active item: told (onActive), and kept in sight in a menu that scrolls (moved to with the keys).
  useEffect(() => {
    onActive?.(active >= 0 ? active : null);
    if (active >= 0) scrollWithin(ref.current, ref.current?.querySelectorAll(".context-item")[active]);
  }, [active]);
  const choices = items.some((item) => item.checked !== undefined);

  const pick = (index: number) => {
    const item = items[index];
    if (!item || item.disabled) return;
    onClose();
    item.onSelect();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && enabled.length) {
      e.preventDefault();
      const at = enabled.indexOf(active);
      const next = at < 0 ? (e.key === "ArrowDown" ? 0 : enabled.length - 1) : (at + (e.key === "ArrowDown" ? 1 : -1) + enabled.length) % enabled.length;
      setActive(enabled[next] as number);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      e.stopPropagation();
      pick(active);
    } else if (e.key === "Tab") {
      e.preventDefault();
      onClose();
    }
  };

  const screen = windowBox();
  const left = Math.max(EDGE, Math.min(centered ? x - size.width / 2 : x, screen.width - EDGE - size.width));
  const top = clear
    ? clear.top - clear.gap - size.height >= EDGE
      ? clear.top - clear.gap - size.height
      : clear.bottom + clear.gap
    : y + size.height > screen.height - EDGE
      ? Math.max(EDGE, y - size.height)
      : y;
  return (
    <div
      ref={ref}
      class={className ? `context-menu ${className}` : "context-menu"}
      data-hug={hug || undefined}
      data-list={(hug && items.length > 1) || undefined}
      role="menu"
      tabIndex={-1}
      style={{ left: px(left), top: px(top) }}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) => (
        <Fragment key={item.key ?? item.label}>
          {item.divided && <div class="context-divider" role="separator" />}
          <div
            class="context-item"
            role={choices ? "menuitemradio" : "menuitem"}
            aria-checked={choices ? !!item.checked : undefined}
            aria-label={item.content ? item.label : undefined}
            aria-disabled={item.disabled || undefined}
            data-active={i === active || undefined}
            onPointerMove={() => !item.disabled && setActive(i)}
            onPointerLeave={() => setActive(-1)}
            onClick={() => pick(i)}
          >
            {choices && <span class="context-check">{item.checked && <Icon name="check" />}</span>}
            {item.content ?? item.label}
          </div>
        </Fragment>
      ))}
    </div>
  );
}
