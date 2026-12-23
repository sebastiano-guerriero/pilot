// @vitest-environment happy-dom
import { BRIDGE_VERSION, type Job, type PageEvent } from "@pilot/protocol";
import { watchCues } from "../sounds/cues.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeElement, findTarget, uniqueSelector } from "../dom/target.ts";
import { EditHistory } from "../edits/history.ts";
import { inlinePreview } from "../test/inlinePreview.ts";
import { DEFAULT_BRIDGE_URL, olderHub } from "./client.ts";
import { WebFonts } from "../dom/webFonts.ts";
import { ALLOWED_NOTE, inside, PilotSession, QUIET_MS, timings } from "./session.ts";

// The instance's props, as the framework would give them (componentProps reads React's or Vue's internals).
const instance = vi.hoisted(() => ({ props: null as Record<string, string | number | boolean> | null }));
vi.mock("../dom/component.ts", async (actual) => {
  const real = await actual<typeof import("../dom/component.ts")>();
  return { ...real, componentProps: () => (instance.props ? { component: "ProductCard", props: instance.props, usedIn: "src/App.jsx" } : null) };
});

// The width checks load the page in frames: the test DOM has no layout, so they're stubbed.
const widths = vi.hoisted(() => ({
  snapshots: 0,
  checks: [] as Array<{ problems: number }>,
}));
vi.mock("../checks/widths.ts", async (actual) => {
  const real = await actual<typeof import("../checks/widths.ts")>();
  return {
    ...real,
    snapshotAt: async () => {
      widths.snapshots++;
      return { width: 1024, elements: [] };
    },
    checkWidths: async (_url: string, selector: string, ws: number[], designerWidth: number) => {
      const problems = widths.checks.shift()?.problems ?? 0;
      return {
        selector,
        designerWidth,
        widths: ws.map((width) => ({ width, found: true, issues: problems && width === 375 ? ["`div` sticks out of the viewport by 40px."] : [], notes: [] })),
        problems,
        source: "copy",
      };
    },
  };
});

// Pilot's stress test and audit lay the page out in a frame: stubbed, each call taking the next result.
const tests = vi.hoisted(() => ({
  stress: [] as Array<{ lines: string[]; count: number; kinds: string[]; tested: string }>,
  audits: [] as Array<{ problems: Array<{ key: string; text: string }>; tested: string; boxes: Record<string, Record<string, [number, number, number, number]>>; labels: Record<string, string> }>,
}));
vi.mock("../checks/stress.ts", () => ({ stressTest: async () => tests.stress.shift() ?? null }));
vi.mock("../checks/a11y.ts", async (actual) => {
  const real = await actual<typeof import("../checks/a11y.ts")>();
  return { ...real, auditAccessibility: async () => tests.audits.shift() ?? null };
});

// Pilot's review measures layout: stubbed, each call taking the next result (none left: no problems).
const craft = vi.hoisted(() => ({ results: [] as Array<Array<{ key: string; text: string }>>, calls: 0 }));
vi.mock("../checks/craft.ts", () => ({
  craftProblems: () => {
    craft.calls++;
    return craft.results.shift() ?? [];
  },
}));

// The test DOM can't draw: no picture, unless a test gives one (pictureOf).
vi.mock("../dom/picture.ts", () => ({ elementPicture: async () => null }));
const drawn: Array<{ selector: string; look: unknown; html?: string }> = [];
vi.mock("../dom/look.ts", () => ({
  drawLook: async (selector: string, look: { width?: number }, _url: string, html?: string) => {
    drawn.push({ selector, look, ...(html ? { html } : {}) });
    return { png: new Blob(["png"]), ...(look.width ? { notes: [`${look.width}px: \`ul\` sticks out of the viewport 12px on the right.`] } : {}) };
  },
}));

/** A stand-in for the browser's EventSource: the test plays the hub. */
class FakeEventSource {
  static last: FakeEventSource | null = null;
  readonly OPEN = 1;
  readyState = 1;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  emit(event: PageEvent) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
  close() {
    this.readyState = 2;
  }
}

let el: HTMLElement;
let sheet: HTMLStyleElement;
let history: EditHistory;
let posts: Array<{ url: string; body: Record<string, unknown> }>;
let launched: number;
const agent = { id: "a", label: "Claude Code · app" };

function session(project?: string, webFonts?: WebFonts) {
  const s = new PilotSession(history, { bridge: "http://hub", onLaunch: () => launched++, project, ...(webFonts ? { webFonts } : {}) });
  (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
  s.start();
  return s;
}
const hub = () => FakeEventSource.last as FakeEventSource;
const job = (patch: Partial<Job> & { id: string }): Job => ({
  origin: "http://localhost:3000",
  changeSet: { id: patch.id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] },
  status: "queued",
  createdAt: "",
  updatedAt: "",
  ...patch,
});

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  sheet = document.createElement("style");
  sheet.textContent = ".card { padding-top: 10px; }";
  document.head.append(sheet);
  el = document.createElement("div");
  el.className = "card";
  document.body.append(el);
  history = new EditHistory(inlinePreview());
  posts = [];
  launched = 0;
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    posts.push({ url, body: JSON.parse(init.body) });
    return { ok: true } as Response;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  el.remove();
  sheet.remove();
});

