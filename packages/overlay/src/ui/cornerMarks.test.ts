// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { CommentThread, JobRecord } from "../bridge/session.ts";
import { cornerMarks } from "./cornerMarks.ts";

const element = document.createElement("div");
const job = (patch: Partial<JobRecord> = {}) => ({ id: "j1", status: "done", createdAt: "", changeSet: {}, ...patch }) as JobRecord;
const thread = (from: "designer" | "agent") =>
  ({ id: "t1", target: {}, messages: [{ from: "designer", text: "make it blue", jobId: "j1" }, ...(from === "agent" ? [{ from: "agent", text: "Done" }] : [])] }) as unknown as CommentThread;

const marksFor = (loader: JobRecord | null, t: CommentThread, stuck = false) =>
  cornerMarks({
    loaders: loader ? [{ element, job: loader }] : [],
    threads: [t],
    threadJob: () => loader,
    threadElement: () => element,
    isStuck: () => stuck,
  });

describe("cornerMarks", () => {
  it("the agent replied but Pilot is still checking (the loader spins): no comment icon yet; it waits", () => {
    const { marks, waiting } = marksFor(job({ status: "done" }), thread("agent"));
    expect(marks.get(element)).toEqual({ job: expect.objectContaining({ id: "j1" }) });
    expect([...waiting]).toEqual(["t1"]);
  });

  it("checked (the loader gone): the comment icon shows", () => {
    const { marks, waiting } = marksFor(null, thread("agent"));
    expect(marks.get(element)?.thread?.id).toBe("t1");
    expect(waiting.size).toBe(0);
  });

  it("with the agent (no reply yet): only the loader, as before", () => {
    const { marks, waiting } = marksFor(job({ status: "working" }), thread("designer"));
    expect(marks.get(element)?.thread).toBeUndefined();
    expect(waiting.size).toBe(0);
  });

  it("two threads on one element: one icon, the first that needs the designer (the one its click opens)", () => {
    const quiet = { ...thread("designer"), id: "t0" } as CommentThread;
    const reply = { ...thread("agent"), id: "t1" } as CommentThread;
    const later = { ...thread("agent"), id: "t2" } as CommentThread;
    const { marks } = cornerMarks({ loaders: [], threads: [quiet, reply, later], threadJob: () => null, threadElement: () => element, isStuck: () => false });
    expect(marks.get(element)?.thread?.id).toBe("t1");
  });

  it("stuck: the comment icon shows beside the warning, its thread says what to do", () => {
    const { marks } = marksFor(job({ status: "done" }), thread("agent"), true);
    expect(marks.get(element)?.thread?.id).toBe("t1");
  });
});
