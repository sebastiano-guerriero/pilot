import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { px } from "../../px.ts";
import { Icon } from "../Icon/Icon.tsx";
import { Tooltip } from "../Tooltip/Tooltip.tsx";
import { ScrollThumb } from "../ScrollThumb/ScrollThumb.tsx";
import { useCloseOnScroll } from "../../useCloseOnScroll.ts";
import { screenRect, windowBox } from "../../../dom/zoom.ts";

interface PropertySelectProps {
  /** The value set on the element (e.g. "grid"), or "" when none is: the trigger then says "Select", dimmed. */
  value: string;
  /** The values to pick from, in menu order. */
  options: readonly string[];
  /** Accessible name, e.g. "display". */
  label: string;
  /** What the trigger says with no value: "Select" by default ("Mixed" when the selected elements differ). */
  placeholder?: string;
  /** The trigger button, so the editor can focus it (e.g. from the search). */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /** The designer picked a value, or "" to remove it (Backspace/Delete on the trigger). */
  onChange(value: string): void;
  /** Tab (1) or Shift+Tab (-1): move to the next/previous field. */
  onTab?(direction: 1 | -1): void;
  /**
   * Offer "Select" (no value) as the first option, and let Backspace/Delete
   * remove the value. Default true. False for selects that always have a
   * value (the columns mode, which defaults to repeat).
   */
  clearable?: boolean;
  /**
   * The icon variant: an icon for each value (12px, 6px before the text), on
   * the trigger and on every option. Called with "" for the "Select" state
   * (nothing set). Values without one keep an empty slot, so labels line up.
   */
  iconFor?(value: string): ComponentChildren;
  /**
   * A word after a value, dimmed, on the trigger and in the menu: what a
   * number means (font-weight's 700 → bold). None for values without one.
   */
  hintFor?(value: string): string | undefined;
  /**
   * The trigger shows only the value's icon (iconFor), centered, no text and
   * no chevron: a 24px button (border's style), its value (or the
   * placeholder) in a tooltip instead, none while the menu is open. The menu is as usual.
   */
  iconOnly?: boolean;
  /**
   * The option a line in the menu goes above: what follows it is apart from the
   * rest (custom and none, after the values).
   */
  separateFrom?: string;
  /** Options shown but not to pick, dimmed (progressive blur's background on an image): the keyboard goes past them. */
  disabled?: readonly string[];
}

/** The menu's padding: its options line up with the trigger once it's moved left by this. */
const MENU_PADDING = 4;
/** Closest the menu gets to the viewport's edges. */
const EDGE = 8;
/** Between the trigger and the menu, when the menu opens below or above it instead of over it (menuPosition). */
const MENU_GAP = 4;
/** The fades at the list's ends (PropertySelect.css): an option brought into view stops clear of them. */
const FADE = 12;
/** How long typed letters keep adding to the type-ahead search. */
const TYPEAHEAD_MS = 500;

/**
 * Keyword control in an editor row: a trigger drawn as the same 24px box as
 * PropertyInputText (`.field-box`, base.css), filling its slot in PropertyRow's
 * value area, and Pilot's own dropdown menu. It's a select-only combobox
 * (WAI-ARIA): focus stays on the trigger, and the highlighted option is its
 * `aria-activedescendant`.
 *
 * - Closed: typing picks, like a native select (`f` → flex, `i` again →
 *   the next option starting with i); Enter, Space, ↑ or ↓ open the menu (on
 *   the current value); Backspace/Delete remove the value; Tab moves on; Esc
 *   goes to the dialog.
 * - Open: ↑/↓, Home/End and typing move the highlight; Enter or Space picks;
 *   Esc closes without picking; Tab closes and moves on. Hovering highlights,
 *   clicking picks. Focus stays on the trigger, so Tab continues from here.
 *
 * The menu is `position: fixed`, so the dialog's `overflow: hidden` doesn't
 * clip it. Like macOS's native select, it opens over the trigger, with the
 * current value's option on top of it and the two labels lined up (see
 * `menuPosition`). The first option, "Select" (dimmed), means no value: picking
 * it removes the value. A value that isn't in `options` (set some other way)
 * is still listed, right after it.
 */