describe("PilotSession", () => {
  it("Send is offered only once an agent works on this page", () => {
    const s = session();
    history.apply(el, "padding-top", "20px");
    expect(s.canSendToAgent).toBe(false);
    expect(s.send()).toBeNull();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    expect(s.canSendToAgent).toBe(true);
    expect(s.unsent).toBe(1);
  });

  it("a page opened after /pilot finds the agent: Pilot opens by itself, once", () => {
    let arrived = 0;
    const s = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {}, onAgentsArrived: () => arrived++ });
    (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    s.start();
    hub().emit({ type: "agents", agents: [], waiting: 0 });
    expect(arrived).toBe(0);
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    expect(arrived).toBe(1);
    // The agent starting and ending waits doesn't count as arriving again.
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    expect(arrived).toBe(1);
  });

  it("/pilot in the agent launches Pilot", () => {
    session();
    hub().emit({ type: "launch", agent });
    expect(launched).toBe(1);
  });

  it("Send posts the unsent changes as a job; they stay on the page and aren't sent again", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send();
    expect(sent?.status).toBe("queued");
    expect(posts.at(-1)?.url).toBe("http://hub/jobs");
    const posted = posts.at(-1)?.body as { id: string; changeSet: { edits: Array<{ changes: unknown[] }> } };
    expect(posted.id).toBe(sent?.id);
    expect(posted.changeSet.edits[0]?.changes).toEqual([expect.objectContaining({ property: "padding-top", to: "20px" })]);
    expect(s.unsent).toBe(0);
    expect(el.style.paddingTop).toBe("20px");
  });

  it("a job on an element: jobOn and busy find it until it's finished", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    expect(s.jobOn(el)).toBeNull();
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    expect(s.jobOn(el)?.id).toBe(sent.id);
    expect(s.busy).toEqual([{ element: el, job: expect.objectContaining({ id: sent.id }) }]);
    // Another kind of job can't go to it meanwhile.
    expect(s.request(el, "responsive")).toBeNull();
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.jobOn(el)).toBeNull();
    expect(s.busy).toEqual([]);
  });

  it("changes sent for an element a job is on wait, and go as a job of their own once it's finished", async () => {
    vi.useFakeTimers();
    const other = document.createElement("p");
    other.className = "other";
    document.body.append(other);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const first = s.send() as { id: string };
    // The designer goes on: the same element, and another one.
    history.apply(el, "margin-top", "8px");
    history.apply(other, "color", "red");
    const second = s.send() as { id: string };
    const posted = posts.at(-1)?.body as { id: string; changeSet: { edits: Array<{ changes: Array<{ property: string }> }> } };
    expect(posted.id).toBe(second.id);
    expect(posted.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property))).toEqual(["color"]);
    expect(s.heldCount).toBe(1);
    expect(s.unsent).toBe(1);
    // Edits made after Send on a free element aren't swept along when the held ones go.
    const later = document.createElement("span");
    later.className = "later";
    document.body.append(later);
    history.apply(later, "color", "blue");
    // The first job finishes: margin-top goes, alone.
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent }) });
    await vi.advanceTimersByTimeAsync(0);
    const released = posts.at(-1)?.body as { id: string; changeSet: { edits: Array<{ changes: Array<{ property: string }> }> } };
    expect(released.id).not.toBe(second.id);
    expect(released.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property))).toEqual(["margin-top"]);
    expect(s.heldCount).toBe(0);
    expect(s.unsent).toBe(1); // the later one, for the next Send
    other.remove();
    later.remove();
  });

  it("held changes survive a reload; a cancelled job leaves them for the next Send, with its own", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const first = s.send() as { id: string };
    history.apply(el, "margin-top", "8px");
    expect(s.send()).toBeNull();
    expect(s.heldCount).toBe(1);
    s.destroy();
    const reloaded = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    expect(reloaded.heldCount).toBe(1);
    const before = posts.length;
    reloaded.cancel(first.id);
    // Nothing goes by itself: the job's own changes are unsent again, with the held one.
    expect(posts.slice(before).filter((p) => p.url === "http://hub/jobs")).toHaveLength(0);
    expect(reloaded.heldCount).toBe(0);
    expect(reloaded.unsent).toBe(2);
  });

  it("Discard: the unsent changes leave the page, the job's stay, and nothing waits to go after it", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const first = s.send() as { id: string };
    history.apply(el, "margin-top", "8px");
    expect(s.send()).toBeNull();
    expect(s.heldCount).toBe(1);
    expect(s.discard()).toBe(1);
    expect(s.unsent).toBe(0);
    expect(s.heldCount).toBe(0);
    expect(history.changes().map((c) => c.property)).toEqual(["padding-top"]);
    // Brought back by undo, it waits for the next Send: the job finishing doesn't send it.
    history.undo();
    const before = posts.length;
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(posts.slice(before).filter((p) => p.url === "http://hub/jobs")).toHaveLength(0);
    expect(s.unsent).toBe(1);
  });

  it("Make responsive: a job of its own for the element, apart from the changes, with a baseline at the designer's width", async () => {
    vi.useFakeTimers();
    widths.snapshots = 0;
    const s = session();
    expect(s.request(el, "responsive")).toBeNull(); // no agent yet
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.request(el, "responsive") as { id: string };
    const posted = posts.at(-1)?.body as { id: string; changeSet: { edits: unknown[]; request: { kind: string; target: { selector: string } } } };
    expect(posted.id).toBe(sent.id);
    expect(posted.changeSet.edits).toEqual([]);
    expect(posted.changeSet.request).toEqual(expect.objectContaining({ kind: "responsive", breakpoints: expect.any(Array) }));
    expect(posted.changeSet.request.target.selector).toBeTruthy();
    // The designer's change isn't part of it: still waiting for Send.
    expect(s.unsent).toBe(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(widths.snapshots).toBe(1);
    expect(s.jobs[0]?.baseline).toEqual({ width: 1024, elements: [] });
  });

  it("pilot-break-and-fix: held while Pilot stress-tests, its findings in the prompt; tested again when done, Pilot's line in the reply", async () => {
    vi.useFakeTimers();
    tests.stress = [
      { lines: ["With long text, at 375px: `h3` sticks out of the viewport 40px on the right."], count: 1, kinds: ["long text"], tested: "long text; at 375px" },
      { lines: [], count: 0, kinds: ["long text"], tested: "long text; at 375px" },
    ];
    widths.checks = [{ problems: 0 }];
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const before = posts.length;
    const { thread } = s.comment(el, "Names can be long", [], "break-and-fix");
    // Held: nothing posted while Pilot tests.
    expect(posts.length).toBe(before);
    expect(s.jobs.at(-1)?.precheck).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    const posted = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string; found: string[]; tested: string } } };
    expect(posted.changeSet.request.kind).toBe("break-and-fix");
    expect(posted.changeSet.request.found).toEqual(["With long text, at 375px: `h3` sticks out of the viewport 40px on the right."]);
    expect(posted.changeSet.request.tested).toBe("long text; at 375px");
    expect(s.jobs.at(-1)?.precheck).toBeUndefined();
    // Done: tested again, nothing left: accepted, with Pilot's line after the agent's.
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Truncated the title." }) });
    await vi.advanceTimersByTimeAsync(3000);
    const reply = s.threadFor(el)?.messages.at(-1)?.text ?? "";
    expect(reply).toContain("Truncated the title.");
    expect(reply).toMatch(/\*\*Pilot checked it\*\* with long text at \d+–\d+px: 1 problem before, 0 now\./);
    expect(s.jobs.find((j) => j.id === posted.id)?.checked).toBe(true);
    s.resolve(thread.id);
  });

  it("pilot-make-accessible: the audit's findings in the prompt; done, an element that moved goes back once", async () => {
    vi.useFakeTimers();
    const boxes = { "1024": { ".": [0, 0, 200, 40] as [number, number, number, number], "p:0": [0, 0, 200, 20] as [number, number, number, number] } };
    tests.audits = [
      { problems: [{ key: "contrast::p:0", text: "`p` has a contrast of 2.1:1; it needs 4.5:1." }], tested: "text contrast", boxes, labels: {} },
      { problems: [], tested: "text contrast", boxes: { "1024": { ".": [0, 0, 200, 40], "p:0": [0, 0, 200, 28] } }, labels: { "p:0": "`p.lead`" } },
      { problems: [], tested: "text contrast", boxes, labels: {} },
    ];
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread } = s.comment(el, "", [], "accessible");
    await vi.advanceTimersByTimeAsync(0);
    const posted = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string; found: string[] } } };
    expect(posted.changeSet.request.found).toEqual(["`p` has a contrast of 2.1:1; it needs 4.5:1."]);
    // Done, but `p` grew: back to the agent once, with what moved.
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Darkened the text." }) });
    await vi.advanceTimersByTimeAsync(3000);
    const retried = posts.filter((p) => p.url.includes(posted.id)).at(-1)?.body as { issues?: string[] } | undefined;
    expect(s.jobs.find((j) => j.id === posted.id)?.issues).toEqual(["The layout changed: At 1024px, `p.lead` changed size: 200×20 → 200×28."]);
    expect(retried).toBeDefined();
    // Done again, the layout back: accepted, with Pilot's line.
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, attempt: 2, notes: "Kept the line height." }) });
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.threadFor(el)?.messages.at(-1)?.text).toContain("1 accessibility issue before, 0 now. The layout is unchanged at 1024px.");
    s.resolve(thread.id);
  });

  it("pilot-variants: the versions are the reply, shown on the page one at a time, checked against the original, one sent from the reply box", async () => {
    vi.useFakeTimers();
    // The original: 1 width problem; version 0 fixes it; version 1 adds a contrast problem.
    widths.checks = [{ problems: 1 }, { problems: 0 }, { problems: 1 }];
    tests.audits = [
      { problems: [], tested: "", boxes: {}, labels: {} },
      { problems: [], tested: "", boxes: {}, labels: {} },
      { problems: [{ key: "contrast::.", text: "`div` has a contrast of 2.1:1; it needs 4.5:1." }], tested: "", boxes: {}, labels: {} },
    ];
    tests.stress = [];
    // What's inside is numbered after it: a version styles it on its own.
    const title = document.createElement("h3");
    title.textContent = "Team";
    el.append(title);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread } = s.comment(el, "more premium", [], "variants", [], [], false, undefined, undefined, undefined, "explore");
    const posted = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string; level?: string; inside?: Array<{ n: number; in: number; target: { tag: string; text?: string } }> }; note: string } };
    expect([posted.changeSet.request.kind, posted.changeSet.note, posted.changeSet.request.level]).toEqual(["variants", "more premium", "explore"]);
    expect(posted.changeSet.request.inside).toEqual([expect.objectContaining({ n: 2, in: 1, target: expect.objectContaining({ tag: "h3", text: "Team" }) })]);
    const variants = [
      { name: "Airy", changes: [{ element: 1, property: "padding-top", value: "32px" }, { element: 2, property: "letter-spacing", value: "1px" }, { element: 2, property: "font-family", value: "var(--font-display, Georgia)" }] },
      { name: "Dense", changes: [{ element: 1, property: "padding-top", value: "4px" }, { element: 1, property: "color", value: "#999" }] },
    ];
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Airy: more room. Dense: tighter.", variants }) });
    await vi.advanceTimersByTimeAsync(0);
    const reply = () => s.threadFor(el)?.messages.find((m) => m.variants)?.variants;
    expect(reply()?.list.map((v) => v.name)).toEqual(["Airy", "Dense"]);
    // Its values against the design system, at once: a typeface the project doesn't have is new.
    expect(reply()?.offSystem?.["0"]).toContain("`font-family: var(--font-display, Georgia)` on the `h3`");
    // Accepted: nothing in the code to check.
    expect(s.jobs.find((j) => j.id === posted.id)?.checked).toBe(true);
    // Shown and switched, as Pilot's own changes; the dialog's switch finds them on the element.
    s.showVariant(posted.id, 0);
    expect([el.style.paddingTop, title.style.letterSpacing]).toEqual(["32px", "1px"]);
    s.showVariant(posted.id, 1);
    expect([el.style.paddingTop, el.style.color]).toEqual(["4px", "#999"]);
    expect(s.variantOn(posted.id)).toBe(1);
    expect(s.variantsFor(el).map((v) => v.jobId)).toEqual([posted.id]);
    s.showVariant(posted.id, null);
    expect(el.style.paddingTop).toBe("");
    // Pilot's checks: the original, then each version, as they come.
    await vi.advanceTimersByTimeAsync(1000);
    const checks = reply()?.checks ?? {};
    expect(Object.keys(checks).sort()).toEqual(["0", "1", "original"]);
    expect(checks.original?.length).toBe(1);
    expect(checks["0"]).toEqual([]);
    expect(checks["1"]?.map((p) => p.key)).toEqual(["widths:#px: `div` sticks out of the viewport by #px.", "audit:contrast::."]);
    // Picked, then sent from the reply box with no words: its changes go as the comment's edits, named; the versions are done.
    s.showVariant(posted.id, 0);
    // So the box's Send with just its chip takes this path, not a Send of their own (App's sendComment, sendOn).
    expect(s.holdsVersion([el])).toBe(true);
    s.comment(el, "", [], undefined, [], [], true);
    const sent = posts.at(-1)?.body as { changeSet: { edits: Array<{ changes: Array<{ property: string; to: string }> }>; request: { thread: Array<{ version?: string; newValues?: unknown }> } } };
    expect(sent.changeSet.edits.flatMap((e) => e.changes.map((c) => [c.property, c.to]))).toEqual([
      ["padding-top", "32px"],
      ["letter-spacing", "1px"],
      ["font-family", "var(--font-display, Georgia)"],
    ]);
    expect(sent.changeSet.request.thread.at(-1)?.version).toBe("A · Airy");
    // Its new values go with it, to become the project's tokens.
    expect(sent.changeSet.request.thread.at(-1)).toMatchObject({ newValues: { values: expect.arrayContaining(["`font-family: var(--font-display, Georgia)`"]), level: "explore" } });
    expect(s.threadFor(el)?.messages.at(-1)?.version).toBe("A · Airy");
    expect(reply()?.used).toBe(0);
    expect(s.variantsFor(el)).toEqual([]);
    // The designer's own edits aren't a version: those go as a Send of their own.
    history.apply(el, "margin-top", "8px");
    expect(s.holdsVersion([el])).toBe(false);
    s.resolve(thread.id);
  });

  it("pilot-variants: a version's typefaces from Google Fonts load while it's shown, and go with it when sent", async () => {
    vi.useFakeTimers();
    widths.checks = [];
    tests.audits = [];
    tests.stress = [];
    const added = new Set<string>();
    const css = (family: string) => `@font-face { font-family: '${family}'; font-weight: 400; src: url(https://fonts.gstatic.com/${family}.woff2) format('woff2'); }`;
    const webFonts = new WebFonts({
      fetch: async (url) => {
        const family = new URL(url).searchParams.get("family")?.split(":")[0] ?? "";
        return family === "Fraunces" ? { ok: true, status: 200, text: async () => css(family) } : { ok: false, status: 400, text: async () => "" };
      },
      fonts: { add: (f: FontFace) => added.add(f.family) as never, delete: (f: FontFace) => added.delete(f.family) },
      face: (family, src) => ({ family, src }) as unknown as FontFace,
    });
    const s = session(undefined, webFonts);
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread } = s.comment(el, "editorial", [], "variants", [], [], false, undefined, undefined, undefined, "explore");
    const posted = posts.at(-1)?.body as { id: string };
    const variants = [
      {
        name: "Paper",
        changes: [{ element: 1, property: "font-family", value: '"Fraunces", Georgia, serif' }],
        fonts: [{ family: "Fraunces", weights: [400] }, { family: "Madeup Sans" }],
      },
      { name: "Plain", changes: [{ element: 1, property: "padding-top", value: "4px" }] },
    ];
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Two.", variants }) });
    await vi.advanceTimersByTimeAsync(0);
    const reply = () => s.threadFor(el)?.messages.find((m) => m.variants)?.variants;
    // Shown: its typeface is in the page's font set; the one Google Fonts doesn't have is said on its row.
    s.showVariant(posted.id, 0);
    await vi.advanceTimersByTimeAsync(0);
    expect([...added]).toEqual(["Fraunces"]);
    expect(reply()?.fonts?.["0"]).toEqual([{ family: "Madeup Sans", why: "missing" }]);
    // Another version, then undone back: the typeface follows what's shown.
    s.showVariant(posted.id, 1);
    await vi.advanceTimersByTimeAsync(0);
    expect(added.size).toBe(0);
    history.undo();
    await vi.advanceTimersByTimeAsync(0);
    expect([...added]).toEqual(["Fraunces"]);
    // Sent: the typeface that loaded goes with it, for the agent to add the project's way.
    s.comment(el, "", [], undefined, [], [], true);
    const sent = posts.at(-1)?.body as { changeSet: { request: { thread: Array<{ newValues?: { fonts?: unknown } }> } } };
    expect(sent.changeSet.request.thread.at(-1)?.newValues?.fonts).toEqual([{ family: "Fraunces", weights: [400] }]);
    s.resolve(thread.id);
    s.destroy();
  });

  it("a comment that asks for something: reviewed once its code is on the page, only what the agent added going back once", async () => {
    vi.useFakeTimers();
    craft.calls = 0;
    // As the designer left it, then after the agent: the problem the page had isn't sent back.
    craft.results = [
      [{ key: "craft:contrast:a", text: "Old problem." }],
      [
        { key: "craft:contrast:a", text: "Old problem." },
        { key: "craft:long:b", text: "`p`: lines of about 110 characters, hard to read." },
      ],
    ];
    const s = session();
    const picture = { id: "a1b2.png", name: "pilot-picture.png" };
    vi.spyOn(s, "pictureOf").mockResolvedValue(picture);
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: sent } = s.comment(el, "Make it an editorial card");
    const id = sent?.id as string;
    // Hot reload: something made inside it (its own look unchanged).
    el.append(document.createElement("p"));
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Made it editorial." }) });
    await vi.advanceTimersByTimeAsync(0);
    const record = () => s.jobs.find((j) => j.id === id);
    expect(record()?.attempt).toBe(2);
    expect(record()?.issues).toEqual(["`p`: lines of about 110 characters, hard to read."]);
    // With Pilot's picture of the result, for the agent to look at.
    expect(posts.find((p) => p.url.endsWith(`/jobs/${id}/retry`))?.body.picture).toEqual(picture);
    // The follow-up done: accepted, not reviewed again.
    const calls = craft.calls;
    hub().emit({ type: "job", job: job({ id, status: "done", agent, attempt: 2, notes: "Narrowed it." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(record()?.checked).toBe(true);
    expect(craft.calls).toBe(calls);
    // What the agent did with it is a reply of its own, after the first.
    const replies = s.threadFor(el)?.messages.filter((m) => m.from === "agent").map((m) => m.text);
    expect(replies).toEqual(["Made it editorial.", "Narrowed it."]);
    s.destroy();
  });

  it("the review: something new and nothing measured wrong, the agent looks at its picture once; no picture, accepted", async () => {
    vi.useFakeTimers();
    craft.results = [];
    const s = session();
    const pictureOf = vi.spyOn(s, "pictureOf").mockResolvedValue({ id: "a1b2.png", name: "pilot-picture.png" });
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: sent } = s.comment(el, "Add a row of plan badges");
    const id = sent?.id as string;
    el.append(document.createElement("ul"));
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Added the badges." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.jobs.find((j) => j.id === id)?.attempt).toBe(2);
    expect(posts.find((p) => p.url.endsWith(`/jobs/${id}/retry`))?.body).toMatchObject({ picture: { id: "a1b2.png" } });
    s.destroy();
    sessionStorage.clear();
  localStorage.clear();

    // A picture that can't be taken: nothing to look at, accepted.
    const t = session();
    vi.spyOn(t, "pictureOf").mockResolvedValue(null);
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: other } = t.comment(el, "Add a second row");
    const otherId = other?.id as string;
    el.append(document.createElement("ul"));
    hub().emit({ type: "job", job: job({ id: otherId, status: "done", agent, notes: "Added it." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(t.jobs.find((j) => j.id === otherId)?.checked).toBe(true);
    expect(posts.some((p) => p.url.endsWith(`/jobs/${otherId}/retry`))).toBe(false);
    expect(pictureOf).toHaveBeenCalledTimes(1);
    t.destroy();
  });

  it("the agent's looks: once the page took its edit, each is drawn (a numbered element, or what a selector names), uploaded and sent back; one that can't be says why", async () => {
    vi.useFakeTimers();
    drawn.length = 0;
    const s = session();
    const upload = vi.spyOn((s as unknown as { bridge: { upload(): Promise<string> } }).bridge, "upload").mockResolvedValue("p1.png");
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: sent } = s.comment(el, "Add a row of plan badges");
    const id = sent?.id as string;
    hub().emit({ type: "look", requestId: "r1", jobId: id, looks: [{ element: 1, width: 375 }, { element: 2 }, { selector: ".nope" }, { selector: "body > .card" }] });
    // Hot reload brings the agent's edit: drawn once the page is still.
    await vi.advanceTimersByTimeAsync(300);
    el.append(document.createElement("ul"));
    expect(posts.some((p) => p.url.endsWith("/looks/r1"))).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    expect(drawn).toHaveLength(2);
    expect(drawn[0]?.look).toEqual({ element: 1, width: 375 });
    expect(document.querySelector(drawn[0]?.selector as string)).toBe(el);
    // What the agent made outside the job's elements, by its selector.
    expect(drawn[1]).toEqual({ selector: "body > .card", look: { selector: "body > .card" } });
    expect(drawn[0]?.html).toBeUndefined();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(posts.find((p) => p.url.endsWith("/looks/r1"))?.body).toEqual({
      results: [
        { look: { element: 1, width: 375 }, picture: { id: "p1.png", name: "pilot-look.png" }, notes: ["375px: `ul` sticks out of the viewport 12px on the right."] },
        { look: { element: 2 }, error: "There's no element 2: the job has 1." },
        { look: { selector: ".nope" }, error: "Nothing on the page matches `.nope`." },
        { look: { selector: "body > .card" }, picture: { id: "p1.png", name: "pilot-look.png" } },
      ],
    });
    // Another tab's job: not this page's to draw.
    hub().emit({ type: "look", requestId: "r2", jobId: "elsewhere", looks: [{ element: 1 }] });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(posts.some((p) => p.url.endsWith("/looks/r2"))).toBe(false);
    s.destroy();
  });

  it("pilot-variants: a look at a version is drawn in a copy of the page with that version of the agent's draft; the original as it is", async () => {
    vi.useFakeTimers();
    drawn.length = 0;
    const s = session();
    vi.spyOn((s as unknown as { bridge: { upload(): Promise<string> } }).bridge, "upload").mockResolvedValue("p1.png");
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: sent } = s.comment(el, "more premium", [], "variants", [], [], false, undefined, undefined, undefined, "explore");
    const id = sent?.id as string;
    const variants = [{ name: "Airy", changes: [{ element: 1, property: "padding-top", value: "32px" }] }];
    hub().emit({ type: "look", requestId: "v1", jobId: id, looks: [{ element: 1, variant: 1 }, { element: 1 }, { element: 1, variant: 3 }], variants });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(drawn).toHaveLength(2);
    expect(drawn[0]?.html).toContain("padding-top: 32px");
    expect(drawn[1]?.html).toBeUndefined();
    // Nothing shown on the page: the version is only in the copy.
    expect(el.style.paddingTop).toBe("");
    expect((posts.find((p) => p.url.endsWith("/looks/v1"))?.body as { results: unknown[] }).results[2]).toEqual({
      look: { element: 1, variant: 3 },
      error: "There's no version 3: you proposed 1.",
    });
    // No versions with the look: nothing to draw them from.
    hub().emit({ type: "look", requestId: "v2", jobId: id, looks: [{ element: 1, variant: 1 }] });
    await vi.advanceTimersByTimeAsync(1_000);
    expect((posts.find((p) => p.url.endsWith("/looks/v2"))?.body as { results: unknown[] }).results[0]).toEqual({
      look: { element: 1, variant: 1 },
      error: "There's no version 1: no versions came with the look.",
    });
    s.destroy();
  });

  it("the review: the agent looked at what it made during its run, so no picture goes alone; what's measured still does", async () => {
    vi.useFakeTimers();
    craft.results = [];
    const s = session();
    const pictureOf = vi.spyOn(s, "pictureOf").mockResolvedValue({ id: "a1b2.png", name: "pilot-picture.png" });
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: sent } = s.comment(el, "Add a row of plan badges");
    const id = sent?.id as string;
    el.append(document.createElement("ul"));
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Added the badges.", looked: 2 }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.jobs.find((j) => j.id === id)?.checked).toBe(true);
    expect(posts.some((p) => p.url.endsWith(`/jobs/${id}/retry`))).toBe(false);
    expect(pictureOf).not.toHaveBeenCalled();
    s.destroy();
  });

  it("the review: something new made is measured at a phone width too, only what it spills there going back", async () => {
    vi.useFakeTimers();
    craft.results = [];
    // When the comment went: nothing spills. After: something sticks out at 375px.
    widths.checks = [{ problems: 0 }, { problems: 1 }];
    const s = session();
    vi.spyOn(s, "pictureOf").mockResolvedValue(null);
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: sent } = s.comment(el, "Add a row of plan badges");
    const id = sent?.id as string;
    await vi.advanceTimersByTimeAsync(0);
    el.append(document.createElement("ul"));
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Added the badges." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.jobs.find((j) => j.id === id)?.issues).toEqual(["375px: `div` sticks out of the viewport by 40px."]);
    s.destroy();
    sessionStorage.clear();
  localStorage.clear();

    // It spilled already when the comment went: not the agent's, accepted.
    widths.checks = [{ problems: 1 }, { problems: 1 }];
    const t = session();
    vi.spyOn(t, "pictureOf").mockResolvedValue(null);
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { job: other } = t.comment(el, "Add another row");
    const otherId = other?.id as string;
    await vi.advanceTimersByTimeAsync(0);
    el.append(document.createElement("ul"));
    hub().emit({ type: "job", job: job({ id: otherId, status: "done", agent, notes: "Added it." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(t.jobs.find((j) => j.id === otherId)?.checked).toBe(true);
    t.destroy();
  });

  it("the review: never for the designer's own decisions, and the designer acting again ends it", async () => {
    vi.useFakeTimers();
    craft.calls = 0;
    craft.results = [];
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    // Edits sent alone: the designer's decisions, nothing measured.
    const other = document.createElement("p");
    document.body.append(other);
    history.apply(other, "padding-top", "20px");
    s.send();
    expect(craft.calls).toBe(0);
    // Words: measured as the designer left it. Nothing changes on the page: the reply shows, the job waits a moment.
    const { job: sent } = s.comment(el, "What font is this?");
    const id = sent?.id as string;
    expect(craft.calls).toBe(1);
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Inter." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.jobs.find((j) => j.id === id)?.checked).toBeFalsy();
    // The designer writes again: accepted at once, and their message goes now, not after the review.
    s.comment(el, "Thanks, make it bigger");
    expect(s.jobs.find((j) => j.id === id)?.checked).toBe(true);
    expect(s.threadFor(el)?.messages.at(-1)?.waiting).toBeUndefined();
    s.destroy();
    other.remove();
  });

  it("pilot-variants: no versions Pilot can show is said in the reply", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread } = s.comment(el, "", [], "variants");
    const posted = posts.at(-1)?.body as { id: string };
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Here you go." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)?.messages.at(-1)?.text).toContain("didn't send versions Pilot can show");
    s.resolve(thread.id);
  });

  it("Make responsive again on an element whose task isn't finished: nothing new is sent", async () => {
    vi.useFakeTimers();
    widths.checks = [{ problems: 0 }];
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const twin = el.cloneNode() as HTMLElement; // looks the same: its own task
    document.body.append(twin);
    const first = s.request(el, "responsive") as { id: string };
    const jobs = () => posts.filter((p) => p.url === "http://hub/jobs").length;
    expect(s.openTask(el, "responsive")?.id).toBe(first.id);
    expect(s.request(el, "responsive")).toBeNull();
    expect(jobs()).toBe(1);
    expect(s.request(twin, "responsive")).not.toBeNull();
    expect(jobs()).toBe(2);
    // Still open while the agent works and while Pilot checks it…
    hub().emit({ type: "job", job: job({ id: first.id, status: "working", agent }) });
    expect(s.openTask(el, "responsive")).not.toBeNull();
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent }) });
    expect(s.openTask(el, "responsive")).not.toBeNull();
    // …finished once checked: another pass is fine.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(s.openTask(el, "responsive")).toBeNull();
    expect(s.request(el, "responsive")).not.toBeNull();
    twin.remove();
  });

  it("after a reload, an open task is found again by its element's selector", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    s.request(el, "responsive");
    s.destroy();
    const reloaded = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    expect(reloaded.openTask(el, "responsive")).not.toBeNull();
    expect(reloaded.request(el, "responsive")).toBeNull();
  });

  it("what the run can't do and the designer can allow comes with the reply, for its Copy instructions", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const sent = s.comment(el, "Use a book icon").job as { id: string };
    const allow = "Allow the nucleo-icons MCP server in this project's Claude Code settings (.claude/settings.local.json), so Pilot's runs here can use it.";
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, notes: "Used another icon.", allow }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)?.messages.at(-1)).toMatchObject({ from: "agent", text: "Used another icon.", allow });
  });

  it("allowed in the terminal (`npx usepilot allow`): the job goes on in its thread, in Pilot's words, once; not a job without a refusal", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const sent = s.comment(el, "Use a Nucleo book icon").job as { id: string };
    // Not refused anything: nothing goes on.
    const before = posts.length;
    hub().emit({ type: "allowed", jobId: sent.id });
    await vi.advanceTimersByTimeAsync(0);
    expect(posts.length).toBe(before);
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, notes: "Used another icon.", allow: "npx usepilot allow" }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(posts.length).toBe(before);
    hub().emit({ type: "allowed", jobId: "job_unknown" });
    hub().emit({ type: "allowed", jobId: sent.id });
    hub().emit({ type: "allowed", jobId: sent.id });
    await vi.advanceTimersByTimeAsync(0);
    const jobs = posts.slice(before).filter((p) => p.url.endsWith("/jobs"));
    expect(jobs).toHaveLength(1);
    const thread = (jobs[0]?.body as { changeSet: { request: { kind: string; thread: Array<{ text: string }> } } }).changeSet.request.thread;
    expect(thread.at(-1)?.text).toBe(ALLOWED_NOTE);
    expect(s.threadFor(el)?.messages.at(-1)).toMatchObject({ text: ALLOWED_NOTE });
  });

  it("a Send whose effect's package couldn't be installed: a thread on that element says so, once, and goes on after `npx usepilot allow`", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const refusal = { status: "done" as const, agent, notes: "`usepilot-glass` isn't installed yet.", allow: "npx usepilot allow" };
    // Something else refused, on a Send with no effect: its notes stay unsaid, as any Send's.
    history.apply(el, "padding-top", "20px");
    const plain = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ ...refusal, id: plain.id }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)).toBeNull();
    s.dismiss(plain.id);
    history.apply(el, "--glass", "liquid");
    const sent = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ ...refusal, id: sent.id }) });
    hub().emit({ type: "job", job: job({ ...refusal, id: sent.id }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)?.messages).toMatchObject([{ from: "agent", text: refusal.notes, allow: refusal.allow, replyTo: sent.id }]);
    hub().emit({ type: "allowed", jobId: sent.id });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)?.messages.at(-1)).toMatchObject({ from: "designer", text: ALLOWED_NOTE });
  });

  it("Edit manually: a reply is marked restyled once its job changed the element's look on the page, not otherwise", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    // A change the dialog can't edit (an icon swapped, an answer): nothing of the look changes.
    const first = s.comment(el, "Use a book icon").job as { id: string };
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, notes: "Swapped it." }) });
    await vi.advanceTimersByTimeAsync(11_000);
    const reply = () => s.threadFor(el)?.messages.at(-1);
    expect(reply()).toMatchObject({ from: "agent", text: "Swapped it." });
    expect(reply()?.restyled).toBeUndefined();
    // A change of its look, which hot reload brings a moment after the reply.
    const second = s.comment(el, "More space on top").job as { id: string };
    hub().emit({ type: "job", job: job({ id: second.id, status: "done", agent, notes: "Padding is 20px now." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(reply()?.restyled).toBeUndefined();
    sheet.textContent = ".card { padding-top: 20px; }";
    await vi.advanceTimersByTimeAsync(600);
    expect(reply()).toMatchObject({ text: "Padding is 20px now.", restyled: true });
  });

  it("Show in DOM: a reply notes what its job added around the element, once it's on the page, and nothing otherwise", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const reply = () => s.threadFor(el)?.messages.at(-1);
    // A change that adds nothing (classes are restyling, not adding).
    const first = s.comment(el, "Make it blue").job as { id: string };
    el.classList.add("blue");
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, notes: "Blue now." }) });
    await vi.advanceTimersByTimeAsync(11_000);
    expect(reply()?.added).toBeUndefined();
    // Three empty spans, which hot reload brings a moment after the reply: noted, though they don't show.
    const second = s.comment(el, "Add 3 children, spans, no style").job as { id: string };
    hub().emit({ type: "job", job: job({ id: second.id, status: "done", agent, notes: "Added 3 spans." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(reply()?.added).toBeUndefined();
    for (let i = 0; i < 3; i++) el.append(document.createElement("span"));
    await vi.advanceTimersByTimeAsync(600);
    expect(reply()?.added?.map((t) => t.tag)).toEqual(["span", "span", "span"]);
  });

  it("two threads found on one element (one icon): counted once, and its icon opens the one that needs the designer", () => {
    const target = describeElement(el);
    const msg = (from: "designer" | "agent", text: string) => ({ from, text, at: "" });
    const s = session();
    s.threads = [
      { id: "t_quiet", target, messages: [msg("designer", "Bigger"), msg("agent", "Done."), msg("designer", "Thanks")] },
      { id: "t_reply", target: { ...target, selector: `body > ${uniqueSelector(el)}` }, messages: [msg("designer", "Bluer"), msg("agent", "Done.")] },
      { id: "t_also", target, messages: [msg("designer", "Rounder"), msg("agent", "Done.")] },
    ];
    expect(s.attention.map((t) => t.id)).toEqual(["t_reply"]);
    expect(s.threadFor(el)?.id).toBe("t_reply");
    // Mark all as solved takes both that need the designer: none is left behind the icon.
    expect(s.solvable.map((t) => t.id)).toEqual(["t_reply", "t_also"]);
    for (const t of s.solvable) s.resolve(t.id);
    expect(s.attention).toEqual([]);
    expect(s.threads.map((t) => t.id)).toEqual(["t_quiet"]);
  });

  it("a comment goes to the agent at once, with its thread; the agent's notes come back as its reply", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread, job: sent } = s.comment(el, "  Make it the brand green ");
    expect(sent).not.toBeNull();
    expect(s.threadFor(el)?.id).toBe(thread.id);
    const posted = posts.at(-1)?.body as { changeSet: { request: { kind: string; thread: Array<{ text: string }> } } };
    expect(posted.changeSet.request.kind).toBe("comment");
    expect(posted.changeSet.request.thread.map((m) => m.text)).toEqual(["Make it the brand green"]);
    expect(s.threadJob(thread)?.status).toBe("queued");
    expect(s.attention).toEqual([]); // with the agent
    hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done: text-brand." }) });
    await vi.advanceTimersByTimeAsync(0);
    // The agent spoke last: the designer's turn.
    expect(s.attention.map((t) => t.id)).toEqual([thread.id]);
    const replied = s.threadFor(el);
    expect(replied?.messages.map((m) => [m.from, m.text])).toEqual([
      ["designer", "Make it the brand green"],
      ["agent", "Done: text-brand."],
    ]);
    // Its element gone from the page (removed, or not rendered now): not counted, there's no icon to open it by; back, it is again.
    const parent = el.parentElement as Element;
    el.remove();
    expect(s.attention).toEqual([]);
    parent.append(el);
    expect(s.attention.map((t) => t.id)).toEqual([thread.id]);
    // The reply goes in the next comment's thread; replying takes it off the designer's list.
    s.comment(el, "A bit lighter");
    expect(s.attention).toEqual([]);
    const next = posts.at(-1)?.body as { changeSet: { request: { thread: Array<{ from: string; text: string }> } } };
    expect(next.changeSet.request.thread.map((m) => m.from)).toEqual(["designer", "agent", "designer"]);
    // Resolved: the thread goes.
    s.resolve(thread.id);
    expect(s.threadFor(el)).toBeNull();
  });

  it("sending the designer's own edits on a thread's element closes the thread the agent answered: its reply is out of date", async () => {
    vi.useFakeTimers();
    const child = document.createElement("span");
    el.append(child);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread, job: sent } = s.comment(el, "Make it the brand green");
    // Edited while the agent works: the thread stays (the designer spoke last), the edit waits for the job.
    history.apply(el, "padding-top", "4px");
    s.send();
    expect(s.threadFor(el)?.id).toBe(thread.id);
    hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done: text-brand." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.attention.map((t) => t.id)).toEqual([thread.id]);
    // An edit inside it, sent: the thread is about the element, not what's in it.
    history.apply(child, "color", "red");
    s.send();
    expect(s.threadFor(el)?.id).toBe(thread.id);
    // Edit manually, then the comment box's Send with its edits chip: the thread closes, quietly.
    history.apply(el, "color", "green");
    s.sendOn([el]);
    expect(s.threadFor(el)).toBeNull();
    expect(s.attention).toEqual([]);
    child.remove();
  });

  it("a thread with the agent's question waiting stays when the designer sends edits there: its answer is still needed", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question: { text: "Every card, or only this one?", choices: ["All of them", "Only this one"] } }) });
    await vi.advanceTimersByTimeAsync(2_000);
    const thread = s.threadFor(el);
    expect(thread).not.toBeNull();
    history.apply(el, "color", "green");
    s.send();
    expect(s.threadFor(el)?.id).toBe(thread?.id);
  });

  it("a comment takes its element's unsent edits along when asked: one job, the edits checked like Send's, the reply in the thread", async () => {
    vi.useFakeTimers();
    const other = document.createElement("p");
    other.className = "other";
    document.body.append(other);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    history.apply(other, "color", "red"); // another element's: stays for Send
    const { thread, job: sent } = s.comment(el, "Like this, on mobile too", [], undefined, [], [], true);
    const posted = posts.at(-1)?.body as { changeSet: { edits: Array<{ changes: Array<{ property: string }> }>; request: { kind: string } } };
    expect(posted.changeSet.request.kind).toBe("comment");
    expect(posted.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property))).toEqual(["padding-top"]);
    expect(s.unsent).toBe(1);
    expect(s.threadFor(el)?.messages[0]?.edits).toEqual({ styles: 1, texts: 0 });
    // Done, and the edit is in the page's CSS: it settles, and the notes are the reply.
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done, and on mobile." }) });
    await vi.advanceTimersByTimeAsync(3000);
    expect(history.changes({ job: (sent as { id: string }).id })).toEqual([]);
    expect(s.threadFor(el)?.messages.map((m) => m.text)).toEqual(["Like this, on mobile too", "Done, and on mobile."]);
    s.resolve(thread.id);
  });

  it("a comment's edits are its elements' and their children's; with no words, Send for them alone, the rest left for Send", () => {
    const title = document.createElement("h3");
    el.append(title);
    const other = document.createElement("p");
    document.body.append(other);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    history.apply(title, "color", "red"); // inside the commented card: goes with it
    history.apply(other, "color", "blue"); // elsewhere: stays for Send
    expect(history.changes({ unsent: true }).filter(inside([el])).length).toBe(2);
    const sent = s.sendOn([el]) as { id: string };
    const posted = posts.at(-1)?.body as { changeSet: { edits: Array<{ changes: Array<{ property: string }> }>; request?: unknown } };
    expect(posted.changeSet.request).toBeUndefined();
    expect(posted.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property)).sort()).toEqual(["color", "padding-top"]);
    expect(history.changes({ job: sent.id })).toHaveLength(2);
    // The toolbar's count: only the other element's left.
    expect(s.unsent).toBe(1);
    expect(s.threadFor(el)).toBeNull();
    // With words, a comment takes the children's edits too (on another card: this one's job is on it now).
    const card = document.createElement("section");
    const heading = document.createElement("h3");
    card.append(heading);
    document.body.append(card);
    history.apply(heading, "font-size", "20px");
    s.comment(card, "Bolder", [], undefined, [], [], true);
    const commented = posts.at(-1)?.body as { changeSet: { edits: Array<{ changes: Array<{ property: string }> }> } };
    expect(commented.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property))).toEqual(["font-size"]);
    expect(s.unsent).toBe(1);
    other.remove();
    card.remove();
  });

  it("with an action or a skill, the edits go first as a job of their own, then it, queued after them", async () => {
    vi.useFakeTimers();
    for (const [action, skill] of [["responsive", undefined], [undefined, "better-ui"]] as const) {
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      history.apply(el, "padding-top", "20px");
      const before = posts.length;
      const { thread } = s.comment(el, "On mobile too", [], action, [], [], true, undefined, skill);
      // The edits went, as Send's job: no request, the edit in it.
      const first = posts.at(-1)?.body as { id: string; changeSet: { request?: unknown; edits: Array<{ changes: Array<{ property: string }> }> } };
      expect(posts.length).toBe(before + 1);
      expect(first.changeSet.request).toBeUndefined();
      expect(first.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property))).toEqual(["padding-top"]);
      // The comment waits for it, saying what went first.
      const message = s.threadFor(el)?.messages.at(-1);
      expect([message?.waiting, message?.edits]).toEqual([true, { styles: 1, texts: 0 }]);
      // The edits land: the action or skill goes, on its own, without them.
      sheet.textContent = ".card { padding-top: 20px; }";
      hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent }) });
      await vi.advanceTimersByTimeAsync(3000);
      const second = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string }; edits: unknown[]; note?: string } };
      expect(second.id).not.toBe(first.id);
      expect(second.changeSet.request.kind).toBe(action ?? "comment");
      // No question about the edits, nothing answered: the action's prompt is as usual (its own look-alikes asked about).
      expect(second.changeSet.note ?? "").not.toContain("Pilot's note");
      expect(second.changeSet.edits).toEqual([]);
      expect(s.threadFor(el)?.messages.at(-1)?.waiting).toBeUndefined();
      // Its job done (and checked), for the next round.
      hub().emit({ type: "job", job: job({ id: second.id, status: "done", agent, notes: "Done." }) });
      await vi.advanceTimersByTimeAsync(10000);
      s.resolve(thread.id);
      sheet.textContent = ".card { padding-top: 10px; }";
      history.clear();
    }
  });

  it("edits that went ahead of an action: their job's question doesn't say them again, and the action waits for its answer and follows it (asked once)", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const { thread } = s.comment(el, "", [], "responsive", [], [], true);
    const first = posts.at(-1)?.body as { id: string };
    const question = { text: "Changed only this one: every card too?", choices: ["All of them", "Only this"] };
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(s.threadFor(el)?.messages.map((m) => [m.from, m.edits ?? null, m.action ?? null, m.asks ?? null])).toEqual([
      ["designer", { styles: 1, texts: 0 }, "responsive", null],
      ["agent", null, null, first.id],
    ]);
    // The action waits for the answer: asked once, it follows it.
    const jobPosts = () => posts.filter((p) => p.url === "http://hub/jobs");
    const before = jobPosts().length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(jobPosts().length).toBe(before);
    s.comment(el, "All of them");
    hub().emit({ type: "job", job: job({ id: first.id, status: "working", agent, question, answer: "All of them" }) });
    expect(jobPosts().length).toBe(before);
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, question, answer: "All of them", notes: "Every card." }) });
    await vi.advanceTimersByTimeAsync(3_000);
    const second = jobPosts().at(-1)?.body as { id: string; changeSet: { request: { kind: string }; note?: string } };
    expect(second.id).not.toBe(first.id);
    expect(second.changeSet.request.kind).toBe("responsive");
    expect(second.changeSet.note).toContain('the designer answered "All of them"');
    expect(second.changeSet.note).toContain("don't ask again");
    s.resolve(thread.id);
    sheet.textContent = ".card { padding-top: 10px; }";
    history.clear();
  });

  it("Mark as solved never starts an agent run: an open question's job ends unchecked, what landed settles, the rest is unsent again", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const jobPosts = () => posts.filter((p) => p.url === "http://hub/jobs").length;
    const question = { text: "Changed only this one: every card too?", choices: ["All of them", "Only this"] };
    // A make-responsive task whose question is still open (the owner's case): solved, no check, no follow-up.
    const { thread } = s.comment(el, "", [], "responsive");
    const task = posts.at(-1)?.body as { id: string };
    hub().emit({ type: "job", job: job({ id: task.id, status: "done", agent, question, notes: "Asked first." }) });
    await vi.advanceTimersByTimeAsync(2_000);
    let before = jobPosts();
    s.resolve(thread.id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(jobPosts()).toBe(before);
    expect(s.jobs.some((j) => j.id === task.id)).toBe(false);
    // Edits sent with Send, the agent asking before writing them: solved, they're unsent again (still on the page).
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(2_000);
    const asked = s.threads.find((t) => t.messages.some((m) => m.asks === sent.id)) as { id: string };
    before = jobPosts();
    s.resolve(asked.id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(jobPosts()).toBe(before);
    expect(s.jobs.some((j) => j.id === sent.id)).toBe(false);
    expect(s.unsent).toBe(1);
    // Written before it asked: in the code already, it settles.
    const again = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ id: again.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(2_000);
    sheet.textContent = ".card { padding-top: 20px; }";
    s.resolve((s.threads.find((t) => t.messages.some((m) => m.asks === again.id)) as { id: string }).id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(jobPosts()).toBe(before + 1);
    expect([s.unsent, history.changes().length]).toEqual([0, 0]);
    sheet.textContent = ".card { padding-top: 10px; }";
  });

  it("without the chip, a comment leaves the edits for Send", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const { thread } = s.comment(el, "Calmer", [], undefined, [], [], false);
    expect((posts.at(-1)?.body as { changeSet: { edits: unknown[] } }).changeSet.edits).toEqual([]);
    expect(s.unsent).toBe(1);
    s.resolve(thread.id);
  });

  it("after a reload, a thread finds its element even when its classes changed (a variant picked), and keeps its new selector", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread } = s.comment(el, "Calmer");
    el.className = "card--dark";
    // A new page load: the session from what the tab saved.
    const reloaded = session();
    expect(reloaded.threadFor(el)?.id).toBe(thread.id);
    expect(reloaded.threads.find((t) => t.id === thread.id)?.target.selector).toBe(uniqueSelector(el));
  });

  it("a thread whose selector now finds another element first (classes swapped between two) finds its own, by its text", () => {
    const other = document.createElement("div");
    other.className = "other";
    other.textContent = "Two";
    el.textContent = "One";
    document.body.prepend(other);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread } = s.comment(el, "Calmer");
    [el.className, other.className] = ["other", "card"];
    const reloaded = session();
    expect(reloaded.threadElement(reloaded.threads.find((t) => t.id === thread.id) as never)).toBe(el);
    other.remove();
  });

  it("stopped, a thread's job leaves a note where the reply would be: not a reply to read, and the agent reads it as not done", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread, job: sent } = s.comment(el, "Calmer");
    s.cancel((sent as { id: string }).id);
    const stopped = s.threadFor(el);
    expect(stopped?.messages.at(-1)).toMatchObject({ from: "agent", text: "Stopped. Write again to pick it up.", stopped: true });
    expect(s.attention).toEqual([]);
    // Written again: the thread so far tells the agent the stopped one may not be done.
    s.comment(el, "Calmer, please");
    const posted = posts.at(-1)?.body as { changeSet: { request: { thread: Array<{ from: string; text: string }> } } };
    expect(posted.changeSet.request.thread.map((m) => m.text)).toEqual([
      "Calmer",
      "(The designer stopped this job before you reported it done: it may not be done.)",
      "Calmer, please",
    ]);
    s.resolve(thread.id);
  });

  it("/props: a job with the instance's props now; the agent's list comes back in the thread", async () => {
    vi.useFakeTimers();
    instance.props = { tone: "light" };
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread, job: sent } = s.comment(el, "", [], "props");
    const posted = posts.at(-1)?.body as { changeSet: { request: { kind: string; component: string; current: object; usedIn: string } } };
    expect(posted.changeSet.request).toMatchObject({ kind: "props", component: "ProductCard", current: { tone: "light" }, usedIn: "src/App.jsx" });
    const props = [{ name: "tone", type: "options" as const, options: ["light", "dark"] }];
    hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "ProductCard has 1 prop.", props }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)?.messages.at(-1)).toMatchObject({ from: "agent", text: "ProductCard has 1 prop.", propList: props });
    s.resolve(thread.id);
    instance.props = null;
  });

  it("pilot-name-elements: a job with the outline; done, its reply is the agent's, with Show in DOM on what it named", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread, job: sent } = s.comment(el, "", [], "name");
    const posted = posts.at(-1)?.body as { changeSet: { request: { kind: string; target: { selector: string }; outline: Array<{ depth: number }> } } };
    expect(posted.changeSet.request.kind).toBe("name");
    expect(posted.changeSet.request.outline[0]?.depth).toBe(0);
    hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "- Card: card-media, card-title" }) });
    await vi.advanceTimersByTimeAsync(0);
    const reply = s.threadFor(el)?.messages.at(-1);
    expect(reply).toMatchObject({ from: "agent", text: "- Card: card-media, card-title" });
    // Show in DOM opens the tree on the element it was run on, where the names show.
    expect(reply?.named?.map((t) => t.selector)).toEqual([posted.changeSet.request.target.selector]);
    s.resolve(thread.id);
  });

  it("pilot-find-element: the elements around it go; the agent's pick, checked on the page, gets Edit manually", async () => {
    vi.useFakeTimers();
    // The shadow is on a wrapper, not on what was selected.
    const wrapper = document.createElement("section");
    wrapper.className = "shell";
    wrapper.style.boxShadow = "0 4px 12px rgb(0 0 0 / 0.2)";
    el.replaceWith(wrapper);
    wrapper.append(el);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const ask = async (located: unknown) => {
      const { job: sent } = s.comment(el, "the card's shadow", [], "find");
      const posted = posts.at(-1)?.body as { changeSet: { request: { kind: string; around: Array<{ relation: string; tag: string; paints?: Array<{ property: string }> }> } } };
      hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "It's on the card's wrapper.", located } as Partial<Job> & { id: string }) });
      await vi.advanceTimersByTimeAsync(0);
      return { around: posted.changeSet.request.around, reply: s.threadFor(el)?.messages.at(-1) };
    };
    const { around, reply } = await ask({ element: 2, property: "box-shadow" });
    // Numbered from the page down: the body, the wrapper (with its shadow), then what's selected.
    expect(around.slice(0, 3).map((e) => [e.relation, e.tag])).toEqual([["ancestor", "body"], ["ancestor", "section"], ["selected", "div"]]);
    expect(around[1]?.paints?.map((p) => p.property)).toContain("box-shadow");
    expect(reply).toMatchObject({ from: "agent", text: "It's on the card's wrapper.", found: { property: "box-shadow" } });
    expect(findTarget(reply!.found!.target)).toBe(wrapper);
    // A property it doesn't declare: the element still, the search left empty.
    expect((await ask({ element: 2, property: "text-shadow" })).reply?.found).toEqual({ target: expect.objectContaining({ tag: "section" }) });
    // None of the elements sent: the agent's words alone.
    expect((await ask({ element: 99 })).reply?.found).toBeUndefined();
    // One that wasn't sent, by a selector: only when it matches that one alone on the page.
    expect(findTarget((await ask({ selector: "section.shell", property: "box-shadow" })).reply!.found!.target)).toBe(wrapper);
    expect((await ask({ selector: "section, .card" })).reply?.found).toBeUndefined(); // two
    expect((await ask({ selector: "[[nope" })).reply?.found).toBeUndefined();
    wrapper.replaceWith(el);
  });

  it("/props again on a component listed before: its list at once, then the agent's reply updates it (new props show)", async () => {
    vi.useFakeTimers();
    instance.props = { tone: "light" };
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const first = s.comment(el, "", [], "props");
    const before = [{ name: "tone", type: "options" as const, options: ["light", "dark"] }];
    hub().emit({ type: "job", job: job({ id: (first.job as { id: string }).id, status: "done", agent, notes: "1 prop.", props: before }) });
    await vi.advanceTimersByTimeAsync(0);
    // Again: the list from before shows right away, while the agent checks.
    const again = s.comment(el, "", [], "props");
    const early = s.threadFor(el)?.messages.at(-1);
    expect(early).toMatchObject({ from: "agent", early: true, propList: before });
    expect(s.attention).toEqual([]); // not a reply to read: the agent is still on it
    const after = [...before, { name: "badge", type: "text" as const }];
    hub().emit({ type: "job", job: job({ id: (again.job as { id: string }).id, status: "done", agent, notes: "2 props.", props: after }) });
    await vi.advanceTimersByTimeAsync(0);
    const replies = s.threadFor(el)?.messages.filter((m) => m.from === "agent") ?? [];
    expect(replies.map((m) => [m.text, m.propList?.length, !!m.early])).toEqual([
      ["1 prop.", 1, false],
      ["2 props.", 2, false],
    ]);
    s.resolve(first.thread.id);
    instance.props = null;
  });

  it("a prop set from the list: the next message, checked on the page; not there yet, back to the agent once", async () => {
    vi.useFakeTimers();
    instance.props = { tone: "light" };
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const set = { component: "ProductCard", usedIn: "src/App.jsx", set: [{ name: "tone", from: "light", to: "dark" }] };
    const { thread, job: sent } = s.comment(el, "", [], undefined, [], [], false, set);
    const id = (sent as { id: string }).id;
    const posted = posts.at(-1)?.body as { changeSet: { request: { thread: Array<{ props?: unknown }> } } };
    expect(posted.changeSet.request.thread.at(-1)?.props).toEqual(set);
    // Done, but the page still says light after the wait: a follow-up.
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Set." }) });
    await vi.advanceTimersByTimeAsync(7000);
    const retry = posts.find((p) => p.url.endsWith(`/jobs/${id}/retry`))?.body as { issues: string[] };
    expect(retry.issues).toEqual(['`tone` is `"light"`, the designer picked `"dark"`']);
    // Done again, and hot reload brings it: accepted.
    hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "Set.", attempt: 2 }) });
    instance.props = { tone: "dark" };
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.jobs.find((j) => j.id === id)?.checked).toBe(true);
    s.resolve(thread.id);
    instance.props = null;
  });

  it("what a comment mentions with @ goes with it, to the agent and in the thread; with an action, in the task", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const token = { kind: "token" as const, name: "--color-accent", value: "#1cf69e" };
    const { thread } = s.comment(el, "Use --color-accent", [], undefined, [], [token]);
    const posted = posts.at(-1)?.body as { changeSet: { request: { thread: Array<{ references?: unknown[] }> } } };
    expect(posted.changeSet.request.thread[0]?.references).toEqual([token]);
    expect(thread.messages[0]?.references).toEqual([token]);
    s.resolve(thread.id);
    const other = document.createElement("p");
    document.body.append(other);
    s.comment(other, "Use --color-accent", [], "responsive", [], [token]);
    const task = posts.at(-1)?.body as { changeSet: { request: { kind: string; references?: unknown[] } } };
    expect(task.changeSet.request).toMatchObject({ kind: "responsive", references: [token] });
  });

  it("a comment written with the ::before selected says so to the agent and in the thread; with an action or several elements, it's about the whole", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const on = (element: Element, others: Element[] = [], action?: "responsive") =>
      s.comment(element, "Softer", [], action, others, [], false, undefined, undefined, undefined, undefined, "before").thread;
    const thread = on(el);
    const posted = posts.at(-1)?.body as { changeSet: { request: { thread: Array<{ pseudo?: string }> } } };
    expect(posted.changeSet.request.thread[0]?.pseudo).toBe("before");
    expect(thread.messages[0]?.pseudo).toBe("before");
    s.resolve(thread.id);
    const p = () => document.body.appendChild(document.createElement("p"));
    const [a, b, c] = [p(), p(), p()];
    expect(on(a, [b]).messages[0]?.pseudo).toBeUndefined();
    expect(on(c, [], "responsive").messages[0]?.pseudo).toBeUndefined();
  });

  it("an action from the comment box (/responsive) goes as that task, with the words and files, and the agent's notes come back in the thread", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const { thread, job: sent } = s.comment(el, " Two columns on tablet ", [{ id: `${"a".repeat(64)}.png`, name: "sketch.png", thumb: "data:," }], "responsive");
    expect(sent).not.toBeNull();
    const posted = posts.at(-1)?.body as { id: string; changeSet: { note?: string; request: { kind: string; attachments?: unknown[] } } };
    expect(posted.changeSet.request.kind).toBe("responsive");
    expect(posted.changeSet.note).toBe("Two columns on tablet");
    // By id only: the preview stays on the page.
    expect(posted.changeSet.request.attachments).toEqual([{ id: `${"a".repeat(64)}.png`, name: "sketch.png" }]);
    expect(s.threadFor(el)?.messages[0]).toMatchObject({ from: "designer", action: "responsive", jobId: posted.id });
    expect(s.jobOn(el)?.id).toBe(posted.id);
    // Done: the notes are the reply, while Pilot checks the widths.
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Stacks below 768px." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)?.messages.map((m) => [m.from, m.text])).toEqual([
      ["designer", "Two columns on tablet"],
      ["agent", "Stacks below 768px."],
    ]);
    expect(s.attention.map((t) => t.id)).toEqual([thread.id]);
  });

  it("a comment on an element a job is on waits, and goes with the thread once the job is finished", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    const before = posts.length;
    const first = s.comment(el, "Make the icon match");
    const second = s.comment(el, "And a bit bolder");
    expect(first.waiting && second.waiting).toBe(true);
    expect(first.job).toBeNull();
    expect(posts.length).toBe(before); // nothing posted yet
    expect(s.threadFor(el)?.messages.map((m) => m.waiting)).toEqual([true, true]);
    // The job on the element finishes: both go, as one job with the thread.
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent }) });
    await vi.advanceTimersByTimeAsync(0);
    const posted = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string; thread: Array<{ text: string }> } } };
    expect(posted.changeSet.request.kind).toBe("comment");
    expect(posted.changeSet.request.thread.map((m) => m.text)).toEqual(["Make the icon match", "And a bit bolder"]);
    const messages = s.threadFor(el)?.messages ?? [];
    expect(messages.every((m) => m.jobId === posted.id && !m.waiting)).toBe(true);
    expect(s.jobOn(el)?.id).toBe(posted.id);
  });

  it("a comment on several elements: one job about all of them, the thread on the first, a job on each; a task asked there too", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const second = document.createElement("div");
    second.id = "second";
    document.body.append(second);
    const { thread, job: sent } = s.comment(el, "Same height", [], undefined, [second]);
    const posted = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string; target: { selector: string }; others?: Array<{ selector: string }> } } };
    expect(posted.changeSet.request.others?.map((t) => t.selector)).toEqual(["#second"]);
    expect(s.threadFor(el)?.id).toBe(thread.id);
    expect(s.threadFor(second)).toBeNull();
    expect(s.threadOthers(thread)).toEqual([second]);
    expect(s.jobOn(el)?.id).toBe(sent?.id);
    expect(s.jobOn(second)?.id).toBe(sent?.id);
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Both 120px." }) });
    await vi.advanceTimersByTimeAsync(0);
    // The next message in the thread is about the same elements; an action goes as a task on all of them.
    s.comment(el, "", [], "responsive", s.threadOthers(thread));
    const task = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string; others?: unknown[] } } };
    expect(task.changeSet.request.kind).toBe("responsive");
    expect(task.changeSet.request.others).toHaveLength(1);
    expect(s.jobOn(second)?.id).toBe(task.id);
    // While it's on the second element, a comment about both waits.
    expect(s.comment(el, "Bolder too", [], undefined, [second]).waiting).toBe(true);
    // Written with only the first selected, the thread is about that one alone from then on.
    s.resolve(thread.id);
    const alone = s.comment(second, "Just this one");
    expect(alone.waiting).toBe(true);
    expect(alone.thread.others).toBeUndefined();
    // After a reload, the job is found again on both elements, by their selectors.
    s.destroy();
    const reloaded = session();
    expect(reloaded.jobOn(second)?.id).toBe(task.id);
    expect(reloaded.jobOn(el)?.id).toBe(task.id);
    second.remove();
  });

  it("the agent asks: the question goes in a thread on the job's element, the job waits unchecked, and the answer sends it back", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    const question = { text: "Every card, or only this one?", choices: ["All of them", "Only this one"] };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(2_000);
    // Not checked: the change is still previewed. Nothing waits for it there: no agent is on it (see the next test).
    expect(s.jobs.find((j) => j.id === sent.id)?.checked).toBeFalsy();
    expect(s.jobOn(el)).toBeNull();
    const thread = s.threadFor(el) as NonNullable<ReturnType<typeof s.threadFor>>;
    // The edits that went, in the designer's place (sent with no words), then the question.
    expect(thread.messages).toMatchObject([
      { from: "designer", text: "", jobId: sent.id, edits: { styles: 1, texts: 0 } },
      { from: "agent", text: question.text, asks: sent.id, choices: question.choices },
    ]);
    expect(s.attention.map((t) => t.id)).toEqual([thread.id]);
    expect(s.openQuestion(thread)?.id).toBe(sent.id);
    // The designer's next message in the thread is the answer: no new job.
    const before = posts.filter((p) => p.url === "http://hub/jobs").length;
    const answered = s.comment(el, "All of them");
    expect(answered.job?.id).toBe(sent.id);
    expect(answered.waiting).toBe(false);
    expect(posts.filter((p) => p.url === "http://hub/jobs").length).toBe(before);
    expect(posts.at(-1)).toEqual({ url: `http://hub/jobs/${sent.id}/answer`, body: { answer: "All of them" } });
    expect(s.jobs.find((j) => j.id === sent.id)).toMatchObject({ status: "queued", answer: "All of them" });
    expect(s.openQuestion(thread)).toBeNull();
    // Done again: checked as usual, and the notes are the reply in the thread.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent, question, answer: "All of them" }) });
    sheet.textContent = ".card { padding-top: 20px; }";
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question, answer: "All of them", notes: "Card padding is 20px now." }) });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(s.jobs.find((j) => j.id === sent.id)?.checked).toBe(true);
    expect(s.threadFor(el)?.messages.map((m) => [m.from, m.text])).toEqual([
      ["designer", ""],
      ["agent", question.text],
      ["designer", "All of them"],
      ["agent", "Card padding is 20px now."],
    ]);
    // A comment after it: the thread the agent reads leaves out the message that only says which edits went.
    s.comment(el, "Thanks, a bit more");
    const thread2 = (posts.filter((p) => p.url === "http://hub/jobs").at(-1)?.body as { changeSet: { request?: { thread?: { from: string; text: string }[] } } }).changeSet.request?.thread;
    expect(thread2?.map((m) => [m.from, m.text])).toEqual([
      ["agent", question.text],
      ["designer", "All of them"],
      ["agent", "Card padding is 20px now."],
      ["designer", "Thanks, a bit more"],
    ]);
  });

  it("a question's thread marked solved unanswered: asked no more, after a reload too, and the job is checked", async () => {
    vi.useFakeTimers();
    let s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    sheet.textContent = ".card { padding-top: 20px; }";
    const question = { text: "Not changed yet: every card, or only this one?", choices: ["All of them", "Only this one"] };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(0);
    const thread = s.threadFor(el) as NonNullable<ReturnType<typeof s.threadFor>>;
    s.resolve(thread.id);
    expect(s.threadFor(el)).toBeNull();
    expect(s.attention).toEqual([]);
    // The hub still has it asking, and the page reloads (the agent's next job, a hot reload): no thread again.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    s.destroy();
    s = session();
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(s.threadFor(el)).toBeNull();
    expect(s.attention).toEqual([]);
    // What the designer changed landed: checked, no follow-up.
    expect(s.jobs.find((j) => j.id === sent.id)?.checked ?? !s.jobs.some((j) => j.id === sent.id)).toBe(true);
    expect(posts.some((p) => p.url.includes("follow"))).toBe(false);
  });

  it("a job waiting for an answer holds nothing: a comment with edits there goes at once, and the answer waits for it", async () => {
    vi.useFakeTimers();
    const badge = document.createElement("span");
    badge.className = "badge";
    document.body.append(badge);
    let s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    // Sent: the grid's padding, and the badge's outline, which the agent asks about.
    history.apply(el, "padding-top", "20px");
    history.apply(badge, "outline-color", "red");
    const first = s.send() as { id: string };
    sheet.textContent = ".card { padding-top: 20px; }";
    const question = { text: "Every **Badge**, or only this one?", choices: ["All of them", "Only this", "New variant"], element: 2 };
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.jobOn(el)).toBeNull();
    expect(s.jobOn(badge)).toBeNull();
    // After a reload too: still asking, not checked (which would send a follow-up for the badge, the question skipped).
    s.destroy();
    s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.jobs.find((j) => j.id === first.id)).toMatchObject({ status: "done" });
    expect(s.jobs.find((j) => j.id === first.id)?.attempt ?? 1).toBe(1);
    expect(posts.some((p) => p.url.includes("/retry"))).toBe(false);
    expect(s.jobOn(el)).toBeNull();
    // On the grid: an edit, and a comment that takes it, about the badge too. They go at once, as one job.
    history.apply(el, "margin-top", "8px");
    const commented = s.comment(el, "Add another card", [], undefined, [badge], [], true);
    expect(commented.waiting).toBe(false);
    const posted = posts.at(-1)?.body as { id: string; changeSet: { request: { kind: string }; edits: Array<{ changes: Array<{ property: string }> }> } };
    expect(posted.changeSet.request.kind).toBe("comment");
    expect(posted.changeSet.edits.flatMap((e) => e.changes.map((c) => c.property))).toEqual(["margin-top"]);
    // What the first job landed on the grid settled then; the badge's outline is still its, for after the answer.
    expect(history.changes({ job: first.id }).map((c) => c.property)).toEqual(["outline-color"]);
    expect(s.jobOn(el)?.id).toBe(posted.id);
    // The answer (one the agent acts on: Only this needs none, keepAsIs), while the comment's job is on the badge too: it waits.
    const thread = s.threadFor(badge) as NonNullable<ReturnType<typeof s.threadFor>>;
    const before = posts.length;
    s.comment(badge, "New variant");
    expect(posts.length).toBe(before);
    expect(s.jobs.find((j) => j.id === first.id)).toMatchObject({ status: "queued", answer: "New variant", answerWaits: true });
    expect(s.openQuestion(thread)).toBeNull();
    // The hub's copy (still asking, after a reconnect) changes nothing; nor is it posted again.
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, question }) });
    expect(s.jobs.find((j) => j.id === first.id)?.status).toBe("queued");
    // The comment's job is done and checked: the answer goes.
    sheet.textContent = ".card { padding-top: 20px; margin-top: 8px; }";
    hub().emit({ type: "job", job: job({ id: posted.id, status: "done", agent, notes: "Added a card." }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(posts.at(-1)).toEqual({ url: `http://hub/jobs/${first.id}/answer`, body: { answer: "New variant" } });
    expect(s.jobs.find((j) => j.id === first.id)?.answerWaits).toBeUndefined();
    expect(s.jobOn(badge)?.id).toBe(first.id);
    badge.remove();
  });

  it("answered, the job is on what the answer is about: All of them, the element and its look-alikes; the rest settles", async () => {
    vi.useFakeTimers();
    const wrap = document.createElement("div");
    wrap.innerHTML = `<span class="badge">A</span><span class="badge">B</span><span class="badge">C</span>`;
    document.body.append(wrap);
    const [badge, ...copies] = [...wrap.querySelectorAll(".badge")] as HTMLElement[];
    let s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    // The card's padding (landed), and one badge's outline, which the agent asks about.
    history.apply(el, "padding-top", "20px");
    history.apply(badge as HTMLElement, "outline-color", "red");
    const sent = s.send() as { id: string };
    sheet.textContent = ".card { padding-top: 20px; }";
    const question = { text: "Every **Badge**, or only this one?", choices: ["All of them", "Only this", "New variant"], element: 2 };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(0);
    s.comment(badge as HTMLElement, "All of them");
    // On the badge and the two like it, which the agent changes with the component; not on the card, done already.
    expect(s.busy.map((b) => b.element)).toEqual([badge, ...copies]);
    expect(s.jobOn(el)).toBeNull();
    expect(history.changes({ job: sent.id }).map((c) => c.property)).toEqual(["outline-color"]);
    // After a reload too, by their selectors.
    s.destroy();
    s = session();
    expect(s.busy.map((b) => b.element)).toEqual([badge, ...copies]);
    // Done: the reply keeps them, for Edit manually to select them all (the designer chose every one).
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question, answer: "All of them", notes: "Every badge has the outline." }) });
    await vi.advanceTimersByTimeAsync(0);
    const reply = s.threadFor(badge as HTMLElement)?.messages.find((m) => m.replyTo === sent.id);
    expect(reply?.allCopies?.map((t) => findTarget(t))).toEqual([badge, ...copies]);
    s.destroy();
    wrap.remove();
  });

  it("answered Only this: nothing goes back to the agent (it did just that before asking); Pilot replies, and checks the job", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    const question = { text: "Changed only this one: every **card** too?", choices: ["All of them", "Only this", "New variant"], element: 1 };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question, notes: "Changed this card's padding." }) });
    await vi.advanceTimersByTimeAsync(0);
    sheet.textContent = ".card { padding-top: 20px; }";
    const before = posts.length;
    s.comment(el, "Only this");
    await vi.advanceTimersByTimeAsync(10_000);
    // No answer to the hub, no job posted again, no follow-up.
    expect(posts.slice(before).map((p) => p.url)).toEqual([]);
    const thread = s.threadFor(el) as NonNullable<ReturnType<typeof s.threadFor>>;
    expect(thread.messages.slice(-2).map((m) => [m.from, m.text])).toEqual([
      ["designer", "Only this"],
      ["agent", "OK: only this one has it, nothing else changed."],
    ]);
    // Checked as any other: the padding landed, it settles; the reply keeps the card alone, for Edit manually.
    expect(s.openQuestion(thread)).toBeNull();
    expect(history.changes().length).toBe(0);
    expect(thread.messages.at(-1)?.allCopies).toBeUndefined();
    s.destroy();
    sheet.textContent = ".card { padding-top: 10px; }";
  });

  it("a question about all of a job's elements: a thread of its own about them all, on one without a thread", async () => {
    vi.useFakeTimers();
    const icon = document.createElement("span");
    icon.className = "icon";
    document.body.append(icon);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "border-radius", "12px");
    history.apply(icon, "padding-top", "4px");
    const sent = s.send() as { id: string };
    // The card has a thread already: a comment written while the job works (an answered one would close with the
    // card's edits sent, see closeTakenOver).
    s.comment(el, "Rounder corners");
    const question = { text: "Every **Card** and **Icon**, or only the ones you changed?", choices: ["All of them", "Only this"] };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(0);
    // Not under the card's thread: one of its own, on the icon, about both.
    expect(s.threadFor(el)?.messages.length).toBeGreaterThan(0);
    expect(s.threadFor(el)?.messages.some((m) => m.asks === sent.id)).toBe(false);
    const thread = s.threadFor(icon) as NonNullable<ReturnType<typeof s.threadFor>>;
    expect(thread.messages).toMatchObject([{ from: "designer", jobId: sent.id }, { from: "agent", asks: sent.id }]);
    expect(thread.others?.map((t) => t.selector)).toEqual([expect.stringContaining("card")]);
    s.destroy();
    icon.remove();
  });

  it("a job on several elements: the question goes on the one it names, not the first", async () => {
    vi.useFakeTimers();
    const link = document.createElement("a");
    link.className = "feedback";
    document.body.append(link);
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    history.apply(link, "color", "orange");
    const sent = s.send() as { id: string };
    const [, second] = (posts.at(-1)?.body as { changeSet: { edits: Array<{ target: { selector: string } }> } }).changeSet.edits;
    expect(second?.target.selector).toContain("feedback");
    const question = { text: "Every **Footer** link, or only this one?", choices: ["All of them", "Only this"], element: 2 };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, question }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.threadFor(el)).toBeNull();
    const thread = s.threadFor(link) as NonNullable<ReturnType<typeof s.threadFor>>;
    expect(thread.target.selector).toContain("feedback");
    expect(thread.others).toBeUndefined();
    expect(thread.messages).toMatchObject([{ from: "designer", jobId: sent.id }, { from: "agent", asks: sent.id }]);
    link.remove();
  });

  it("stuck: Pilot not running for the site, said once it has lasted; a job queued or being run isn't stuck", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    // Queued, then run: not stuck, however long it takes.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(s.stuck).toBeNull();
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent }) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.stuck).toBeNull();
    // Pilot stopped running for the site (npx usepilot closed, another took over the hub).
    hub().emit({ type: "agents", agents: [], waiting: 0 });
    expect(s.stuck).toBeNull(); // not yet: it may be restarting
    await vi.advanceTimersByTimeAsync(5_000);
    // A page whose loader doesn't name its project: what to do about that.
    expect(s.stuck).toMatchObject({ kind: "no-agent", title: "Pilot isn't running for this site", detail: "Its loader doesn't say which project this is: ask your agent to run npx usepilot@latest update, then run npx usepilot", jobs: [sent.id] });
    expect(s.isStuck(s.jobs[0] as never)).toBe(true);
    // The hub is gone.
    hub().readyState = 2;
    hub().onerror?.();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s.stuck).toMatchObject({ kind: "offline", title: "Pilot isn't running for this site" });
    s.destroy();
  });

  it("a run that failed: said at once with what to do, its changes unsent again (still previewed), until the designer sends again", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    expect(history.changes({ unsent: true })).toEqual([]);
    const error = { title: "Claude Code isn't signed in", detail: "Run claude auth login in a terminal, then send again." };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, error }) });
    expect(s.stuck).toEqual({ kind: "agent-error", ...error, jobs: [sent.id] });
    // Back as unsent changes, still on the page: the next Send has them.
    expect(history.changes({ unsent: true }).map((c) => c.property)).toEqual(["padding-top"]);
    expect(getComputedStyle(el).paddingTop).toBe("20px");
    // Sent again: no longer said.
    s.send();
    expect(s.stuck).toBeNull();
    expect(s.jobs.map((j) => j.id)).not.toContain(sent.id);
    s.destroy();
  });

  it("a run that failed doesn't hide Pilot not running: the jobs still open are said stuck", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    const failed = s.comment(el, "Bolder (fails)").job as { id: string };
    const error = { title: "Claude Code couldn't do this job", detail: "Send again to retry." };
    hub().emit({ type: "job", job: job({ id: failed.id, status: "done", agent, error }) });
    expect(s.stuck).toMatchObject({ kind: "agent-error", jobs: [failed.id] });
    history.apply(el, "padding-top", "20px");
    const open = s.send() as { id: string };
    // Then Pilot stops running for the site: the open job would spin with nothing said.
    hub().emit({ type: "agents", agents: [], waiting: 0 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s.stuck).toMatchObject({ kind: "no-agent", title: "Pilot isn't running for this site", jobs: [open.id] });
    expect(s.isStuck(s.jobs.find((j) => j.id === open.id) as never)).toBe(true);
    s.destroy();
  });

  it("a run that has gone quiet (its agent's service stalled): stuck after 2 minutes with no sign of work, until work shows again", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent, activeAt: at(0) }) });
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1_000);
    expect(s.stuck).toBeNull();
    // Work shows: counted from then.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent, activeAt: at(0) }) });
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1_000);
    expect(s.stuck).toBeNull();
    let heard = 0;
    s.subscribe(() => heard++);
    await vi.advanceTimersByTimeAsync(1_000);
    // Said by itself (a timer), without another event from the hub.
    expect(heard).toBeGreaterThan(0);
    expect(s.stuck).toEqual({
      kind: "quiet",
      title: "Claude Code has gone quiet",
      detail: "No sign of work for 2 minutes. Click to stop it, then send again.",
      jobs: [sent.id],
    });
    // Back at work: no longer stuck.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent, activeAt: at(0) }) });
    expect(s.stuck).toBeNull();
    s.destroy();
  });

  it("a run from a runner that doesn't say when its agent works (an older one) is never said quiet", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent }) });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(s.stuck).toBeNull();
    s.destroy();
  });

  it("a comment thread keeps the agent's session: its next message resumes it", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    const first = s.comment(el, "Bigger").job as { id: string };
    const session1 = { agent: "claude", id: "aaaaaaaa-1111-2222-3333-444444444444" };
    hub().emit({ type: "job", job: job({ id: first.id, status: "done", agent, notes: "Bigger now.", session: session1 }) });
    expect(s.threadFor(el)?.session).toEqual(session1);
    posts = [];
    s.comment(el, "a bit more");
    const posted = posts.find((p) => p.url === "http://hub/jobs")?.body as { changeSet: { request: { session?: unknown } } };
    expect(posted.changeSet.request.session).toEqual(session1);
    s.destroy();
  });

  describe("quiet replies: a comment done as asked ends like a Send", () => {
    const session1 = { agent: "claude", id: "aaaaaaaa-1111-2222-3333-444444444444" };
    const froms = (s: PilotSession) => s.threadFor(el)?.messages.map((m) => m.from);

    it("no reply, nothing to read; once the change is on the page the thread closes, and the next comment resumes its session", async () => {
      vi.useFakeTimers();
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      const { job: sent } = s.comment(el, "More room on top");
      const id = (sent as { id: string }).id;
      await vi.advanceTimersByTimeAsync(0);
      // What the designer hears: a Send's "done", never "reply".
      const cues: string[] = [];
      const stopCues = watchCues(s, (cue) => cues.push(cue));
      hub().emit({ type: "job", job: job({ id, status: "done", agent, notes: "- `padding-top` `10px` → `24px`", done: true, session: session1 }) });
      await vi.advanceTimersByTimeAsync(0);
      // Held: the designer's message is still the last, so nothing counts and only the loader shows.
      expect(froms(s)).toEqual(["designer"]);
      expect(s.attention).toEqual([]);
      // Hot reload: the change is on the page, and the thread closes as a Send ends.
      sheet.textContent = ".card { padding-top: 24px; }";
      await vi.advanceTimersByTimeAsync(600);
      expect(s.jobs.find((j) => j.id === id)?.checked).toBe(true);
      expect(s.threadFor(el)).toBeNull();
      expect(s.attention).toEqual([]);
      expect(cues).toEqual(["done"]);
      stopCues();
      // "A bit more": a new thread, the agent's session resumed.
      posts = [];
      s.comment(el, "A bit more");
      const posted = posts.find((p) => p.url === "http://hub/jobs")?.body as { changeSet: { request: { session?: unknown } } };
      expect(posted.changeSet.request.session).toEqual(session1);
      // Once: the thread has it now.
      expect(s.threadFor(el)?.session).toEqual(session1);
      s.destroy();
    });

    it("a reply of only \"Done.\" counts as done as asked", async () => {
      vi.useFakeTimers();
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      const { job: sent } = s.comment(el, "More room on top");
      await vi.advanceTimersByTimeAsync(0);
      hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done." }) });
      sheet.textContent = ".card { padding-top: 24px; }";
      await vi.advanceTimersByTimeAsync(600);
      expect(s.threadFor(el)).toBeNull();
      s.destroy();
    });

    it("done, but the change isn't on the page: the reply shows, whatever the agent said", async () => {
      vi.useFakeTimers();
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      const { thread, job: sent } = s.comment(el, "More room on top");
      await vi.advanceTimersByTimeAsync(0);
      hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done: more room.", done: true }) });
      await vi.advanceTimersByTimeAsync(3_500);
      expect(froms(s)).toEqual(["designer", "agent"]);
      expect(s.attention.map((t) => t.id)).toEqual([thread.id]);
      s.destroy();
    });

    it("done, but the designer wrote in the thread first: the reply shows, before their message", async () => {
      vi.useFakeTimers();
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      const { job: sent } = s.comment(el, "More room on top");
      await vi.advanceTimersByTimeAsync(0);
      hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done: more room.", done: true }) });
      await vi.advanceTimersByTimeAsync(0);
      s.comment(el, "And bolder");
      expect(s.threadFor(el)?.messages.map((m) => [m.from, m.text])).toEqual([
        ["designer", "More room on top"],
        ["agent", "Done: more room."],
        ["designer", "And bolder"],
      ]);
      s.destroy();
    });

    it("done, but what it added can't be seen (empty, out of the window, a layer that draws nothing yet): the reply shows, with Show in DOM; in sight, it closes", async () => {
      vi.useFakeTimers();
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      const outcomes: Array<[string, boolean, number]> = [];
      const inWindow = { top: 10, left: 10, width: 200, height: 40 };
      for (const [box, text] of [[null, "Note"], [{ top: 2000, left: 0, width: 200, height: 40 }, "Note"], [inWindow, ""], [inWindow, "Note"]] as const) {
        const { thread, job: sent } = s.comment(el, "Add a note under it");
        await vi.advanceTimersByTimeAsync(0);
        hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done.", done: true }) });
        await vi.advanceTimersByTimeAsync(0);
        // The agent's element, on the page with its code (happy-dom draws no box: the box is given).
        const added = document.createElement("p");
        added.textContent = text;
        if (box) added.getBoundingClientRect = () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top, toJSON: () => ({}) });
        el.after(added);
        sheet.textContent = `.card { padding-top: ${20 + outcomes.length}px; }`;
        await vi.advanceTimersByTimeAsync(3_500);
        const open = s.threads.find((t) => t.id === thread.id);
        outcomes.push([box ? `${box.top}${text ? "" : ", nothing drawn"}` : "no box", !!open, open?.messages.at(-1)?.added?.length ?? 0]);
        if (open) s.resolve(thread.id);
        added.remove();
      }
      expect(outcomes).toEqual([
        ["no box", true, 1],
        ["2000", true, 1],
        ["10, nothing drawn", true, 1],
        ["10", false, 0],
      ]);
      s.destroy();
    });

    it("never quiet: a question, something to allow, a comment with a skill", async () => {
      vi.useFakeTimers();
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 1 });
      const replies: Array<string[] | undefined> = [];
      for (const extra of [
        { question: { text: "Every card, or only this one?", choices: ["All of them", "Only this"] } },
        { allow: "Allow fetching example.com in this project's Claude Code settings." },
        { skill: "polish" },
      ]) {
        const { thread, job: sent } = s.comment(el, "More room on top", [], undefined, [], [], false, undefined, "skill" in extra ? extra.skill : undefined);
        await vi.advanceTimersByTimeAsync(0);
        const { skill: _, ...fields } = { skill: undefined, ...extra };
        hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Done.", done: true, ...fields }) });
        sheet.textContent = `.card { padding-top: ${20 + replies.length}px; }`;
        await vi.advanceTimersByTimeAsync(3_500);
        replies.push(s.threads.find((t) => t.id === thread.id)?.messages.map((m) => m.from));
        s.resolve(thread.id);
      }
      expect(replies).toEqual([
        ["designer", "agent"],
        ["designer", "agent"],
        ["designer", "agent"],
      ]);
      s.destroy();
    });

    it("Mark as solved keeps no session: the next comment starts afresh", async () => {
      const s = session();
      hub().emit({ type: "agents", agents: [agent], waiting: 0 });
      const { thread, job: sent } = s.comment(el, "Bigger");
      hub().emit({ type: "job", job: job({ id: (sent as { id: string }).id, status: "done", agent, notes: "Bigger now: `24px`.", session: session1 }) });
      s.resolve(thread.id);
      posts = [];
      s.comment(el, "Smaller");
      const posted = posts.find((p) => p.url === "http://hub/jobs")?.body as { changeSet: { request: { session?: unknown } } };
      expect(posted.changeSet.request.session).toBeUndefined();
      s.destroy();
    });
  });

  it("Pilot not running: said after a moment even with nothing sent (nothing else can hand changes over); a comment is kept; threads survive a reload", async () => {
    vi.useFakeTimers();
    const s0 = session();
    hub().emit({ type: "agents", agents: [], waiting: 0 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s0.stuck).toMatchObject({ kind: "no-agent", title: "Pilot isn't running for this site", jobs: [] });
    s0.destroy();
    vi.useRealTimers();
    const s = session();
    const { job: sent, changeSet } = s.comment(el, "Swap these two");
    expect(sent).toBeNull();
    expect(changeSet.request?.kind).toBe("comment");
    expect(posts.some((p) => p.url === "http://hub/jobs")).toBe(false);
    s.destroy();
    const reloaded = session();
    expect(reloaded.threadFor(el)?.messages.map((m) => m.text)).toEqual(["Swap these two"]);
  });

  it("the agent asks for a width check: the page that has the job answers it", async () => {
    widths.checks = [{ problems: 0 }];
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const sent = s.request(el, "responsive") as { id: string };
    hub().emit({ type: "check", requestId: "r1", jobId: sent.id });
    hub().emit({ type: "check", requestId: "r2", jobId: "another-tabs-job" });
    await vi.waitFor(() => expect(posts.some((p) => p.url === "http://hub/checks/r1")).toBe(true));
    const answer = posts.find((p) => p.url === "http://hub/checks/r1")?.body as { check: { problems: number; widths: unknown[] } };
    expect(answer.check.problems).toBe(0);
    expect(answer.check.widths.length).toBeGreaterThan(1);
    expect(posts.some((p) => p.url === "http://hub/checks/r2")).toBe(false);
  });

  it("a task done: Pilot checks the widths; problems go back once as a follow-up, then Pilot takes what the code gives", async () => {
    vi.useFakeTimers();
    widths.checks = [{ problems: 1 }, { problems: 1 }];
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    const sent = s.request(el, "responsive") as { id: string };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, notes: "Stacks below 768px" }) });
    await vi.advanceTimersByTimeAsync(1_000);
    const retry = posts.find((p) => p.url.endsWith(`/jobs/${sent.id}/retry`))?.body as { issues: string[] };
    expect(retry.issues).toEqual(["375px: `div` sticks out of the viewport by 40px."]);
    expect(s.jobs[0]).toEqual(expect.objectContaining({ status: "queued", attempt: 2 }));
    // The follow-up done: still a problem, but Pilot takes what the code gives now.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, attempt: 2 }) });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(s.jobs[0]).toEqual(expect.objectContaining({ status: "done", checked: true }));
    expect(posts.filter((p) => p.url.endsWith("/retry")).length).toBe(1);
  });

  it("the agent's done: the page checks the job, settles what landed, reports how it came out", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent }) });
    expect(s.jobs[0]?.status).toBe("working");
    sheet.textContent = ".card { padding-top: 20px; }"; // the agent's edit arrived
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, notes: "pt-5" }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(history.changes()).toEqual([]);
    expect(s.jobs[0]).toEqual(expect.objectContaining({ status: "done", notes: "pt-5", checked: true }));
    // Nothing to follow up on.
    expect(posts.some((p) => p.url.endsWith("/retry"))).toBe(false);
    // All landed: it leaves the list after a moment.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(s.jobs).toEqual([]);
  });

  it("a change that didn't land goes back to the agent once; after the follow-up, Pilot takes what the code gives", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    // The agent says done, but the page still gives 10px.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent }) });
    await vi.advanceTimersByTimeAsync(16_000);
    const retry = posts.find((p) => p.url === `http://hub/jobs/${sent.id}/retry`);
    expect(retry?.body.differences).toEqual([expect.objectContaining({ property: "padding-top", expected: "20px", actual: "10px" })]);
    expect(s.jobs[0]).toEqual(expect.objectContaining({ status: "queued", attempt: 2 }));
    // Still previewed while the agent fixes it.
    expect(el.style.paddingTop).toBe("20px");
    // The follow-up: the agent kept 12px on purpose. Pilot accepts it.
    hub().emit({ type: "job", job: job({ id: sent.id, status: "working", agent, attempt: 2 }) });
    sheet.textContent = ".card { padding-top: 12px; }";
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent, attempt: 2, notes: "kept the 12px step" }) });
    // Final once nothing changes for a while (UNSEEN), not the whole SETTLE_TIME.
    await vi.advanceTimersByTimeAsync(7_000);
    expect(history.changes()).toEqual([]);
    expect(el.style.paddingTop).toBe("");
    expect(s.jobs[0]).toEqual(expect.objectContaining({ checked: true, notes: "kept the 12px step" }));
    expect(posts.filter((p) => p.url.endsWith("/retry")).length).toBe(1);
  });

  it("a stale update from before the follow-up is ignored", async () => {
    vi.useFakeTimers();
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 1 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent }) });
    await vi.advanceTimersByTimeAsync(16_000);
    hub().emit({ type: "job", job: job({ id: sent.id, status: "done", agent }) }); // attempt 1 again
    expect(s.jobs[0]?.status).toBe("queued");
  });

  it("cancel takes a job back: its changes are unsent again", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    s.cancel(sent.id);
    expect(posts.at(-1)?.url).toBe(`http://hub/jobs/${sent.id}/cancel`);
    expect(s.jobs).toEqual([]);
    expect(s.unsent).toBe(1);
  });

  it("jobs survive a reload, and the unfinished ones are posted again on connect", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    s.destroy();
    posts = [];
    const after = session();
    expect(after.jobs.map((j) => j.id)).toEqual([sent.id]);
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    expect(posts.map((p) => [p.url, p.body.id])).toEqual([["http://hub/jobs", sent.id]]);
  });

  it("a job already applied before the reload doesn't come back", () => {
    localStorage.setItem("pilot:site:jobs", JSON.stringify([{ ...job({ id: "old", status: "done" }), checked: true }]));
    expect(session().jobs).toEqual([]);
  });

  it("ignores another tab's jobs on the same page", () => {
    const s = session();
    hub().emit({ type: "job", job: job({ id: "other-tab", status: "done" }) });
    expect(s.jobs).toEqual([]);
  });
});

