// @vitest-environment happy-dom
import { type Job, LOOK_AWAY, type PageEvent } from "@pilot/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followPages } from "../dom/pages.ts";
import { EditHistory } from "../edits/history.ts";
import { persistentHistory, resolveTarget } from "../edits/persist.ts";
import { inlinePreview } from "../test/inlinePreview.ts";
import { PilotSession } from "./session.ts";

/** A site of two pages with the same structure: their h1s have the same selector, and share the header. */
const HEADER = '<header><a class="logo">Acme</a></header>';
const PRICING = `${HEADER}<main><h1 class="title">Pricing</h1></main>`;
const ABOUT = `${HEADER}<main><h1 class="title">About us</h1></main>`;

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
let posts: Array<{ url: string; body: Record<string, unknown> }>;
let sheet: HTMLStyleElement;
let stops: Array<() => void>;
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const retries = () => posts.filter((p) => p.url.endsWith("/retry"));

/** Pilot on the page as it is now, everything it kept in the tab restored: what a page load does. */
function load(path: string, html: string, saved?: EditHistory) {
  for (const stop of stops.splice(0)) stop();
  go(path, html);
  const history = new EditHistory(inlinePreview());
  if (saved) history.load(JSON.parse(JSON.stringify(saved.serialize())), resolveTarget);
  const s = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
  (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
  s.start();
  hub?.({ type: "agents", agents: [agent], waiting: 1 });
  const stop = followPages({ look: () => history.missing && history.reattach(resolveTarget), arrived: () => s.arrived(), follow: (drawn) => s.follow(drawn) });
  stops.push(stop, () => s.destroy());
  return { s, history };
}
/** An app's link: the address, then the page. */
function go(path: string, html: string) {
  window.history.pushState(null, "", path);
  document.body.innerHTML = html;
}
const done = (id: string, patch: Partial<Job> = {}) =>
  hub?.({
    type: "job",
    job: { id, origin: "", createdAt: "", updatedAt: "", status: "done", agent, changeSet: { id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] }, ...patch },
  });

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  stops = [];
  posts = [];
  sheet = document.createElement("style");
  sheet.textContent = ".title { padding-top: 10px; }";
  document.head.append(sheet);
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    posts.push({ url, body: JSON.parse(init.body) });
    return { ok: true } as Response;
  });
});
afterEach(() => {
  for (const stop of stops) stop();
  sheet.remove();
  document.body.innerHTML = "";
  window.history.pushState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a question about an element on another page", () => {
  const card = { text: "Every title too?", choices: ["All of them", "Only this"], element: 1 };

  it("is asked there, not on this page's: its page counts it, and it's answered there", async () => {
    const at = load("/pricing", PRICING);
    at.history.apply($("h1"), "padding-top", "24px");
    go("/about", ABOUT);
    at.history.apply($("h1"), "padding-top", "30px");
    at.history.apply($(".logo"), "padding-top", "4px");
    const id = at.s.send()?.id as string;
    done(id, { question: card });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(at.s.threads.map((t) => [t.target.page, t.target.text, t.messages.at(-1)?.asks])).toEqual([["/pricing", "Pricing", id]]);
    expect(at.s.elsewhere.map((p) => [p.page, p.threads.length])).toEqual([["/pricing", 1]]);
    go("/pricing", PRICING);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(at.s.threadFor($("h1"))?.messages.at(-1)?.text).toBe("Every title too?");
    expect(at.s.elsewhere).toEqual([]);
  });

  it("with nothing of the job on this page, it's asked all the same, once", async () => {
    const at = load("/pricing", PRICING);
    at.history.apply($("h1"), "padding-top", "24px");
    go("/about", '<main><p>About</p></main>');
    const id = at.s.send()?.id as string;
    done(id, { question: { text: "Which size?", choices: [] } });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(at.s.elsewhere.map((p) => [p.page, p.threads.length])).toEqual([["/pricing", 1]]);
    load("/about", ABOUT, at.history);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(at.s.threads.flatMap((t) => t.messages.filter((m) => m.asks))).toHaveLength(1);
  });

  it("about something not shown now (a closed dialog): asked once it shows", async () => {
    const at = load("/pricing", `${PRICING}<dialog class="offer">Offer</dialog>`);
    at.history.apply($(".offer"), "padding-top", "24px");
    const id = at.s.send()?.id as string;
    const offer = $(".offer");
    offer.remove();
    done(id, { question: { text: "Which size?", choices: [] } });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(at.s.threads).toEqual([]);
    document.body.append(offer);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(at.s.threadFor(offer)?.messages.at(-1)?.asks).toBe(id);
  });
});

