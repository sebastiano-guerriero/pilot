import { attributeOf } from "../dom/attributes.ts";
import { textRunOf } from "../dom/text.ts";

/**
 * How many changes, in words, said with what they are: "3 style changes",
 * "1 text change", "2 style changes and 1 text change". Never a bare
 * "3 changes": the designer reads what kind they are at a glance.
 */
export interface ChangeCounts {
  /** CSS properties set or removed. */
  styles: number;
  /** Texts edited in place. */
  texts: number;
  /** An image's `src` and `alt` (the Image section). */
  images?: number;
}

export function changesLabel(counts: ChangeCounts | number): string {
  const { styles, texts, images = 0 } = typeof counts === "number" ? { styles: counts, texts: 0 } : counts;
  const part = (n: number, kind: string) => `${n} ${kind} ${n === 1 ? "change" : "changes"}`;
  const parts = [styles && part(styles, "style"), texts && part(texts, "text"), images && part(images, "image")].filter((p): p is string => !!p);
  if (!parts.length) return part(0, "style");
  return parts.length > 2 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts.join(" and ");
}

/**
 * The edits that went with a message, in its thread: what kinds, no count ("+ style changes", "+ style and text
 * changes"), on a line of its own above what was written (the owner's design, 2026-12-17: the counted chip read as
 * one more thing to act on, and repeated what the composer had said).
 */
export function sentChangesLabel(counts: ChangeCounts | number): string {
  const { styles, texts, images = 0 } = typeof counts === "number" ? { styles: counts, texts: 0 } : counts;
  const kinds = [styles && "style", texts && "text", images && "image"].filter((k): k is string => !!k);
  const named = kinds.length > 2 ? `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}` : kinds.join(" and ") || "style";
  return `+ ${named} changes`;
}

/** A history change to an element's text (`text`, `text:1`: see textProperty), not to its style. */
export function isTextChange(property: string): boolean {
  return textRunOf(property) !== null;
}

/** Counts of recorded changes, by what they change. */
export function countChanges(changes: ReadonlyArray<{ property: string }>): ChangeCounts {
  const texts = changes.filter((c) => isTextChange(c.property)).length;
  const images = changes.filter((c) => attributeOf(c.property)).length;
  return { styles: changes.length - texts - images, texts, ...(images ? { images } : {}) };
}
