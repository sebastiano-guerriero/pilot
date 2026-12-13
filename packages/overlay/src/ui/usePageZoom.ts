import { useEffect, useState } from "preact/hooks";
import { onPageZoom, pageZoom } from "../dom/pageZoom.ts";

/** Pilot's zoom of the page (dom/pageZoom.ts), re-rendering when it changes. */
export function usePageZoom(): number {
  const [zoom, setZoom] = useState(pageZoom);
  useEffect(() => {
    setZoom(pageZoom());
    return onPageZoom(() => setZoom(pageZoom()));
  }, []);
  return zoom;
}