describe("a job done while the designer is on another page", () => {
  function sentFromPricing() {
    const at = load("/pricing", PRICING);
    at.history.apply($("h1"), "padding-top", "24px");
    return { ...at, id: at.s.send()?.id as string };
  }

  it("keeps its changes for their page, over for everything else; there, one that landed leaves", async () => {
    const { s, history, id } = sentFromPricing();
    go("/about", ABOUT);
    done(id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.jobs).toMatchObject([{ id, later: true }]);
    expect(history.changes()).toHaveLength(1);
    expect(s.unsent).toBe(0);
    expect($("h1").style.paddingTop).toBe("");
    // The next page's h1 is free.
    expect(s.jobOn($("h1"))).toBeNull();
    sheet.textContent = ".title { padding-top: 24px; }";
    go("/pricing", PRICING);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(history.changes()).toEqual([]);
    expect(s.jobs).toEqual([]);
    expect(retries()).toEqual([]);
  });

  it("one that didn't land goes back to the agent once the designer is back, by a link or a page load", async () => {
    for (const reload of [false, true]) {
      posts = [];
      sessionStorage.clear();
  localStorage.clear();
      const { history, id } = sentFromPricing();
      let at = reload ? load("/about", ABOUT, history) : null;
      if (!reload) go("/about", ABOUT);
      done(id);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(retries()).toEqual([]);
      if (at) at = load("/pricing", PRICING, at.history);
      else go("/pricing", PRICING);
      await vi.advanceTimersByTimeAsync(9_000);
      expect(retries().map((p) => p.body.differences)).toEqual([[expect.objectContaining({ property: "padding-top", expected: "24px", actual: "10px" })]]);
      expect($("h1").style.paddingTop).toBe("24px");
    }
  });

  it("back on a page that draws late: the change waits for its element", async () => {
    const { s, history, id } = sentFromPricing();
    go("/about", ABOUT);
    done(id);
    await vi.advanceTimersByTimeAsync(2_000);
    go("/pricing", HEADER);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(history.changes()).toHaveLength(1);
    document.body.innerHTML = PRICING;
    await vi.advanceTimersByTimeAsync(8_000);
    expect(retries()).toHaveLength(1);
    expect(s.jobs).toMatchObject([{ id, status: "queued", attempt: 2 }]);
  });

  it("changes on both pages: this one's are checked now, the other's there, named with their page; its try used, they're unsent again", async () => {
    const { s, history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "24px");
    go("/about", ABOUT);
    history.apply($("h1"), "padding-top", "32px");
    const id = s.send()?.id as string;
    done(id);
    await vi.advanceTimersByTimeAsync(9_000);
    // About's goes back; pricing's isn't in it.
    expect(retries().map((p) => p.body.differences)).toEqual([[expect.objectContaining({ expected: "32px" })]]);
    sheet.textContent = "";
    sheet.textContent = ".title { padding-top: 32px; }";
    done(id, { attempt: 2 });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(s.jobs).toMatchObject([{ id, later: true }]);
    expect(history.changes().map((c) => c.value)).toEqual(["24px"]);
    go("/pricing", PRICING);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(retries()).toHaveLength(1);
    expect(s.jobs).toEqual([]);
    expect(s.unsent).toBe(1);
    expect($("h1").style.paddingTop).toBe("24px");
  });
  it("a difference on a page the job wasn't sent from says which", async () => {
    const { s, history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "24px");
    go("/about", ABOUT);
    const id = s.send()?.id as string;
    done(id);
    await vi.advanceTimersByTimeAsync(2_000);
    go("/pricing", PRICING);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(retries().map((p) => p.body.differences)).toEqual([[expect.objectContaining({ page: "/pricing", expected: "24px" })]]);
  });
});

