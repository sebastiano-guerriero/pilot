import { useRef } from "preact/hooks";
import type { PlacedRect } from "../../../select/useElementRect.ts";
import { px } from "../../px.ts";
import { Icon } from "../Icon/Icon.tsx";
import { Loader } from "../Loader/Loader.tsx";
import { PageAnchor } from "../PageAnchor/PageAnchor.tsx";
import { Tooltip } from "../Tooltip/Tooltip.tsx";
import { windowSize } from "../../../dom/zoom.ts";

interface SelectionActionsProps {
  /** The element's box (viewport px), drawn in the page when it has `at` (PageAnchor). */
  rect: PlacedRect;
  /** The DOM tree is open (the action shows it pressed). */
  domOpen?: boolean;
  /** The comment box is open on the element (the comment action shows it pressed). */
  commentOpen?: boolean;
  /**
   * Select similar: `count` elements like this one elsewhere on the page
   * (dom/similar.ts), selected with it on click. None: nothing similar, or
   * all of it is selected already.
   */
  similar?: { count: number; onSelect(): void };
  /** Show in DOM; none: not offered (a busy element that isn't selected only gets its loader). */
  onShowInDom?(): void;
  /**
   * A job isn't finished on the element (see PilotSession.jobOn). The
   * loader takes the corner (`text`, where the job stands: "Make
   * responsive: Claude Code is working", is its label). Show in DOM stays,
   * on the loader's left. With `onCancel`
   * (the agent isn't done yet), hovering the loader turns it into an X, its
   * tooltip says "Cancel job", and a click takes the job back. Once the
   * agent is done (Pilot checking), the tooltip says where it stands.
   */
  busy?: Busy;
  /**
   * The element has an unresolved comment thread: a comment icon on the
   * corner (left of the loader if there's one, which stays on the far
   * right; the actions on its left), that opens the thread, or closes it
   * when it's open (`commentOpen`).
   */
  onOpenThread?(): void;
  /**
   * When the agent last wrote in the element's thread (an answer, a question,
   * versions to try; `performance.now()`), while its wiggle lasts: the
   * comment action wiggles once, as it takes the loader's place. Keyed by
   * it, so a new one starts it over; an action drawn partway through (the
   * element selected by a click on it) joins it where it is, never from
   * the start.
   */
  nudge?: number;
}

/** A job on the element: where it stands, and how to take it back (none once the agent is done). */
export interface Busy {
  /** Where the job stands, with what it is ("Comment: Claude Code is working on it"): for screen readers. */
  text: string;
  /** What the job is about, for the tooltip's first line ("“Make the price bigger”", "3 style changes"). */
  about?: string;
  /** Where it stands, for the tooltip's second line ("Claude Code is working on it"). */
  status?: string;
  onCancel?(): void;
  /**
   * The job is stuck (see PilotSession.stuck): the loader gives way to a
   * red warning, and the tooltip says what's wrong and what to do. Hovering
   * still turns it into an X when it can be taken back.
   */
  stuck?: { title: string; detail: string };
}

/** The actions' size and their gap to the selection, in px. */
const SIZE = 20;
const GAP = 4;
/** How close to the window's edges the actions may go, in px. */
const EDGE = 8;

/** `count` actions' width, in px. */
const widthOf = (count: number) => count * SIZE + Math.max(count - 1, 0) * 4;

/**
 * An element narrower than this is small: its actions line up with its left
 * edge. Three of them: Select similar, Show in DOM and a comment or a loader.
 * The same whatever the element shows now, so its side never changes with the
 * selection, a comment or a job.
 */
const SMALL = widthOf(3);

/**
 * Where `count` actions sit for an element's box (viewport px): one 20px
 * square each, 4px apart, right-aligned with it, 4px above the
 * selection's 2px line (1px outside the box, Highlight.css) whether the
 * element is selected or not (its line is then 1px: selecting it, as the
 * comment icon does, doesn't move them), or inside it, 4px in, when it
 * touches the top of the window. On a small element (`SMALL`) they line up with
 * its left edge instead (`flipped`), growing right, so they never stick out
 * to its left, where a grid's row numbers are; not where they'd run into the
 * window's right edge. The same on a wider one partly past the window's left
 * edge, kept 8px inside the window. Flipped, they're drawn in reverse, the
 * status icons at the edge they line up with, as on the right: a comment's
 * icon is on the same spot selected or not. What other overlays keep
 * clear of (the hover label).
 */
