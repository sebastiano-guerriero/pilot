import type {} from "usepilot-glass";

/**
 * Glass's preview (docs/editors.md, *Glass*): an element whose CSS sets `--glass: liquid` is glass once the
 * glass script (the `usepilot-glass` package) runs on the page. A project gets it from the job that first sets
 * glass, so until then Pilot runs its own copy of the script, loaded the first time its preview sets `--glass`,
 * and only when the page doesn't run one already (`window.liquidGlass`, which the script sets). The script
 * follows the preview stylesheet by itself: a rule added or taken away, and the settings every frame.
 */

/**
 * On every element the glass script adds (a glass's layer, with its copy of what's behind): not the page's.
 * Pilot's reads of the page's text and structure skip them.
 */
export const GLASS_OWN = "data-glass-own";

let loading: Promise<unknown> | null = null;

/** Whether a value of `--glass` makes glass (`none` and nothing don't). */
export function isGlass(value: string | undefined): boolean {
  const v = value?.trim() ?? "";
  return v !== "" && v !== "none";
}

/** Runs Pilot's copy of the glass script unless the page has one (or Pilot's is on its way). */
export function previewGlass(): void {
  if (typeof window === "undefined" || window.liquidGlass || loading) return;
  loading = import("usepilot-glass").catch(() => {
    // couldn't load (the dev server gone): tried again on the next change
    loading = null;
  });
}
