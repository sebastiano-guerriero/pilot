import { describe, expect, it } from "vitest";
import type { CommentThread, JobRecord, PilotSession, Stuck } from "../bridge/session.ts";
import { cueFor, cueState, watchCues } from "./cues.ts";

const job = (id: string, extra: Partial<JobRecord> = {}): JobRecord =>
  ({ id, status: "working", createdAt: "", changeSet: {} as JobRecord["changeSet"], ...extra }) as JobRecord;

const thread = (id: string, messages: CommentThread["messages"]): CommentThread => ({ id, target: {} as CommentThread["target"], messages });

const stuck = (jobs: string[]): Stuck => ({ kind: "offline", title: "", detail: "", jobs });

const state = (jobs: JobRecord[] = [], threads: CommentThread[] = [], s: Stuck | null = null) => cueState({ jobs, threads, stuck: s });

describe("cueFor", () => {
  it("plays sent for a new job, and nothing for no change", () => {
    const before = state();
    const after = state([job("a")]);
    expect(cueFor(before, after, new Set())).toBe("sent");
    expect(cueFor(after, state([job("a")]), new Set())).toBeNull();
  });

  it("plays done when a job is checked", () => {
    expect(cueFor(state([job("a", { status: "done" })]), state([job("a", { status: "done", checked: true })]), new Set())).toBe("done");
  });

  it("plays reply for the agent's message, and no done after it for the same job", () => {
    const replied = new Set<string>();
    const asked = [thread("t", [{ from: "designer", text: "x", at: "1", jobId: "a" }])];
    const answered = [thread("t", [...(asked[0] as CommentThread).messages, { from: "agent", text: "Done.", at: "2", replyTo: "a" }])];
    expect(cueFor(state([job("a")], asked), state([job("a", { status: "done" })], answered), replied)).toBe("reply");
    expect(cueFor(state([job("a", { status: "done" })], answered), state([job("a", { status: "done", checked: true })], answered), replied)).toBeNull();
  });

  it("doesn't take Pilot's own notes in a thread for a reply", () => {
    const before = [thread("t", [{ from: "designer", text: "x", at: "1", jobId: "a" }])];
    const stopped = [thread("t", [...(before[0] as CommentThread).messages, { from: "agent", text: "Stopped.", at: "2", replyTo: "a", stopped: true }])];
    expect(cueFor(state([job("a")], before), state([job("a")], stopped), new Set())).toBeNull();
  });

  it("plays stuck once something is stuck with jobs waiting, over anything else in the same change", () => {
    expect(cueFor(state([job("a")]), state([job("a"), job("b")], [], stuck(["a", "b"])), new Set())).toBe("stuck");
    // Pilot not running, with nothing sent: nothing to hear.
    expect(cueFor(state(), state([], [], stuck([])), new Set())).toBeNull();
    // Still stuck: once.
    expect(cueFor(state([job("a")], [], stuck(["a"])), state([job("a")], [], stuck(["a"])), new Set())).toBeNull();
  });

  it("says a failed run's message as stuck, not as a reply", () => {
    const before = [thread("t", [{ from: "designer", text: "x", at: "1", jobId: "a" }])];
    const failed = [thread("t", [...(before[0] as CommentThread).messages, { from: "agent", text: "Couldn't run", at: "2", replyTo: "a" }])];
    const error = { title: "", detail: "" } as JobRecord["error"];
    expect(cueFor(state([job("a")], before), state([job("a", { status: "done", error })], failed), new Set())).toBeNull();
  });
});

describe("watchCues", () => {
  // A session that changes when told: its jobs, threads and stuck, and its listeners.
  const fakeSession = (jobs: JobRecord[], threads: CommentThread[]) => {
    const listeners = new Set<() => void>();
    const session = {
      jobs,
      threads,
      stuck: null as Stuck | null,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const change = (next: Partial<typeof session>) => {
      Object.assign(session, next);
      for (const listener of listeners) listener();
    };
    return { session: session as unknown as PilotSession, change };
  };

  it("says each change's cue from now on, with the threads the agent wrote in, not what was there when it started, until stopped", () => {
    const asked = [thread("t", [{ from: "designer", text: "x", at: "1", jobId: "a" }])];
    const earlier = [thread("u", [{ from: "agent", text: "Restored.", at: "0", replyTo: "z" }])];
    const { session, change } = fakeSession([job("a")], [...earlier, ...asked]);
    const cues: string[] = [];
    const stop = watchCues(session, (cue, threads) => cues.push(threads.length ? `${cue} in ${threads.join(", ")}` : cue));
    change({ jobs: [job("a")] });
    expect(cues).toEqual([]);
    const answered = thread("t", [...(asked[0] as CommentThread).messages, { from: "agent", text: "Which one?", at: "2", replyTo: "a" }]);
    change({ jobs: [job("a", { status: "done" })], threads: [...earlier, answered] });
    expect(cues).toEqual(["reply in t"]);
    stop();
    change({ jobs: [job("a", { status: "done" }), job("b")] });
    expect(cues).toEqual(["reply in t"]);
  });
});