export function PropertySelect({
  value,
  options,
  label,
  triggerRef,
  onChange,
  onTab,
  clearable = true,
  iconFor,
  hintFor,
  placeholder = "Select",
  iconOnly = false,
  separateFrom,
  disabled = [],
}: PropertySelectProps) {
  // "" is the "Select" option: no value.
  const list = [...(clearable ? [""] : []), ...(value && !options.includes(value) ? [value] : []), ...options];
  const ownRef = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? ownRef;
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const optionId = (index: number) => `${id}-option-${index}`;

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  // A fade on each end of the list with more to scroll to, as in the `/` menus (PropertySearch).
  const [more, setMore] = useState({ above: false, below: false });
  const readMore = () => {
    const m = menu.current;
    const next = m ? { above: m.scrollTop > 0, below: m.scrollTop + m.clientHeight < m.scrollHeight - 1 } : { above: false, below: false };
    setMore((now) => (now.above === next.above && now.below === next.below ? now : next));
  };

  const show = () => {
    setActive(Math.max(0, list.indexOf(value)));
    setPosition(null);
    setOpen(true);
  };
  const close = () => setOpen(false);
  // Anything else scrolling (the dialog's list, the page) closes it, as a native select: it doesn't follow its trigger.
  useCloseOnScroll(menu, open, close);
  const isOff = (index: number) => disabled.includes(list[index] as string);
  const choose = (index: number) => {
    if (isOff(index)) return; // a click on it leaves the menu open, as a native select's
    close();
    const next = list[index];
    if (next !== undefined && next !== value) onChange(next);
  };

  // Place the menu before it's painted: over the trigger, with the current
  // value's option on top of it and its label where the trigger's is.
  useLayoutEffect(() => {
    if (!open || position || !trigger.current || !menu.current) return;
    const m = menu.current;
    // On the screen, in its px (the window's at 100%: dom/zoom.ts).
    const t = screenRect(trigger.current);
    const current = m.querySelector<HTMLElement>(`[data-index="${Math.max(0, list.indexOf(value))}"]`);
    // How much further in an option's label starts than the trigger's (the
    // checkmark column): the menu grows leftward by that much.
    const inset = (box: Element | null | undefined, text: Element | null | undefined) =>
      box && text ? screenRect(text).left - screenRect(box).left : 0;
    const labelShift = Math.max(
      0,
      inset(current, current?.querySelector(".label")) - inset(trigger.current, trigger.current.querySelector(".value")),
    );
    const minWidth = t.width + labelShift + 2 * MENU_PADDING;
    m.style.minWidth = px(minWidth); // measure at the size it'll have
    showOption(m, current); // a long list scrolls to it first
    setPosition({
      minWidth,
      ...menuPosition({
        trigger: t,
        menu: { width: m.offsetWidth, height: m.offsetHeight },
        optionTop: (current?.offsetTop ?? MENU_PADDING) - m.scrollTop,
        labelShift,
        viewport: windowBox(),
      }),
    });
  }, [open, position]);

  // Keep the highlighted option in view when the list scrolls. Not one the pointer is on: under a fade, or cut by the
  // list's end, it would jump away from the pointer (as in the comment box's `/` list).
  const hovered = useRef(false);
  const hover = (index: number) => {
    if (index === active || isOff(index)) return;
    hovered.current = true;
    setActive(index);
  };
  useEffect(() => {
    if (open && !hovered.current) showOption(menu.current, menu.current?.querySelector<HTMLElement>(`[data-index="${active}"]`));
    hovered.current = false;
  }, [open, active]);
  useLayoutEffect(readMore);

  // A press anywhere but the menu and its trigger closes it, as a native select: the panel's drag strip (pressed, the
  // focus stays where it is, so the trigger's blur never came and the menu stayed open while the panel moved, the
  // owner's report, 2026-12-17), anything else of Pilot's, the page.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const path = e.composedPath();
      const box = menu.current?.parentElement;
      if ((trigger.current && path.includes(trigger.current)) || (box && path.includes(box))) return;
      close();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);

  // The page moved under the menu: close it rather than leave it floating.
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [open]);

  // Type-ahead (see `typeaheadMatch`): open, it moves the highlight; closed,
  // it picks right away, like a native select.
  const typed = useRef({ text: "", at: 0 });
  const typeahead = (char: string) => {
    const now = Date.now();
    const text = (now - typed.current.at < TYPEAHEAD_MS ? typed.current.text : "") + char.toLowerCase();
    typed.current = { text, at: now };
    const index = typeaheadMatch(list.map((o) => (disabled.includes(o) ? "" : o)), text, open ? active : Math.max(0, list.indexOf(value)));
    if (index < 0) return;
    if (open) setActive(index);
    else if (list[index] !== value) onChange(list[index] as string);
  };
  const isTypeahead = (e: KeyboardEvent) => e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Tab") {
      close();
      // Without onTab, Tab goes on as the dialog does it (to the editor's next control): kept, it stuck here.
      if (!onTab) return;
      e.preventDefault();
      onTab(e.shiftKey ? -1 : 1);
      return;
    }
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        show();
      } else if ((e.key === "Backspace" || e.key === "Delete") && value && clearable) {
        e.preventDefault();
        onChange("");
      } else if (isTypeahead(e)) {
        e.preventDefault();
        typeahead(e.key);
      }
      return; // Esc bubbles to the dialog: back to the search.
    }
    // The next option that can be picked from `index`, going `step`; none, where it was.
    const move = (index: number, step: 1 | -1) =>
      setActive((now) => {
        let i = index;
        while (i >= 0 && i < list.length && isOff(i)) i += step;
        return i >= 0 && i < list.length ? i : now;
      });
    if (e.key === "ArrowDown") move(active + 1, 1);
    else if (e.key === "ArrowUp") move(active - 1, -1);
    else if (e.key === "Home") move(0, 1);
    else if (e.key === "End") move(list.length - 1, -1);
    else if (e.key === "Enter" || e.key === " ") choose(active);
    else if (e.key === "Escape") {
      e.stopPropagation(); // only close the menu, don't leave the editor
      close();
    } else if (isTypeahead(e)) typeahead(e.key);
    else return;
    e.preventDefault();
  };

  const button = (
    <button
      ref={trigger}
      type="button"
      class="trigger field-box"
      role="combobox"
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? `${id}-menu` : undefined}
      aria-activedescendant={open ? optionId(active) : undefined}
      onClick={() => (open ? close() : show())}
      onKeyDown={onKeyDown}
      onBlur={close}
    >
      {iconFor && <span class="option-icon">{iconFor(value)}</span>}
      {iconOnly ? null : value ? (
        <span class="value">
          <span class="text">{value}</span>
          {hintFor?.(value) && <span class="hint">{hintFor(value)}</span>}
        </span>
      ) : (
        <span class="value placeholder">{placeholder}</span>
      )}
      {!iconOnly && <Icon name="chevron-down" class="chevron" />}
    </button>
  );

  return (
    <div class="property-select" data-icon-only={iconOnly || undefined}>
      {iconOnly ? (
        // No text on the trigger: its value in a tooltip instead.
        <Tooltip text={open ? "" : value || placeholder} block>
          {button}
        </Tooltip>
      ) : (
        button
      )}
      {open && (
        // The menu's box (placed, not scrolling), the list that scrolls inside it, and Pilot's scroll thumb over its edge.
        <div
          class="menu"
          style={
            position
              ? { left: px(position.left), top: px(position.top), minWidth: px(position.minWidth) }
              : { visibility: "hidden" }
          }
          // Clicking an option mustn't take focus from the trigger (that would close the menu first).
          onMouseDown={(e) => e.preventDefault()}
        >
        <div ref={menu} id={`${id}-menu`} class="menu-list" role="listbox" aria-label={label} onScroll={readMore}>
          {list.map((option, index) => [
            option === separateFrom && index > 0 && <div key={`${option}-separator`} class="separator" role="separator" />,
            <div
              key={option || "\u0000"}
              id={optionId(index)}
              class="option"
              role="option"
              aria-selected={option === value}
              aria-disabled={isOff(index) || undefined}
              data-index={index}
              data-active={index === active || undefined}
              onPointerMove={() => hover(index)}
              onClick={() => choose(index)}
            >
              <span class="check">{option === value && <Icon name="check" />}</span>
              <span class="content">
                {iconFor && <span class="option-icon">{iconFor(option)}</span>}
                <span class={option ? "label" : "label placeholder"}>
                  <span class="text">{option || "Select"}</span>
                  {option && hintFor?.(option) && <span class="hint">{hintFor(option)}</span>}
                </span>
              </span>
            </div>,
          ])}
        </div>
        <div class="fade" data-edge="top" data-shown={more.above || undefined} aria-hidden="true" />
        <div class="fade" data-edge="bottom" data-shown={more.below || undefined} aria-hidden="true" />
        <ScrollThumb target={menu} />
        </div>
      )}
    </div>
  );
}

