import { useEffect, useRef } from "preact/hooks";
import { px } from "../../px.ts";
import { DOT_COUNT, LOOP_MS, loaderFrames, restTransforms } from "./motion.ts";

const FRAMES = loaderFrames();
const REST = restTransforms();

interface LoaderProps {
  /** Its box, in px: 18 on the toolbar, 12 on an element's corner. */
  size?: number;
  class?: string;
}

/**
 * Pilot's loader, wherever something is being worked on (the toolbar's jobs button, a job's element): one ring of
 * dots turning in fake 3D (motion.ts). Every loader on the page turns in step, on the page's clock. Still with
 * reduced motion: the icon as drawn.
 */
export function Loader({ size = 18, class: className }: LoaderProps) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const animations = [...el.children].map((dot, i) => {
      const animation = dot.animate(FRAMES[i]!, { duration: LOOP_MS, iterations: Infinity });
      animation.startTime = 0;
      return animation;
    });
    return () =>
      animations.forEach((a) => {
        // Cancelled, an animation's `finished` rejects: nothing waits on it.
        a.finished.catch(() => {});
        a.cancel();
      });
  }, []);
  return (
    <span class={className ? `loader ${className}` : "loader"} ref={root} style={{ fontSize: px(size / 18) }} aria-hidden="true">
      {Array.from({ length: DOT_COUNT }, (_, i) => (
        <span key={i} class="loader-dot" style={{ transform: REST[i] }} />
      ))}
    </span>
  );
}
