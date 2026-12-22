// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { RecordedChange } from "../edits/history.ts";
import type { CommentThread, JobRecord } from "../bridge/session.ts";
import { type CornerMark, cornerMarks, rowMarks, stacked } from "./cornerMarks.ts";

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

describe("stacked", () => {
  const card = document.createElement("a");
  const photo = document.createElement("img");
  const layer = document.createElement("div");
  card.append(photo, layer);
  const order = (marks: Array<[Element, CornerMark]>) => stacked(new Map(marks)).map(([e]) => e);
  const comment = { thread: thread("agent") };

  it("comments as their elements are: a later one, or one inside, on top", () => {
    expect(order([[layer, comment], [card, comment], [photo, comment]])).toEqual([card, photo, layer]);
  });

  it("a job's loader on top of every comment, even with its element below", () => {
    expect(order([[card, { job: job() }], [layer, comment], [photo, comment]])).toEqual([photo, layer, card]);
    expect(order([[layer, { job: job() }], [card, { job: job(), ...comment }], [photo, comment]])).toEqual([photo, card, layer]);
  });
});

describe("rowMarks", () => {
  const rows = (j: JobRecord | null, t: CommentThread | null, changes: Array<Pick<RecordedChange, "element" | "states">> = []) =>
    rowMarks({
      marks: new Map(j ? [[element, { job: j }]] : []),
      threads: t ? [t] : [],
      threadElement: () => element,
      isStuck: () => false,
      changesOf: () => changes,
    }).get(element);
  const about = (pseudo: "before" | "after") => ({ ...thread("agent"), messages: [{ from: "designer", text: "softer", at: "", pseudo }] }) as CommentThread;

  it("on the element: its thread and its job, nothing on its ::before and ::after", () => {
    expect(rows(job(), thread("agent"), [{ element, states: ["hover"] }])).toEqual({ job: "running", comment: true });
  });

  it("a comment written with the ::before selected is on its row too", () => {
    expect(rows(null, about("before"))).toEqual({ comment: true, pseudos: { "::before": { comment: true } } });
  });

  it("a job's edits to the ::after, and the job of a comment on the ::before, are on their rows too; another element's aren't", () => {
    expect(rows(job(), null, [{ element, states: ["after", "hover"] }, { element: document.createElement("p"), states: ["before"] }])).toEqual({
      job: "running",
      pseudos: { "::after": { job: "running" } },
    });
    const t = about("before");
    const asked = job({ changeSet: { request: { kind: "comment", thread: t.messages } } } as unknown as Partial<JobRecord>);
    expect(rows(asked, t)).toEqual({ job: "running", comment: true, pseudos: { "::before": { job: "running", comment: true } } });
  });
});
