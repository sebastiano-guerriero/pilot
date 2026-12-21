import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "preact/hooks";
import { type ComponentNode, componentTree } from "../../../dom/component.ts";
import { type ComponentRow, componentRows, nodeOf, pathTo, selectable } from "../../../dom/componentTree.ts";
import { type DomRow, ancestorsWithin, isSelectableRow, domRows } from "../../../dom/domTree.ts";
import { scrollWithin } from "../../../dom/reveal.ts";
import { px } from "../../px.ts";
import { Icon } from "../Icon/Icon.tsx";
import { ScrollThumb } from "../ScrollThumb/ScrollThumb.tsx";
import { pointerOnScreen, screenRect, windowBox } from "../../../dom/zoom.ts";

type Pseudo = "::before" | "::after";

interface DomTreeProps {
  /** The selected element: its row is marked, and the tree opens down to it. */
  selected: Element | null;
  /** The other selected elements, when several are: their rows are marked too. */
  also?: readonly Element[];
  /** The pseudo-element pill that's on (`before`, `after`): the selected element's row for it is marked instead of the element's. */
  pseudo?: Pseudo | null;
  /** Calls `listener` after every edit, undo and redo (the history's subscribe): the rows' swatches follow them. */
  watchEdits?(listener: () => void): () => void;
  /** A row is hovered (null: none): its element is highlighted on the page. */
  onHover(element: Element | null, pseudo?: Pseudo): void;
  /**
   * A row was picked (clicked, or reached with the arrow keys): select its
   * element. Cmd/Ctrl+click: `add` it to the selection (or take it out);
   * Shift+click: the `range` of rows from the last picked one to it, as the
   * selection, the last picked first. Picked alone, `pseudo` says which row:
   * its ::before or ::after (that pill on), or the element itself (null: no
   * pseudo-element pill).
   */
  onSelect(element: Element, how?: { add?: boolean; range?: readonly Element[]; pseudo?: Pseudo | null }): void;
  onClose(): void;
  /**
   * A character was typed in the panel (a letter, a digit, `/`: none of its keys): the selection's panel takes
   * focus before it lands, so it goes there (the property search, the comment field).
   */
  onType?(): void;
  /**
   * Out of sight for a moment (the redlines, Alt held: App), still there:
   * its rows, scroll and focus stay as they are.
   */
  veiled?: boolean;
}

/** A key that types a character (not a space, nor with Cmd, Ctrl or Alt): none of the tree's keys. */
export function typesText(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "isComposing">): boolean {
  return e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing;
}

/** The panel's width and its distance from the window's edges, in px (DomTree.css). */
const WIDTH = 276;
const EDGE = 8;
/** The shortest the panel can be resized to: the header and a few rows. */
export const MIN_HEIGHT = 120;

type Spot = { left: number; top: number };

/**
 * Kept while the page is open, so reopening the panel puts it back where it
 * was dragged (null: not dragged, centered again). The height it was resized
 * to isn't: it lasts until the panel closes (the owner's call, 2026-12-21).
 */
const remembered: { spot: Spot | null; view: View } = { spot: null, view: "dom" };

/** What the panel lists: the page's elements, or its components (when Pilot reads them, dom/component.ts). */
type View = "dom" | "components";

/**
 * Where the panel is drawn: its spot (or, with none, 8px from the left edge,
 * its top level with the selected element's, `alignTop`, like the property
 * dialog; centered top to bottom with nothing selected), kept on screen, 8px
 * from the window's edges.
 */
export function panelPosition(
  spot: Spot | null,
  height: number,
  viewport: { width: number; height: number },
  alignTop?: number,
): Spot {
  const want = spot ?? { left: EDGE, top: Math.round(alignTop ?? (viewport.height - height) / 2) };
  return {
    left: Math.max(EDGE, Math.min(want.left, viewport.width - WIDTH - EDGE)),
    top: Math.max(EDGE, Math.min(want.top, viewport.height - height - EDGE)),
  };
}

