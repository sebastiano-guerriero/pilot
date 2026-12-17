import { type CommentThread, type JobRecord, needsYou } from "../bridge/session.ts";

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
