import type {} from "usepilot-motion-blur";

/**
 * Motion blur's preview (docs/editors.md, *Motion blur*): an element whose CSS sets `--motion-blur` is blurred along one
 * direction by the motion blur script (the `usepilot-motion-blur` package), through an SVG filter it keeps in the page.
 * As glass's (dom/glass.ts), Pilot runs its own copy, loaded the first time its preview sets it, until the project has one.
 */

/** On what the script adds, its filters: not the page's (dom/scriptOwn.ts). */
export const MOTION_OWN = "data-motion-blur-own";
/** On each element that has the blur (the script's), its number: the same in a copy of the page. */
const HOST = "data-motion-blur";

let loading: Promise<unknown> | null = null;

/** Whether a value of `--motion-blur` blurs (`0px` and nothing don't). */
export function isMotionBlur(value: string | undefined): boolean {
  const v = value?.trim() ?? "";
  return v !== "" && !/^[-+]?0*\.?0*([a-z]+)?$/i.test(v);
}

/** Whether the script has to look again when this property changes: its settings, and the filters its own goes after. */
export const drawsMotionBlur = (property: string): boolean => property === "filter" || property.startsWith("--motion-blur");

/** Runs Pilot's copy of the script unless the page has one (or Pilot's is on its way). */
export function previewMotionBlur(): void {
  if (typeof window === "undefined" || window.motionBlur || loading) return;
  loading = import("usepilot-motion-blur").catch(() => {
    // couldn't load (the dev server gone): tried again on the next change
    loading = null;
  });
}

/** An element's computed filters without the script's, which it adds after the element's own (`none` when that's all). */
export const withoutMotionBlur = (filter: string): string => filter.replace(/\s*url\((["']?)#motion-blur-\d+\1\)/g, "").trim() || "none";

/**
 * The live page's motion blurs put into a copy of it (`doc`, a look's frame: dom/look.ts), which has none and runs no
 * scripts: the filters, and a rule for each element that has one, with the filters it shows on the page.
 */
export function copyMotionBlur(doc: Document, source: Document = document): void {
  for (const node of source.querySelectorAll(`[${MOTION_OWN}]`)) doc.body.append(doc.importNode(node, true));
  const rules: string[] = [];
  for (const host of source.querySelectorAll(`[${HOST}]`))
    rules.push(`[${HOST}="${CSS.escape(host.getAttribute(HOST) ?? "")}"] { filter: ${getComputedStyle(host).filter} !important; }`);
  if (!rules.length) return;
  const style = doc.createElement("style");
  style.setAttribute(MOTION_OWN, "");
  style.textContent = rules.join("\n");
  doc.head.append(style);
}