describe("timings", () => {
  it("where a job's time went: waiting for an agent, the agent, Pilot's check", () => {
    expect(
      timings({
        createdAt: "2026-11-18T10:00:00.000Z",
        takenAt: "2026-11-18T10:00:00.400Z",
        doneAt: "2026-11-18T10:00:12.700Z",
        checkedAt: "2026-11-18T10:00:13.300Z",
      }),
    ).toEqual({ waiting: 0.4, agent: 12.3, check: 0.6, total: 13.3 });
    expect(timings({ createdAt: "2026-11-18T10:00:00.000Z" })).toEqual({ waiting: null, agent: null, check: null, total: null });
  });
});

describe("an agent on an older Pilot", () => {
  it("its own hub not there, an older one answering on its port: said on the toolbar, with no job", async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    // Only the previous version's port answers (no-cors: the page can't read it, only that it's there).
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked.push(url);
      if (url.endsWith(`:${4747 + BRIDGE_VERSION - 1}/`) && init?.mode === "no-cors") return new Response(null);
      throw new TypeError("refused");
    });
    const s = new PilotSession(history, { bridge: DEFAULT_BRIDGE_URL, onLaunch: () => {} });
    (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    s.start();
    hub().readyState = 2;
    hub().onerror?.();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked[0]).toBe(`http://127.0.0.1:${4747 + BRIDGE_VERSION - 1}/`);
    expect(s.stuck).toMatchObject({ kind: "older-agent", title: "Pilot isn't running for this site", jobs: [] });
    s.destroy();
    vi.unstubAllGlobals();
  });

  it("nothing answers: no older Pilot", async () => {
    expect(await olderHub(async () => Promise.reject(new TypeError("refused")))).toBeNull();
  });
});

