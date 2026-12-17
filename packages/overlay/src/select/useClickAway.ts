import { useLayoutEffect, useRef } from "preact/hooks";
import { closeMenus } from "../ui/openMenus.ts";

/** A press's events, swallowed when it started on the page: the page never gets them. */
const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "auxclick", "contextmenu"] as const;

/**
 * A comment opened with Select off (App's `reading`): the page stays as it is (no hover outlines, no crosshair), and
 * a click on it only closes the panel, as a click outside a popover does: it never reaches the page (a link isn't
 * followed, nothing gets selected). While `active`:
 * - a press that starts outside `host` (Pilot) is swallowed, all of it, and its click calls `onAway`;
 * - a press that starts in Pilot (a drag of the panel, a resize, released over the page) is left alone, and closes
 *   nothing.
 * Scrolling, hover styles and the keyboard work as usual.
 */
export function useClickAway(active: boolean, host: HTMLElement, onAway: () => void): void {
  // The latest onAway, without starting over (a render between a press and its click would forget the press).
  const onAwayRef = useRef(onAway);
  onAwayRef.current = onAway;
  useLayoutEffect(() => {
    if (!active) return;
    // Whether the press under way started on the page.
    let away = false;
    // The press closed a right-click menu (openMenus.ts): that's all it does, the panel stays.
    let closedMenu = false;
    const onEvent = (e: Event) => {
      if (e.type === "pointerdown") {
        away = !e.composedPath().includes(host);
        closedMenu = away && closeMenus();
      }
      if (!away) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (e.type === "click") {
        away = false;
        if (!closedMenu) onAwayRef.current();
      }
    };
    for (const type of PRESS) window.addEventListener(type, onEvent, true);
    return () => {
      for (const type of PRESS) window.removeEventListener(type, onEvent, true);
    };
  }, [active, host]);
}
