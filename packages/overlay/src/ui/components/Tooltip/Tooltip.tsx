import { createContext, type ComponentChildren } from "preact";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { px } from "../../px.ts";
import { onSwitch, openDelay, switched, tooltipClosed, tooltipOpened } from "./delay.ts";
import { isZoomed, pointToScreen, screenRect, windowBox, zoomOf } from "../../../dom/zoom.ts";

interface TooltipProps {
  /** What the tooltip says. Empty: it doesn't open (a trigger that only sometimes has one keeps its place in the tree). */
  text: string;
  /** Dimmed, after `text` on its line: a hint ("Rt. click to solve all"), or what to do about it (`stacked`). */
  detail?: string;
  /** The `detail` on lines of its own, under `text` as a title: an error and what to do about it (a stuck message). */
  stacked?: boolean;
  /** The trigger's keyboard shortcut, as it reads (`⌥C`, from `keyLabel()`): after `text`, dimmed. Not with a `detail`. */
  shortcut?: string;
  /** After `text`, dimmed, as a shortcut: what it stands for (a variable's value, `#ffffff`). Not with a `detail`. */
  aside?: string;
  /** Above the trigger (default), or below it; on the other side when there's no room on this one (placeTooltip). */
  side?: "top" | "bottom";
  /**
   * Centered on the trigger (default), or its left edge on the trigger's
   * (`start`) or its right edge (`end`), for a trigger at a panel's edge.
   */
  align?: "center" | "start" | "end";
  /** Space between the trigger and the tooltip, in px (default 4): more when the trigger sits inside a bar, so the tooltip clears the bar. */
  gap?: number;
  /** Show it now, whatever the pointer does (a moment of feedback: "Sent"). */
  forceOpen?: boolean;
  /** Fill the width it's given (a field), instead of hugging the trigger. */
  block?: boolean;
  /**
   * A click closes it, until the pointer leaves the trigger (and the focus): a button clicked again and again (the
   * toolbar's comments and jobs, going from one to the next), whose tooltip has said its piece.
   */
  hideOnClick?: boolean;
  /** The pointer came onto the trigger: a moment to work out what to say (whether a field's text is cut), before it opens. */
  onEnter?(): void;
  /** The trigger: a button, usually. Give it an `aria-label` of its own: the tooltip is visual only. */
  children: ComponentChildren;
}

/**
 * True: the tooltips inside don't open, a forced one ("Sent") included (the toolbar's while its right-click menu is
 * open: the menu is what's there to read).
 */
export const TooltipsOff = createContext(false);

/** How close a tooltip may come to the window's edges, in px: one that would go past moves along (a long stuck message on a loader near the edge). */
const EDGE = 8;
/** Space between the trigger and the tooltip, in px, unless the trigger says (`gap`). */
const GAP = 4;

/**
 * Where an open tooltip goes, in the window: above its trigger (or below),
 * centered on it (or its left or right edge on the trigger's), `gap` away;
 * on the other side when there's no room on its own (EDGE inside the window)
 * and there is there, so it never covers its trigger (the owner's find,
 * 2026-12-21: a selection's actions near the window's top had their tooltip
 * pushed down over them); then moved along to stay EDGE inside the window.
 */
export function placeTooltip(
  trigger: { left: number; right: number; top: number; bottom: number },
  size: { width: number; height: number },
  { side, align, gap }: { side: "top" | "bottom"; align: "center" | "start" | "end"; gap: number },
  window_ = { width: window.innerWidth, height: window.innerHeight },
): { left: number; top: number } {
  const left = align === "start" ? trigger.left : align === "end" ? trigger.right - size.width : (trigger.left + trigger.right) / 2 - size.width / 2;
  const above = trigger.top - gap - size.height;
  const below = trigger.bottom + gap;
  const fitsAbove = above >= EDGE;
  const fitsBelow = below + size.height <= window_.height - EDGE;
  const top = side === "top" ? (fitsAbove || !fitsBelow ? above : below) : fitsBelow || !fitsAbove ? below : above;
  const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max - EDGE));
  return { left: clamp(left, window_.width - size.width), top: clamp(top, window_.height - size.height) };
}

