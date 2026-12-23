import type { ElementTarget } from "@pilot/protocol";
import { samePage } from "../dom/pages.ts";
import { type EditableElement, findTarget, isEditable } from "../dom/target.ts";
import { onSite, readSite, writeSite } from "../site.ts";
import { EditHistory, type SavedHistory } from "./history.ts";

/**
 * Edits survive reloads. A dev session reloads all the time (the agent
 * editing files, HMR full reloads, the designer refreshing): losing the
 * changes made so far would make Pilot useless. So the history is saved in
 * the site's storage (site.ts) after every change, undo and redo, and restored
 * when Pilot mounts again: the preview comes back, undo and redo still work,
 * and unsent changes are still there to send.
 *
 * Each change keeps how to find its element (`target.selector`, unique when
 * it was taken) and the page it was made on. On restore, an element found on
 * this page gets its changes back; one that isn't (another page of the app,
 * or not rendered yet) gets a detached stand-in, so its changes are kept, in
 * the prompt too, and they find the element again later (`reattach`: on a
 * launch, a selection, or while a page arrives, see dom/pages.ts).
 *
 * The site's, not the tab's: a tab closed loses nothing, a page opened in
 * another has them, and the ones open show each other's as they're made.
 */

/** The live element for a saved change, or a detached stand-in. */
export function resolveTarget(target: ElementTarget, path: string): EditableElement {
  if (samePage(path)) {
    // By its selector, else where it is (its classes changed since: see findTarget).
    const element = findTarget(target);
    if (isEditable(element)) return element;
  }
  return document.createElement(target.tag || "div");
}

/** The site's history (empty when there's none), saving itself from now on, and following what its other tabs change. */
export function persistentHistory(): EditHistory {
  const history = new EditHistory();
  // As last read or written: only what's new is written, or loaded (drawing what another tab made isn't a change).
  let kept: string | null = null;
  const read = () => {
    const saved = readSite("edits");
    if (saved === kept) return;
    kept = saved;
    try {
      history.load(saved ? (JSON.parse(saved) as SavedHistory) : { version: 1, done: [], undone: [] }, resolveTarget);
    } catch {
      // Unreadable: as if there were none.
    }
  };
  read();
  history.subscribe(() => {
    const now = JSON.stringify(history.serialize());
    if (now === kept) return;
    kept = now;
    writeSite("edits", now);
  });
  onSite("edits", read);
  // Back from the browser's page cache: what other tabs did meanwhile wasn't heard.
  window.addEventListener("pageshow", (e) => e.persisted && read());
  return history;
}
