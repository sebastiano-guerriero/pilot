import type {} from "usepilot-progressive-blur";

/**
 * Progressive blur's preview (docs/editors.md, *Progressive blur*): an element whose CSS sets `--progressive-blur`
 * is blurred by layers the progressive blur script (the `usepilot-progressive-blur` package) adds to it. As glass's
 * (dom/glass.ts), Pilot runs its own copy, loaded the first time its preview sets it, until the project has one.
 */

/** On every element the script adds: not the page's (dom/scriptOwn.ts). */
export const BLUR_OWN = "data-progressive-blur-own";
/** On each element that has the blur (the script's), its number: the same in a copy of the page. */
const HOST = "data-progressive-blur";

let loading: Promise<unknown> | null = null;

/** Whether a value of `--progressive-blur` blurs (`none` and nothing don't). */
export function isProgressiveBlur(value: string | undefined): boolean {
  const v = value?.trim() ?? "";
  return v !== "" && v !== "none";
}

/**
 * Whether the script has to look again when this property changes: where its layers go (in the element, or before it: a
 * mask, a filter on what's behind), whether they go to both edges, and the transition they take from the element.
 */
export const placesProgressiveBlur = (property: string): boolean =>
  property === "--progressive-blur" || property === "--progressive-blur-direction" || /^(-webkit-)?(mask(-image)?|backdrop-filter)$|^transition/.test(property);

/** Runs Pilot's copy of the script unless the page has one (or Pilot's is on its way). */
export function previewProgressiveBlur(): void {
  if (typeof window === "undefined" || window.progressiveBlur || loading) return;
  loading = import("usepilot-progressive-blur").catch(() => {
    // couldn't load (the dev server gone): tried again on the next change
    loading = null;
  });
}

/**
 * The live page's blurs put into a copy of it (`doc`, a look's frame: dom/look.ts), which has none (pageCopy leaves
 * the script's nodes out) and runs no scripts: its stylesheet, and each element's layers, first in it or right before it
 * (under it: an image's, or one's with a mask or a filter on what's behind), as on the page. The layers' CSS reads the
 * element's settings, so they follow the copy's width.
 */
export function copyProgressiveBlur(doc: Document, source: Document = document): void {
  for (const node of source.head.querySelectorAll(`[${BLUR_OWN}]`)) doc.head.prepend(doc.importNode(node, true));
  for (const host of source.querySelectorAll(`[${HOST}]`)) {
    const copy = doc.querySelector(`[${HOST}="${CSS.escape(host.getAttribute(HOST) ?? "")}"]`);
    if (!copy) continue;
    const inside = host.firstElementChild;
    const before = host.previousElementSibling;
    // (one with a picture for background has some in it too)
    if (before?.hasAttribute(BLUR_OWN)) copy.before(doc.importNode(before, true));
    if (inside?.hasAttribute(BLUR_OWN)) copy.prepend(doc.importNode(inside, true));
  }
}
