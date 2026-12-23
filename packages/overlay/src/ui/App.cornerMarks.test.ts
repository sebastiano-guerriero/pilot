// @vitest-environment happy-dom
import type { Job, PageEvent } from "@pilot/protocol";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PilotSession } from "../bridge/session.ts";
import { EditHistory } from "../edits/history.ts";
import { inlinePreview } from "../test/inlinePreview.ts";
import { App } from "./App.tsx";
import { CHANGE_SHOWN_MS } from "./components/PropertyDialog/PropertyDialog.tsx";

// The test DOM can't draw: no picture of the element.
vi.mock("../dom/picture.ts", () => ({ elementPicture: async () => null }));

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
const hub = () => FakeEventSource.last as FakeEventSource;
const agent = { id: "a", label: "Claude Code · app" };

let host: HTMLElement;
let el: HTMLElement;
let sheet: HTMLStyleElement;
let posts: Array<Record<string, unknown>>;

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  sheet = document.createElement("style");
  sheet.textContent = ".card { padding-top: 10px; }";
  document.head.append(sheet);
  el = document.createElement("div");
  el.className = "card";
  host = document.createElement("div");
  document.body.append(el, host);
  posts = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    posts.push(JSON.parse(init.body));
    return { ok: true } as Response;
  });
});
afterEach(() => {
  render(null, host);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  host.remove();
  el.remove();
  sheet.remove();
});