/** A stable key per element, for the rows. */
const keys = new WeakMap<Element, number>();
let nextKey = 1;
const keyOf = (el: Element, pseudo = "") => {
  let k = keys.get(el);
  if (!k) keys.set(el, (k = nextKey++));
  return `${k}${pseudo}`;
};

/**
 * The DOM tree: the page's elements as a tree (dom/domTree.ts), to select
 * any of them, wherever they are: overlapped, zero-size, under an ::after.
 * Docked to the left, full height. Placeholder look, pending the design.
 * - Opens down to the selection (its ancestors expanded, its children one
 *   level open), and follows it: selecting on the page moves the tree too.
 * - Hovering a row highlights its element on the page; clicking it selects it.
 * - Keys, with focus in the panel: ↑/↓ select the previous/next row (without
 *   opening it), → opens a row (or goes to its first child), ← closes it (or
 *   goes to its parent), Esc closes the panel. Focus stays in the panel while
 *   moving. Only selecting elsewhere opens the tree down to the selection.
 * - ::before / ::after show as rows of their own (what may be covering
 *   things). Picking one selects its element with that pseudo-element's
 *   pill on (`before`), so changes go to it; picking the element's own row
 *   takes the pill off. The row the pill is on is the one marked.
 * The tree updates as the page changes (a MutationObserver on the body).
 */