describe("an agent that asks to see what it made", () => {
  it("gone to another page: it isn't shown that page's look-alike, and is told why", async () => {
    const { s } = load("/pricing", PRICING);
    const id = s.comment($("h1"), "Make it bigger").job?.id as string;
    go("/about", ABOUT);
    hub?.({ type: "look", requestId: "r1", jobId: id, looks: [{ element: 1 }, { selector: "main > h1" }] });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(posts.find((p) => p.url.endsWith("/looks/r1"))?.body).toEqual({
      results: [{ look: { element: 1 }, error: LOOK_AWAY }, { look: { selector: "main > h1" }, error: LOOK_AWAY }],
    });
  });
});

describe("another page's elements", () => {
  it("a comment stays on its page, the header's too", () => {
    const { s } = load("/pricing", PRICING);
    s.comment($("h1"), "Bigger");
    s.comment($(".logo"), "Bolder");
    go("/about", ABOUT);
    expect(s.threadFor($("h1"))).toBeNull();
    expect(s.threadFor($(".logo"))).toBeNull();
    go("/pricing", PRICING);
    expect(s.threadFor($(".logo"))?.messages[0]?.text).toBe("Bolder");
    expect(s.threadFor($("h1"))?.messages[0]?.text).toBe("Bigger");
  });

  it("an element the framework keeps for the next page isn't the one commented", () => {
    const { s } = load("/product/1", PRICING);
    s.comment($("h1"), "Bigger");
    window.history.pushState(null, "", "/product/2");
    $("h1").textContent = "Another product";
    expect(s.threadFor($("h1"))).toBeNull();
    expect(s.jobOn($("h1"))).toBeNull();
  });

  it("a change held for a job goes once that job is done, not with another's, from another page after a load too", async () => {
    const first = load("/pricing", PRICING);
    first.history.apply($("h1"), "padding-top", "24px");
    const id = first.s.send()?.id as string;
    first.history.apply($("h1"), "color", "red");
    expect(first.s.send()).toBeNull();
    const { s, history } = load("/about", ABOUT, first.history);
    const sent = () => posts.filter((p) => p.url === "http://hub/jobs" && p.body.id !== id);
    history.apply($("h1"), "opacity", "0.5");
    const other = s.send()?.id as string;
    done(other);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(sent().map((p) => p.body.id)).toEqual([other]);
    done(id);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(JSON.stringify(sent().at(-1)?.body)).toContain('"color"');
    expect(sent()).toHaveLength(2);
  });
});

describe("coming back to a page by a link", () => {
  it("its changes show again by themselves", async () => {
    const { history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "24px");
    go("/about", ABOUT);
    await vi.advanceTimersByTimeAsync(1_000);
    expect($("h1").style.paddingTop).toBe("");
    go("/pricing", PRICING);
    await vi.advanceTimersByTimeAsync(300);
    expect($("h1").style.paddingTop).toBe("24px");
  });
});

describe("undo and redo", () => {
  it("take this page's changes only", () => {
    const { history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "24px");
    go("/about", ABOUT);
    history.apply($("h1"), "color", "red");
    expect(history.undo()).toBe(true);
    expect(history.undo()).toBe(false);
    expect(history.changes().map((c) => c.value)).toEqual(["24px"]);
    go("/pricing", PRICING);
    history.reattach(resolveTarget);
    expect(history.redo()).toBe(false);
    expect(history.undo()).toBe(true);
    expect(history.changes()).toEqual([]);
    expect(history.redo()).toBe(true);
    expect(history.changes().map((c) => c.value)).toEqual(["24px"]);
  });

  it("a Discard undone on another page than the last change goes back to its place when redone, after a reload too", () => {
    const { history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "24px");
    history.discard();
    go("/about", ABOUT);
    history.apply($("h1"), "color", "red");
    go("/pricing", PRICING);
    history.reattach(resolveTarget);
    expect(history.undo()).toBe(true);
    expect(history.changes().map((c) => c.value).sort()).toEqual(["24px", "red"]);
    const { history: later } = load("/pricing", PRICING, history);
    expect(later.redo()).toBe(true);
    // The change made after it, on the other page, isn't discarded with it.
    expect(later.changes().map((c) => c.value)).toEqual(["red"]);
  });
});

