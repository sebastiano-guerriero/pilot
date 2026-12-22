import type { RecordedChange } from "../edits/history.ts";
import { type CommentThread, type JobRecord, needsYou } from "../bridge/session.ts";
import type { RowMark } from "./components/RowMarks/RowMarks.tsx";

/** What shows on an element's top-right corner: a job's loader, a thread's comment icon. */
export interface CornerMark {
  job?: JobRecord;
  thread?: CommentThread;
}

interface Sources {
  /** The jobs shown as loaders, on their elements (PilotSession.busy, less those awaiting an answer). */
  loaders: Iterable<{ element: Element; job: JobRecord }>;
  threads: Iterable<CommentThread>;
  threadJob: (thread: CommentThread) => JobRecord | null | undefined;
  threadElement: (thread: CommentThread) => Element | null | undefined;
  /** Whether a job is stuck (PilotSession.stuck): its loader is a warning then. */
  isStuck: (job: JobRecord) => boolean;
}

/**
 * The marks on elements' corners, and the threads whose comment icon waits behind a loader.
 *
 * - A job's loader, on its element.
 * - An unresolved thread's comment icon, unless its comment is with the agent (its loader says so then).
 * - While a loader is on the element, the comment icon waits for it to go: the agent's reply comes before Pilot has
 *   checked its changes on the page, and the icon beside the still-spinning loader read as done (the owner's call,
 *   2026-12-14). Not behind a stuck job's warning: the thread says what to do then.
 */
export function cornerMarks({ loaders, threads, threadJob, threadElement, isStuck }: Sources): {
  marks: Map<Element, CornerMark>;
  waiting: Set<string>;
} {
  const marks = new Map<Element, CornerMark>();
  const waiting = new Set<string>();
  for (const { element, job } of loaders) marks.set(element, { job });
  for (const thread of threads) {
    const job = threadJob(thread);
    if (job && job.status !== "cancelled" && !job.checked && !needsYou(thread)) continue; // with the agent
    const element = threadElement(thread);
    if (!element) continue;
    const loader = marks.get(element)?.job;
    if (loader && !isStuck(loader)) {
      waiting.add(thread.id);
      continue;
    }
    // One icon per element: the thread its click opens (PilotSession.threadFor), the first that needs the designer, else the first.
    const shown = marks.get(element)?.thread;
    if (shown && (needsYou(shown) || !needsYou(thread))) continue;
    marks.set(element, { ...marks.get(element), thread });
  }
  return { marks, waiting };
}

/**
 * The marks in the order they're drawn, the last on top: elements as large as each other (a card and the layer that
 * fills it) have their icons on one spot. A job's loader is over every comment, wherever its element is, so what's
 * being changed always shows (the owner's call, 2026-12-22); then as the elements are, a later one or one inside
 * over the others.
 */
export function stacked(marks: ReadonlyMap<Element, CornerMark>): Array<[Element, CornerMark]> {
  return [...marks].sort(([a, x], [b, y]) => {
    if (!!x.job !== !!y.job) return x.job ? 1 : -1;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

/**
 * The same, on the elements' rows in the DOM tree and the elements menu (RowMarks): every unresolved thread, with the
 * agent or not, beside the job's loader. What's about an element's ::before or ::after is on that row too (the owner's
 * ask, 2026-12-22): a comment written with it selected, a job with edits to it. The element's own row has it all: on
 * the page, its corner does.
 */
export function rowMarks({
  marks,
  threads,
  threadElement,
  isStuck,
  changesOf,
}: Pick<Sources, "threads" | "threadElement" | "isStuck"> & {
  marks: ReadonlyMap<Element, CornerMark>;
  /** The changes a job has (EditHistory.changes). */
  changesOf: (job: JobRecord) => ReadonlyArray<Pick<RecordedChange, "element" | "states">>;
}): Map<Element, RowMark> {
  const rows = new Map<Element, RowMark>();
  const add = (element: Element, mark: Pick<RowMark, "comment" | "job">, pseudos: Iterable<"before" | "after">) => {
    const row = rows.get(element) ?? {};
    const on = { ...row.pseudos };
    for (const pseudo of pseudos) on[`::${pseudo}`] = { ...on[`::${pseudo}`], ...mark };
    rows.set(element, { ...row, ...mark, ...(Object.keys(on).length ? { pseudos: on } : {}) });
  };
  for (const [element, { job }] of marks) {
    if (!job) continue;
    const pseudos = new Set<"before" | "after">();
    for (const change of changesOf(job)) {
      if (change.element !== element) continue;
      for (const state of change.states ?? []) if (state === "before" || state === "after") pseudos.add(state);
    }
    const { request } = job.changeSet;
    const asked = request?.kind === "comment" ? request.thread.at(-1)?.pseudo : undefined;
    if (asked) pseudos.add(asked);
    add(element, { job: isStuck(job) ? "stuck" : "running" }, pseudos);
  }
  for (const thread of threads) {
    const element = threadElement(thread);
    if (element) add(element, { comment: true }, thread.messages.flatMap((m) => (m.pseudo ? [m.pseudo] : [])));
  }
  return rows;
}
