import type { BlurSetting } from "../progressive-blur/progressiveBlur.ts";

/**
 * Motion blur, filter's blur along one direction (filter/FilterEditor.tsx): its script's variables (packages/motion-blur,
 * its SETTINGS), with their defaults. motionBlur.test.ts checks they're the script's.
 */

/** How long the streak is, which also turns it on. */
export const MOTION_BLUR = "--motion-blur";
export const MOTION_ANGLE = "--motion-blur-angle";

/** Declared to take off a blur that applies otherwise (the element's own under a hover, say). */
export const NO_MOTION = "0px";
/** What a new one has: a streak of a uniform blur's own 4px can't be told from none. */
export const MOTION_START = "24px";

/** In the panel's order. */
export const MOTION_SETTINGS: readonly BlurSetting[] = [
  { property: MOTION_BLUR, label: "distance", initial: "0px", unit: "px" },
  { property: MOTION_ANGLE, label: "angle", initial: "90deg", unit: "deg" },
];

/** Every property motion blur writes. */
export const MOTION_PROPERTIES = MOTION_SETTINGS.map((s) => s.property);
