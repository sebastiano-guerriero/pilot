// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keyLabel } from "../../keys.ts";
import { Toolbar } from "./Toolbar.tsx";

let container: HTMLElement;
const props = {
  tool: null as "select" | "comment" | null,
  onSelect: () => {},
  canSend: false,
  onSend: () => true,
  pending: 0,
  onNextJob: () => {},
  onQuit: () => {},
};
const draw = (patch: Partial<typeof props> = {}) => act(() => render(h(Toolbar, { ...props, ...patch }), container));
const send = () => container.querySelector(".send") as HTMLButtonElement;
const tip = (button: Element | null) => button?.parentElement?.querySelector(".tooltip");
const jobs = () => container.querySelector(".jobs") as HTMLButtonElement | null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
});
afterEach(() => {
  render(null, container);
  container.remove();
  vi.useRealTimers();
});

describe("Toolbar", () => {
  const buttons = () => [...container.querySelectorAll(".toolbar .button, .toolbar .divider")].map((e) => e.getAttribute("aria-label") ?? e.className);

  it("to start with: Select, a divider, Hide, Close; no Send or Discard with nothing to send", () => {
    draw({ onHide: () => {}, onDiscard: () => {} } as Partial<typeof props>);
    expect(buttons()).toEqual(["Select element", "divider", "Hide Pilot", "Close Pilot"]);
    expect(send()).toBeNull();
  });

  it("Select turns it on, pressed with either panel", () => {
    let selects = 0;
    draw({ onSelect: () => selects++ });
    const select = container.querySelector('[aria-label="Select element"]') as HTMLButtonElement;
    expect(select.getAttribute("aria-pressed")).toBe("false");
    act(() => select.click());
    expect(selects).toBe(1);
    draw({ tool: "comment" });
    expect(select.getAttribute("aria-pressed")).toBe("true");
    draw({ tool: "select" });
    expect(select.getAttribute("aria-pressed")).toBe("true");
  });

  it("with changes: Send and Discard after Select", () => {
    draw({ canSend: true, sendCount: 2, discardCount: 2, onDiscard: () => {} } as Partial<typeof props>);
    expect(buttons()).toEqual(["Select element", "Send to agent (2 changes)", "Discard changes (2 changes)", "divider", "Close Pilot"]);
  });

  it("Discard, right after Send: there only with something unsent; a click discards", () => {
    let discarded = 0;
    const discard = () => container.querySelector(".discard") as HTMLButtonElement;
    draw({ onDiscard: () => discarded++, discardCount: 0 } as Partial<typeof props>);
    expect(discard()).toBeNull();
    draw({ onDiscard: () => discarded++, discardCount: 3 } as Partial<typeof props>);
    expect(discard().previousElementSibling).toBeNull(); // its own tooltip anchor…
    expect(discard().closest(".tooltip-anchor")?.previousElementSibling?.querySelector(".send")).not.toBeNull(); // …right after Send's
    expect(discard().disabled).toBe(false);
    expect(tip(discard())?.textContent).toBe("Discard 3 changes");
    expect(discard().getAttribute("aria-label")).toBe("Discard changes (3 changes)");
    draw({ onDiscard: () => discarded++, discardCount: 1 } as Partial<typeof props>);
    expect(tip(discard())?.textContent).toBe("Discard 1 change");
    act(() => discard().click());
    expect(discarded).toBe(1);
    // Off while Send has a warning: what's stuck is sorted out first.
    draw({ onDiscard: () => discarded++, discardCount: 3, alerts: { send: { title: "Pilot isn't running", detail: "Run npx usepilot" } } } as Partial<typeof props>);
    expect(discard().disabled).toBe(true);
    expect(tip(discard())?.textContent).toBe("Discard is off while Send has a warning");
  });

  it("with something to send, Send lights up", () => {
    draw({ canSend: true });
    expect(send().disabled).toBe(false);
    expect(send().hasAttribute("data-ready")).toBe(true);
    expect(tip(send())?.textContent).toBe("Send to agent");
  });

  it("Send shows how many changes it would send in a pill, not as an accent button", () => {
    draw({ canSend: true, sendCount: 3 } as Partial<typeof props>);
    expect(send().querySelector(".pill")?.textContent).toBe("3");
    expect(send().getAttribute("aria-label")).toBe("Send to agent (3 changes)");
    // Sent, nothing left: it stays while it says so, without the pill.
    draw({ canSend: false, sendCount: 0, discardCount: 1 } as Partial<typeof props>);
    expect(send().querySelector(".pill")).toBeNull();
  });

  it("comments to review: a button before Select only while there are some, with how many; a click goes to the next", () => {
    let next = 0;
    const threads = () => container.querySelector('[aria-label^="Comments"]') as HTMLButtonElement | null;
    draw({ onNextThread: () => next++ } as Partial<typeof props>);
    expect(threads()).toBeNull();
    draw({ attention: 2, onNextThread: () => next++ } as Partial<typeof props>);
    expect(buttons().slice(0, 3)).toEqual(["Comments: 2 to review, go to the next", "divider", "Select element"]);
    expect(threads()?.querySelector(".pill")?.textContent).toBe("2");
    expect(tip(threads())?.firstChild?.textContent).toBe("2 comments to review");
    act(() => threads()?.click());
    expect(next).toBe(1);
    // A comment alert shows it too, with "!".
    draw({ alerts: { comment: { title: "No agent", detail: "Run /pilot" } } } as Partial<typeof props>);
    expect(threads()?.querySelector(".pill")?.textContent).toBe("!");
  });

  it("Select's tooltip shows its shortcut", () => {
    draw();
    const select = container.querySelector('[aria-keyshortcuts="Alt+V"]');
    expect(tip(select)?.querySelector(".shortcut")?.textContent).toBe(keyLabel("alt+v"));
  });

  it("jobs in progress: the jobs button, with their number, after Send; it leaves once they're done", () => {
    vi.useFakeTimers();
    draw({ pending: 2 });
    expect(jobs()?.textContent).toBe("2");
    expect(jobs()?.getAttribute("aria-label")).toBe("2 jobs in progress: show the next");
    expect(tip(jobs())?.textContent).toBe("2 jobs running");
    draw({ pending: 0 });
    // A moment with none running first (one job handing over to the next), then its exit animation, then gone.
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-leaving")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-leaving")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(jobs()).toBeNull();
  });

  it("a moment with no job running (one handing over to the next) doesn't make it leave and come back", () => {
    vi.useFakeTimers();
    draw({ pending: 1 });
    draw({ pending: 0 });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    draw({ pending: 1 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-leaving")).toBe(false);
    expect(jobs()?.textContent).toBe("1");
  });

  it("there when the toolbar opens with jobs running (a reload): no arrival; one arriving later grows in", () => {
    vi.useFakeTimers();
    draw({ pending: 1 });
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-still")).toBe(true);
    draw({ pending: 2 });
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-still")).toBe(true);
    // Leaving, it animates out as usual.
    draw({ pending: 0 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-still")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    draw({ pending: 1 });
    expect(container.querySelector(".jobs-slot")?.hasAttribute("data-still")).toBe(false);
  });

  it("without Pilot running, Send says so instead of sending: no other way to hand changes over", async () => {
    let sent = 0;
    const alert = { title: "Pilot isn't running for this site", detail: "Run npx usepilot in your project's folder" };
    draw({ canSend: true, alerts: { send: alert, comment: alert }, onSend: () => (sent++, false) } as Partial<typeof props>);
    expect(tip(send())?.textContent).toBe("Pilot isn't running for this siteRun npx usepilot in your project's folder");
    expect(send().querySelector(".copy-morph")).toBeNull();
    await act(async () => {
      send().click();
    });
    // The click reaches Send, which can't go: nothing says "Sent".
    expect(tip(send())?.textContent).not.toBe("Sent");
  });

  it("after a send, its tooltip shows Sent for a moment, hovered or not", async () => {
    draw({ canSend: true });
    expect(tip(send())?.hasAttribute("data-open")).toBe(false);
    await act(async () => {
      send().click();
    });
    expect(tip(send())?.textContent).toBe("Sent");
    expect(tip(send())?.hasAttribute("data-open")).toBe(true);
  });
});

describe("Toolbar's Close", () => {
  it("closes Pilot", () => {
    draw();
    const close = container.querySelector('[aria-label="Close Pilot"]') as HTMLButtonElement;
    expect(tip(close)?.textContent).toBe("Close Pilot");
  });
});
