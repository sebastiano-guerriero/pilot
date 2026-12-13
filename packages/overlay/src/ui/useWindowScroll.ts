import { useEffect, useReducer } from "preact/hooks";
import { onZoom, screenScroll, zoomOf } from "../dom/zoom.ts";

/**
 * The window's scroll, read at render, and a render at each scroll when
 * `listen`: for what's placed from it (the dialogs' spot, kept on screen)
 * when nothing else renders it as the page scrolls (its element's box
 * doesn't move in the window: in a fixed or sticky container).
 * Pinch-zoomed, where the screen is in the magnified page (screenScroll,
 * dom/zoom.ts: spots are then `magnified`), and a render at each pinch or pan.
 */
export function useWindowScroll(listen: boolean): { x: number; y: number } {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!listen) return;
    const onScroll = () => rerender(undefined);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [listen]);
  useEffect(() => onZoom(() => rerender(undefined)), []);
  return screenScroll({ x: window.scrollX, y: window.scrollY }, zoomOf());
}
