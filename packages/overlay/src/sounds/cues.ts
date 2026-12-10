import type { CommentThread, JobRecord, PilotSession, Stuck } from "../bridge/session.ts";
import type { SoundName } from "./synth.ts";

// Which moment plays which sound (mountPilot({ sounds: true })). Read off the session's state each time it
// changes, never from inside its logic: the jobs and threads stay as they are, and the sounds can't change them.

/** What the sounds compare between two changes of the session: plain data. */
export interface CueState {
  jobs: Map<string, { checked: boolean; error: boolean }>;
  /** The agent's messages in the threads, by `thread id:time`, with their thread and the job each answers. */
  replies: Map<string, { thread: string; job?: string }>;
  /** Whether something is stuck with jobs waiting (Stuck), as the toolbar says it. */
  stuck: boolean;
}

export function cueState(session: { jobs: JobRecord[]; threads: CommentThread[]; stuck: Stuck | null }): CueState {
  const jobs = new Map(session.jobs.map((j) => [j.id, { checked: !!j.checked, error: !!j.error }]));
  const replies: CueState["replies"] = new Map();
  for (const thread of session.threads) {
    for (const m of thread.messages) {
      // Pilot's own note when the designer stopped a job, and the early `/props` list, aren't the agent answering.
      if (m.from === "agent" && !m.stopped && !m.early) replies.set(`${thread.id}:${m.at}`, { thread: thread.id, ...(m.replyTo ? { job: m.replyTo } : {}) });
    }
  }
  return { jobs, replies, stuck: !!session.stuck?.jobs.length };
}

/** The handoff's sounds (the wheel's clicks are the UI's own, ScrubHandle). */
export type Cue = Extract<SoundName, "stuck" | "reply" | "done" | "sent">;

/** The strongest first: when one change has several, the strongest plays. */
const RANK: Record<Cue, number> = { stuck: 3, reply: 2, done: 1, sent: 0 };

/**
 * The sound for what changed from `before` to `after`, or null. `replied` holds the jobs the agent answered in
 * a thread, and is updated: a comment's or a task's job replies, then is checked, and its reply was the sound.
 * - stuck: something became stuck with jobs waiting (Pilot not running, the agent failed or went quiet);
 * - reply: the agent wrote in a thread (its answer, a question, versions to try): the designer's turn;
 * - done: a job was checked and its changes are in the code;
 * - sent: a job went (Send, a comment, a task).
 */
export function cueFor(before: CueState, after: CueState, replied: Set<string>): Cue | null {
  const cues: Cue[] = [];
  if (after.stuck && !before.stuck) cues.push("stuck");
  for (const { job } of newReplies(before, after)) {
    if (job) replied.add(job);
    cues.push("reply");
  }
  for (const [id, job] of after.jobs) {
    const was = before.jobs.get(id);
    if (!was) {
      cues.push("sent");
      continue;
    }
    if (job.checked && !was.checked && !replied.has(id)) cues.push("done");
  }
  // Jobs gone from the list: forget them.
  for (const id of replied) if (!after.jobs.has(id)) replied.delete(id);
  return cues.reduce<Cue | null>((best, cue) => (best === null || RANK[cue] > RANK[best] ? cue : best), null);
}

/**
 * The agent's messages in `after` that weren't in `before`: its answers, questions, versions to try (a failed
 * run's message is said as stuck, not here).
 */
export function newReplies(before: CueState, after: CueState): Array<{ thread: string; job?: string }> {
  return [...after.replies].filter(([key, r]) => !before.replies.has(key) && !(r.job && after.jobs.get(r.job)?.error)).map(([, r]) => r);
}

/** How close two sounds may come: a weaker one within this of the last is dropped (a Done, then held changes going). */
const GAP_MS = 600;

/**
 * Calls `on` with the cue of each change of the session (cueFor), from now on: what was there when it starts
 * (after a reload: the jobs and threads restored) is no cue, with the threads the agent wrote in (`newReplies`).
 * The sounds, and the comment icon on those threads' elements (it wiggles on a reply, sounds on or not). Returns
 * the stop.
 */
export function watchCues(session: PilotSession, on: (cue: Cue, replied: string[]) => void): () => void {
  let state = cueState(session);
  const replied = new Set<string>();
  return session.subscribe(() => {
    const next = cueState(session);
    const cue = cueFor(state, next, replied);
    // The threads it wrote in (with a stuck in the same change too).
    const threads = [...new Set(newReplies(state, next).map((r) => r.thread))];
    state = next;
    if (cue) on(cue, threads);
  });
}

/** Plays the session's sounds while `enabled()` (Pilot running, hidden or not: not after Quit). Returns the stop. */
export function playCues(session: PilotSession, play: (name: Cue) => void, enabled: () => boolean): () => void {
  let last: { name: Cue; at: number } | null = null;
  return watchCues(session, (cue) => {
    if (!enabled()) return;
    const now = Date.now();
    if (last && now - last.at < GAP_MS && RANK[cue] <= RANK[last.name]) return;
    last = { name: cue, at: now };
    play(cue);
  });
}
