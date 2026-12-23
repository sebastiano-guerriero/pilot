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
  sendCount: 0,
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

  it("to start with: Select, a divider, Hide, Close; no Send with nothing to send", () => {
    draw({ onHide: () => {} } as Partial<typeof props>);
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

  it("with changes: Send after Select's divider, then a divider before Hide and Close; no Discard (off for now)", () => {
    draw({ canSend: true, sendCount: 2 } as Partial<typeof props>);
    expect(buttons()).toEqual(["Select element", "divider", "Send to agent (2 changes)", "divider", "Close Pilot"]);
    expect(container.querySelector(".discard")).toBeNull();
  });

  it("all of them, in the design's order: comments, Send, jobs, between the two dividers", () => {
    draw({ onHide: () => {}, attention: 1, canSend: true, sendCount: 3, pending: 2 } as Partial<typeof props>);
    expect(buttons()).toEqual([
      "Select element",
      "divider",
      "Comments: 1 to review, go to the next",
      "Send to agent (3 changes)",
      "2 jobs in progress: show the next",
      "divider",
      "Hide Pilot",
      "Close Pilot",
    ]);
  });

  it("each comes with an arrival and goes with an exit, and the divider after them with the last one", () => {
    vi.useFakeTimers();
    draw({ canSend: true, sendCount: 1 });
    const slot = () => send()?.closest(".slot");
    const divider = () => container.querySelector(".divider[data-slot]");
    expect(slot()?.hasAttribute("data-still")).toBe(true); // there from the start: no arrival
    draw({ canSend: false, sendCount: 0 });
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(slot()?.hasAttribute("data-leaving")).toBe(true);
    expect(divider()?.hasAttribute("data-leaving")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect([send(), divider()]).toEqual([null, null]);
    expect(buttons()).toEqual(["Select element", "divider", "Close Pilot"]);
    // Coming back: arriving, not still.
    draw({ canSend: true, sendCount: 1 });
    expect(slot()?.hasAttribute("data-still")).toBe(false);
    expect(slot()?.hasAttribute("data-leaving")).toBe(false);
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
  });

  it("comments to review: a button after Select only while there are some, with how many; a click goes to the next", () => {
    let next = 0;
    const threads = () => container.querySelector('[aria-label^="Comments"]') as HTMLButtonElement | null;
    draw({ onNextThread: () => next++ } as Partial<typeof props>);
    expect(threads()).toBeNull();
    draw({ attention: 2, onNextThread: () => next++ } as Partial<typeof props>);
    expect(buttons().slice(0, 4)).toEqual(["Select element", "divider", "Comments: 2 to review, go to the next", "divider"]);
    expect(threads()?.querySelector(".pill")?.textContent).toBe("2");
    expect(tip(threads())?.firstChild?.textContent).toBe("2 comments");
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
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(true);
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
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(false);
    expect(jobs()?.textContent).toBe("1");
  });

  it("a reply as the last job ends: the jobs button leaves as the comments button arrives, in place", () => {
    vi.useFakeTimers();
    const slotOf = (sel: string) => container.querySelector(sel)?.closest(".slot");
    draw({ pending: 1, attention: 0 } as Partial<typeof props>);
    draw({ pending: 0, attention: 1 } as Partial<typeof props>);
    expect(slotOf(".jobs")?.hasAttribute("data-leaving")).toBe(true);
    expect(slotOf('[aria-label^="Comments"]')?.hasAttribute("data-leaving")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(jobs()).toBeNull();
  });

  it("a reply while the jobs button waits after the last job: it leaves then, not later", () => {
    vi.useFakeTimers();
    draw({ pending: 1, attention: 0 } as Partial<typeof props>);
    draw({ pending: 0, attention: 0 } as Partial<typeof props>);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(false);
    draw({ pending: 0, attention: 1 } as Partial<typeof props>);
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(jobs()).toBeNull();
  });

  it("comments already there when the last job ends: the jobs button still waits (a job may hand over to the next)", () => {
    vi.useFakeTimers();
    draw({ pending: 1, attention: 1 } as Partial<typeof props>);
    draw({ pending: 0, attention: 1 } as Partial<typeof props>);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(false);
    draw({ pending: 1, attention: 1 } as Partial<typeof props>);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(jobs()?.textContent).toBe("1");
  });

  it("there when the toolbar opens with jobs running (a reload): no arrival; one arriving later grows in", () => {
    vi.useFakeTimers();
    draw({ pending: 1 });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-still")).toBe(true);
    draw({ pending: 2 });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-still")).toBe(true);
    // Leaving, it animates out as usual.
    draw({ pending: 0 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-still")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    draw({ pending: 1 });
    expect(jobs()?.closest(".slot")?.hasAttribute("data-still")).toBe(false);
  });

  it("without Pilot running, Send says so instead of sending: no other way to hand changes over", async () => {
    let sent = 0;
    const alert = { title: "Pilot isn't running for this site", detail: "Run npx usepilot in your project's folder" };
    draw({ canSend: true, alerts: { send: alert, comment: alert }, onSend: () => (sent++, false) } as Partial<typeof props>);
    expect(tip(send())?.textContent).toBe("Pilot isn't running for this siteRun npx usepilot in your project's folder");
    // An error: its title, then what to do under it (stacked); a hint stays on the title's line.
    expect(tip(send())?.getAttribute("data-detail")).toBe("stacked");
    expect(tip(container.querySelector('[aria-label^="Comments"]'))?.getAttribute("data-detail")).toBe("stacked");
    expect(send().querySelector(".copy-morph")).toBeNull();
    await act(async () => {
      send().click();
    });
    // The click reaches Send, which can't go: nothing says "Sent".
    expect(tip(send())?.textContent).not.toBe("Sent");
  });

  it("sent with nothing left: Send leaves in the render the jobs button arrives (in place), and Sent shows on the jobs button", async () => {
    draw({ canSend: true, sendCount: 2 });
    await act(async () => {
      send().click();
    });
    draw({ canSend: false, sendCount: 0, pending: 1 });
    expect(send()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(true);
    expect(jobs()?.closest(".slot")?.hasAttribute("data-leaving")).toBe(false);
    expect(tip(jobs())?.textContent).toBe("Sent");
    expect(tip(jobs())?.hasAttribute("data-open")).toBe(true);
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

describe("Toolbar: right-click menus", () => {
  const items = () => [...container.querySelectorAll(".context-menu .context-item")].map((i) => i.textContent + (i.getAttribute("aria-disabled") ? " (off)" : ""));
  const rightClick = (button: Element) =>
    act(() => {
      button.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    });
  const comments = () => container.querySelector('[aria-label^="Comments"]') as HTMLButtonElement;

  it("Send's: Discard, with how many; picked, the changes are discarded", () => {
    const onDiscard = vi.fn();
    draw({ canSend: true, sendCount: 2, discardCount: 3, onDiscard } as Partial<typeof props>);
    expect(tip(send())?.textContent).toContain("Rt. click to discard");
    rightClick(send());
    expect(items()).toEqual(["Discard changes"]);
    expect(container.querySelector(".context-item svg")).toBeNull(); // no icon, as with several items
    act(() => (container.querySelector(".context-item") as HTMLElement).click());
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(items()).toEqual([]);
  });

  it("with changes on other pages too: Discard on this page, or all, as the comments' menu", () => {
    const onDiscard = vi.fn();
    const some = { canSend: true, sendCount: 3, sendElsewhere: 2, discardCount: 3, discardElsewhere: 2, onDiscard } as Partial<typeof props>;
    draw(some);
    rightClick(send());
    expect(items()).toEqual(["Discard on this page", "Discard all"]);
    expect(container.querySelector(".context-item svg")).toBeNull();
    act(() => (container.querySelector(".context-item") as HTMLElement).click());
    expect(onDiscard).toHaveBeenCalledWith("page");
    rightClick(send());
    act(() => (container.querySelectorAll(".context-item")[1] as HTMLElement).click());
    expect(onDiscard).toHaveBeenLastCalledWith("all");
    // All of them on other pages: only all.
    draw({ ...some, discardElsewhere: 3 } as Partial<typeof props>);
    rightClick(send());
    expect(items()).toEqual(["Discard all"]);
    expect(container.querySelector(".context-item svg")).toBeNull();
  });

  it("Discard is off while Send has a warning: what's stuck first", () => {
    const onDiscard = vi.fn();
    draw({ canSend: true, sendCount: 1, discardCount: 1, onDiscard, alerts: { send: { title: "Pilot isn't running" } } } as Partial<typeof props>);
    rightClick(send());
    expect(items()).toEqual(["Discard is off while Send has a warning (off)"]);
    act(() => (container.querySelector(".context-item") as HTMLElement).click());
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it("the comments button's: Mark all as solved, with how many", () => {
    const onSolveAll = vi.fn();
    draw({ attention: 1, onSolveAll } as Partial<typeof props>);
    expect(tip(comments())?.textContent).toContain("Rt. click to solve all");
    expect(tip(comments())?.getAttribute("data-detail")).toBe(""); // a hint: on the title's line
    rightClick(comments());
    expect(items()).toEqual(["Mark all as solved"]);
    expect(container.querySelector(".context-item svg")).toBeNull(); // no icon, as Send's
    act(() => (container.querySelector(".context-item") as HTMLElement).click());
    expect(onSolveAll).toHaveBeenCalledTimes(1);
  });

  it("other pages' comments: counted, said on a line of their own, solved apart, and gone to from the menu", () => {
    const onSolveAll = vi.fn();
    const onGoTo = vi.fn();
    const elsewhere = [{ page: "/pricing", count: 2 }, { page: "/about", count: 1 }];
    const pill = () => comments().querySelector(".pill") as HTMLElement;
    draw({ attention: 1, elsewhere, onSolveAll, onGoTo } as Partial<typeof props>);
    expect(pill().textContent).toBe("4");
    expect(pill().hasAttribute("data-elsewhere")).toBe(false);
    expect(tip(comments())?.textContent).toBe("1 comment on this page3 on other pages · Rt. click to see them");
    rightClick(comments());
    expect(items()).toEqual(["Solve all on this page", "Solve all", "Go to /pricing (2)", "Go to /about (1)"]);
    // Several items: a wrapper around them, and no icons, so the labels line up.
    expect(container.querySelector(".context-menu")?.hasAttribute("data-list")).toBe(true);
    expect(container.querySelector(".context-item svg")).toBeNull();
    // One line, between the actions and the pages.
    const rows = [...(container.querySelector(".context-menu") as HTMLElement).children].map((e) => e.getAttribute("role"));
    expect(rows).toEqual(["menuitem", "menuitem", "separator", "menuitem", "menuitem"]);
    act(() => (container.querySelectorAll(".context-item")[1] as HTMLElement).click());
    expect(onSolveAll).toHaveBeenCalledWith("all");
  });

  it("only on other pages: the pill is yellow, and a click shows where, never leaving the page", () => {
    const onGoTo = vi.fn();
    const onNextThread = vi.fn();
    draw({ attention: 0, elsewhere: [{ page: "/pricing", count: 2 }], onSolveAll: () => {}, onGoTo, onNextThread } as Partial<typeof props>);
    expect(comments().querySelector(".pill")?.hasAttribute("data-elsewhere")).toBe(true);
    expect(tip(comments())?.textContent).toBe("No comments on this page2 on other pages · Click to see them");
    act(() => comments().click());
    expect(onNextThread).not.toHaveBeenCalled();
    expect(onGoTo).not.toHaveBeenCalled();
    expect(items()).toEqual(["Solve all", "Go to /pricing (2)"]);
    act(() => (container.querySelectorAll(".context-item")[1] as HTMLElement).click());
    expect(onGoTo).toHaveBeenCalledWith("/pricing");
  });

  it("the home page is called home, however its address says it", () => {
    const onGoTo = vi.fn();
    for (const page of ["/", "/index.html"]) {
      draw({ attention: 0, elsewhere: [{ page, count: 1 }], onSolveAll: () => {}, onGoTo } as Partial<typeof props>);
      rightClick(comments());
      expect(items()).toEqual(["Solve all", "Go to home (1)"]);
      act(() => (container.querySelectorAll(".context-item")[1] as HTMLElement).click());
      expect(onGoTo).toHaveBeenLastCalledWith(page);
    }
  });

  it("one comment on another page is said as one", () => {
    draw({ attention: 0, elsewhere: [{ page: "/pricing", count: 1 }], onSolveAll: () => {} } as Partial<typeof props>);
    expect(tip(comments())?.textContent).toBe("No comments on this page1 on another page · Click to see it");
  });

  it("Send says how many of its changes are on other pages", () => {
    draw({ canSend: true, sendCount: 5, sendElsewhere: 3 } as Partial<typeof props>);
    expect(tip(send())?.textContent).toBe("Send to agent5 changes, 3 on other pages");
    draw({ canSend: true, sendCount: 1, sendElsewhere: 1 } as Partial<typeof props>);
    expect(tip(send())?.textContent).toContain("1 change, on another page");
    // Edited in the code too since (a sync): only how many.
    draw({ canSend: true, sendCount: 5, sendElsewhere: 0, sendClashing: 2 } as Partial<typeof props>);
    expect(tip(send())?.textContent).toBe("Send to agent5 changes, 2 also changed in the code");
    draw({ canSend: true, sendCount: 1, sendElsewhere: 0, sendClashing: 1 } as Partial<typeof props>);
    expect(tip(send())?.textContent).toBe("Send to agent1 change, also changed in the code");
  });

  it("from the keyboard too, Shift+F10 or the menu key", () => {
    draw({ attention: 2, onSolveAll: () => {} } as Partial<typeof props>);
    act(() => {
      comments().dispatchEvent(new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(items()).toEqual(["Mark all as solved"]);
  });

  it("Esc closes it wherever the focus is, and nothing else gets the key", () => {
    draw({ attention: 1, onSolveAll: () => {} } as Partial<typeof props>);
    rightClick(comments());
    const other = vi.fn();
    document.body.addEventListener("keydown", other);
    (document.activeElement as HTMLElement | null)?.blur();
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    document.body.removeEventListener("keydown", other);
    expect(items()).toEqual([]);
    expect(other).not.toHaveBeenCalled();
  });

  it("while it's open, the toolbar's tooltips don't open, a forced one (Sent) included", async () => {
    draw({ canSend: true, sendCount: 1, discardCount: 1, onDiscard: () => {} } as Partial<typeof props>);
    await act(async () => send().click());
    const open = () => container.querySelectorAll(".tooltip[data-open]").length;
    expect(open()).toBe(1); // "Sent"
    rightClick(send());
    expect(open()).toBe(0);
    // Gone at once, not fading out over the menu.
    expect(tip(send())?.hasAttribute("data-instant")).toBe(true);
    act(() => {
      (container.querySelector(".context-menu") as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(open()).toBe(1);
  });

  it("without a handler, no menu: the browser's own", () => {
    draw({ canSend: true, sendCount: 1 } as Partial<typeof props>);
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => {
      send().dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(false);
    expect(items()).toEqual([]);
  });
});
