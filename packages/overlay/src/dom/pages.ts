/**
 * The site's pages, as Pilot tells them apart: by the address's path. A
 * site's edits, jobs and comments follow the designer from page to page (per
 * tab), so each keeps the page it was made on.
 */

/** `/pricing/` and `/pricing/index.html` are `/pricing`: links to one page say it either way. */
const plain = (path: string) => path.replace(/\/index\.html?$/i, "/").replace(/(.)\/$/, "$1");

/** How a page is called where Pilot names it (the menu's "Go to …"): its path, and the home page "home", as `/` alone says little. */
export const pageName = (path: string) => (plain(path) === "/" ? "home" : path);

/** Whether `path` is the page `now` (the window's, by default). */
export function samePage(path: string, now: string = location.pathname): boolean {
  return plain(path) === plain(now);
}

/** How often the address is looked at, in ms. */
export const PAGE_EVERY = 250;
/** How long after an arrival the page may still be drawing what Pilot looks for (a framework renders, then its data comes). */
export const ARRIVING_FOR = 10_000;
/** How long after an arrival the page before is taken as gone: a framework changes the address first, then what's on the page. */
export const ARRIVED_AFTER = 1_000;

/** How long after an arrival what isn't on the page is taken as not on it anymore: past the framework's drawing, and most data. */
export const DRAWN_AFTER = 3_000;

/**
 * Follows the designer from page to page, in an app that changes page without
 * loading one too: `look` runs while a page is arriving (now, and after each
 * change of address), `arrived` once, when the page before is gone, and `follow`
 * all along, with whether the page is drawn by now. The address
 * is looked at on a timer: `popstate` says only back and forward, not a link's
 * `pushState`; wrapping the page's own `history` would be touching the page; and
 * not every browser has the Navigation API. Returns the stop.
 */
export function followPages(on: { look(): void; arrived(): void; follow?(drawn: boolean): void }): () => void {
  let path = location.pathname;
  let since = Date.now();
  let told = false;
  const tick = () => {
    if (!samePage(path)) {
      path = location.pathname;
      since = Date.now();
      told = false;
    }
    const passed = Date.now() - since;
    if (passed < ARRIVING_FOR) on.look();
    if (!told && passed >= ARRIVED_AFTER) {
      told = true;
      on.arrived();
    }
    on.follow?.(passed >= DRAWN_AFTER);
  };
  const timer = setInterval(tick, PAGE_EVERY);
  window.addEventListener("popstate", tick);
  return () => {
    clearInterval(timer);
    window.removeEventListener("popstate", tick);
  };
}
