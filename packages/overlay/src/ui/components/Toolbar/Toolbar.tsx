import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { keyLabel } from "../../keys.ts";
import { px } from "../../px.ts";
import { clampSpot, type ToolbarSpot } from "../../toolbarSpot.ts";
import { Icon } from "../Icon/Icon.tsx";
import { Tooltip } from "../Tooltip/Tooltip.tsx";
import { pointerOnScreen, screenRect, windowBox } from "../../../dom/zoom.ts";

/** How long the Send button says "Sent" (or "Queued"), in ms. */
const SENT_FOR = 1500;
/** How long the jobs button takes to leave (its exit animation, see Toolbar.css). */
const LEAVE_MS = 200;
/**
 * How long no job runs before the jobs button leaves, in ms: one job handing
 * over to the next (a follow-up, a comment queued after edits) can leave none
 * for a moment, and the button would shrink away and pop back in.
 */
const IDLE_MS = 600;
/** Tooltips clear the toolbar: its 8px padding, then the usual 4px. */
const TIP_GAP = 12;

/**
 * What a click on an element opens: the property dialog (`select`) or the comment box (`comment`), the panel's
 * Design and Chat tabs (PanelTabs); null: the page as it is. One Select button turns it on.
 */
export type Tool = "select" | "comment" | null;

interface ToolbarProps {
  /** On (Select pressed) with either panel. */
  tool: Tool;
  /** Select was clicked: on, with the panel used last. Clicking it while it's on does nothing (Esc turns it off). */
  onSelect(): void;
  /**
   * Comment threads that need the designer (the agent spoke last): the threads button shows while there are any,
   * with how many in a pill (or the comment alert's "!").
   */
  attention?: number;
  /** The threads button: the next thread that needs the designer, opened (App's nextThread). */
  onNextThread?(): void;
  /** There's something to send: the button lights up. Sent to the agent Pilot runs for this page (`npx usepilot`); without it, `alerts.send` says so. */
  canSend: boolean;
  /** How many changes Send would send: a pill on the button. */
  sendCount?: number;
  /** Send; resolves to whether it worked, or to what the tooltip says instead of "Sent" ("Queued"). */
  onSend(): Promise<boolean | string> | boolean | string | void;
  /** How many changes Discard would take off the page (the unsent ones): dimmed and disabled at 0, and while Send has an alert. */
  discardCount?: number;
  /** Discard the changes not sent yet (one undo step). */
  onDiscard?(): void;
  /** Jobs not finished yet (waiting, an agent applying, checking): the jobs button shows while there are any. */
  pending: number;
  /** The jobs button: scroll to the next job's elements (see App's nextJob). */
  onNextJob(): void;
  /** Close: closes Pilot on every tab of the site (jobs go on; the shortcut opens it again). */
  onQuit(): void;
  /** Hide: out of sight in this tab, everything kept, until the shortcut brings it back (mountPilot). None: no button. */
  onHide?(): void;
  /** That shortcut (`alt+p`), for the tooltip. */
  hideShortcut?: string;
  /**
   * Jobs stuck (nothing will move them by itself, see PilotSession.stuck),
   * on the button they belong to: `comment` for comments and tasks asked in
   * a thread, `send` for the rest. The button's pill turns red with "!", and
   * its tooltip says what's wrong and what to do.
   */
  alerts?: { comment?: ToolbarAlert; send?: ToolbarAlert };
  /** Where it was dragged to (null: centered at the bottom). */
  spot?: ToolbarSpot | null;
  /** Dragged (by the strip along its top edge), or moved to stay on screen. */
  onMove?(spot: ToolbarSpot): void;
}

/**
 * The only UI visible while Pilot runs (the owner's design, 2026-12-17): Select, a divider, Hide and Close, to
 * start with. The rest only while there's something for it: the threads to review (before Select, a divider
 * between), Send and Discard while there are changes (or Send has an alert), the jobs in progress, each with how
 * many in a pill. Before, Comment was a tool of its own, and Send and Discard sat there dimmed.
 */
/** An alert on a toolbar button: what's wrong, and what to do. */
export interface ToolbarAlert {
  title: string;
  detail: string;
}

/** The red "!" pill of a button with an alert. */
function AlertPill() {
  return (
    <span class="pill" data-alert aria-hidden="true">
      !
    </span>
  );
}