describe("App: a comment's icon and its job's loader on the element's corner", () => {
  it("the page removes the element, or hides it: its icon goes and the toolbar's count with it, on their own", async () => {
    const other = document.createElement("div");
    other.className = "other";
    document.body.append(other);
    const history = new EditHistory(inlinePreview());
    const session = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
    (session.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    session.start();
    act(() => render(h(App, { host, history, session, onQuit: () => {} }), host));
    act(() => hub().emit({ type: "agents", agents: [agent], waiting: 1 }));
    for (const element of [el, other]) {
      act(() => void session.comment(element, "Bigger"));
      const id = session.jobs.at(-1)?.id as string;
      act(() => hub().emit({ type: "job", job: { id, origin: "", createdAt: "", updatedAt: "", status: "done", agent, notes: "Which size?", changeSet: { id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] } } as Job }));
    }
    const pill = () => host.querySelector('.toolbar [aria-label^="Comments"] .pill')?.textContent;
    const icons = () => host.querySelectorAll('[aria-label*="omment"].action, .selection-actions [aria-label*="omment"]').length;
    // Pilot's checks done: the loaders make way for the comments.
    for (let i = 0; i < 20; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    act(() => session.follow(true));
    expect(pill()).toBe("2");
    expect(icons()).toBe(2);
    el.style.display = "none";
    act(() => session.follow(true));
    expect(pill()).toBe("1");
    expect(icons()).toBe(1);
    el.style.display = "";
    act(() => session.follow(true));
    expect(pill()).toBe("2");
    expect(icons()).toBe(2);
    other.remove();
    act(() => session.follow(true));
    expect(pill()).toBe("1");
    expect(icons()).toBe(1);
    session.destroy();
  });

  it("a comment whose run failed: a click on the button's ! opens it, and Mark all as solved takes it off", async () => {
    window.scrollBy ??= () => {};
    const history = new EditHistory(inlinePreview());
    const session = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
    (session.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    session.start();
    act(() => render(h(App, { host, history, session, onQuit: () => {} }), host));
    act(() => hub().emit({ type: "agents", agents: [agent], waiting: 1 }));
    act(() => void session.comment(el, "Bigger"));
    const id = session.jobs.at(-1)?.id as string;
    act(() => hub().emit({ type: "job", job: { id, origin: "", createdAt: "", updatedAt: "", status: "done", agent, error: { title: "Claude Code isn't installed", detail: "Install it." }, changeSet: { id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] } } as Job }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    const button = () => host.querySelector('.toolbar [aria-label^="Comments"]') as HTMLButtonElement;
    expect(button().querySelector(".pill")?.textContent).toBe("!");
    act(() => button().click());
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    expect(host.querySelector(".comment-widget")?.textContent).toContain("Bigger");
    act(() => void button().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
    const item = [...host.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent === "Mark all as solved") as HTMLElement;
    act(() => item.click());
    await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)));
    expect([session.threads.length, button(), host.querySelector(".comment-widget")]).toEqual([0, null, null]);
    session.destroy();
  });

  it("the agent replied while Pilot still checks its changes: only the loader; the icon shows, wiggling, once the check is done", async () => {
    const history = new EditHistory(inlinePreview());
    const session = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
    (session.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    session.start();
    act(() => render(h(App, { host, history, session, onQuit: () => {} }), host));
    act(() => hub().emit({ type: "agents", agents: [agent], waiting: 1 }));

    // A comment with the element's edit goes to the agent.
    history.apply(el, "padding-top", "20px");
    let sent: { id: string } | undefined;
    act(() => {
      sent = session.comment(el, "Like this", [], undefined, [], [], true).job as { id: string };
    });
    const icon = () => host.querySelector('[aria-label="Toggle comment"]');
    const loader = () => host.querySelector(".action.busy");
    expect(loader()).not.toBeNull();
    expect(icon()).toBeNull();

    // Done, its reply in the thread; its edit isn't in the page's CSS yet, so Pilot is still checking.
    const done: Job = {
      id: sent!.id,
      origin: "http://localhost:3000",
      changeSet: { id: sent!.id, createdAt: "", page: { url: "", title: "", viewport: { width: 0, height: 0 } }, edits: [] },
      status: "done",
      agent,
      // Something to read: a reply of only "Done." would end quietly (session.ts, quiet).
      notes: "Padding 20px, as you set it; the other cards keep theirs.",
      createdAt: "",
      updatedAt: "",
    };
    await act(async () => {
      hub().emit({ type: "job", job: done });
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(session.threadFor(el)?.messages.at(-1)?.text).toBe("Padding 20px, as you set it; the other cards keep theirs.");
    expect(loader()).not.toBeNull();
    expect(icon()).toBeNull();

    // The edit lands in the CSS: checked, the loader goes, and the icon shows, wiggling.
    sheet.textContent = ".card { padding-top: 20px; }";
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(session.jobs.find((j) => j.id === sent!.id)?.checked).toBe(true);
    expect(loader()).toBeNull();
    expect(icon()).not.toBeNull();
    expect(icon()?.classList.contains("nudge")).toBe(true);
  });

  it("another element's outline and icon hide while a value that's judged by eye changes, and come back after", () => {
    const history = new EditHistory(inlinePreview());
    const session = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
    (session.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    session.start();
    act(() => render(h(App, { host, history, session, onQuit: () => {} }), host));
    act(() => hub().emit({ type: "agents", agents: [agent], waiting: 1 }));
    act(() => void session.comment(el, "Like this", [], undefined, [], [], true));

    // Inside the commented element, one that fills it, as a card's photo does: selected, and its opacity changed.
    const photo = document.createElement("div");
    el.append(photo);
    act(() => (host.querySelector('button[aria-label^="Select"]') as HTMLButtonElement).click());
    act(() => photo.click());
    const search = host.querySelector(".property-search input") as HTMLInputElement;
    act(() => {
      search.value = "opacity";
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const mark = host.querySelector('.highlight[data-variant="busy"]') as HTMLElement;
    const hidden = () => (mark.closest(".corner-marks") as HTMLElement).style.visibility === "hidden";
    expect(hidden()).toBe(false);
    act(() => {
      host.querySelector('input[aria-label="opacity"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    expect(hidden()).toBe(true);
    act(() => void vi.advanceTimersByTime(CHANGE_SHOWN_MS));
    expect(hidden()).toBe(false);
    // The same one all along: its loader and its icon's wiggle don't start over.
    expect(mark.isConnected).toBe(true);
  });

  it("a comment on a card's layer, edits sent for the card: the loader is drawn last, and both elements' rows say what's on them", async () => {
    const history = new EditHistory(inlinePreview());
    const session = new PilotSession(history, { bridge: "http://hub", onLaunch: () => {} });
    (session.bridge as unknown as { EventSourceImpl: unknown }).EventSourceImpl = FakeEventSource;
    session.start();
    const layer = document.createElement("div");
    el.append(layer);
    act(() => render(h(App, { host, history, session, onQuit: () => {} }), host));
    act(() => hub().emit({ type: "agents", agents: [agent], waiting: 1 }));
    let id = "";
    act(() => void (id = (session.comment(layer, "Why blue?").job as { id: string }).id));
    await act(async () => {
      const page = { url: "", title: "", viewport: { width: 0, height: 0 } };
      hub().emit({ type: "job", job: { id, origin: "", changeSet: { id, createdAt: "", page, edits: [] }, status: "done", agent, notes: "It's the brand's.", createdAt: "", updatedAt: "" } });
      await vi.advanceTimersByTimeAsync(3000);
    });
    history.apply(el, "padding-top", "20px");
    act(() => void session.send());
    const icons = [...host.querySelectorAll(".corner-marks .action")].map((a) => (a.classList.contains("busy") ? "loader" : a.getAttribute("aria-label")));
    expect(icons).toEqual(["Toggle comment", "loader"]);

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "∂", code: "KeyD", altKey: true, bubbles: true, cancelable: true, composed: true }));
    });
    const row = (element: Element) => [...host.querySelectorAll(".dom-tree .row")].find((r) => (element === el ? r.getAttribute("aria-description") === "job running" : r.getAttribute("aria-description") === "comment"));
    act(() => (row(el)?.querySelector(".toggle") as HTMLElement).click());
    expect(row(el)?.querySelector(".row-marks .loader")).not.toBeNull();
    expect(row(el)?.querySelector(".row-marks .icon")).toBeNull();
    expect(row(layer)?.querySelector(".row-marks .icon")).not.toBeNull();
    expect(row(layer)?.querySelector(".row-marks .loader")).toBeNull();
    expect(host.querySelectorAll(".dom-tree .row-marks")).toHaveLength(2);
  });
});
