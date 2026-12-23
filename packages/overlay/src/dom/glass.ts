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

/** On each glass element (the script's), its number: the same in a copy of the page. */
const HOST = "data-glass";

/**
 * The live page's glass put into a copy of it (`doc`, a look's frame: dom/look.ts), which has none: the copy leaves
 * the script's nodes out (pageCopy), and runs no scripts. Each glass's layer (its copy of what's behind, bent by its
 * filter), the script's stylesheets and filters, moved over as nodes, never as HTML (see pageCopy). Each glass is found
 * in the copy by its number. What it shows is what's behind it on the live page: its copy is laid out as there, inside
 * the glass, whatever the copy's width. The script's sheet that's first in the page's head (marked `first`) goes first
 * here too: it has a glass hold its layer, in a CSS layer that loses to the page's only declared before them.
 */
export function copyGlass(doc: Document, source: Document = document): void {
  const own = `[${GLASS_OWN}]`;
  for (const node of source.querySelectorAll(own)) {
    const parent = node.parentElement;
    if (parent === source.head) {
      if (node.getAttribute(GLASS_OWN) === "first") doc.head.prepend(doc.importNode(node, true));
      else doc.head.append(doc.importNode(node, true));
    } else if (parent === source.body) doc.body.append(doc.importNode(node, true));
  }
  for (const host of source.querySelectorAll(`[${HOST}]`)) {
    if (host.closest(own)) continue;
    const copy = doc.querySelector(`[${HOST}="${CSS.escape(host.getAttribute(HOST) ?? "")}"]`);
    // The script puts its nodes first in the element.
    const nodes = Array.from(host.children).filter((c) => c.hasAttribute(GLASS_OWN));
    copy?.prepend(...nodes.map((n) => doc.importNode(n, true)));
  }
}
