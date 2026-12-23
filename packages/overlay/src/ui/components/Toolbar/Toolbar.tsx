import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { keyLabel } from "../../keys.ts";
import { px } from "../../px.ts";
import { clampSpot, type ToolbarSpot } from "../../toolbarSpot.ts";
import { pageName } from "../../../dom/pages.ts";
import { ContextMenu, type ContextMenuItem } from "../ContextMenu/ContextMenu.tsx";
import { Icon } from "../Icon/Icon.tsx";
import { Loader } from "../Loader/Loader.tsx";
import { Tooltip, TooltipsOff } from "../Tooltip/Tooltip.tsx";
import { pointerOnScreen, screenRect, windowBox } from "../../../dom/zoom.ts";

/** How long the Send button says "Sent" (or "Queued"), in ms. */
const SENT_FOR = 1500;
/** How long a button takes to leave (its exit animation, see Toolbar.css). */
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
  /** Select was clicked: on, with the panel used last; on, off (the selection cleared). */
  onSelect(): void;
  /**
   * Comment threads that need the designer (the agent spoke last): the threads button shows while there are any,
   * with how many in a pill (or the comment alert's "!").
   */
  attention?: number;
  /**
   * The site's other pages with threads that need the designer, and how many. The pill counts every page's (the
   * owner's design, 2026-12-22), and is yellow when none is on this one; the right-click menu goes to them.
   */
  elsewhere?: Array<{ page: string; count: number }>;
  /** Go to one of those pages. */
  onGoTo?(page: string): void;
  /**
   * The comments behind the button's "!" (their job is stuck): how many a click opens here, and whether a run failed,
   * on any page, which Mark all as solved takes too.
   */
  stuckComments?: { here: number; failed: boolean };
  /** The threads button: the next thread that needs the designer, opened (App's nextThread). */
  onNextThread?(): void;
  /** The threads button's right-click menu: every thread it counts marked solved, this page's or all. None: no menu. */
  onSolveAll?(scope: "page" | "all"): void;
  /** There's something to send: the button lights up. Sent to the agent Pilot runs for this page (`npx usepilot`); without it, `alerts.send` says so. */
  canSend: boolean;
  /** How many changes Send would send: a pill on the button. */
  sendCount?: number;
  /** Of those, how many are on the site's other pages: said in its tooltip. */
  sendElsewhere?: number;
  /** Of those, how many are on a property the code changed too since: said in its tooltip. */
  sendClashing?: number;
  /** Send; resolves to whether it worked, or to what the tooltip says instead of "Sent" ("Queued"). */
  onSend(): Promise<boolean | string> | boolean | string | void;
  /** How many changes Discard would take off the page (the unsent ones), for Send's right-click menu. */
  discardCount?: number;
  /** Of those, how many were made on the site's other pages: with some, the menu has this page's and all. */
  discardElsewhere?: number;
  /** Send's right-click menu: the changes not sent yet taken off the page, this one's or all (one undo step). None: no menu. */
  onDiscard?(scope: "page" | "all"): void;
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
 * start with. Between Select and Hide, only while there's something for each, in this order, a divider after them:
 * the comments to review, Send (changes to send, or an alert), the jobs running, each with how many in a pill. The
 * toolbar's width animates as they come and go. Before, Comment was a tool of its own, and Send and Discard sat there
 * dimmed. Discard is off the toolbar for now (the owner has something in mind for it).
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

/** How many comments the other pages have, as said in the button's tooltip. */
const awayText = (away: number) => `${away} on ${away === 1 ? "another page" : "other pages"}`;

/** The comments on this page, for the button's tooltip. */
function commentsText({ count, away }: { count: number; away: number }): string {
  const said = `${count || "No"} ${count === 1 ? "comment" : "comments"}`;
  return away ? `${said} on this page` : said;
}