export function actionsBox(
  rect: DOMRect,
  count: number,
  viewportWidth = windowSize().width,
): { left: number; top: number; right: number; bottom: number; inside: boolean; flipped: boolean } {
  // The selection's line reaches 1px outside its box (kept for every element: see above).
  const outset = 1;
  const inside = rect.top < SIZE + GAP + outset;
  const width = widthOf(count);
  // Not rounded: on the same fractional pixels as the element's outline and label.
  const right = inside ? rect.right - GAP : rect.right;
  const top = inside ? rect.top + GAP : rect.top - outset - SIZE - GAP;
  const bottom = top + SIZE;
  const start = inside ? rect.left + GAP : rect.left;
  // Both sides are checked for as many as there can be, not for `count`: the side stays when one comes or goes.
  const small = rect.width < SMALL && start + SMALL <= viewportWidth - EDGE;
  if (right - SMALL >= EDGE && !small) return { left: right - width, top, right, bottom, inside, flipped: false };
  const left = Math.min(Math.max(start, EDGE), Math.max(EDGE, viewportWidth - EDGE - width));
  return { left, top, right: left + width, bottom, inside, flipped: true };
}

/**
 * Status and navigation on an element, above its top-right corner,
 * right-aligned with it, 20px squares 4px apart (4px above its line): on the selection (the same
 * with either tool), Select similar (when there's something similar), Show in DOM (opens the DOM tree on the selected
 * element). While a job is on the element (`busy`), its loader takes the
 * corner, always the far right; with an unresolved comment thread, a
 * comment icon sits left of it (or takes the corner) and opens it. Elements that aren't selected get these
 * two alone, so they're found on the page. Inside
 * the corner when the element touches the top of the window (the tooltips
 * then go below, so they stay on screen).
 */
export function SelectionActions({
  rect,
  domOpen = false,
  commentOpen = false,
  similar,
  onShowInDom,
  busy,
  onOpenThread,
  nudge = 0,
}: SelectionActionsProps) {
  // How far into the wiggle this action is when drawn (a negative delay), taken once per wiggle: a re-render keeps it.
  const joined = useRef<{ at: number; delay: number } | null>(null);
  if (nudge && joined.current?.at !== nudge) joined.current = { at: nudge, delay: Math.min(0, nudge - performance.now()) };
  const count = Number(!!similar) + Number(!!onShowInDom) + Number(!!onOpenThread) + Number(!!busy);
  const box = actionsBox(rect, count);
  const side = box.inside ? "bottom" : "top";
  // Their tooltips line up with the actions' outer edge: the right one, or the left one when they're flipped.
  const align = box.flipped ? "start" : "end";
  if (!count) return null;
  return (
    <PageAnchor at={rect.at}>
      <div class="selection-actions" data-flipped={box.flipped ? "" : undefined} style={{ left: px(box.left), top: px(box.top) }}>
        {similar && (
          <Tooltip text={`Select ${similar.count} similar`} side={side}>
            <button
              type="button"
              class="action"
              aria-label={`Select ${similar.count} similar`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={similar.onSelect}
            >
              <Icon name="similar" />
            </button>
          </Tooltip>
        )}
        {onShowInDom && (
          <Tooltip text="Show in DOM" side={side}>
            <button
              type="button"
              class="action"
              aria-label="Show in DOM (Alt+D)"
              aria-pressed={domOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onShowInDom}
            >
              <Icon name="code" />
            </button>
          </Tooltip>
        )}
        {onOpenThread && (
          <Tooltip text="Toggle comment" side={side}>
            <button
              key={nudge}
              type="button"
              class={nudge ? "action nudge" : "action"}
              style={nudge && joined.current ? { animationDelay: `${joined.current.delay}ms` } : undefined}
              aria-label="Toggle comment"
              aria-pressed={commentOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onOpenThread}
            >
              <Icon name="thread" />
            </button>
          </Tooltip>
        )}
        {/* The loader last, on the far right (flipped, first, on the far left): where a job always shows. */}
        {busy &&
          (busy.onCancel ? (
            <Tooltip
              text={busy.stuck?.title ?? busy.about ?? "Cancel job"}
              detail={busy.stuck?.detail ?? (busy.about ? `${busy.status ?? busy.text} · Click to cancel` : undefined)}
              stacked={!!busy.stuck}
              side={side}
              align={align}
            >
              <button
                type="button"
                class="action busy"
                data-stuck={busy.stuck ? "" : undefined}
                aria-label={busy.stuck ? `${busy.stuck.title}. ${busy.stuck.detail}. Cancel job (${busy.text})` : `Cancel job (${busy.text})`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={busy.onCancel}
              >
                {busy.stuck ? <Icon name="warning" class="spinner" /> : <Loader size={12} class="spinner" />}
                <Icon name="xmark" class="cancel" />
              </button>
            </Tooltip>
          ) : (
            <Tooltip text={busy.stuck?.title ?? busy.about ?? busy.text} detail={busy.stuck?.detail ?? (busy.about ? busy.status : undefined)} stacked={!!busy.stuck} side={side} align={align}>
              <span
                class="action busy"
                data-stuck={busy.stuck ? "" : undefined}
                role="status"
                aria-label={busy.stuck ? `${busy.stuck.title}. ${busy.stuck.detail}` : busy.text}
                tabIndex={0}
              >
                {busy.stuck ? <Icon name="warning" class="spinner" /> : <Loader size={12} class="spinner" />}
              </span>
            </Tooltip>
          ))}
      </div>
    </PageAnchor>
  );
}