export function DomTree({ selected, also = [], pseudo = null, watchEdits, onHover, onSelect, onClose, onType, veiled = false }: DomTreeProps) {
  const root = document.body;
  // Open down to the selection from the first render, so the panel opens
  // centered on its real height (and the effect below keeps it following).
  // The rows start at `<html>` (its `<head>` left out), with `<body>` under it, both open.
  const top = document.documentElement;
  const [expanded, setExpanded] = useState<Set<Element>>(() =>
    selected ? new Set([top, root, ...ancestorsWithin(selected, root), selected]) : new Set([top, root]),
  );
  const [tick, refresh] = useReducer((n: number) => n + 1, 0);
  // An edit: the rows again (their swatches), not the components (a drag edits every frame).
  const [, repaint] = useReducer((n: number) => n + 1, 0);
  const listRef = useRef<HTMLDivElement>(null);
  // The page's components, read again when the page changes (not on every render: a hover re-renders
  // the panel, and reading walks the framework's whole tree). Null: none Pilot reads, so no switch.
  const tree = useMemo(() => componentTree(root), [tick]);
  const [chosen, setChosen] = useState<View>(remembered.view);
  const view: View = tree ? chosen : "dom";
  const choose = (next: View) => setChosen((remembered.view = next));

  // Size and place. The panel is as tall as its rows, up to the window's
  // (8px from each edge), or as tall as it was resized to; its rows scroll
  // beyond that. It opens 8px from the left edge, its top level with the
  // selected element's (centered top to bottom with nothing selected).
  // Its top then stays put as rows open and close (the rows under the
  // pointer don't jump), and only moves up when growing would take it off
  // screen; that sticks, so shrinking keeps the top where it is, like the
  // property dialog.
  const panelRef = useRef<HTMLDivElement>(null);
  // The screen's, in its px (the window's at 100%: dom/zoom.ts).
  const [viewport, setViewport] = useState(() => windowBox());
  const [height, setHeight] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(remembered.spot);
  // The height it was resized to (null: not resized, as tall as its rows).
  const [sized, setSized] = useState<number | null>(null);
  useEffect(() => {
    const onResize = () => setViewport(windowBox());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const position = panelPosition(spot, height, viewport);
  useLayoutEffect(() => {
    const h = panelRef.current?.offsetHeight ?? 0;
    if (h !== height) setHeight(h);
    if (!h) return;
    // Fix the spot once measured: level with the selection (or centered on
    // the height it opens with), or moved to stay on screen. Only when it
    // opens: picking rows then doesn't move it under the pointer.
    const shown = panelPosition(spot, h, viewport, spot ? undefined : selected ? screenRect(selected).top : undefined);
    if (!spot || spot.left !== shown.left || spot.top !== shown.top) setSpot(shown);
  });
  const limit = viewport.height - 2 * EDGE;

  // Dragging the strip along the top edge moves the panel, as the property
  // dialog's does, kept on screen. Dragging the bottom edge resizes it.
  const drag = useRef<{ x: number; y: number; from: Spot } | null>(null);
  const resize = useRef<{ y: number; from: number; to: number; before: number | null } | null>(null);
  const [dragging, setDragging] = useState<"move" | "resize" | null>(null);
  const capture = (e: PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onDragStart = (e: PointerEvent) => {
    if (e.button !== 0) return;
    capture(e);
    const at = pointerOnScreen(e);
    drag.current = { x: at.x, y: at.y, from: position };
    setDragging("move");
  };
  const onDragMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = pointerOnScreen(e);
    const moved = { left: d.from.left + at.x - d.x, top: d.from.top + at.y - d.y };
    // Kept on screen: store where it's actually drawn, so the next drag starts there.
    setSpot((remembered.spot = panelPosition(moved, height, viewport)));
  };
  const onResizeStart = (e: PointerEvent) => {
    if (e.button !== 0) return;
    capture(e);
    resize.current = { y: pointerOnScreen(e).y, from: height, to: height, before: sized };
    setDragging("resize");
  };
  const onResizeMove = (e: PointerEvent) => {
    const r = resize.current;
    if (!r) return;
    // Down to MIN_HEIGHT (or as short as it is), and down to the window's bottom edge (less 8px); taller than its
    // rows too, room left below them.
    const room = viewport.height - EDGE - position.top;
    r.to = Math.round(Math.max(Math.min(MIN_HEIGHT, r.from), Math.min(r.from + pointerOnScreen(e).y - r.y, room)));
    setSized(r.to);
  };
  const onDragEnd = () => {
    const r = resize.current;
    // As tall as it started (pressed, or dragged back): as it was.
    if (r) setSized(r.to === r.from ? r.before : r.to);
    drag.current = null;
    resize.current = null;
    setDragging(null);
  };

  // Open down to the selection, and one level into it, when it was selected
  // elsewhere (on the page, Show in DOM). A row picked here is already in
  // view and stays as it was: only → and the chevron open rows.
  const picked = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const fromHere = selected === picked.current;
    picked.current = null;
    if (!selected || fromHere) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      next.add(top);
      next.add(root);
      for (const el of ancestorsWithin(selected, root)) next.add(el);
      next.add(selected);
      return next;
    });
  }, [selected]);

  // The page changes (rows added, removed, moved): rebuild, once per frame.
  useEffect(() => {
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => refresh(0));
    });
    // Classes too: what an element paints (its row's swatch) changes with them, a hot reload's say; and an image's
    // picture with its src.
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "src", "srcset"] });
    // And Pilot's own edits, shown through its preview stylesheet, which no observer on the page sees.
    let paintFrame = 0;
    const unwatch = watchEdits?.(() => {
      cancelAnimationFrame(paintFrame);
      paintFrame = requestAnimationFrame(() => repaint(0));
    });
    return () => {
      observer.disconnect();
      unwatch?.();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(paintFrame);
    };
  }, []);

  const rows = view === "dom" ? domRows(top, expanded, true) : [];
  // The pill's ::before / ::after row when the element draws it, else the element's.
  const rowOf = (element: Element | null, which: Pseudo | null) => rows.findIndex((r) => r.element === element && (r.pseudo ?? null) === which);
  const selectedIndex = pseudo && rowOf(selected, pseudo) >= 0 ? rowOf(selected, pseudo) : rowOf(selected, null);

  // Keep the selected row in view, sideways too: its name, not the whole
  // row (rows are as wide as the longest, see the CSS). The list scrolls
  // itself, nothing else: scrollIntoView would scroll the page behind it too.
  useLayoutEffect(() => {
    if (view !== "dom") return;
    const list = listRef.current;
    scrollWithin(list, selectedIndex < 0 ? null : list?.querySelector(`[data-index="${selectedIndex}"] .tag`), "both");
  }, [selectedIndex, selected, view]);

  const toggle = (element: Element, open: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open) next.add(element);
      else next.delete(element);
      return next;
    });

  const pick = (element: Element, which: Pseudo | null = null) => {
    picked.current = element;
    onSelect(element, { pseudo: which });
  };
  const selectRow = (row: DomRow | undefined) => {
    if (row && isSelectableRow(row)) pick(row.element, row.pseudo ?? null);
  };
  /** The selectable rows' elements from the last picked row (or the selected one) to row `index`, that one first. */
  const rangeTo = (index: number): Element[] => {
    const anchor = picked.current ?? selected;
    const from = rows.findIndex((r) => !r.pseudo && r.element === anchor);
    const start = from < 0 ? index : from;
    const step = index >= start ? 1 : -1;
    const range: Element[] = [];
    for (let i = start; i !== index + step; i += step) {
      const row = rows[i];
      if (row && isSelectableRow(row) && !range.includes(row.element)) range.push(row.element);
    }
    return range;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const current = rows[selectedIndex];
    const step = (from: number, by: 1 | -1) => {
      for (let i = from + by; i >= 0 && i < rows.length; i += by) {
        if (isSelectableRow(rows[i] as DomRow)) return rows[i];
      }
      return undefined;
    };
    switch (e.key) {
      case "ArrowDown":
        selectRow(step(selectedIndex, 1));
        break;
      case "ArrowUp":
        selectRow(step(selectedIndex < 0 ? rows.length : selectedIndex, -1));
        break;
      // → and ← never scroll the list sideways (the default for a focused
      // scroller): with nothing to open or close, they do nothing.
      case "ArrowRight":
        if (!current?.expandable) break;
        if (!current.expanded) toggle(current.element, true);
        else selectRow(step(selectedIndex, 1));
        break;
      case "ArrowLeft":
        if (current?.expanded) toggle(current.element, false);
        // From a ::before / ::after row: its element's.
        else if (current?.pseudo) pick(current.element);
        else if (current?.element.parentElement && current.element !== top) pick(current.element.parentElement);
        break;
      case "Escape":
        onClose();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  // Leaving the panel ends its hover highlight.
  useEffect(() => () => onHover(null), []);

  return (
    <div
      ref={panelRef}
      class="dom-tree"
      role="dialog"
      aria-label="DOM tree"
      style={{ left: px(position.left), top: px(position.top), maxHeight: px(limit), ...(sized === null ? {} : { height: px(Math.min(sized, limit)) }) }}
      data-dragging={dragging || undefined}
      data-veiled={veiled || undefined}
      // Typing goes to the selection's panel (the owner's ask, 2026-12-18: pick a row, type `pad`): moved there
      // on the keydown, the character lands in it. The arrows stay the tree's until then.
      onKeyDown={(e) => {
        if (onType && typesText(e)) onType();
      }}
    >
      {/* The drag strip: 12px along the top edge, over the header (it adds
          no height), with the grip as the visual clue. */}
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
      <div class="header">
        {/* DOM / Components (the owner's design): the one shown in full contrast, the other dimmed, clickable.
            Only DOM when Pilot reads no components on the page. */}
        <div class="views">
          <button type="button" class="view" aria-pressed={view === "dom"} onClick={() => choose("dom")}>
            DOM
          </button>
          {tree && (
            <button type="button" class="view" aria-pressed={view === "components"} onClick={() => choose("components")}>
              Components
            </button>
          )}
        </div>
        <button type="button" class="close" aria-label="Close the DOM tree" title="Close (Alt+D)" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div class="frame">
        {view === "components" && tree ? (
          <ComponentRows
            nodes={tree}
            selected={selected}
            also={also}
            listRef={listRef}
            onHover={onHover}
            onSelect={onSelect}
            onClose={onClose}
          />
        ) : (
          <div
            class="rows"
            ref={listRef}
            role="tree"
            tabIndex={0}
            aria-label="Page elements"
            onKeyDown={onKeyDown}
            onPointerLeave={() => onHover(null)}
          >
            {rows.map((row, index) => (
              <div
                key={keyOf(row.element, row.pseudo)}
                class="row"
                role="treeitem"
                aria-level={row.depth + 1}
                aria-expanded={row.expandable ? row.expanded : undefined}
                aria-selected={index === selectedIndex || (!row.pseudo && also.includes(row.element))}
                data-index={index}
                data-pseudo={row.pseudo ? "" : undefined}
                style={{ paddingLeft: px(8 + row.depth * 12) }}
                onPointerEnter={() => onHover(row.element, row.pseudo)}
                onClick={(e) => {
                  if (!isSelectableRow(row)) return;
                  if (e.metaKey || e.ctrlKey) {
                    picked.current = row.element;
                    onSelect(row.element, { add: true });
                  } else if (e.shiftKey) onSelect(row.element, { range: rangeTo(index) });
                  else selectRow(row);
                }}
              >
                <span
                  class="toggle"
                  data-open={row.expanded || undefined}
                  aria-hidden="true"
                  onClick={(e) => {
                    if (!row.expandable) return;
                    e.stopPropagation();
                    toggle(row.element, !row.expanded);
                  }}
                >
                  {row.expandable && <Icon name="chevron-down" />}
                </span>
                {/* Its own background, before the tag, a column down the tree (the owner's ask, 2026-12-21): the panel's
                    color preview, smaller; none: the color field's crossed-out square. */}
                <span class="swatch" aria-hidden="true">
                  {row.fill ? (
                    <span class="fill color-preview" style={{ ...(row.fill.color ? { "--_color": row.fill.color } : {}), ...(row.fill.image ? { "--_image": row.fill.image } : {}) }} />
                  ) : (
                    <Icon name="swatch-empty" />
                  )}
                </span>
                <span class="label">
                  <span class="tag">{row.tag}</span>
                  {row.identifiers && <span class="identifiers">{row.identifiers}</span>}
                  {row.details && <span class="details">({row.details})</span>}
                  {row.text && <span class="text">{row.text}</span>}
                </span>
              </div>
            ))}
          </div>
        )}
        {/* Rows fade out at the list's top and bottom edges as they scroll, like
            the property dialog's list. Below the scroll thumbs. */}
        <div class="fade" data-edge="top" aria-hidden="true" />
        <div class="fade" data-edge="bottom" aria-hidden="true" />
        {/* Keyed by the view: its list is another element. */}
        <ScrollThumb key={`y-${view}`} target={listRef} />
        <ScrollThumb key={`x-${view}`} target={listRef} axis="x" />
      </div>
      {/* The resize strip: 6px along the bottom edge (it adds no height). */}
      <div
        class="resize-handle"
        aria-hidden="true"
        onPointerDown={onResizeStart}
        onPointerMove={onResizeMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
      />
    </div>
  );
}

/**
 * The Components view's rows: the page's component instances as a tree
 * (dom/componentTree.ts), as the DOM view lists elements.
 * - Opens down to the selection: the components around it opened, and the
 *   one it's the top of marked (a `<Card>`'s card); inside a component, not
 *   its top, the innermost one around it is shown, unmarked.
 * - Hovering a row highlights what the instance draws (its first element);
 *   clicking it selects its elements (several for a fragment: all of them,
 *   as a range, with Select on).
 * - Keys as in the DOM view: ↑/↓ the previous/next row, → opens (or goes to
 *   the first child), ← closes (or goes to the parent), Esc closes the panel.
 */
function ComponentRows({
  nodes,
  selected,
  also,
  listRef,
  onHover,
  onSelect,
  onClose,
}: Pick<DomTreeProps, "selected" | "onHover" | "onSelect" | "onClose"> & {
  nodes: ComponentNode[];
  also: readonly Element[];
  listRef: RefObject<HTMLDivElement | null>;
}) {
  const around = (element: Element | null) => (element ? pathTo(nodes, element).map((n) => n.id) : []);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(around(selected)));

  // Selected elsewhere (on the page, or in the DOM view before): open down to it. A row picked here stays as it was.
  const picked = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const fromHere = selected === picked.current;
    picked.current = null;
    if (!selected || fromHere) return;
    setExpanded((prev) => new Set([...prev, ...around(selected)]));
  }, [selected]);

  const rows = componentRows(nodes, expanded);
  const current = selected ? nodeOf(nodes, selected) : null;
  const selectedIndex = current ? rows.findIndex((r) => r.node.id === current.id) : -1;
  // Inside a component, not its top: the innermost one around it, to keep in view.
  const near = selected ? pathTo(nodes, selected).at(-1) : undefined;
  const shownIndex = selectedIndex >= 0 ? selectedIndex : near ? rows.findIndex((r) => r.node.id === near.id) : -1;
  const alsoIds = new Set(also.flatMap((e) => nodeOf(nodes, e)?.id ?? []));

  useLayoutEffect(() => {
    const list = listRef.current;
    scrollWithin(list, shownIndex < 0 ? null : list?.querySelector(`[data-index="${shownIndex}"] .tag`), "both");
  }, [shownIndex, selected]);

  const toggle = (id: number, open: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });

  const pick = (row: ComponentRow | undefined) => {
    const elements = row ? selectable(row.node) : [];
    const first = elements[0];
    if (!first) return;
    picked.current = first;
    onSelect(first, elements.length > 1 ? { range: elements } : undefined);
  };
  /** The rows' elements from the selected row to row `index`, for Shift+click. */
  const rangeTo = (index: number): Element[] => {
    const start = selectedIndex < 0 ? index : selectedIndex;
    const step = index >= start ? 1 : -1;
    const range: Element[] = [];
    for (let i = start; i !== index + step; i += step) for (const e of selectable((rows[i] as ComponentRow).node)) if (!range.includes(e)) range.push(e);
    return range;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const at = selectedIndex >= 0 ? selectedIndex : shownIndex;
    const row = rows[at];
    const step = (from: number, by: 1 | -1) => {
      for (let i = from + by; i >= 0 && i < rows.length; i += by) if (selectable((rows[i] as ComponentRow).node).length) return rows[i];
      return undefined;
    };
    switch (e.key) {
      case "ArrowDown":
        pick(step(at, 1));
        break;
      case "ArrowUp":
        pick(step(at < 0 ? rows.length : at, -1));
        break;
      case "ArrowRight":
        if (!row?.expandable) break;
        if (!row.expanded) toggle(row.node.id, true);
        else pick(step(at, 1));
        break;
      case "ArrowLeft":
        if (row?.expanded) toggle(row.node.id, false);
        else if (row?.path.length) pick(rows.find((r) => r.node.id === row.path.at(-1)));
        break;
      case "Escape":
        onClose();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      class="rows"
      ref={listRef}
      role="tree"
      tabIndex={0}
      aria-label="Page components"
      onKeyDown={onKeyDown}
      onPointerLeave={() => onHover(null)}
    >
      {rows.map((row, index) => (
        <div
          key={row.node.id}
          class="row"
          role="treeitem"
          aria-level={row.depth + 1}
          aria-expanded={row.expandable ? row.expanded : undefined}
          aria-selected={index === selectedIndex || alsoIds.has(row.node.id)}
          data-index={index}
          style={{ paddingLeft: px(8 + row.depth * 12) }}
          onPointerEnter={() => onHover(row.node.roots[0] ?? null)}
          onClick={(e) => {
            const elements = selectable(row.node);
            if (!elements[0]) return;
            if (e.metaKey || e.ctrlKey) {
              picked.current = elements[0];
              onSelect(elements[0], { add: true });
            } else if (e.shiftKey) onSelect(elements[0], { range: rangeTo(index) });
            else pick(row);
          }}
        >
          <span
            class="toggle"
            data-open={row.expanded || undefined}
            aria-hidden="true"
            onClick={(e) => {
              if (!row.expandable) return;
              e.stopPropagation();
              toggle(row.node.id, !row.expanded);
            }}
          >
            {row.expandable && <Icon name="chevron-down" />}
          </span>
          <span class="label">
            <span class="tag">{row.node.name}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
