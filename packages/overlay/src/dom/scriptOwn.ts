import { GLASS_OWN } from "./glass.ts";
import { MOTION_OWN } from "./motionBlur.ts";
import { BLUR_OWN } from "./progressiveBlur.ts";

/**
 * What the glass, progressive blur and motion blur scripts add to the page (a glass's layer, with its copy of what's
 * behind; a blur's layers; a motion blur's filters; their stylesheets): not the page's, whether the project runs them or Pilot does. A selector: Pilot's
 * reads of the page's elements, texts and CSS leave them out, and its lists (the DOM tree, Cmd/Ctrl+right-click).
 */
export const SCRIPT_OWN = `[${GLASS_OWN}], [${BLUR_OWN}], [${MOTION_OWN}]`;

/** Whether a script of Pilot's added it. */
export const isScriptOwn = (element: Element): boolean => element.matches(SCRIPT_OWN);
