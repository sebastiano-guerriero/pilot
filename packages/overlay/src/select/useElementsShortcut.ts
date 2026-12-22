import { useLayoutEffect, useRef } from "preact/hooks";
import { isMac } from "../ui/keys.ts";
import { closeMenus } from "../ui/openMenus.ts";

/** A press's events, swallowed when the press is Pilot's: the page never gets them. */
const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "auxclick", "contextmenu"] as const;

/** Whether a mouse event holds the elements list's key: Cmd on a Mac (Ctrl+click is a plain right-click there), Ctrl elsewhere. */
export function holdsListKey(e: Event): boolean {
  return e instanceof MouseEvent && (isMac ? e.metaKey : e.ctrlKey);
}

/**
 * Cmd+right-click (Ctrl+right-click off a Mac) with Select off: the elements under the pointer (`onList`), as with it
 * on, where the picker listens for it (useElementPicker). The page is the page's: only that press is taken, and one
 * that closes an open menu, which does nothing else (openMenus.ts). Everything else reaches the page as usual.
 *
 * Called before useClickAway: a comment opened with Select off takes the page's presses too, and this one isn't "away".
 */
export function useElementsShortcut(active: boolean, host: HTMLElement, onList: (at: { x: number; y: number }) => void): void {
  const onListRef = useRef(onList);
  onListRef.current = onList;
  useLayoutEffect(() => {
    if (!active) return;
    // The press under way is Pilot's: until the next one.
    let ours = false;
    const onEvent = (e: Event) => {
      const onPage = !e.composedPath().includes(host);
      if (e.type === "pointerdown") {
        const closed = onPage && closeMenus();
        ours = onPage && (closed || ((e as PointerEvent).button === 2 && holdsListKey(e)));
      }
      if (!onPage) return;
      const listing = e.type === "contextmenu" && holdsListKey(e);
      // A click from the keyboard (Enter on a page's button: no `detail`) belongs to no press.
      const fromKeyboard = e.type === "click" && (e as MouseEvent).detail === 0;
      if (!listing && (!ours || fromKeyboard)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (listing) onListRef.current({ x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY });
    };
    for (const type of PRESS) window.addEventListener(type, onEvent, true);
    return () => {
      for (const type of PRESS) window.removeEventListener(type, onEvent, true);
    };
  }, [active, host]);
}
