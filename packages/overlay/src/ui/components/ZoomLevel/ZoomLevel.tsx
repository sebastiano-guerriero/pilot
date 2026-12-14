import { useEffect, useRef, useState } from "preact/hooks";
import { onPageZoom, pageZoom } from "../../../dom/pageZoom.ts";

/** How long the zoom level stays after the last step, in ms. */
const LINGER = 1000;

/**
 * Pilot's zoom (dom/pageZoom.ts), as a percentage in the screen's top-right corner: shown only while the zoom changes (each
 * step, back to 100% too), gone a moment after the last. The toolbar's look, smaller. Nothing to press: Cmd/Ctrl+0
 * goes back to 100%.
 */
export function ZoomLevel() {
  const [zoom, setZoom] = useState(pageZoom);
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const stop = onPageZoom(() => {
      setZoom(pageZoom());
      setShown(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setShown(false), LINGER);
    });
    return () => {
      stop();
      clearTimeout(timer.current);
    };
  }, []);
  return (
    <div class="zoom-level" data-shown={shown || undefined} role="status" aria-live="polite">
      {Math.round(zoom * 100)}%
    </div>
  );
}
