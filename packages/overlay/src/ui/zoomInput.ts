import { pageZoom, resetPageZoom, setPageZoom, stepZoom } from "../dom/pageZoom.ts";

/**
 * What zooms the page while Pilot is open and showing (dom/pageZoom.ts), as in Figma:
 * - **Cmd/Ctrl + the wheel**, toward the pointer. A trackpad pinch reaches the page the same way in Chrome and Firefox
 *   (the wheel with Ctrl, in small steps): followed as it moves, one to one. Safari pinches with gesture events.
 * - **Cmd/Ctrl + = and −** step in and out (around the window's middle), **Cmd/Ctrl + 0** goes back to 100%.
 * Taken before the page and the browser see them (capture, on the window): the browser's own zoom would lay the page
 * out narrower, and a page's own Ctrl+wheel (a map's) would zoom as well. Over Pilot's panels too: a field's wheel
 * stepping doesn't see it.
 */
export function followZoomInput(win: Window = window): () => void {
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? win.innerHeight : 1);
    // A pinch: Ctrl alone, in small steps, its scale e^(−delta/100) (Chrome's). A wheel's notch (100px): a step of
    // about a quarter.
    const pinch = e.ctrlKey && !e.metaKey && Math.abs(px) < 50;
    const factor = pinch ? Math.exp(-px / 100) : 2 ** (-Math.max(-300, Math.min(300, px)) / 300);
    setPageZoom(pageZoom() * factor, { x: e.clientX, y: e.clientY });
  };

  // Safari's pinch: a scale from where it started.
  let startedAt = 1;
  type Gesture = Event & { scale: number; clientX: number; clientY: number };
  const onGestureStart = (e: Event) => {
    e.preventDefault();
    startedAt = pageZoom();
  };
  const onGestureChange = (e: Event) => {
    e.preventDefault();
    const g = e as Gesture;
    setPageZoom(startedAt * g.scale, { x: g.clientX, y: g.clientY });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const code = e.code;
    const zoomIn = code === "Equal" || code === "NumpadAdd";
    const zoomOut = code === "Minus" || code === "NumpadSubtract";
    const reset = code === "Digit0" || code === "Numpad0";
    if (!zoomIn && !zoomOut && !reset) return;
    e.preventDefault();
    e.stopPropagation();
    if (reset) resetPageZoom();
    else setPageZoom(stepZoom(pageZoom(), zoomIn ? 1 : -1));
  };

  const options = { capture: true, passive: false } as const;
  win.addEventListener("wheel", onWheel, options);
  win.addEventListener("gesturestart", onGestureStart, options);
  win.addEventListener("gesturechange", onGestureChange, options);
  win.addEventListener("keydown", onKeyDown, true);
  return () => {
    win.removeEventListener("wheel", onWheel, true);
    win.removeEventListener("gesturestart", onGestureStart, true);
    win.removeEventListener("gesturechange", onGestureChange, true);
    win.removeEventListener("keydown", onKeyDown, true);
  };
}