/** `:focus-visible`, where the environment knows it (it doesn't in some test DOMs). */
function focusVisible(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * Where `bubble` lands fixed at 0, 0 (viewport px), and its size there: the
 * window's corner, unless a container of it is moved (`translate`, a
 * transform, a filter), which then holds what's fixed inside it. Measured,
 * as the reasons a container does so are many. Its style is put back.
 * Scaled from its top left corner meanwhile: it's measured as it opens, a
 * touch smaller (Tooltip.css), and scaled from another side that corner is
 * moved, by more the wider it is (it was placed up to 13px to the left).
 */
function fixedOrigin(bubble: HTMLElement): { left: number; top: number; width: number; height: number } {
  const style = bubble.getAttribute("style");
  bubble.style.cssText = "position: fixed; left: 0; top: 0; right: auto; bottom: auto; margin: 0; translate: none; transform-origin: 0 0";
  const { left, top } = bubble.getBoundingClientRect();
  const size = { width: bubble.offsetWidth, height: bubble.offsetHeight };
  if (style === null) bubble.removeAttribute("style");
  else bubble.setAttribute("style", style);
  return { left, top, ...size };
}

/**
 * A tooltip: shown, centered on its trigger, while the trigger is hovered or
 * has keyboard focus. 24px tall on one line, 8px padding, 11px text, with the
 * large shadow; long words wrap at a maximum width (Tooltip.css). On hover, the
 * first one waits a moment; moving straight on to another opens it at once
 * (delay.ts). Keyboard focus opens it at once. Open, it's placed in the
 * window (`position: fixed`, placeTooltip), in the top layer (a popover), so a
 * panel's scrolling list, `overflow: hidden` or a panel drawn after it never
 * cuts or covers it, and kept inside the window (EDGE). Use it
 * instead of `title` in Pilot's own UI.
 */
