/**
 * What Pilot keeps for the site, not for a tab: the edits, the jobs, the
 * comments, the drafts. In localStorage, so closing a tab loses nothing, and a
 * page opened in another tab has them too (the owner's call, 2026-12-22: it was
 * the tab's sessionStorage, and a tab closed by accident took everything). By
 * project, when the page names it: two projects served in turn at
 * `localhost:3000` share its storage. What's about a tab (the selection, the
 * zoom, where the toolbar is) stays in its sessionStorage.
 *
 * Storage can throw (privacy modes, the quota the page's app shares): the
 * tab's own is used then, and without it Pilot works for this page load.
 */
export type SiteKey = "edits" | "jobs" | "comments" | "held" | "resumes" | "props" | "drafts" | "lead";

let project = "";

/** The project this page is of (mountPilot's `project`): before anything is read. */
export function setSite(name: string | undefined): void {
  project = name ?? "";
}

const keyOf = (name: SiteKey) => (project ? `pilot:${project}:${name}` : `pilot:site:${name}`);
/** The tab's: what was kept there before (a tab open through the update), and where it goes when the site's storage refuses. */
const tabKeyOf = (name: SiteKey) => `pilot:${name}`;

export function readSite(name: SiteKey): string | null {
  try {
    const kept = localStorage.getItem(keyOf(name));
    if (kept !== null) return kept;
  } catch {
    // Refused: the tab's.
  }
  try {
    return sessionStorage.getItem(tabKeyOf(name));
  } catch {
    return null;
  }
}

/** Keeps `value` (null: nothing kept). The site's other tabs are told (onSite). */
export function writeSite(name: SiteKey, value: string | null): void {
  let kept = true;
  try {
    if (value === null) localStorage.removeItem(keyOf(name));
    else localStorage.setItem(keyOf(name), value);
  } catch {
    kept = false;
  }
  try {
    // An older value left in the site's storage would be read before the tab's.
    if (!kept) localStorage.removeItem(keyOf(name));
  } catch {
    // No storage at all.
  }
  try {
    if (kept || value === null) sessionStorage.removeItem(tabKeyOf(name));
    else sessionStorage.setItem(tabKeyOf(name), value);
  } catch {
    // Kept for this page load only.
  }
}

/** Calls `listener` when another tab of the site changed `name`. Returns the stop. */
export function onSite(name: SiteKey, listener: () => void): () => void {
  const heard = (e: StorageEvent) => {
    if (e.key === keyOf(name)) listener();
  };
  window.addEventListener("storage", heard);
  return () => window.removeEventListener("storage", heard);
}

/** How long the lead may be nobody's before a tab in the background takes it: a reload lets go of it and takes it back. */
export const LEAD_FREE = 2_000;

export interface Lead {
  /** Whether this tab is the one that acts. */
  readonly mine: boolean;
  /** Start listening, once what it calls is there. */
  start(on: { take(): void; lose(): void }): () => void;
}

/**
 * Which of the site's open tabs acts for all of them: checks what the agent
 * did, sends what waited, answers the agent. Every tab hears of every job, and
 * two acting would send each one back twice. It's the tab used last: focused,
 * or clicked or typed in (windows side by side). The others show the same, kept
 * up to date from the site's storage (onSite). Closed, another open one takes
 * over.
 */
export function followLead(): Lead {
  const id = Math.random().toString(36).slice(2);
  const holder = () => readSite("lead");
  let mine = document.visibilityState !== "hidden" || !holder();
  if (mine) writeSite("lead", id);
  return {
    get mine() {
      return mine;
    },
    start(on) {
      let waiting: ReturnType<typeof setTimeout> | undefined;
      const take = () => {
        if (mine) return;
        mine = true;
        writeSite("lead", id);
        on.take();
      };
      const heard = () => {
        clearTimeout(waiting);
        const now = holder();
        if (!now) waiting = setTimeout(() => !holder() && take(), LEAD_FREE);
        else if (now !== id && mine) {
          mine = false;
          on.lose();
        }
      };
      const shown = () => document.visibilityState !== "hidden" && take();
      // Closed or left: let go. Back from the browser's page cache, what other tabs did meanwhile wasn't heard.
      const left = () => {
        if (!mine) return;
        mine = false;
        on.lose();
        if (holder() === id) writeSite("lead", null);
      };
      const back = (e: PageTransitionEvent) => e.persisted && shown();
      const stopHearing = onSite("lead", heard);
      window.addEventListener("focus", take);
      window.addEventListener("pointerdown", take, true);
      window.addEventListener("keydown", take, true);
      document.addEventListener("visibilitychange", shown);
      window.addEventListener("pagehide", left);
      window.addEventListener("pageshow", back);
      return () => {
        clearTimeout(waiting);
        stopHearing();
        window.removeEventListener("focus", take);
        window.removeEventListener("pointerdown", take, true);
        window.removeEventListener("keydown", take, true);
        document.removeEventListener("visibilitychange", shown);
        window.removeEventListener("pagehide", left);
        window.removeEventListener("pageshow", back);
        if (mine && holder() === id) writeSite("lead", null);
      };
    },
  };
}
