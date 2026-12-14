import { screenRect } from "../dom/zoom.ts";

/**
 * Where the designer dragged the toolbar: its center across and its top, in
 * viewport px. Null: where it starts, centered 24px above the bottom edge
 * (Toolbar.css). Kept in the tab's sessionStorage, so it stays put through
 * reloads (an agent's edits trigger plenty).
 */
export interface ToolbarSpot {
  x: number;
  y: number;
}

/** The toolbar's height, and how close it may get to the window's edges, in px. */
export const TOOLBAR_HEIGHT = 48;
const EDGE = 8;
const STORAGE_KEY = "pilot:toolbar";

/** A spot that keeps a toolbar `width` wide on screen, 8px from every edge. */
export function clampSpot(spot: ToolbarSpot, width: number, viewport: { width: number; height: number }): ToolbarSpot {
  const half = width / 2;
  return {
    x: Math.round(Math.max(EDGE + half, Math.min(spot.x, viewport.width - EDGE - half))),
    y: Math.round(Math.max(EDGE, Math.min(spot.y, viewport.height - EDGE - TOOLBAR_HEIGHT))),
  };
}

export function loadSpot(): ToolbarSpot | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as ToolbarSpot | null;
    return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : null;
  } catch {
    return null;
  }
}

export function saveSpot(spot: ToolbarSpot | null): void {
  try {
    if (spot) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(spot));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Not saved: it still moves, for this page load.
  }
}

/**
 * The toolbar's box (viewport px), for the panels to stay clear of
 * (`panelRoom()`, below): found from any element in Pilot's
 * shadow root, null when it isn't shown.
 */
export function toolbarBox(from: Element | null | undefined): { left: number; top: number; right: number; bottom: number } | null {
  const root = from?.getRootNode();
  const toolbar = root && "querySelector" in root ? (root as ParentNode).querySelector(".toolbar") : null;
  const r = toolbar ? screenRect(toolbar) : null;
  return r && r.width && r.height ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
}

/** A box in viewport px: the toolbar's, which panels stay clear of (`toolbarBox()`). */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The room a panel `width` wide at `left` has, top to bottom (viewport px):
 * the window's, less the toolbar's side when they're in line (across, the
 * toolbar's box in the panel's). With the toolbar in the window's lower half
 * (where it starts), what's above it; in the upper half, what's below it. So
 * a panel never sits under the toolbar: it moves up (or down) clear of it,
 * and shorter when it doesn't fit (it scrolls). Before, it could open under
 * the toolbar, and the toolbar covered it.
 */
export function panelRoom(left: number, width: number, viewport: { width: number; height: number }, toolbar?: Box | null): { top: number; bottom: number } {
  const all = { top: 0, bottom: viewport.height };
  if (!toolbar || width <= 0 || left + width <= toolbar.left || left >= toolbar.right) return all;
  return (toolbar.top + toolbar.bottom) / 2 > viewport.height / 2 ? { top: 0, bottom: toolbar.top } : { top: toolbar.bottom, bottom: viewport.height };
}