/** Scrolls the list (it only: never the page) just enough to show `option` clear of the fades. */
function showOption(list: HTMLElement | null, option: HTMLElement | null | undefined): void {
  if (!list || !option) return;
  const top = option.offsetTop - FADE;
  const bottom = option.offsetTop + option.offsetHeight + FADE - list.clientHeight;
  // Held at the list's ends, where there's no fade.
  list.scrollTop = Math.max(0, Math.min(top, Math.max(bottom, list.scrollTop)));
}

/**
 * The option type-ahead lands on, from the one at `from` (the current value,
 * or the highlighted option), or -1 for none. Like native selects:
 * - one letter, or the same letter repeated (`i`, `ii`), cycles through the
 *   options starting with it, from the one after `from` (inline-block →
 *   inline → inline-flex…);
 * - several letters (`inl`) find the first option starting with them, from
 *   `from` itself, so the match narrows without jumping away.
 * The "Select" option ("") never matches.
 */
export function typeaheadMatch(list: readonly string[], text: string, from: number): number {
  if (!text) return -1;
  const first = text[0] as string;
  const cycling = [...text].every((c) => c === first);
  const search = cycling ? first : text;
  const start = cycling ? from + 1 : from;
  for (let k = 0; k < list.length; k++) {
    const i = (start + k) % list.length;
    const option = list[i];
    if (option && option.startsWith(search)) return i;
  }
  return -1;
}