export function Toolbar({
  tool,
  onSelect,
  attention = 0,
  elsewhere = [],
  onGoTo,
  stuckComments = { here: 0, failed: false },
  onNextThread,
  onSolveAll,
  canSend,
  sendElsewhere = 0,
  sendClashing = 0,
  sendCount = 0,
  onSend,
  discardElsewhere = 0,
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
  // "5 changes, 3 on other pages": Send takes every page's.
  const changed = `${sendCount} ${sendCount === 1 ? "change" : "changes"}`;
  const sendText = !sendElsewhere ? changed : `${changed}, ${sendElsewhere === sendCount ? (sendCount === 1 ? "on another page" : "all on other pages") : `${sendElsewhere} on ${sendElsewhere === 1 ? "another page" : "other pages"}`}`;
  // Only how many: which, on which elements, wouldn't fit once there are several (the owner's call, 2026-12-23).
  const clashing = sendClashing === sendCount && !sendElsewhere ? (sendCount === 1 ? "also" : "all also") : `${sendClashing} also`;
  const sendDetail = sendClashing ? `${sendText}, ${clashing} changed in the code` : sendText;
  const idle = "Nothing to send";

  // Each button past Select comes only while there's something for it, and goes with an exit animation, showing
  // what it last showed (usePresence); the toolbar's width follows (Toolbar.css, .slot). Jobs leave once none has run
  // for IDLE_MS: one job handing over to the next (a follow-up, a comment queued after edits) can leave none for a moment.
  const away = elsewhere.reduce((n, p) => n + p.count, 0);
  const commentsWanted = attention + away > 0 || !!alerts.comment;
  const comments = usePresence(commentsWanted ? { count: attention, away, alert: alerts.comment } : null);
  // The render the comments button arrives in: a job's reply shows as its loader goes (the element's comment icon
  // waits for it, cornerMarks), so the comments button comes as the last job ends.
  const hadComments = useRef(commentsWanted);
  const commentsArrive = commentsWanted && !hadComments.current;
  useEffect(() => {
    hadComments.current = commentsWanted;
  });
  // Sent, Send leaves at once, in the frame the jobs button arrives: one shrinks as the other grows, in place, the
  // toolbar's width unchanged (the owner's call, 2026-12-17: before, Send stayed, disabled, for its "Sent", and left
  // 1.5s later, two changes of width for one send). It stays only with something left to send, or an alert.
  const send = usePresence(canSend || sendCount > 0 || alerts.send ? { count: canSend ? sendCount : 0 } : null);
  // Then the jobs button doesn't linger: it leaves in that render, one shrinking as the other grows, in place, the
  // toolbar's width unchanged (the owner's call, 2026-12-17: the comments button came, then the jobs button went
  // IDLE_MS later, two changes of width for one reply).
  const jobs = usePresence(pending > 0 ? pending : null, IDLE_MS, commentsArrive);
  // Where "Sent" (or what the send said) shows for a moment: on Send if it stays, else on the jobs button.
  const doneOn = !done ? null : send && !send.leaving ? "send" : jobs && !jobs.leaving ? "jobs" : null;

  // A right-click menu on a button (the owner's call, 2026-12-17): Send's, Discard; the comments', Mark all as solved.
  // At the pointer, or by the button when opened with the keyboard (the menu key, Shift+F10). Drawn beside the
  // toolbar, not in it: the toolbar is moved (`translate`), which would move what's fixed inside it.
  const [menu, setMenu] = useState<{ of: "send" | "comments"; x: number; y: number; top: number; bottom: number } | null>(null);
  // Centered on its button, as the tooltips (the owner's call, 2026-12-17: at the pointer, it wasn't).
  const menuAt = (of: "send" | "comments", button: HTMLElement) => {
    const { left, right, top, bottom } = button.getBoundingClientRect();
    setMenu({ of, x: (left + right) / 2, y: top, top, bottom });
  };
  const openMenu = (of: "send" | "comments") => (e: MouseEvent) => {
    e.preventDefault();
    // Not focused by the press: closed, the focus would go back to it, and its tooltip open (focus-visible after Esc).
    (e.currentTarget as HTMLElement).blur();
    menuAt(of, e.currentTarget as HTMLElement);
  };
  // From the keyboard, the menu key or Shift+F10: not every browser makes a contextmenu event of them.
  const menuKey = (of: "send" | "comments") => (e: KeyboardEvent) => {
    if (e.key !== "ContextMenu" && !(e.key === "F10" && e.shiftKey)) return;
    e.preventDefault();
    menuAt(of, e.currentTarget as HTMLElement);
  };
  const menuItems: ContextMenuItem[] =
    menu?.of === "send"
      ? // On this page and on others: this page's, or all.
        discardElsewhere && discardElsewhere < discardCount && !alerts.send
        ? [
            { label: "Discard on this page", onSelect: () => onDiscard?.("page") },
            { label: "Discard all", onSelect: () => onDiscard?.("all") },
          ]
        : [
          {
            // Off while Send has a warning (the owner's call, 2026-11-26): what's stuck is sorted out first, nothing thrown away meanwhile.
            // No count: Send's pill has it (the owner's call, 2026-12-17).
            label: alerts.send ? "Discard is off while Send has a warning" : discardElsewhere ? "Discard all" : "Discard changes",
            disabled: !discardCount || !!alerts.send,
            onSelect: () => onDiscard?.("all"),
          },
        ]
      : menu?.of === "comments"
        ? [
            ...(attention || !away
              ? [{ label: away ? "Solve all on this page" : "Mark all as solved", disabled: !attention && !stuckComments.failed, onSelect: () => onSolveAll?.(away ? "page" : "all") }]
              : []),
            ...(away ? [{ label: "Solve all", onSelect: () => onSolveAll?.("all") }] : []),
            ...elsewhere.map(({ page, count }, i) => ({
              label: `Go to ${pageName(page)} (${count})`,
              content: (
                <>
                  <span class="context-name">Go to {pageName(page)}</span>
                  <span class="context-count"> ({count})</span>
                </>
              ),
              key: page,
              divided: i === 0,
              onSelect: () => onGoTo?.(page),
            })),
          ]
        : [];
  // The divider after them: there while any is, leaving with the last one, still when they all are.
  const shownExtras = [comments, send, jobs].filter((p) => p !== null);
  const extras = shownExtras.length ? { leaving: shownExtras.every((p) => p.leaving), still: shownExtras.every((p) => p.still) } : null;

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
    // Every tooltip of the toolbar suspended while a right-click menu is open (the owner's call, 2026-12-17).
    <TooltipsOff.Provider value={!!menu}>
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
      <Tooltip text="Select" shortcut={keyLabel("alt+v")} gap={TIP_GAP}>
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
      <span class="divider" aria-hidden="true" />
      {comments && (
        <span class="slot" data-leaving={comments.leaving || undefined} data-still={comments.still || undefined}>
          <Tooltip
            text={comments.value.alert?.title ?? commentsText(comments.value)}
            detail={
              comments.value.alert?.detail ??
              (comments.value.away ? `${awayText(comments.value.away)} · ${comments.value.count ? "Rt. click" : "Click"} to see ${comments.value.away === 1 ? "it" : "them"}` : onSolveAll && comments.value.count ? "Rt. click to solve all" : undefined)
            }
            stacked={!!comments.value.alert || !!comments.value.away}
            gap={TIP_GAP}
            // Clicked through, one comment after the next: its tooltip has said its piece (the owner's call, 2026-12-17).
            hideOnClick
          >
            <button
              type="button"
              class="button"
              aria-label={
                comments.value.alert
                  ? `Comments: ${comments.value.alert.title}. ${comments.value.alert.detail}`
                  : comments.value.away
                    ? `Comments: ${comments.value.count} on this page, ${awayText(comments.value.away)}`
                    : `Comments: ${comments.value.count} to review, go to the next`
              }
              // None on this page: a click doesn't leave it, it shows which pages have them.
              onClick={!attention && !stuckComments.here && away ? openMenu("comments") : onNextThread}
              onContextMenu={onSolveAll ? openMenu("comments") : undefined}
              onKeyDown={onSolveAll ? menuKey("comments") : undefined}
            >
              <Icon name="comment" />
              {comments.value.alert ? (
                <AlertPill />
              ) : (
                <span class="pill" data-elsewhere={!comments.value.count || undefined} aria-hidden="true">
                  {comments.value.count + comments.value.away}
                </span>
              )}
            </button>
          </Tooltip>
        </span>
      )}
      {/* After a send, its tooltip says so for a moment, hovered or not (or the jobs button's, Send gone: doneOn). */}
      {send && (
        <span class="slot" data-leaving={send.leaving || undefined} data-still={send.still || undefined}>
          <Tooltip
            text={doneOn === "send" ? doneText : (alerts.send?.title ?? (canSend ? action : idle))}
            detail={doneOn === "send" ? undefined : (alerts.send?.detail ?? (sendElsewhere || sendClashing ? sendDetail : onDiscard && discardCount ? "Rt. click to discard" : undefined))}
            stacked={doneOn !== "send" && (!!alerts.send || !!sendElsewhere || !!sendClashing)}
            gap={TIP_GAP}
            forceOpen={doneOn === "send"}
          >
            <button
              type="button"
              class="button send"
              aria-label={
                doneOn === "send"
                  ? doneText
                  : `${action}${sendCount ? ` (${sendText})` : ""}${alerts.send ? `. ${alerts.send.title}. ${alerts.send.detail}` : ""}`
              }
              data-ready={canSend || undefined}
              // With an alert it stays hoverable (its tooltip says what's stuck), only its icon dimmed when there's nothing to send.
              data-idle={!canSend && alerts.send ? "" : undefined}
              disabled={!canSend && !alerts.send}
              onClick={async () => {
                const result = await onSend();
                if (result !== false) setDone(typeof result === "string" ? result : true);
              }}
              onContextMenu={onDiscard ? openMenu("send") : undefined}
              onKeyDown={onDiscard ? menuKey("send") : undefined}
            >
              <Icon name="send" />
              {alerts.send ? (
                <AlertPill />
              ) : (
                send.value.count > 0 && (
                  <span class="pill" aria-hidden="true">
                    {send.value.count}
                  </span>
                )
              )}
            </button>
          </Tooltip>
        </span>
      )}
      {jobs && (
        <span class="slot" data-leaving={jobs.leaving || undefined} data-still={jobs.still || undefined}>
          <Tooltip text={doneOn === "jobs" ? doneText : `${jobs.value} ${jobs.value === 1 ? "job" : "jobs"} running`} gap={TIP_GAP} forceOpen={doneOn === "jobs"} hideOnClick>
            <button
              type="button"
              class="button jobs"
              aria-label={`${jobs.value} ${jobs.value === 1 ? "job" : "jobs"} in progress: show the next`}
              onClick={onNextJob}
            >
              <Loader />
              <span class="pill" aria-hidden="true">
                {jobs.value}
              </span>
            </button>
          </Tooltip>
        </span>
      )}
      {/* Between those and Hide: only with any of them, coming and going with them. */}
      {extras && <span class="divider" data-slot="" data-leaving={extras.leaving || undefined} data-still={extras.still || undefined} aria-hidden="true" />}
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
    {menu && (
      <ContextMenu
        x={menu.x}
        y={menu.y}
        items={menuItems}
        centered
        hug
        // Above its button (below it at the window's top), as far as the tooltips are: clear of the toolbar.
        clear={{ top: menu.top, bottom: menu.bottom, gap: TIP_GAP }}
        onClose={() => setMenu(null)}
      />
    )}
    </TooltipsOff.Provider>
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

/**
 * A toolbar button that comes and goes: `value` while there's something for it, null when not. It stays through its
 * exit animation (LEAVE_MS), showing its last value, after `linger` ms with nothing (the jobs button: IDLE_MS), or
 * at once in a render with `leaveNow` (another button arriving: they swap in place).
 * There when the toolbar opens (`still`: after a reload, which the agent's edit can cause), it doesn't arrive again.
 */
function usePresence<T>(value: T | null, linger = 0, leaveNow = false): { value: T; leaving: boolean; still?: boolean } | null {
  const [shown, setShown] = useState<{ value: T; leaving: boolean; still?: boolean } | null>(value === null ? null : { value, leaving: false, still: true });
  const present = value !== null;
  useEffect(() => {
    if (value !== null) {
      setShown((current) => ({ value, leaving: false, still: current?.still && !current.leaving }));
      return;
    }
    if (!shown) return;
    const gone = () => setTimeout(() => setShown(null), LEAVE_MS);
    // Already leaving (this runs again as `leaveNow` goes back off): only its removal, which the rerun cleared.
    if (shown.leaving) {
      const timer = gone();
      return () => clearTimeout(timer);
    }
    const leave = () => {
      setShown((current) => current && { ...current, leaving: true, still: false });
      return gone();
    };
    // With no linger, it starts leaving in the same render as what arrives meanwhile (a send: Send out, jobs in).
    let timer = linger && !leaveNow ? setTimeout(() => (timer = leave()), linger) : leave();
    return () => clearTimeout(timer);
  }, [present, value === null ? null : JSON.stringify(value), leaveNow]);
  return shown;
}
