import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useCloseOnScroll } from "../../useCloseOnScroll.ts";
import { px } from "../../px.ts";
import { windowBox } from "../../../dom/zoom.ts";
import { Icon, type IconName } from "../Icon/Icon.tsx";
import { menuOpened } from "../../openMenus.ts";

export interface ContextMenuItem {
  label: string;
  /** Before the label (the comment box's Mark as solved check). */
  icon?: IconName;
  /** Nothing to do now (nothing copied to paste): shown dimmed, not picked. */
  disabled?: boolean;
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
  /** As wide as its items (the toolbar's one-item menus), without the minimum width a list of actions keeps. */
  hug?: boolean;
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
export function ContextMenu({ x, y, items, clear, centered, hug, onClose }: ContextMenuProps) {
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
      class="context-menu"
      data-hug={hug || undefined}
      role="menu"
      tabIndex={-1}
      style={{ left: px(left), top: px(top) }}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) => (
        <div
          key={item.label}
          class="context-item"
          role="menuitem"
          aria-disabled={item.disabled || undefined}
          data-active={i === active || undefined}
          onPointerMove={() => !item.disabled && setActive(i)}
          onPointerLeave={() => setActive(-1)}
          onClick={() => pick(i)}
        >
          {item.icon && <Icon name={item.icon} />}
          {item.label}
        </div>
      ))}
    </div>
  );
}
