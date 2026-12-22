import { Icon } from "../Icon/Icon.tsx";
import { Loader } from "../Loader/Loader.tsx";

/** What's going on on an element, for its row in a list of elements. */
export interface RowMark {
  /** It has an unresolved comment thread. */
  comment?: boolean;
  /** A job is on it: running, or stuck (PilotSession.stuck). */
  job?: "running" | "stuck";
  /** What of it is about its ::before or ::after, on that row too: a comment written with it selected, edits to it. */
  pseudos?: Partial<Record<"::before" | "::after", RowMark>>;
}

/** A mark in words, for screen readers: ", comment, job running". */
export function rowMarkText({ comment, job }: RowMark = {}): string {
  return `${comment ? ", comment" : ""}${job ? `, job ${job}` : ""}`;
}

/**
 * The icons an element has on its corner, smaller, on its row in the DOM
 * tree and in the elements-under-the-pointer menu: on the page, those of
 * elements as large as each other cover one another. A comment's icon, a
 * job's loader (the red warning when it's stuck), the loader on the far right
 * as there. At the row's right end: in the menu, the row's text is cut before
 * them; in the tree, which scrolls sideways, it fades out under them (DomTree.css).
 */
export function RowMarks({ mark }: { mark?: RowMark }) {
  if (!mark?.comment && !mark?.job) return null;
  return (
    <span class="row-marks" aria-hidden="true">
      {mark.comment && <Icon name="thread" />}
      {mark.job === "running" && <Loader size={10} />}
      {mark.job === "stuck" && <Icon name="warning" class="stuck" />}
    </span>
  );
}
