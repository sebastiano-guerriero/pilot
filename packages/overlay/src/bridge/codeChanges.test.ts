// @vitest-environment happy-dom
import type { Job, PageEvent } from "@pilot/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followPages } from "../dom/pages.ts";
import { textProperty } from "../dom/text.ts";
import { EditHistory } from "../edits/history.ts";
import { resolveTarget } from "../edits/persist.ts";
import { checkJob } from "../edits/verify.ts";
import { inlinePreview } from "../test/inlinePreview.ts";
import { PilotSession } from "./session.ts";

/** The code changing under edits not sent yet (a git sync, another branch): edits/drift.ts, through the session. */
let hub: ((event: PageEvent) => void) | null = null;
class FakeEventSource {
  readonly OPEN = 1;
  readyState = 1;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor(readonly url: string) {
    hub = (event) => this.onmessage?.({ data: JSON.stringify(event) });
  }
  close() {}
}
const agent = { id: "a", label: "Claude Code · app" };
const card = (t: string) => `<article class="card"><h2>${t}</h2></article>`;
const $ = (s: string, i = 0) => document.querySelectorAll(s)[i] as HTMLElement;
let sheet: HTMLStyleElement;
let stops: Array<() => void>;
/** The page's CSS as the code has it now: a new stylesheet, as hot reload brings. */
const code = (css: string) => {
  sheet?.remove();
  sheet = document.createElement("style");
  sheet.textContent = css;
  document.head.append(sheet);
};
const draw = () => {
  document.body.innerHTML = `<main>${["Lamp", "Chair"].map(card).join("")}</main>`;
};
const settle = () => vi.advanceTimersByTimeAsync(2_500);

