import { useRef, useState } from "preact/hooks";
import { commitTyped } from "../PropertyInputText/commitTyped.ts";

/** A corner, in percent of the element's box: x from its left edge, y from its top. */
export type CanvasPoint = [number, number];

interface PolygonCanvasProps {
  /** The corners, in order. */
  points: readonly CanvasPoint[];
  /** The element's width over its height, its box drawn in the square at that shape; null when unknown (a square). */
  aspect: number | null;
  /**
   * The corners changed: one added, moved or removed. A drag (adding one, then moving it, is one) passes the same
   * `gesture` throughout: one undo step.
   */
  onPoints(next: CanvasPoint[], gesture: object): void;
  /** Where a point added at `p` goes in the list (on the edge nearest it): the list with it, and its index. */
  add(points: readonly CanvasPoint[], p: CanvasPoint, scale: CanvasPoint): { points: CanvasPoint[]; index: number };
  /** The fewest corners it lets remain: three once the polygon's written (fewer clip the whole element away). */
  min: number;
  /** Accessible name: "clip-path polygon". */
  label: string;
  /** A line in the dialog's footer while it's hovered or focused (null: back to the dialog's). */
  onHint?(hint: string | null): void;
}

/** A square as wide as a row's value area, as the easing curve (EasingGraph): its max (the owner's, 2026-12-19). */
const SIZE = 140;
/** Room around the element's box: for the dots, and for corners a little out of it. */
const PAD = 12;
/** How close, in the square's px, a dragged corner snaps to a line: the box's edges and middle, another corner's x or y. */
const SNAP = 4;
/** A dot's radius, and how near the pointer has to be to take it. */
const DOT = 4;
const HIT = 7;

const HINT = "Click to add a point, Delete to remove one";

/**
 * A clip-path polygon drawn on a square (the owner's design, 2026-12-19: the easing curve's): the element's box in
 * it at its own shape, fitted, its corners as dots, and the shape filled once there are three. Click to add a corner
 * (on the edge nearest it; held, it drags straight away), drag one to move it (to whole percents, snapping to the
 * box's edges and middle and to the other corners' lines), Delete removes the one picked (no double-click: the owner's call, 2026-12-19); arrows move it
 * picked a percent (Shift: 10).
 */
export function PolygonCanvas({ points, aspect, onPoints, add, min, label, onHint }: PolygonCanvasProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [picked, setPicked] = useState<number | null>(null);
  /** A corner is being dragged: the cursor grabs it, wherever the pointer goes. */
  const [dragging, setDragging] = useState(false);
  const current = picked !== null && picked < points.length ? picked : null;

  // The element's box in the square, at its shape.
  const inner = SIZE - 2 * PAD;
  const ratio = aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const [bw, bh] = ratio >= 1 ? [inner, inner / ratio] : [inner * ratio, inner];
  const [bx, by] = [(SIZE - bw) / 2, (SIZE - bh) / 2];
  const sx = (x: number) => bx + (x / 100) * bw;
  const sy = (y: number) => by + (y / 100) * bh;

  /** The pointer's spot in the square's px, held inside it (a dot past its edge couldn't be taken back). */
  const spotOf = (e: PointerEvent): CanvasPoint => {
    const box = (svg.current as SVGSVGElement).getBoundingClientRect();
    const clamp = (n: number) => Math.min(SIZE - DOT, Math.max(DOT, n));
    return [clamp(((e.clientX - box.left) / box.width) * SIZE), clamp(((e.clientY - box.top) / box.height) * SIZE)];
  };
  /** A spot as a corner: in whole percents, or on a line it's near (the box's edges and middle, another corner's). */
  const pointAt = ([px, py]: CanvasPoint, others: readonly CanvasPoint[]): CanvasPoint => {
    const snap = (at: number, lines: number[], to: (v: number) => number, from: (n: number) => number) => {
      const near = lines.map((v) => [v, Math.abs(to(v) - at)] as const).filter(([, d]) => d <= SNAP).sort((a, b) => a[1] - b[1])[0];
      return near ? near[0] : Math.round(from(at));
    };
    return [
      snap(px, [0, 50, 100, ...others.map((p) => p[0])], sx, (n) => ((n - bx) / bw) * 100),
      snap(py, [0, 50, 100, ...others.map((p) => p[1])], sy, (n) => ((n - by) / bh) * 100),
    ];
  };
  /** The corner a spot is on (within HIT), the nearest; null on none. */
  const nearest = ([px, py]: CanvasPoint): number | null => {
    let best: number | null = null;
    let bestDistance = HIT;
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i] as CanvasPoint;
      const d = Math.hypot(sx(x) - px, sy(y) - py);
      if (d <= bestDistance) {
        best = i;
        bestDistance = d;
      }
    }
    return best;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !svg.current) return;
    e.preventDefault();
    commitTyped(svg.current); // a field's typed value applies first
    svg.current.focus({ preventScroll: true });
    const gesture = {};
    const spot = spotOf(e);
    let index = nearest(spot);
    let start = [...points];
    // On no corner: one's added there, and dragged from there while held.
    if (index === null) {
      const added = add(points, pointAt(spot, points), [bw, bh]);
      start = added.points;
      index = added.index;
      onPoints(start, gesture);
    }
    const at = index;
    setPicked(at);
    setDragging(true);
    const el = svg.current;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    const others = start.filter((_, i) => i !== at);
    let last = start[at] as CanvasPoint;
    const move = (ev: PointerEvent) => {
      const next = pointAt(spotOf(ev), others);
      if (next[0] === last[0] && next[1] === last[1]) return;
      last = next;
      onPoints(
        start.map((p, i) => (i === at ? next : p)),
        gesture,
      );
    };
    const up = () => {
      setDragging(false);
      el.removeEventListener("pointermove", move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const remove = (index: number) => {
    if (points.length <= min) return;
    setPicked(null);
    onPoints(
      points.filter((_, i) => i !== index),
      {},
    );
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (current === null) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      return remove(current);
    }
    const by = e.shiftKey ? 10 : 1;
    const step = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, CanvasPoint>)[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const [x, y] = points[current] as CanvasPoint;
    onPoints(
      points.map((p, i) => (i === current ? [Math.round(x + step[0]), Math.round(y + step[1])] : p)),
      {},
    );
  };

  const path = points.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(2)},${sy(y).toFixed(2)}`).join(" ");
  return (
    <div class="polygon-canvas">
      <svg
        ref={svg}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        tabIndex={-1}
        data-dragging={dragging || undefined}
        onPointerDown={onPointerDown as unknown as (e: PointerEvent) => void}
        onKeyDown={onKeyDown}
        onPointerEnter={() => onHint?.(HINT)}
        onPointerLeave={() => onHint?.(null)}
        onFocus={() => onHint?.(HINT)}
        onBlur={() => onHint?.(null)}
      >
        <rect class="box" x={bx} y={by} width={bw} height={bh} />
        {points.length >= 3 && <path class="shape" d={`${path} Z`} />}
        {points.length === 2 && <path class="edge" d={path} />}
        {points.map(([x, y], i) => (
          <circle key={i} class="dot" data-picked={i === current || undefined} cx={sx(x)} cy={sy(y)} r={DOT} />
        ))}
      </svg>
    </div>
  );
}