describe("the comments' count follows the page", () => {
  /** A comment on each selector, all replied to, on /pricing. */
  function commented(...selectors: string[]) {
    const { s, history } = load("/pricing", PRICING);
    for (const selector of selectors) {
      s.comment($(selector), "Bigger");
      done(s.jobs.at(-1)?.id as string, { notes: "Which size?" });
    }
    let told = 0;
    s.subscribe(() => told++);
    const tellings = () => told;
    return { s, history, tellings };
  }
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("an element the page removes isn't counted, one it brings back is, with nothing else happening in Pilot", async () => {
    const { s, tellings } = commented("h1", ".logo");
    await wait(300);
    expect(s.attention).toHaveLength(2);
    const before = tellings();
    const h1 = $("h1");
    h1.remove();
    await wait(300);
    expect(tellings()).toBeGreaterThan(before);
    expect(s.attention).toHaveLength(1);
    // Rendered again by the page: a new element, found by its selector.
    $("main").innerHTML = '<h1 class="title">Pricing</h1>';
    const gone = tellings();
    await wait(300);
    expect(tellings()).toBeGreaterThan(gone);
    expect(s.attention).toHaveLength(2);
  });

  it("nor one that's hidden, itself or by what it's in; the comment is kept", async () => {
    const { s } = commented("h1");
    for (const [property, value] of [["display", "none"], ["visibility", "hidden"]] as const) {
      $("main").style.setProperty(property, value);
      await wait(300);
      expect(s.attention).toEqual([]);
      expect(s.solvable).toEqual([]);
      expect(s.threads).toHaveLength(1);
      $("main").style.removeProperty(property);
      await wait(300);
      expect(s.attention).toHaveLength(1);
    }
  });

  it("solving all takes what the button is about, and nothing comes back: failed runs, on a removed element or another page too", async () => {
    const at = load("/pricing", PRICING);
    const failed = { title: "Claude Code isn't installed", detail: "Install it." };
    const ask = (element: Element) => (at.s.comment(element, "Bigger").job as { id: string }).id;
    const there = ask($("h1"));
    go("/about", ABOUT);
    const [here, replied] = [ask($(".logo")), ask($("h1"))];
    done(there, { error: failed });
    done(here, { error: failed });
    done(replied, { notes: "Which size?" });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(at.s.stuckThreads.map((t) => [t.target.page, t.target.text])).toEqual([["/pricing", "Pricing"], ["/about", "Acme"]]);
    $(".logo").remove();
    at.s.solveAll("page");
    expect(at.s.threads.map((t) => t.target.page)).toEqual(["/pricing"]);
    at.s.solveAll("all");
    expect([at.s.threads, at.s.stuck, at.s.stuckThreads, at.s.elsewhere]).toEqual([[], null, [], []]);
    const again = load("/pricing", PRICING, at.history).s;
    await vi.advanceTimersByTimeAsync(20_000);
    expect([again.threads, again.stuck, again.attention]).toEqual([[], null, []]);
  });

  it("solving all takes the ones on elements hidden or removed now, which aren't counted: none comes back with its element", async () => {
    const { s } = load("/about", ABOUT);
    for (const element of [$("h1"), $(".logo"), $("header")]) done((s.comment(element, "Bigger").job as { id: string }).id, { notes: "Which size?" });
    await vi.advanceTimersByTimeAsync(20_000);
    const logo = $(".logo");
    $("h1").style.display = "none";
    logo.remove();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(s.attention).toHaveLength(1);
    expect(s.solveAll("page")).toHaveLength(3);
    $("h1").style.display = "";
    $("header").append(logo);
    await vi.advanceTimersByTimeAsync(3_000);
    expect([s.attention, s.threads]).toEqual([[], []]);
    // Gone from its page when it was left, and solved from another.
    done((s.comment($("h1"), "Bluer").job as { id: string }).id, { notes: "Which blue?" });
    await vi.advanceTimersByTimeAsync(20_000);
    $("h1").remove();
    await vi.advanceTimersByTimeAsync(3_000);
    go("/pricing", PRICING);
    await vi.advanceTimersByTimeAsync(3_000);
    expect([s.elsewhere, s.threads.length]).toEqual([[], 1]);
    s.solveAll("all");
    expect(s.threads).toEqual([]);
  });

  it("solving all takes a comment behind another job's loader, not a reply that came behind it", async () => {
    const { s } = load("/about", ABOUT);
    const first = s.comment($("h1"), "Bigger").job as { id: string };
    done(first.id, { notes: "Which size?" });
    await vi.advanceTimersByTimeAsync(20_000);
    const [old] = s.threads;
    // A job about the header and the title: its loader is on both.
    s.comment($(".logo"), "Same color", [], undefined, [$("h1")]);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.jobOn($("h1"))).not.toBeNull();
    expect(s.solveAll("page", new Set([old?.id as string]))).toEqual([old?.id]);
    const { thread } = s.comment($("h1"), "Bluer");
    s.threads = s.threads.map((t) => (t.id === thread.id ? { ...t, messages: [...t.messages, { from: "agent", text: "Blue.", at: new Date(Date.now() + 1).toISOString() }] } : t));
    expect(s.solveAll("page", new Set([thread.id]))).toEqual([]);
  });

  it("nothing changed: nobody is told again", async () => {
    const { tellings } = commented("h1");
    await wait(5_000);
    const before = tellings();
    await wait(5_000);
    expect(tellings()).toBe(before);
  });

  it("gone from its page, it isn't counted from the others, after a reload too; back on it, it is", async () => {
    const { s } = commented("h1", ".logo");
    await wait(5_000);
    $("h1").remove();
    await wait(2_000);
    go("/about", ABOUT);
    await wait(300);
    expect(s.elsewhere.map((p) => p.threads.length)).toEqual([1]);
    const { s: later } = load("/about", ABOUT);
    expect(later.elsewhere.map((p) => p.threads.length)).toEqual([1]);
    go("/pricing", PRICING);
    await wait(300);
    expect(later.attention).toHaveLength(2);
    go("/about", ABOUT);
    await wait(300);
    expect(later.elsewhere.map((p) => p.threads.length)).toEqual([2]);
  });

  it("a page still drawing, or a re-render's blink, takes none for gone", async () => {
    const { s } = commented("h1");
    await wait(5_000);
    const h1 = $("h1");
    h1.remove();
    await wait(500);
    $("main").append(h1);
    await wait(500);
    go("/about", ABOUT);
    await wait(300);
    expect(s.elsewhere).toHaveLength(1);
    // Back, but left before it was drawn.
    go("/pricing", HEADER);
    await wait(2_000);
    go("/about", ABOUT);
    await wait(300);
    expect(s.elsewhere).toHaveLength(1);
  });
});