interface MenuPosition {
  left: number;
  top: number;
  /** The trigger's width, plus the label shift and the menu's padding. */
  minWidth: number;
}

/**
 * Where the menu goes, macOS-style: the option at `optionTop` (its offset
 * inside the menu) sits exactly over the trigger, and the menu is moved left
 * by its padding plus `labelShift` (how much further in an option's label
 * starts than the trigger's), so the option's label lands where the trigger's
 * is. With the menu at least that much wider, the options' right edges line up
 * with the trigger's. Kept inside the viewport sideways.
 *
 * Where the option can't sit over the trigger with the whole menu on screen
 * (near the window's top or bottom), the menu opens below the trigger, or above
 * it when there's no room below, clear of it, as Base UI's select falls back
 * (its alignItemWithTrigger): shifted up or down instead, the current option
 * landed away from where the designer clicked (the owner's report, 2026-12-14).
 * With no room on either side, it goes where there's more, kept on screen.
 */
export function menuPosition({
  trigger,
  menu,
  optionTop,
  labelShift = 0,
  viewport,
}: {
  trigger: { left: number; top: number; height?: number };
  menu: { width: number; height: number };
  optionTop: number;
  labelShift?: number;
  viewport: { width: number; height: number };
}): { left: number; top: number } {
  const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max));
  const left = clamp(trigger.left - MENU_PADDING - labelShift, viewport.width - EDGE - menu.width);
  const lowest = viewport.height - EDGE - menu.height;
  const aligned = trigger.top - optionTop;
  if (aligned >= EDGE && aligned <= lowest) return { left, top: aligned };
  const bottom = trigger.top + (trigger.height ?? 0);
  const below = bottom + MENU_GAP;
  const above = trigger.top - MENU_GAP - menu.height;
  if (below <= lowest) return { left, top: below };
  if (above >= EDGE) return { left, top: above };
  const roomBelow = viewport.height - bottom;
  return { left, top: clamp(roomBelow >= trigger.top ? below : above, lowest) };
}