function load(saved?: EditHistory) {
  for (const stop of stops.splice(0)) stop();
  draw();
  const history = new EditHistory(inlinePreview());
  if (saved) history.load(JSON.parse(JSON.stringify(saved.serialize())), resolveTarget);
  const s = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
  (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
  s.start();
  hub?.({ type: "agents", agents: [agent], waiting: 1 });
  stops.push(followPages({ look: () => history.missing && history.reattach(resolveTarget), arrived: () => s.arrived(), follow: (d) => s.follow(d) }), () => s.destroy());
  return { s, history };
}
const done = (id: string) =>
  hub?.({
    type: "job",
    job: { id, origin: "", createdAt: "", updatedAt: "", status: "done", agent, changeSet: { id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] } } as Job,
  });

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  stops = [];
  draw();
  code(".card { padding-top: 16px; color: red; }");
  vi.stubGlobal("fetch", async () => ({ ok: true }) as Response);
});
afterEach(() => {
  for (const stop of stops) stop();
  sheet.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the code changing under unsent edits", () => {
  it("something else in it, or the same value written another way: nothing", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    code(".card { padding-top: 16px; color: blue; margin: 4px; }");
    await settle();
    expect([s.unsent, s.clashing]).toEqual([1, 0]);
  });

  it("another value for the same property: kept, sent, and counted as changed in the code too; back as it was, not", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    code(".card { padding-top: 32px; }");
    await settle();
    expect([s.unsent, s.clashing]).toEqual([1, 1]);
    // After a reload too.
    const again = load(history);
    expect(again.s.clashing).toBe(1);
    code(".card { padding-top: 16px; }");
    await vi.advanceTimersByTimeAsync(5_000);
    expect([again.s.unsent, again.s.clashing]).toEqual([1, 0]);
  });

  it("the designer's very value: nothing left to send; the code back (another branch), it is again; edited again, too", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    code(".card { padding-top: 28px; }");
    await settle();
    expect(s.unsent).toBe(0);
    expect(s.send()).toBeNull();
    code(".card { padding-top: 16px; }");
    await settle();
    expect(s.unsent).toBe(1);
    code(".card { padding-top: 28px; }");
    await settle();
    history.apply($(".card"), "padding-top", "30px");
    expect(s.unsent).toBe(1);
  });

  it("a Send of the rest is done with the ones the code has", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    history.apply($(".card"), "color", "green");
    await settle();
    code(".card { padding-top: 28px; color: red; }");
    await settle();
    expect(s.send()?.changeSet.edits[0]?.changes.map((c) => c.property)).toEqual(["color"]);
    expect(history.changes().map((c) => c.property)).toEqual(["color"]);
  });

  it("a text changed in both", async () => {
    const { s, history } = load();
    history.apply($("h2"), textProperty(0), "Desk lamp", undefined, { from: "Lamp" });
    await settle();
    expect(s.clashing).toBe(0);
    document.body.innerHTML = `<main>${["Floor lamp", "Chair"].map(card).join("")}</main>`;
    await settle();
    expect([s.unsent, s.clashing]).toEqual([1, 1]);
  });

  it("a value for some widths added over the base one: changed in the code too", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    code(".card { padding-top: 16px; } @media (min-width: 768px) { .card { padding-top: 32px; } }");
    await settle();
    expect([s.unsent, s.clashing]).toEqual([1, 1]);
    code(".card { padding-top: 16px; }");
    await settle();
    expect(s.clashing).toBe(0);
  });

  it("the layout it needs is gone: the agent is told, and Pilot takes its word", async () => {
    const { s, history } = load();
    code(".card { display: grid; gap: 8px; }");
    history.apply($(".card"), "gap", "40px");
    history.apply($("h2"), "justify-self", "center");
    // Set on what never had the layout: the designer's own doing, nothing the code took away.
    history.apply($(".card", 1), "flex-direction", "column");
    await settle();
    code(".card { display: block; }");
    await settle();
    const job = s.send();
    expect(job?.changeSet.edits.map((e) => e.changes[0]?.stale)).toEqual([
      { layout: { was: "`display: grid`", now: "`display: block`" } },
      { layout: { was: "its parent `display: grid`", now: "its parent `display: block`" } },
      undefined,
    ]);
    expect(checkJob(history, job?.id as string).results.slice(0, 2).map((r) => r.outcome)).toEqual(["unchecked", "unchecked"]);
  });

  it("its modifier's parent, or the project's rule for it, is gone: the agent is told", async () => {
    const { s, history } = load();
    code(".card { padding: 4px } .group:hover .card { padding: 8px }");
    ($("main") as HTMLElement).className = "shelf group";
    history.apply($(".card"), "padding", "28px", undefined, { condition: { words: ".shelf:hover &", selector: ".shelf:hover &" } });
    history.apply($(".card", 1), "padding", "20px", undefined, { condition: { words: "group-hover", selector: ".group:hover &", project: true } });
    await settle();
    ($("main") as HTMLElement).className = "rack group";
    code(".card { padding: 4px }");
    await settle();
    const changes = s.send()?.changeSet.edits.map((e) => e.changes[0]);
    expect(changes?.map((c) => [c?.stale, c?.condition?.project])).toEqual([[{ condition: "gone" }, undefined], [{ condition: "unused" }, undefined]]);
  });

  it("the token it uses is gone: still shown as it was picked, and the agent gets its value", async () => {
    code(".card { --brand: rgb(1, 2, 3); color: red; }");
    const { s, history } = load();
    history.apply($(".card"), "color", "var(--brand)");
    await settle();
    code(".card { color: red; }");
    await settle();
    expect($(".card").style.color).toBe("var(--brand, rgb(1, 2, 3))");
    expect(s.send()?.changeSet.edits[0]?.changes[0]).toMatchObject({ to: "var(--brand)", stale: { tokens: { "--brand": "rgb(1, 2, 3)" } } });
  });

  it("a text cut up by an element added: the page's shows, and the agent gets both", async () => {
    const { s, history } = load();
    history.apply($("h2"), textProperty(0), "Desk lights", undefined, { from: "Lamp" });
    await settle();
    expect($("h2").textContent).toBe("Desk lights");
    document.body.innerHTML = `<main>${["The <b>big</b> lamp", "Chair"].map(card).join("")}</main>`;
    await settle();
    expect($("h2").textContent).toBe("The big lamp");
    expect([s.unsent, s.clashing]).toEqual([1, 1]);
    const job = s.send();
    expect(job?.changeSet.edits[0]?.texts).toEqual([{ from: "Lamp", to: "Desk lights", now: "The big lamp" }]);
    // Written with the element kept: the whole text is the designer's.
    $("h2").innerHTML = "Desk <b>lights</b>";
    expect(checkJob(history, job?.id as string).landed).toHaveLength(1);
  });

  it("Pilot's own job changing it isn't a clash", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    const id = s.send()?.id as string;
    history.apply($(".card"), "padding-top", "40px");
    code(".card { padding-top: 28px; }");
    done(id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect([s.jobs.length, s.unsent, s.clashing]).toEqual([0, 1, 0]);
    const other = load();
    other.history.apply($(".card"), "color", "green");
    await settle();
    const comment = other.s.comment($("h2", 1), "Redo the colors").job?.id as string;
    await settle(); // the agent works a while
    code(".card { padding-top: 28px; color: orange; }");
    done(comment);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([other.s.unsent, other.s.clashing]).toEqual([1, 0]);
    code(".card { padding-top: 28px; color: purple; }");
    await settle();
    expect(other.s.clashing).toBe(1);
  });

  it("synced while an agent works: the job, its edits and its loader stay on their card; removed, on none, and it ends", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    const job = s.send() as NonNullable<ReturnType<typeof s.send>>;
    await settle();
    $("main").insertAdjacentHTML("beforeend", card("Chair"));
    $("h2", 0).textContent = "New";
    $("h2", 1).textContent = "Lamp";
    await settle();
    expect(s.elementsOf(job)).toEqual([$(".card", 1)]);
    expect([0, 1, 2].map((i) => $(".card", i).style.paddingTop)).toEqual(["", "28px", ""]);
    // Lamp removed: Chair is written into its element.
    $(".card", 2).remove();
    $("h2", 1).textContent = "Chair";
    await settle();
    expect(s.elementsOf(job)).toEqual([]);
    expect([0, 1].map((i) => $(".card", i).style.paddingTop)).toEqual(["", ""]);
    done(job.id);
    await vi.advanceTimersByTimeAsync(30_000);
    expect([s.jobs.length, s.unsent, history.changes().length]).toEqual([0, 0, 0]);
  });

  it("synced while an agent works, on something the job isn't about: a clash all the same", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    await settle();
    const id = s.send()?.id as string;
    history.apply($(".card", 1), "color", "green");
    history.apply($(".card", 1), "padding-top", "40px");
    await settle();
    code(".card { padding-top: 28px; color: orange; }");
    await settle();
    done(id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(history.changes({ unsent: true }).map((c) => [c.property, c.drift])).toEqual([["color", "clash"], ["padding-top", undefined]]);
    expect(s.clashing).toBe(1);
  });

  it("another card written into its element: the edit and the comment follow theirs", async () => {
    const { s, history } = load();
    history.apply($(".card"), "padding-top", "28px");
    s.comment($(".card", 1), "Nicer");
    done(s.jobs[0]?.id as string);
    await vi.advanceTimersByTimeAsync(30_000);
    $("main").insertAdjacentHTML("beforeend", card("Chair"));
    $("h2", 0).textContent = "New";
    $("h2", 1).textContent = "Lamp";
    await settle();
    expect(history.changes().map((c) => c.element.textContent)).toEqual(["Lamp"]);
    expect([0, 1, 2].map((i) => $(".card", i).style.paddingTop)).toEqual(["", "28px", ""]);
    expect(s.threads.map((t) => s.threadElement(t))).toEqual([$(".card", 2)]);
    // Its card gone: shown on none, still there to send; back, it's found.
    $(".card", 1).remove();
    await settle();
    expect(s.unsent).toBe(1);
    expect([0, 1].map((i) => $(".card", i).style.paddingTop)).toEqual(["", ""]);
    $("main").insertAdjacentHTML("afterbegin", card("Lamp"));
    await settle();
    expect($(".card", 0).style.paddingTop).toBe("28px");
  });
});