export function Tooltip({
  text,
  detail,
  stacked = false,
  shortcut,
  aside,
  side = "top",
  align = "center",
  gap,
  forceOpen = false,
  block = false,
  hideOnClick = false,
  onEnter,
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  // No transition (Tooltip.css) while moving between triggers: opened
  // straight after another one closed, or left for one that opened so.
  const [instant, setInstant] = useState(false);
  const isOpen = useRef(false);
  const hovered = useRef(false);
  const focused = useRef(false);
  // Clicked (hideOnClick): it stays closed until the pointer and the focus have left.
  const clicked = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = (delay: number, warm = false) => {
    clearTimeout(timer.current);
    if (isOpen.current || !text || clicked.current) return;
    const go = () => {
      isOpen.current = true;
      tooltipOpened();
      setInstant(warm);
      setOpen(true);
      if (warm) switched(dropFade.current);
    };
    if (delay > 0) timer.current = setTimeout(go, delay);
    else go();
  };
  const hide = (now = false) => {
    if (!now && (hovered.current || focused.current)) return;
    clearTimeout(timer.current);
    if (!isOpen.current) return;
    isOpen.current = false;
    tooltipClosed();
    // Fades out, unless the pointer is on its way to another trigger (dropFade).
    setInstant(false);
    setOpen(false);
  };
  // Another tooltip opened at once: if this one is closing, it's gone at once.
  const dropFade = useRef(() => {
    if (!isOpen.current) setInstant(true);
  });
  useEffect(() => onSwitch(dropFade.current), []);

  // Open, it's placed in the window (fixed), from its trigger: a panel's scrolling list or its
  // `overflow: hidden` can't cut it (a field's long value at the dialog's left edge). Kept
  // inside the window, and following the trigger while the page or its list scrolls. Kept
  // where it was while it fades out.
  const anchor = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  const off = useContext(TooltipsOff);
  const shown = (open || forceOpen) && !!text && !off;
  // Fading out, it keeps the words it showed: what the trigger says next isn't for a tooltip on
  // its way out (Send's "Sent" ending as the button empties would flash "Nothing to send", the
  // pointer long gone). Faded, it follows the trigger again.
  const now = { text, detail, stacked, shortcut, aside };
  const said = useRef<typeof now | null>(null);
  const showing = useRef(shown);
  showing.current = shown;
  if (shown) said.current = now;
  const words = shown ? now : (said.current ?? now);
  useLayoutEffect(() => {
    if (!shown) return;
    // In the browser's top layer, over everything else on the page and in Pilot (a panel opened beside the
    // selection's actions covered their tooltips, both on Pilot's top layer, the later one drawn over): a manual
    // popover, shown the first time it opens and left so, faded out (Tooltip.css) when it closes, so it still fades.
    // Not while the page is pinch-zoomed (dom/zoom.ts): the top layer is the page's, magnified with it; in Pilot's
    // own layer, the tooltip keeps its size on the screen.
    const b = bubble.current;
    const zoomed = isZoomed(zoomOf());
    if (zoomed && b?.matches(":popover-open")) b.hidePopover();
    if (!zoomed && b?.showPopover && !b.matches(":popover-open")) {
      try {
        b.showPopover();
      } catch {
        // Not in the page (yet): it opens where it is, as before.
      }
    }
    const place = () => {
      const b = bubble.current;
      if (!anchor.current || !b) return;
      // On the screen, in its px (the same as the window's at 100%: dom/zoom.ts).
      const zoom = zoomOf();
      const a = screenRect(anchor.current, zoom);
      const measured = fixedOrigin(b);
      const origin = { ...measured, ...pointToScreen({ x: measured.left, y: measured.top }, zoom) };
      const at = { left: origin.x, top: origin.y };
      const placed = placeTooltip(a, origin, { side, align, gap: gap ?? GAP }, windowBox(zoom));
      // From where `fixed` starts for it: the window's corner, or a container's that is moved
      // (`translate`, a transform: the toolbar, centered so), which holds what's fixed inside it.
      const next = { left: placed.left - at.left, top: placed.top - at.top };
      setSpot((s) => (s && Math.abs(s.left - next.left) < 0.5 && Math.abs(s.top - next.top) < 0.5 ? s : next));
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [shown, text, detail, stacked, side, align, gap]);

  // Something to say now, with the pointer already on the trigger (a field's
  // value just turned into math): it opens as if the pointer had just come.
  useEffect(() => {
    if (text && hovered.current) show(openDelay());
  }, [!text]);

  // Going away while open (the selection changed): it counts as closed.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (isOpen.current) tooltipClosed();
    },
    [],
  );

  return (
    <span
      ref={anchor}
      class="tooltip-anchor"
      data-block={block || undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch") return;
        hovered.current = true;
        onEnter?.();
        const delay = openDelay();
        show(delay, delay === 0);
      }}
      onPointerLeave={() => {
        hovered.current = false;
        if (!focused.current) clicked.current = false;
        hide();
      }}
      onClick={
        hideOnClick
          ? () => {
              clicked.current = true;
              hide(true);
            }
          : undefined
      }
      onFocusIn={(e) => {
        if (!focusVisible(e.target as Element)) return;
        focused.current = true;
        show(0);
      }}
      onFocusOut={() => {
        focused.current = false;
        if (!hovered.current) clicked.current = false;
        hide();
      }}
    >
      {children}
      <span
        ref={bubble}
        class="tooltip"
        popover="manual"
        data-side={side}
        data-align={align === "center" ? undefined : align}
        data-open={shown || undefined}
        // Suspended (TooltipsOff: a right-click menu opened over it): gone at once, not fading over the menu.
        data-instant={instant || off || undefined}
        data-detail={words.detail ? (words.stacked ? "stacked" : "") : undefined}
        onTransitionEnd={() => {
          if (!showing.current) said.current = null;
        }}
        style={
          spot
            ? { position: "fixed", left: px(spot.left), top: px(spot.top), right: "auto", bottom: "auto", margin: "0", translate: "none" }
            : gap === undefined
              ? undefined
              : side === "top"
                ? { marginBottom: px(gap) }
                : { marginTop: px(gap) }
        }
        aria-hidden="true"
      >
        {words.detail ? (
          <>
            <span class="title">{words.text}</span>
            <span class="detail">{words.detail}</span>
          </>
        ) : (
          <span class="words">
            {words.text}
            {(words.shortcut || words.aside) && <span class="shortcut">{words.shortcut || words.aside}</span>}
          </span>
        )}
      </span>
    </span>
  );
}
