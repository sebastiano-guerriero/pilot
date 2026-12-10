import type { ElementTarget } from "@pilot/protocol";
import { domChildren } from "./domTree.ts";
import { describeElement, findTarget } from "./target.ts";

/**
 * What a comment's job added to the page: elements the agent put in, which
 * may not show (empty, or shown only in a state: a closed menu's items), so
 * the reply's **Show in DOM** selects them and opens the DOM tree on them.
 *
 * Told by what's there, never by the comment's words ("add", "another"…),
 * so it's the same for every ask and every agent: when the job is sent,
 * Pilot notes the elements around the thread's ones (`aroundOf`: each one's
 * parent, and what's inside it), and after the reply compares
 * (`addedSince`). Elements are counted by where they sit, their tags from
 * the parent down (`ul>li`), not their classes: an agent restyling with
 * classes adds nothing, and a hot reload that replaces the nodes neither.
 * Plain data, saved with the job: the page may reload before the reply.
 */
export interface Around {
  /** Where to look: each thread element's parent (the body for a top-level one), found again by its target. */
  scopes: ElementTarget[];
  /** Per scope: how many elements sit at each place (`li`, `ul>li`) inside it. */
  counts: Array<Record<string, number>>;
  /**
   * Per scope and place: each element's text, hashed (`textKey`), in the
   * page's order. After a reload, to tell the new ones apart wherever they
   * were put (see addedSince). Missing in what was saved before them.
   */
  texts?: Array<Record<string, string[]>>;
}

/** How deep inside a scope Pilot looks, and at most how many elements: a parent can hold the whole page. */
const DEPTH = 8;
const MAX = 3000;

/** The elements inside `scope` (scripts, styles and Pilot left out), each with its place: its tags from the scope down. */
function placed(scope: Element): Array<[Element, string]> {
  const out: Array<[Element, string]> = [];
  const walk = (el: Element, chain: string, depth: number) => {
    for (const child of domChildren(el)) {
      if (out.length >= MAX) return;
      const place = chain ? `${chain}>${child.tagName.toLowerCase()}` : child.tagName.toLowerCase();
      out.push([child, place]);
      if (depth < DEPTH) walk(child, place, depth + 1);
    }
  };
  walk(scope, "", 1);
  return out;
}

/** The parents to watch for `elements`: each one's, once (the outermost when one holds another). */
function scopesOf(elements: Element[]): Element[] {
  const parents = [...new Set(elements.map((e) => (e.parentElement && e.parentElement !== document.documentElement ? e.parentElement : e)))];
  return parents.filter((p) => !parents.some((q) => q !== p && q.contains(p)));
}

/** What's around `elements` now (see Around), and the elements themselves, to tell new nodes apart while the page isn't reloaded. */
export function aroundOf(elements: Array<Element | null>): { around: Around; present: WeakSet<Element> } {
  const scopes = scopesOf(elements.filter((e): e is Element => !!e?.isConnected));
  const present = new WeakSet<Element>();
  const texts: Array<Record<string, string[]>> = [];
  const counts = scopes.map((scope) => {
    const count: Record<string, number> = {};
    const text: Record<string, string[]> = {};
    for (const [el, place] of placed(scope)) {
      present.add(el);
      count[place] = (count[place] ?? 0) + 1;
      (text[place] ??= []).push(textKey(el));
    }
    texts.push(text);
    return count;
  });
  return { around: { scopes: scopes.map(describeElement), counts, texts }, present };
}

/**
 * The elements added since `around`, outermost only (a wrapper added with
 * its content is the wrapper), in the page's order. Where a place has more
 * elements than before, the new ones are those that weren't there (`present`,
 * while the page wasn't reloaded); after a reload, those the texts there
 * before don't account for (`inserted`); with neither (saved before texts
 * were), the last ones there. Before, always the last ones after a reload:
 * on a plain HTML page, where the agent's edit reloads the page, Show in DOM
 * selected an element that was there already when the new one went before it.
 */
export function addedSince(around: Around, present?: WeakSet<Element>): Element[] {
  const added: Element[] = [];
  around.scopes.forEach((target, i) => {
    const scope = findTarget(target);
    if (!scope) return;
    const before = around.counts[i] ?? {};
    const byPlace = new Map<string, Element[]>();
    for (const [el, place] of placed(scope)) byPlace.set(place, [...(byPlace.get(place) ?? []), el]);
    for (const [place, els] of byPlace) {
      const more = els.length - (before[place] ?? 0);
      if (more <= 0) continue;
      const fresh = present ? els.filter((e) => !present.has(e)) : [];
      const was = around.texts?.[i]?.[place];
      added.push(...(fresh.length === more ? fresh : was ? inserted(was, els, more) : els.slice(-more)));
    }
  });
  const outermost = added.filter((e) => !added.some((o) => o !== e && o.contains(e)));
  return outermost.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

/** An element's text, its spaces evened, as a short hash: plain data to save, a few characters each. */
function textKey(el: Element): string {
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * The `more` elements of `now` put in among what was there (`was`, their
 * texts): the ones whose absence lines up the most of the others' texts with
 * the old ones, in order. A text changed meanwhile doesn't make an element new.
 */
function inserted(was: string[], now: Element[], more: number): Element[] {
  const keys = now.map(textKey);
  const n = was.length;
  const m = keys.length;
  // best[i][j]: most texts matched lining up was[0..i) with keys[0..j), the rest of keys[0..j) inserted (j ≥ i).
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(-1));
  for (let j = 0; j <= m; j++) best[0]![j] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = i; j <= m; j++) {
      const skip = j - 1 >= i ? best[i]![j - 1]! : -1;
      const pair = best[i - 1]![j - 1]! + (was[i - 1] === keys[j - 1] ? 1 : 0);
      best[i]![j] = Math.max(skip, pair);
    }
  }
  if (n > m || m - n !== more) return now.slice(-more);
  const out: Element[] = [];
  for (let i = n, j = m; j > 0; j--) {
    const pair = i > 0 ? best[i - 1]![j - 1]! + (was[i - 1] === keys[j - 1] ? 1 : 0) : -1;
    if (i > 0 && best[i]![j] === pair) i--;
    else out.unshift(now[j - 1] as Element);
  }
  return out;
}
