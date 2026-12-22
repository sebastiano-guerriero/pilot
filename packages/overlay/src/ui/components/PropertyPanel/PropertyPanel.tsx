import { type ComponentChildren, createContext } from "preact";
import { FOCUSABLE, deepActive, focusablesIn } from "../../focusable.ts";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from "preact/hooks";
import { px } from "../../px.ts";
import { Icon } from "../Icon/Icon.tsx";
import { ScrollThumb } from "../ScrollThumb/ScrollThumb.tsx";
import { panelRoom, toolbarBox } from "../../toolbarSpot.ts";
import { isZoomed, pointerOnScreen, screenRect, toScreen, windowBox, zoomOf } from "../../../dom/zoom.ts";

interface PropertyPanelProps {
  /** The panel's title ("Mask Image"), also its accessible name. */
  title: string;
  /** What it opens beside: the property dialog's box, read on every render (it moves with the page). */
  beside(): DOMRect | null;
  /** The property's row in the dialog, read on every render: the panel's title is level with it. Without one, the dialog's top. */
  anchor?(): DOMRect | null;
  /**
   * Closed: × or Esc, focus then going back to what opened it (the caller's). Or `replaced`: another
   * panel opened, which has the focus (focus stays there).
   */
  onClose(replaced?: boolean): void;
  /** The rows (PropertyRow), first focused when it opens. */
  children: ComponentChildren;
  /**
   * What the panel is showing (a list's item: LayerList's open one). Changed while it's open (the + pressed with
   * another item's panel open, or another chip picked), its first field has the focus again, as when it opened.
   */
  item?: unknown;
  /** A line of help under the rows, in the property dialog's footer (a dotted line above, dimmed text). */
  footer?: ComponentChildren;
  /** The title with × (default). Without (the color picker): the title is only its accessible name; the drag strip stays. */
  header?: boolean;
  /** Above the rows, edge to edge (no rows' padding): the color picker's area. */
  top?: ComponentChildren;
}

/**
 * How far the panel comes over the dialog's edge (the owner's call): over
 * its scrollbar and 2px more. The scrollbar is 3px in and 4px wide
 * (ScrollThumb.css). And the closest the panel gets to the window's edges.
 */
const OVERLAP = 3 + 4 + 2;
const EDGE = 8;
/** As wide as the Design panel's body (PanelFrame.css; PropertyPanel.css). */
const WIDTH = 276;

/** An open panel, and the one it was opened from (a shadow's color picker: the shadow's panel). */
interface OpenPanel {
  close(): void;
  /** Closed by Esc: as the × does (the editor's own onClose), then on to `exit`. */
  escape(): void;
  parent: OpenPanel | null;
  /** Where Esc sends the focus once it's closed (PanelExit): set in the property dialog. */
  exit: (() => void) | null;
}
/** The panels open now. One opening closes the others, except those it was opened from (the owner's call). */
const openPanels = new Set<OpenPanel>();
/** The panel the rows are in, for a panel opened from them. */
const ParentPanel = createContext<OpenPanel | null>(null);

/**
 * Where Esc sends the focus from a panel it closed: the property dialog gives its search, so the next property
 * is typed at once (the owner's call, 2026-12-08: Esc left it open, or on its chip). Only for a panel of its own:
 * one opened from another (a shadow's color picker) goes back to where it was opened, in the one still open.
 */
export const PanelExit = createContext<(() => void) | null>(null);

/**
 * The editor (its id) a panel belongs to, given by the property dialog around each row and written on the panel
 * (`data-editor`): the panel is drawn outside the row, so what happens in it can't be told from the DOM otherwise.
 */
export const PanelEditor = createContext<string | null>(null);

/** After the editors' own refocus on close (a frame, then their effects): the focus moves on last. */
function afterClose(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(fn));
}

/**
 * Esc in the property dialog with a panel of it open: the panels close first, the dialog's own steps after.
 * Whether any closed; the focus then goes to the panel's exit (the search).
 */
export function escapePanels(): boolean {
  const own = [...openPanels].filter((p) => p.exit);
  if (!own.length) return false;
  const exit = own.find((p) => !p.parent)?.exit ?? own[0]?.exit;
  for (const p of own.reverse()) p.escape();
  if (exit) afterClose(exit);
  return true;
}


/**
 * A property too rich for one row (a mask; later filters, shadows) is edited
 * here, in a panel of its own beside the property dialog, as Figma and
 * Framer do: the dialog's look, a title with ×, its rows under a line. It
 * opens next to the property's row (its title level with the row's label),
 * over the dialog's scrollbar and 2px more, on the side with room; it follows the dialog (and
 * so the page's scroll), and can be dragged by the strip along its top edge.
 * Esc closes it (only it) and, in the property dialog, moves the focus to its search; Tab stays in it.
 */