describe("Discard, on several pages", () => {
  const values = (h: EditHistory) => h.changes().map((c) => c.value).sort();
  function edited() {
    const { s, history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "24px");
    go("/about", ABOUT);
    history.apply($("h1"), "color", "red");
    return { s, history };
  }

  it("on this page: the other pages' changes stay, unsent", () => {
    const { s, history } = edited();
    expect(s.unsentElsewhere).toBe(1);
    expect(s.discard("page")).toBe(1);
    expect(values(history)).toEqual(["24px"]);
    expect(s.unsent).toBe(1);
    // Nothing left here: no step.
    expect(s.discard("page")).toBe(0);
  });

  it("all: every page's", () => {
    const { s, history } = edited();
    expect(s.discard("all")).toBe(2);
    expect(values(history)).toEqual([]);
  });

  it("on this page: a sent value an unsent one replaced is back, and stays its job's", () => {
    const { s, history } = load("/pricing", PRICING);
    history.apply($("h1"), "padding-top", "20px");
    const job = s.send()?.id;
    history.apply($("h1"), "padding-top", "40px");
    history.apply($("h1"), "color", "red");
    expect(s.discard("page")).toBe(2);
    expect(history.changes().map((c) => [c.value, c.job])).toEqual([["20px", job]]);
    const { history: later } = load("/pricing", PRICING, history);
    expect(later.changes().map((c) => [c.value, c.job])).toEqual([["20px", job]]);
    expect(later.undo()).toBe(true);
    expect(values(later)).toEqual(["40px", "red"]);
  });

  it("this page's is undone here only, never from the page it kept, after a reload too", () => {
    const { s, history } = edited();
    s.discard("page");
    const { history: there } = load("/pricing", PRICING, history);
    // Undo on /pricing takes back its own change, not the Discard on /about.
    expect(there.undo()).toBe(true);
    expect(values(there)).toEqual([]);
    expect(there.redo()).toBe(true);
    const { history: here } = load("/about", ABOUT, there);
    expect(here.undo()).toBe(true);
    expect(values(here)).toEqual(["24px", "red"]);
  });
});