export function Toolbar({
  tool,
  onSelect,
  attention = 0,
  onNextThread,
  canSend,
  sendCount = 0,
  onSend,
  discardCount = 0,
  onDiscard,
  pending,
  onNextJob,
  onQuit,
  onHide,
  hideShortcut,
  alerts = {},
  spot = null,
  onMove,
}: ToolbarProps) {
  // After a send, the tooltip says so for a moment.
  const [done, setDone] = useState<boolean | string>(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), SENT_FOR);
    return () => clearTimeout(timer);
  }, [done]);
  const doneText = typeof done === "string" ? done : "Sent";
  const action = "Send to agent";
  const idle = "Nothing to send";

  // The jobs button stays through its exit animation, showing the last count;
  // it leaves once no job has run for IDLE_MS. Already there when the toolbar
  // opens with jobs running (`still`: after a reload, which the agent's edit
  // can cause, it doesn't arrive again, growing the toolbar from nothing).
  const [jobs, setJobs] = useState<{ count: number; leaving: boolean; still?: boolean } | null>(
    pending ? { count: pending, leaving: false, still: true } : null,
  );
  useEffect(() => {
    if (pending > 0) return setJobs((current) => ({ count: pending, leaving: false, still: current?.still && !current.leaving }));
    if (!jobs) return;
    let timer = setTimeout(() => {
      setJobs((current) => current && { ...current, leaving: true, still: false });
      timer = setTimeout(() => setJobs(null), LEAVE_MS);
    }, IDLE_MS);
    return () => clearTimeout(timer);
  }, [pending]);

  // Dragging the strip along the top edge moves it, as on the property
  // dialog: by its center, so it stays centered on its spot as it widens
  // (the jobs button arriving), kept on screen (on window resize too).
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: ToolbarSpot } | null>(null);
  const [dragging, setDragging] = useState(false);
  const keepOnScreen = (want: ToolbarSpot) =>
    clampSpot(want, ref.current?.offsetWidth ?? 0, windowBox());
  useLayoutEffect(() => {
    if (!spot) return;
    const kept = keepOnScreen(spot);
    if (kept.x !== spot.x || kept.y !== spot.y) onMove?.(kept);
  });
  useEffect(() => {
    if (!spot) return;
    const onResize = () => onMove?.(keepOnScreen(spot));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [spot?.x, spot?.y]);
  const onDragStart = (e: PointerEvent) => {
    if (e.button !== 0 || !ref.current) return;
    e.preventDefault();
    // On the screen, in its px (the same as the window's at 100%: dom/zoom.ts).
    const rect = screenRect(ref.current);
    const at = pointerOnScreen(e);
    drag.current = { x: at.x, y: at.y, from: { x: rect.left + rect.width / 2, y: rect.top } };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onDragMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = pointerOnScreen(e);
    onMove?.(keepOnScreen({ x: d.from.x + at.x - d.x, y: d.from.y + at.y - d.y }));
  };
  const onDragEnd = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <div
      ref={ref}
      class="toolbar"
      role="toolbar"
      aria-label="Pilot"
      style={spot ? { left: px(spot.x), top: px(spot.y), bottom: "auto" } : undefined}
      data-dragging={dragging || undefined}
    >
      {/* The drag strip: along the top edge, over the toolbar's top padding
          (it adds no height), with the grip as the visual clue. */}
      <div
        class="drag-handle"
        aria-hidden="true"
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
      >
        <Icon name="grip" />
      </div>
      {(attention > 0 || alerts.comment) && (
        <>
          <Tooltip
            text={alerts.comment?.title ?? `${attention} ${attention === 1 ? "comment" : "comments"} to review`}
            detail={alerts.comment?.detail}
            gap={TIP_GAP}
          >
            <button
              type="button"
              class="button"
              aria-label={alerts.comment ? `Comments: ${alerts.comment.title}. ${alerts.comment.detail}` : `Comments: ${attention} to review, go to the next`}
              onClick={onNextThread}
            >
              <Icon name="comment" />
              {alerts.comment ? (
                <AlertPill />
              ) : (
                <span class="pill" aria-hidden="true">
                  {attention}
                </span>
              )}
            </button>
          </Tooltip>
          <span class="divider" aria-hidden="true" />
        </>
      )}
      <Tooltip text="Select element" shortcut={keyLabel("alt+v")} gap={TIP_GAP}>
        <button
          type="button"
          class="button"
          aria-pressed={tool !== null}
          aria-label="Select element"
          aria-keyshortcuts="Alt+V"
          onClick={onSelect}
        >
          <Icon name="select" />
        </button>
      </Tooltip>
      {/* After a send, its tooltip says so for a moment, hovered or not: kept that long with nothing left to send. */}
      {(canSend || sendCount > 0 || discardCount > 0 || alerts.send || done) && (
      <Tooltip
        text={done ? doneText : (alerts.send?.title ?? (canSend ? action : idle))}
        detail={done ? undefined : alerts.send?.detail}
        gap={TIP_GAP}
        forceOpen={!!done}
      >
        <button
          type="button"
          class="button send"
          aria-label={
            done
              ? doneText
              : `${action}${sendCount ? ` (${sendCount} ${sendCount === 1 ? "change" : "changes"})` : ""}${alerts.send ? `. ${alerts.send.title}. ${alerts.send.detail}` : ""}`
          }
          data-ready={canSend || undefined}
          // With an alert it stays hoverable (its tooltip says what's stuck), only its icon dimmed when there's nothing to send.
          data-idle={!canSend && alerts.send ? "" : undefined}
          disabled={!canSend && !alerts.send}
          onClick={async () => {
            const result = await onSend();
            if (result !== false) setDone(typeof result === "string" ? result : true);
          }}
        >
          <Icon name="send" />
          {alerts.send ? (
            <AlertPill />
          ) : (
            canSend &&
            sendCount > 0 && (
              <span class="pill" aria-hidden="true">
                {sendCount}
              </span>
            )
          )}
        </button>
      </Tooltip>
      )}
      {/* Discard, right after Send: the changes Send would send (and those waiting for a job), off the page. Undo brings them back.
          Off while Send has a warning (the owner's call, 2026-11-26): what's stuck is sorted out first, nothing thrown away meanwhile. */}
      {onDiscard && (canSend || sendCount > 0 || discardCount > 0 || alerts.send) && (
        <Tooltip
          text={alerts.send ? "Discard is off while Send has a warning" : `Discard ${discardCount} ${discardCount === 1 ? "change" : "changes"}`}
          gap={TIP_GAP}
        >
          <button
            type="button"
            class="button discard"
            aria-label={
              alerts.send ? "Discard is off while Send has a warning" : `Discard changes (${discardCount} ${discardCount === 1 ? "change" : "changes"})`
            }
            disabled={!discardCount || !!alerts.send}
            onClick={onDiscard}
          >
            <Icon name="brush" />
          </button>
        </Tooltip>
      )}
      {jobs && (
        <span class="jobs-slot" data-leaving={jobs.leaving || undefined} data-still={jobs.still || undefined}>
          <Tooltip text={`${jobs.count} ${jobs.count === 1 ? "job" : "jobs"} running`} gap={TIP_GAP}>
            <button
              type="button"
              class="button jobs"
              aria-label={`${jobs.count} ${jobs.count === 1 ? "job" : "jobs"} in progress: show the next`}
              onClick={onNextJob}
            >
              <Icon name="ai-developer" class="developer" />
              <span class="pill" aria-hidden="true">
                {jobs.count}
              </span>
            </button>
          </Tooltip>
        </span>
      )}
      <span class="divider" aria-hidden="true" />
      {onHide && (
        // Out of sight, everything kept: the page as it is, to try a hover or a focus for real. Back with the
        // shortcut.
        // Nothing of Pilot shows while it's hidden, so the tooltip says the shortcut shows it too.
        <Tooltip text={hideShortcut ? "Hide/show Pilot" : "Hide Pilot"} shortcut={hideShortcut ? keyLabel(hideShortcut) : undefined} gap={TIP_GAP}>
          <button
            type="button"
            class="button"
            aria-label="Hide Pilot"
            aria-keyshortcuts={hideShortcut ? ariaShortcut(hideShortcut) : undefined}
            // The focus stays where it was (the search, a field), given back when Pilot shows again.
            onMouseDown={(e) => e.preventDefault()}
            onClick={onHide}
          >
            <Icon name="hide" />
          </button>
        </Tooltip>
      )}
      <Tooltip text="Close Pilot" gap={TIP_GAP}>
        <button type="button" class="button" aria-label="Close Pilot" onClick={onQuit}>
          <Icon name="power" />
        </button>
      </Tooltip>
    </div>
  );
}

/** `alt+p` as `aria-keyshortcuts` writes it: `Alt+P`. */
function ariaShortcut(shortcut: string): string {
  return shortcut
    .split("+")
    .map((p) => p.trim())
    .map((p) => (p.length === 1 ? p.toUpperCase() : p[0]?.toUpperCase() + p.slice(1).toLowerCase()))
    .join("+");
}
