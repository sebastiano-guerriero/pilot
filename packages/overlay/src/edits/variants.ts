import { SYSTEM_LEVELS, type SystemLevel, type Variant } from "@pilot/protocol";
import type { EditableElement } from "../dom/target.ts";
import { normalizeText, textProperty, textRuns } from "../dom/text.ts";
import type { EditHistory } from "./history.ts";
import { applyChange } from "./reach.ts";

/**
 * The versions a `variants` job proposes (Job.variants) are shown as Pilot's own changes: switching to one is one
 * undo step that takes back what the version shown before set (Pilot's value dropped) and sets this one's, each
 * change tagged with its version (`<job id>:<index>`, Entry.variant). Its values go where the designer's would at
 * this width (applyChange, no chip), or to the widths the agent gave; its texts are found by their text on the page.
 * Once shown, a version is ordinary edits: the designer tweaks it, Send sends it, undo takes it back.
 */
export interface ShowVariant {
  jobId: string;
  variants: readonly Variant[];
  /** The version to show; null: the original (what the page had before any version). */
  index: number | null;
  /** The element numbered `n` in the job's prompt (1: its target), or null when it isn't on the page. */
  elementAt: (n: number) => EditableElement | null;
  /** The window's width: where a change without widths goes (see applyChange). */
  width: number;
}

/** What showing a version did: its changes that couldn't be shown (no such element, a value the browser rejects, a text not on the page). */
export interface Shown {
  skipped: number;
}

/** One problem Pilot's checks find in a copy of the page with a version: `key` tells the same problem apart in each. */
export interface CheckProblem {
  key: string;
  text: string;
}

/**
 * The key of a problem Pilot's checks found, from its words: without its widths and numbers, so the same problem
 * measured a little differently in another version (`spills 63px` at 768px, `spills 79px` at 768 and 1024px) is the
 * same problem, not one fixed and one added.
 */
export function problemKey(kind: string, text: string): string {
  return `${kind}:${text.replace(/\bat [\d,\sand]+px\b/g, "").replace(/-?\d+(\.\d+)?/g, "#")}`;
}

/**
 * A version's problems against the original's: what it adds (the original doesn't have them) and what it fixes
 * (the original's it doesn't have). How the thread says a version's checks: the original is the reference.
 */
export function compareProblems(original: readonly CheckProblem[], version: readonly CheckProblem[]): { adds: CheckProblem[]; fixes: CheckProblem[] } {
  const had = new Set(original.map((p) => p.key));
  const has = new Set(version.map((p) => p.key));
  return { adds: version.filter((p) => !had.has(p.key)), fixes: original.filter((p) => !has.has(p.key)) };
}

/** The variant tag of a job's version (Entry.variant). */
export function variantTag(jobId: string, index: number): string {
  return `${jobId}:${index}`;
}

export function showVariant(history: EditHistory, show: ShowVariant): Shown {
  const { jobId, variants, index, elementAt, width } = show;
  const variant = index === null ? undefined : variants[index];
  if (index !== null && !variant) return { skipped: 0 };
  if (history.variantOn(jobId) === index) return { skipped: 0 };
  const tag = index === null ? undefined : variantTag(jobId, index);
  const before = history.changes().filter((c) => c.variant?.startsWith(`${jobId}:`));
  const gesture = {};
  let skipped = 0;
  history.batch(() => {
    // First what the version shown before set, so this one's values replace those entries in the same step.
    // Tagged as the version they take back (a "" never counts as shown, EditHistory.variantOn): a later value clears them.
    for (const old of before) history.apply(old.element, old.property, "", gesture, { widths: old.widths, states: old.states, condition: old.condition ?? null, variant: old.variant });
    if (!variant || !tag) return;
    for (const change of variant.changes) {
      const element = elementAt(change.element);
      if (!element || !supports(change.property, change.value) || undefinedVariable(element, change.value)) {
        skipped++;
        continue;
      }
      applyChange(history, element, change.property, change.value, gesture, {
        chip: change.widths ? { ...change.widths } : null,
        states: change.states,
        width,
        variant: tag,
      });
    }
    for (const text of variant.texts ?? []) {
      const root = elementAt(text.element);
      const at = root ? runWithText(history, root, text.from) : null;
      if (!at) {
        skipped++;
        continue;
      }
      history.apply(at.element, textProperty(at.run), text.to, gesture, { from: history.pageText(at.element, at.run), variant: tag });
    }
  });
  return { skipped };
}

/** Whether the browser takes the value for the property (custom properties take anything). */
function supports(property: string, value: string): boolean {
  if (property.startsWith("--")) return true;
  return typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports(property, value);
}

/**
 * A variable in `value` with no fallback that `element` doesn't have (`var(--radius-3xl)` where Tailwind v4 didn't
 * output it): the value would show as nothing, so it isn't shown, and counted. The prompt asks for fallbacks.
 */
function undefinedVariable(element: Element, value: string): boolean {
  const names = [...value.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1] as string);
  if (!names.length) return false;
  const style = getComputedStyle(element);
  return names.some((name) => !style.getPropertyValue(name).trim());
}

/** The text run of `root` or an element inside it whose page text is `text` (normalized), first in document order. */
function runWithText(history: EditHistory, root: EditableElement, text: string): { element: EditableElement; run: number } | null {
  const wanted = normalizeText(text);
  for (const element of [root, ...root.querySelectorAll<EditableElement>("*")]) {
    const runs = textRuns(element).length;
    for (let run = 0; run < runs; run++) if (normalizeText(history.pageText(element, run)) === wanted) return { element, run };
  }
  return null;
}

/** A version's letter: A, B, C. */
export function variantLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/** Where the designer's level for pilot-variants is kept: per site (localStorage is per origin), so per project. */
const LEVEL_KEY = "pilot:variants-level";

/** The level the designer set last for pilot-variants on this site (`stretch` when none). */
export function variantLevel(): SystemLevel {
  try {
    const saved = localStorage.getItem(LEVEL_KEY);
    return SYSTEM_LEVELS.includes(saved as SystemLevel) ? (saved as SystemLevel) : "stretch";
  } catch {
    return "stretch";
  }
}

export function setVariantLevel(level: SystemLevel): void {
  try {
    localStorage.setItem(LEVEL_KEY, level);
  } catch {
    // Not kept: the next one starts at the default.
  }
}

/** The level's name in the reply box. */
export const LEVEL_NAMES: Record<SystemLevel, string> = { system: "Your system", stretch: "Stretch it", explore: "Explore" };