describe("the page's project", () => {
  it("goes to the hub with the page (npx usepilot runs for its own project's pages), and the toolbar names it", async () => {
    vi.useFakeTimers();
    const s = session("shop");
    expect(hub().url).toBe("http://hub/events?project=shop");
    hub().emit({ type: "agents", agents: [], waiting: 0 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s.stuck).toMatchObject({ title: "Pilot isn't running for shop", detail: "Restart your dev server if Pilot starts with it, or run npx usepilot in your project's folder" });
    s.destroy();
  });
});

describe("before the agent is ready (Pilot started with the dev server)", () => {
  const notSignedIn = { ...agent, setup: { state: "not-signed-in" as const, agent: "Claude Code", command: "claude auth login", canSignIn: true } };

  it("what's sent waits, and the page says what to do: sign in (Send opens its page), or install", async () => {
    vi.useFakeTimers();
    const s = session("shop");
    hub().emit({ type: "agents", agents: [notSignedIn], waiting: 0 });
    // Pilot runs for the site: Send works, and the job waits in the hub's queue.
    expect(s.canSendToAgent).toBe(true);
    history.apply(el, "padding-top", "20px");
    const sent = s.send() as { id: string };
    expect(sent).toBeTruthy();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s.stuck).toEqual({
      kind: "setup",
      title: "Sign in to Claude Code",
      detail: "Click Send to open its sign-in page, or run claude auth login in a terminal. What you send waits until then",
      jobs: [sent.id],
    });
    hub().emit({ type: "agents", agents: [{ ...agent, setup: { state: "not-installed", agent: "Claude Code", command: "curl -fsSL https://claude.ai/install.sh | bash, then claude auth login" } }], waiting: 0 });
    expect(s.stuck).toMatchObject({
      title: "Claude Code isn't installed",
      detail: "Ask your agent to install Claude Code's command-line tool, or run curl -fsSL https://claude.ai/install.sh | bash, then claude auth login in a terminal. What you send waits until then",
    });
    hub().emit({ type: "agents", agents: [{ ...agent, setup: { state: "not-installed", command: "Install your coding agent's command-line tool and sign in: Codex: npm install -g @openai/codex, then codex login." } }], waiting: 0 });
    expect(s.stuck).toMatchObject({
      title: "No coding agent installed",
      detail: "Ask your agent to install its command-line tool, or: Install your coding agent's command-line tool and sign in: Codex: npm install -g @openai/codex, then codex login. What you send waits until then",
    });
    hub().emit({ type: "agents", agents: [{ ...agent, setup: { state: "signing-in", agent: "Claude Code", command: "claude auth login", url: "https://claude.ai/oauth" } }], waiting: 0 });
    expect(s.stuck).toMatchObject({ title: "Signing in to Claude Code", detail: "Finish in the browser (https://claude.ai/oauth). What you send waits until then" });
    // Ready: nothing stuck; the job runs.
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    expect(s.stuck).toBeNull();
    s.destroy();
  });

  it("sending while it isn't signed in starts its sign-in; not when it can't (not installed), nor once it's ready", () => {
    const s = session();
    const signIns = () => posts.filter((p) => p.url === "http://hub/setup/sign-in").length;
    hub().emit({ type: "agents", agents: [notSignedIn], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    s.send();
    expect(signIns()).toBe(1);
    hub().emit({ type: "agents", agents: [{ ...agent, setup: { state: "not-installed", command: "x" } }], waiting: 0 });
    history.apply(el, "padding-top", "24px");
    s.send();
    expect(signIns()).toBe(1);
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "28px");
    s.send();
    expect(signIns()).toBe(1);
    s.destroy();
  });

  it("sent while it wasn't installed, then installed: Send signs it in with nothing new to send, and so does a comment that waits", () => {
    const s = session();
    const signIns = () => posts.filter((p) => p.url === "http://hub/setup/sign-in").length;
    hub().emit({ type: "agents", agents: [{ ...agent, setup: { state: "not-installed", agent: "Claude Code", command: "x" } }], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    expect(s.send()).toBeTruthy();
    expect(signIns()).toBe(0);
    // Installed now, not signed in: what was sent waits; Send has nothing new, and still opens the sign-in page.
    hub().emit({ type: "agents", agents: [notSignedIn], waiting: 0 });
    expect(s.unsent).toBe(0);
    expect(s.send()).toBeNull();
    expect(signIns()).toBe(1);
    // A comment on the element the job is on waits for it (nothing posted): it signs in too.
    const { waiting } = s.comment(el, "Make it bigger");
    expect(waiting).toBe(true);
    expect(signIns()).toBe(2);
    s.destroy();
  });

  it("one agent ready among several (two projects' runners on one site): nothing waits", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [notSignedIn, { id: "b", label: "Codex · app" }], waiting: 0 });
    expect(s.setup).toBeNull();
    s.destroy();
  });
});

describe("closing Pilot", () => {
  it("tells the hub (the site's other tabs close too), and leaves the jobs alone: Pilot keeps running them", () => {
    const s = session();
    hub().emit({ type: "agents", agents: [agent], waiting: 0 });
    history.apply(el, "padding-top", "20px");
    const queued = s.send() as { id: string };
    s.quit();
    expect(s.jobs.map((j) => j.id)).toEqual([queued.id]);
    expect(posts.map((p) => p.url)).toContain("http://hub/quit");
    expect(posts.some((p) => p.url.includes("/cancel"))).toBe(false);
    s.destroy();
  });

  it("quit in another tab of the site: this one closes too", () => {
    let quits = 0;
    const s = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {}, onQuit: () => quits++ });
    (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    s.start();
    hub().emit({ type: "quit" });
    expect(quits).toBe(1);
    s.destroy();
  });
});
