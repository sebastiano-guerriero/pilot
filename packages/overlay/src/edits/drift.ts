import { attributeOf, attributeValue, pageAttribute, sameImage } from "../dom/attributes.ts";
import { cssStamp } from "../dom/declared.ts";
import { withoutMotionBlur } from "../dom/motionBlur.ts";
import { normalizeText, pageTextContent, textRunOf } from "../dom/text.ts";
import { type PageValue, pageValueOf } from "./clear.ts";
import type { EditHistory, RecordedChange } from "./history.ts";
import { bandsChanged, cutOtherwise, lostTokens, madeWith, withLost } from "./stale.ts";
import { visibleShadows } from "./verify.ts";

/**
 * The code changing under edits not sent yet: a git sync, another branch, a
 * hand edit, an agent's chat. Pilot isn't told; it compares what the page
 * says now with what it said when the edit was made (`was`, `from`).
 * - `same`: nothing about it changed (or it's only written another way).
 * - `inCode`: the code gives the designer's value now. Nothing left to send.
 * - `clash`: the code has another value than the one the designer changed.
 */
export type Drift = "same" | "inCode" | "clash";

/** How `change` stands against the page now, with what the page gives (`now`: what `was` or `from` would be, made now). */
export function driftOf(history: EditHistory, change: RecordedChange): { drift: Drift; now?: Pick<RecordedChange, "was" | "from" | "made">; lost?: boolean } {
  const lost = !!lostTokens(change.element, change.made);
  const found = compared(history, lost ? { ...change, value: withLost(change.value, change.made) } : change);
  const now = found.now && { ...found.now, made: madeWith(change.element, change, !!change.made?.layout) };
  return { drift: found.drift, ...(now ? { now } : {}), ...(lost ? { lost } : {}) };
}

function compared(history: EditHistory, change: RecordedChange): { drift: Drift; now?: Pick<RecordedChange, "was" | "from"> } {
  const { element, property, value } = change;
  const name = attributeOf(property);
  const run = textRunOf(property);
  if (name || run !== null) {
    if (change.from === undefined) return { drift: "same" };
    // Cut up otherwise (`the <b>week</b>`): its runs aren't the words the designer edited.
    if (run !== null && cutOtherwise(element, change.made)) {
      const whole = normalizeText(pageTextContent(element));
      return { drift: whole === normalizeText(value) ? "inCode" : "clash", now: { from: whole } };
    }
    const own = name ? pageAttribute(element, name) : history.pageText(element, run ?? 0);
    const now = name ? (own === null ? "" : attributeValue(own)) : (own ?? "");
    const says = (v: string) => (name === "src" ? v : normalizeText(v));
    if (says(now) === says(change.from)) return { drift: "same" };
    const taken = name === "src" ? sameImage(now, value) : says(now) === says(value);
    return { drift: taken ? "inCode" : "clash", now: { from: now } };
  }
  // Read with nothing of Pilot's on the page.
  const page = history.probe([], () => pageValueOf(element, property, change));
  if (change.removal) {
    if (!page) return { drift: "inCode" };
    return { drift: page.value === change.removal.from ? "same" : "clash" };
  }
  // Saved before Pilot kept it.
  if (change.was === undefined) return { drift: "same" };
  // The same base value, and another for some widths (`md:p-8` added): the code changed it too.
  const same = { drift: bandsChanged(element, change) ? ("clash" as const) : ("same" as const), now: { was: page } };
  if ((page?.value ?? null) === (change.was?.value ?? null)) return same;
  if (!page) return { drift: "clash", now: { was: null } };
  const [before, now, mine] = looks(history, change, [change.was, page, { value }]);
  if (now === before) return same;
  return { drift: now === mine ? "inCode" : "clash", now: { was: page } };
}

/**
 * What each value comes to on the element, to compare them however they're written (`p-7`, `1.75rem`, `28px`), for any
 * width or state: each is put on the element as it is. Its transitions are off meanwhile (a value read mid-transition
 * is the one before), and back once it has its real values again, so nothing moves.
 */
function looks(history: EditHistory, { element, property }: RecordedChange, values: Array<Pick<PageValue, "value"> | null>): Array<string | null> {
  const at = { element, path: "", target: { selector: "", path: "", tag: "", classes: [] } };
  const still = { ...at, property: "transition", value: "none" };
  const read = () => {
    const value = getComputedStyle(element).getPropertyValue(property).trim();
    return property === "filter" ? withoutMotionBlur(value) : value;
  };
  const out = values.map((v) => {
    if (!v) return null;
    const look = history.probe([still, { ...at, property, value: v.value }], read);
    return property === "box-shadow" || property === "text-shadow" ? visibleShadows(look) : look;
  });
  history.probe([...history.changes().filter((c) => c.element === element), still], read);
  return out;
}

/** Tells, cheaply, whether the page may give these changes other values than when last asked. */
export function driftStamp(history: EditHistory, changes: readonly RecordedChange[]): string {
  const elements = [...new Set(changes.map((c) => c.element))];
  return [
    ...elements.map((e) => `${cssStamp(e)}|${e.getAttribute("style") ?? ""}`),
    ...changes.map((c) => {
      const name = attributeOf(c.property);
      const run = textRunOf(c.property);
      const own = name ? pageAttribute(c.element, name) : run !== null ? history.pageText(c.element, run) : "";
      return `${elements.indexOf(c.element)}|${c.property}|${c.value}|${own}|${c.rebase ?? ""}`;
    }),
  ].join("\n");
}