export function PropertyPanel({ title, beside, anchor, onClose, children, footer, header = true, top: above, item }: PropertyPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  // One panel at a time (the owner's call): opening, it closes the others, but not the one it was
  // opened from, nor that one's (a color picker in a shadow's panel keeps the shadow's open).
  const parent = useContext(ParentPanel);
  const exit = useContext(PanelExit);
  const editor = useContext(PanelEditor);
  const self = useRef<OpenPanel>({ close: () => {}, escape: () => {}, parent, exit }).current;
  self.close = () => onClose(true);
  self.escape = () => onClose();
  self.exit = exit;
  // What had the focus when it opened (its swatch, its +): Esc gives it back there when the editor didn't.
  const opener = useRef<HTMLElement | null>(null);
  if (!opener.current) opener.current = deepActive() as HTMLElement | null;
  useLayoutEffect(() => {
    const from = new Set<OpenPanel>();
    for (let p = parent; p; p = p.parent) from.add(p);
    for (const other of [...openPanels]) if (!from.has(other)) other.close();
    openPanels.add(self);
    return () => void openPanels.delete(self);
  }, []);
  // The dialog's panel layer, where it's drawn (null outside a dialog: here); found before it's first painted.
  const spot = useRef<HTMLSpanElement>(null);
  const [layer, setLayer] = useState<Element | null | undefined>(undefined);
  useLayoutEffect(() => {
    if (layer !== undefined) return;
    setLayer(spot.current?.closest(".page-anchor")?.querySelector(":scope > .panel-layer") ?? null);
  });
  const [height, setHeight] = useState(0);
  // From the panel's top to its title's middle: what's level with the row's middle.
  const [titleMiddle, setTitleMiddle] = useState(0);
  // Dragged by hand: where it was put, on screen, and how tall it could be then. From then on it's on its own: the
  // dialog moving (dragged, scrolled) no longer moves it, until it's closed (the owner's call, 2026-12-14: it followed
  // the dialog from wherever it was dropped, far away). It stays where it was put in the window, as a panel of its own.
  // Once the window's size changes, it's held clear of the toolbar again (stuck above it when in line with it, else at
  // the window's bottom), as where it opens: dropped over the toolbar was by hand, a window resize isn't (the owner's
  // call, 2026-12-14). Back at the size it was dropped at, it's where it was dropped.
  const [placed, setPlaced] = useState<{ x: number; y: number; maxHeight: number; window: { width: number; height: number } } | null>(null);
  const drag = useRef<{ x: number; y: number; from: { x: number; y: number }; maxHeight: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // How far it was moved from its row where it opened (clear of the toolbar, on screen), kept (`lift`, below).
  const lift = useRef<{ by: number; window: string } | null>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  useLayoutEffect(() => {
    const panel = ref.current;
    const h = panel?.offsetHeight ?? 0;
    if (h !== height) setHeight(h);
    const titleEl = panel?.querySelector(".panel-title");
    const title = titleEl ? screenRect(titleEl) : null;
    const middle = panel && title ? title.top + title.height / 2 - screenRect(panel).top : 0;
    if (Math.abs(middle - titleMiddle) > 0.5) setTitleMiddle(middle);
  });
  // The dialog moves with the page's scroll and the window, and its row with the dialog's list: so does the panel.
  // The list scrolls in Pilot's shadow root, whose scroll events don't reach the window.
  // (Once it's drawn: the first render only finds where, see `spot`.)
  useEffect(() => {
    if (layer === undefined) return;
    const root = ref.current?.getRootNode();
    const shadow = root instanceof ShadowRoot ? root : null;
    window.addEventListener("scroll", redraw, true);
    shadow?.addEventListener("scroll", redraw, true);
    window.addEventListener("resize", redraw);
    return () => {
      window.removeEventListener("scroll", redraw, true);
      shadow?.removeEventListener("scroll", redraw, true);
      window.removeEventListener("resize", redraw);
    };
  }, [layer]);
  // Open: the first field has the focus, unless one in it took it already (Transform's panel, opened on the row a
  // search named: translate's Y for `translate-y`). Again for another item: the panel stays, its rows change, and the
  // focus was left on the + or the chip that switched it (2026-12-07).
  useEffect(() => {
    if (layer === undefined) return;
    const active = (ref.current?.getRootNode() as ShadowRoot | Document | undefined)?.activeElement;
    if (active && ref.current?.contains(active)) return;
    // Without scrolling: the panel keeps itself on screen, and on its first frame (its height not measured yet) it
    // may still reach past the window's bottom, which the browser scrolled the page to show (2026-11-28).
    ref.current?.querySelector<HTMLElement>(`.panel-rows ${FOCUSABLE}`)?.focus({ preventScroll: true });
  }, [layer, item]);

  // On the screen, in its px (the same as the window's at 100%: dom/zoom.ts).
  const zoom = zoomOf();
  const besideBox = beside();
  const box = besideBox && toScreen(besideBox, zoom);
  const { width: vw, height: vh } = windowBox(zoom);
  const anchorBox = anchor?.() ?? null;
  const row = anchorBox && toScreen(anchorBox, zoom);
  let left = box ? (box.right - OVERLAP + WIDTH <= vw - EDGE ? box.right - OVERLAP : box.left + OVERLAP - WIDTH) : vw - EDGE - WIDTH;
  // By the row: its title level with the row's label; without a header, its top level with the row's.
  let top = row ? (header ? row.top + row.height / 2 - titleMiddle : row.top) : box ? box.top : EDGE;
  // Clear of the toolbar, as the dialog is (panelRoom, the owner's call, 2026-12-14): in line with it, above it (or
  // below, with the toolbar at the top), and no taller than that room; it used to slide under it, its footer covered.
  const toolbar = toolbarBox(ref.current);
  const roomAt = (x: number, clear = true) => panelRoom(x, WIDTH, { width: vw, height: vh }, clear ? toolbar : undefined);
  const onScreenX = (x: number) => Math.min(Math.max(EDGE, x), vw - EDGE - WIDTH);
  const onScreenY = (y: number, room: { top: number; bottom: number }) =>
    Math.min(Math.max(room.top + EDGE, y), Math.max(room.top + EDGE, room.bottom - EDGE - height));
  const baseX = onScreenX(left);
  // Where it opens only: how far it was moved from its row then, to clear the toolbar or the window's bottom, is kept,
  // so it follows the dialog (dragged, scrolled) as one piece, instead of staying put until the dialog is far enough
  // from the toolbar or the edge (the owner's call, 2026-12-14). Taken once it's measured (its first frame has no
  // height yet), and again when the window's size changes: the toolbar and the window's bottom have moved, so it's
  // held clear of them again (the owner's call, 2026-12-14: undragged, it stayed under the toolbar after a resize).
  // After that, only leaving the window holds it at the edge.
  const liveLift = onScreenY(top, roomAt(baseX)) - top;
  const windowNow = `${vw}x${vh}`;
  if (height > 0 && (lift.current === null || lift.current.window !== windowNow)) lift.current = { by: liveLift, window: windowNow };
  top += lift.current?.by ?? liveLift;
  const [left0, top0] = [left, top];
  // On screen, then the drag, then on screen again: a row scrolled out of the window holds the panel at
  // the edge, and a drag from there must move it at once (added before, it went into the part held off).
  const base = { x: baseX, y: onScreenY(top, roomAt(baseX, false)) };
  const wanted = placed ?? base;
  left = onScreenX(wanted.x);
  const resized = !!placed && (placed.window.width !== vw || placed.window.height !== vh);
  const placedRoom = roomAt(left, resized);
  // As tall as where it opened allows (its rows scroll); dragged, as tall as it could be then: moving never resizes
  // it, a window too short for it does.
  const room = roomAt(baseX);
  const maxHeight = placed
    ? Math.min(placed.maxHeight, Math.max(0, placedRoom.bottom - placedRoom.top - 2 * EDGE))
    : Math.max(0, room.bottom - room.top - 2 * EDGE);
  top = placed ? Math.min(Math.max(placedRoom.top + EDGE, wanted.y), Math.max(placedRoom.top + EDGE, placedRoom.bottom - EDGE - Math.min(height, maxHeight))) : onScreenY(wanted.y, roomAt(left, false));
  // Drawn in the page, in the dialog's PageAnchor (a portal to its panel layer): the browser scrolls it with
  // the page, no lag. Its spot is worked out in the window, then taken from the anchor's. Fixed instead while
  // it's held on screen (the row or the dialog scrolled out of the window), as the dialog is: in the page it
  // would go with the scroll, then jump back.
  const held = !!placed || left !== wanted.x || top !== wanted.y || base.x !== left0 || base.y !== top0;
  const page = layer?.parentElement?.hasAttribute("data-page") ? layer.parentElement : null;
  // Pinch-zoomed, the anchor draws in the window (PageAnchor.css): from the window's corner.
  const origin = page && !held && !isZoomed(zoom) ? page.getBoundingClientRect() : { left: 0, top: 0 };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      // A panel of its own: on to the dialog's search (PanelExit); one opened from a panel stays with that one, on
      // what opened it if the editor left the focus nowhere (a shadow's color picker: the next Esc closed the dialog).
      if (!parent && exit) afterClose(exit);
      else
        afterClose(() => {
          const now = deepActive();
          if ((!now || now === document.body) && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
        });
      return;
    }
    if (e.key !== "Tab") return;
    // Tab stays in the panel, going round: from the last field to the first, and back. A field that moved
    // the focus itself (to its next part) is kept; one that sent it out of the panel (a field's "next
    // editor", meant for the dialog's rows) or that left Tab alone, the panel moves it to its next control.
    const panel = ref.current;
    if (!panel) return;
    e.stopPropagation();
    const all = focusablesIn(panel);
    const at = all.indexOf(e.composedPath()[0] as HTMLElement);
    const step = e.shiftKey ? -1 : 1;
    const wraps = at >= 0 && (at + step < 0 || at + step >= all.length);
    const root = panel.getRootNode() as ShadowRoot | Document;
    if (!wraps && e.defaultPrevented && panel.contains(root.activeElement)) return;
    e.preventDefault();
    if (!all.length) return;
    const next = at < 0 ? (e.shiftKey ? all.length - 1 : 0) : (at + step + all.length) % all.length;
    all[next]?.focus({ preventScroll: true });
  };

  // Focus gone nowhere (Enter in a field blurs it): the panel keeps it, so
  // Esc still reaches it rather than the page (which would drop the selection).
  const onFocusOut = (e: FocusEvent) => {
    if (e.relatedTarget) return;
    requestAnimationFrame(() => {
      const panel = ref.current;
      if (panel?.isConnected && !(panel.getRootNode() as ShadowRoot | Document).activeElement) panel.focus({ preventScroll: true });
    });
  };

  const onDragStart = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const at = pointerOnScreen(e);
    drag.current = { x: at.x, y: at.y, from: { x: left, y: top }, maxHeight };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onDragMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // No further than the window's edges (over the toolbar too: by hand): what's dragged past them would have to be
    // dragged back first.
    const { width: vw, height: vh } = windowBox();
    const at = pointerOnScreen(e);
    const x = Math.min(Math.max(EDGE, d.from.x + at.x - d.x), vw - EDGE - WIDTH);
    const y = Math.min(Math.max(EDGE, d.from.y + at.y - d.y), Math.max(EDGE, vh - EDGE - height));
    setPlaced({ x, y, maxHeight: d.maxHeight, window: { width: vw, height: vh } });
  };
  const onDragEnd = () => {
    drag.current = null;
    setDragging(false);
  };

  const panel = (
    <div
      ref={ref}
      class="property-panel"
      data-editor={editor ?? undefined}
      role="dialog"
      aria-label={title}
      style={{
        position: page && !held ? "absolute" : "fixed",
        left: px(left - origin.left),
        top: px(top - origin.top),
        // No taller than the room beside the toolbar (its rows scroll).
        maxHeight: px(maxHeight),
      }}
      data-dragging={dragging || undefined}
      data-headerless={header ? undefined : ""}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onFocusOut={onFocusOut}
    >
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
      {header && (
        <div class="panel-header">
          <span class="panel-title">{title}</span>
          <button type="button" class="panel-close" aria-label={`Close ${title}`} onClick={() => onClose()}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {above}
      {/* Its rows scroll between the header and the footer as the dialog's do (PropertyDialog's .properties-frame):
          fades at their edges and Pilot's thumb, no native scrollbar (the owner's ask, 2026-12-14). */}
      <div class="panel-rows-frame">
        <div class="panel-rows" ref={rowsRef}>
          <ParentPanel.Provider value={self}>{children}</ParentPanel.Provider>
        </div>
        <div class="fade" data-edge="top" aria-hidden="true" />
        <div class="fade" data-edge="bottom" aria-hidden="true" />
        <ScrollThumb target={rowsRef} />
      </div>
      {footer && (
        <footer class="footer" aria-live="polite">
          {footer}
        </footer>
      )}
    </div>
  );
  // Where it's found first (`spot`): then drawn in the dialog's panel layer, or right here outside a dialog.
  if (layer === undefined) return <span ref={spot} hidden />;
  return layer ? createPortal(panel, layer) : panel;
}
