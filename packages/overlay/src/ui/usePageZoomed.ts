import { useEffect, useState } from "preact/hooks";
import { onPageZoom, pageZoom } from "../dom/pageZoom.ts";

/** Whether Pilot's zoom magnifies the page (dom/pageZoom.ts): re-renders only when that changes, not on each step. */
export function usePageZoomed(): boolean {
  const [zoomed, setZoomed] = useState(() => pageZoom() !== 1);
  useEffect(() => {
    setZoomed(pageZoom() !== 1);
    return onPageZoom(() => setZoomed(pageZoom() !== 1));
  }, []);
  return zoomed;
}
