import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { At } from "../dom/anchor.ts";

/**
 * The selection's corner dots have no fill, so the page shows through them (the owner's call, 2026-12-10). Pilot's
 * own lines under a dot (the selection's outline meeting at its corner, a hovered parent of the same size, a grid's
 * lines and its frame, another selected element's outline, the padding and gap stripes) would show through too: each
 * of those layers is clipped around every dot, a hole where the dot's inside is (`holesClip`), so a dot reads the same
 * on any of them. A clip, not a mask: a mask stops at the element's border box, and the selection's ring, outlines
 * and labels are drawn outside it. The layers over the dots (the dialog, the toolbar, the comment box) aren't
 * clipped: they cover the dots.
 */

/** A dot's center: in the page (px from its top-left corner), or in the window for a pinned element's (fixed, sticky). */
export interface Hole {
  x: number;
  y: number;
  pinned: boolean;
}

/** The dots' centers, from App: where every dot drawn is. */
export const DotHoles = createContext<readonly Hole[]>([]);

export const useDotHoles = () => useContext(DotHoles);

/**
 * The hole's radius, in px: the dot is 8px with a 2px ring (Highlight.css), so its inside is 2px around the center;
 * the hole reaches the middle of the ring, which hides its edge (the ring is opaque).
 */
export const HOLE_RADIUS = 3;

/** How far past its box a layer paints a line, in px (the selection's 1px ring outside, a dashed frame's half). */
const PAINT_REACH = 2;

/** A hole for a dot at `x`, `y` in the window (viewport px, measured with `at`; PageAnchor). */
export function holeAt(x: number, y: number, at: Pick<At, "x" | "y"> | null | undefined): Hole {
  return at ? { x: x + at.x, y: y + at.y, pinned: false } : { x, y, pinned: true };
}

/**
 * The clip for a layer drawn at `box` (viewport px, measured with `at`) that punches out the dots over it, or
 * undefined when none is near (nothing clipped). A hole in the other frame (a pinned dot over a layer drawn in the
 * page, or the other way round) is left out: the page scrolls one and not the other, and a hole left behind would be a
 * gap in the line. `path()` is in the layer's own px, from its border box's corner; its first, huge rectangle keeps
 * everything else (the even-odd rule makes the circles holes).
 */
export function holesClip(
  holes: readonly Hole[],
  box: { left: number; top: number; width: number; height: number },
  at: Pick<At, "x" | "y"> | null | undefined,
): string | undefined {
  if (!holes.length) return undefined;
  const pinned = !at;
  const originX = box.left + (at?.x ?? 0);
  const originY = box.top + (at?.y ?? 0);
  const reach = PAINT_REACH + HOLE_RADIUS;
  const r = HOLE_RADIUS;
  const circles = holes
    .filter((h) => h.pinned === pinned)
    .map((h) => ({ x: h.x - originX, y: h.y - originY }))
    .filter(({ x, y }) => x >= -reach && y >= -reach && x <= box.width + reach && y <= box.height + reach)
    // Two dots on one spot (an element and its parent of the same size, both selected): one hole, since under the
    // even-odd rule a second circle on the first would fill it again.
    .filter((h, i, all) => !all.slice(0, i).some((o) => Math.abs(o.x - h.x) < 1 && Math.abs(o.y - h.y) < 1))
    .map(({ x, y }) => `M${round(x - r)} ${round(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`);
  if (!circles.length) return undefined;
  return `path(evenodd, "M-99999 -99999H99999V99999H-99999Z${circles.join("")}")`;
}

const round = (n: number) => Math.round(n * 100) / 100;