describe("the site's other tabs", () => {
  /** Two of Pilot's tabs on the site, in one test page: the first one's writes heard by the second, as the browser tells it. */
  function twoTabs() {
    go("/pricing", PRICING);
    const leading = { first: true };
    const make = (leads: () => boolean) => {
      const history = persistentHistory();
      const s = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {}, leads });
      (s.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
      s.start();
      const tell = hub as (event: PageEvent) => void;
      tell({ type: "agents", agents: [agent], waiting: 1 });
      stops.push(() => s.destroy());
      return { s, history, tell };
    };
    const first = make(() => leading.first);
    const second = make(() => !leading.first);
    const heard = () => {
      for (const key of ["edits", "jobs", "comments", "held", "resumes"]) window.dispatchEvent(new StorageEvent("storage", { key: `pilot:site:${key}` }));
    };
    return { first, second, leading, heard };
  }

  it("show each other's changes, jobs and comments; one Send in all", () => {
    const { first, second, heard } = twoTabs();
    first.history.apply($("h1"), "padding-top", "24px");
    first.s.comment($(".logo"), "Bolder");
    heard();
    expect(second.history.changes().map((c) => c.value)).toEqual(["24px"]);
    expect(second.s.unsent).toBe(1);
    expect(second.s.threadFor($(".logo"))?.messages[0]?.text).toBe("Bolder");
    first.s.send();
    heard();
    expect(second.s.unsent).toBe(0);
    expect(second.s.jobs).toHaveLength(2);
  });

  it("only the one used last checks a job; closed before that, the other goes on with it", async () => {
    const { first, second, leading, heard } = twoTabs();
    first.history.apply($("h1"), "padding-top", "24px");
    const id = first.s.send()?.id as string;
    heard();
    const event = { type: "job", job: { id, origin: "", createdAt: "", updatedAt: "", status: "done", agent, changeSet: { id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] } } } as PageEvent;
    // The first tab is closed as the agent finishes: only the second hears.
    second.tell(event);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(retries()).toEqual([]);
    first.s.yield();
    leading.first = false;
    second.s.take();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(retries()).toHaveLength(1);
  });

  it("count the comments to review on the other pages", () => {
    const { s } = load("/pricing", PRICING);
    s.comment($("h1"), "Bigger");
    const id = s.jobs[0]?.id as string;
    go("/about", ABOUT);
    expect(s.elsewhere).toEqual([]);
    done(id, { notes: "Which size?" });
    expect(s.attention).toEqual([]);
    expect(s.elsewhere.map((p) => [p.page, p.threads.length])).toEqual([["/pricing", 1]]);
    go("/pricing", PRICING);
    expect(s.elsewhere).toEqual([]);
    expect(s.attention).toHaveLength(1);
  });
});
