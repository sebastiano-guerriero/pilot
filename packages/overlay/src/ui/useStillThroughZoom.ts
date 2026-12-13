import { useEffect, useRef } from "preact/hooks";
import { onPageZoom, pageZoom, stillThroughZoom, zoomStepFrom } from "../dom/pageZoom.ts";
import { rememberDragged } from "./panelSpot.ts";

type Spot = { left: number; top: number };

/**
 * A panel kept beside a selection (the property dialog, the comment box) holds still on the screen while the page is
 * zoomed by Pilot (dom/pageZoom.ts), as Figma's panels do: through each zoom step, and through the scrolling that
 * pans the zoomed page, instead of following its spot in the page. After each, its spot is where it now is, as if
 * the designer had dragged it there (kept for the other tool's panel too, panelSpot.ts). At 100% it moves with the
 * page's scroll again, from there. `kept`: its spot (page px at 100%), null before one is picked.
 *
 * While zoomed it's drawn fixed in the window (`zoomed`, for PageAnchor): drawn in the page, the browser would scroll
 * it with the page for a frame before it's put back.
 */
export function useStillThroughZoom(kept: Spot | null, beside: Element, setSpot: (spot: Spot) => void): { zoomed: boolean } {
  const latest = useRef({ kept, beside, setSpot });
  latest.current = { kept, beside, setSpot };
  useEffect(() => {
    const hold = (next: Spot) => {
      latest.current.kept = next;
      latest.current.setSpot(next);
      rememberDragged(latest.current.beside, next);
    };
    // The scroll each change was measured from: a zoom step scrolls the window itself (toward the pointer), which
    // isn't a pan.
    let scrolled = { x: window.scrollX, y: window.scrollY };
    const stopZoom = onPageZoom(() => {
      let { kept } = latest.current;
      // A pan the scroll event hasn't told yet (it comes at the next frame; a key can come first): held through first.
      const from = zoomStepFrom();
      if (kept && from && from.scale !== 1 && (from.x !== scrolled.x || from.y !== scrolled.y)) {
        kept = { left: kept.left + (from.x - scrolled.x) / from.scale, top: kept.top + (from.y - scrolled.y) / from.scale };
      }
      scrolled = { x: window.scrollX, y: window.scrollY };
      if (kept) hold(stillThroughZoom(kept));
    });
    const onScroll = () => {
      const now = { x: window.scrollX, y: window.scrollY };
      const { kept } = latest.current;
      const zoom = pageZoom();
      if (kept && zoom !== 1 && (now.x !== scrolled.x || now.y !== scrolled.y)) {
        // Scrolled by d on screen: the page point under it is d / zoom further on.
        hold({ left: kept.left + (now.x - scrolled.x) / zoom, top: kept.top + (now.y - scrolled.y) / zoom });
      }
      scrolled = now;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      stopZoom();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return { zoomed: pageZoom() !== 1 };
}
