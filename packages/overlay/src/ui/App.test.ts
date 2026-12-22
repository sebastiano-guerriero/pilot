// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditHistory } from "../edits/history.ts";
import { App } from "./App.tsx";
import { isMac } from "./keys.ts";
import { CHANGE_SHOWN_MS } from "./components/PropertyDialog/PropertyDialog.tsx";

let host: HTMLElement;
let page: HTMLElement;

beforeEach(() => {
  page = document.createElement("button");
  page.textContent = "Page button";
  host = document.createElement("div");
  document.body.append(page, host);
  act(() => render(h(App, { host, history: new EditHistory(), onQuit: () => {} }), host));
});

afterEach(() => {
  render(null, host);
  host.remove();
  page.remove();
});

const cursor = () => host.querySelector('[aria-label="Select element"]') as HTMLButtonElement;
const selecting = () => cursor().getAttribute("aria-pressed") === "true";
const dialogOpen = () => host.querySelector(".property-dialog") !== null;
// Chat on, as Option+C does (the toolbar's Comment tool is gone: Select opens the panel used last).
const chatOn = () =>
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ç", code: "KeyC", altKey: true, bubbles: true, cancelable: true, composed: true }));
  });
const tab = (name: string) => [...host.querySelectorAll(".panel-tabs [role=tab]")].find((t) => t.textContent === name) as HTMLButtonElement | undefined;
const esc = (target: EventTarget = document.body) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, composed: true }));
  });

describe("App: Select", () => {
  it("clicked while on, turns off: the selection and its panel close, the page as it is", () => {
    act(() => cursor().click());
    act(() => cursor().click());
    expect(selecting()).toBe(false);
    act(() => cursor().click());
    act(() => page.click());
    expect(dialogOpen()).toBe(true);
    act(() => cursor().click());
    expect([selecting(), dialogOpen()]).toEqual([false, false]);
    // Off, a click on the page is the page's again: nothing selected.
    act(() => page.click());
    expect(dialogOpen()).toBe(false);
  });
});

describe("App: the elements under the pointer, with Select off", () => {
  const list = () => {
    const mods = isMac ? { metaKey: true } : { ctrlKey: true };
    const init = { bubbles: true, composed: true, cancelable: true, button: 2, clientX: 5, clientY: 5, ...mods };
    act(() => {
      page.dispatchEvent(new PointerEvent("pointerdown", init));
      page.dispatchEvent(new MouseEvent("contextmenu", init));
    });
  };
  const rows = () => [...host.querySelectorAll<HTMLElement>(".elements-menu .context-item")];

  it("lists them, Select still off; Esc closes the list, nothing changed; one picked turns Select on, its panel open", () => {
    list();
    expect(rows().length).toBeGreaterThan(0);
    expect(selecting()).toBe(false);
    esc();
    expect([rows().length, selecting(), dialogOpen()]).toEqual([0, false, false]);
    list();
    act(() => rows().at(-1)?.click());
    expect([rows().length, selecting(), dialogOpen()]).toEqual([0, true, true]);
    act(() => cursor().click()); // off: the selection isn't kept for the next test
  });

  it("opens the panel used last, as Select does", () => {
    chatOn();
    act(() => cursor().click());
    expect(selecting()).toBe(false);
    list();
    act(() => rows().at(-1)?.click());
    expect([selecting(), dialogOpen(), host.querySelector(".comment-widget") !== null]).toEqual([true, false, true]);
    act(() => cursor().click()); // off: the selection isn't kept for the next test
  });
});

describe("App: Esc", () => {
  it("turns the select tool off when nothing is selected", () => {
    act(() => cursor().click());
    expect(selecting()).toBe(true);
    esc();
    expect(selecting()).toBe(false);
  });

  it("first clears the selection, then turns the tool off", () => {
    act(() => cursor().click());
    act(() => page.click()); // select mode: the click selects the element
    expect(dialogOpen()).toBe(true);
    esc();
    expect(dialogOpen()).toBe(false);
    expect(selecting()).toBe(true);
    esc();
    expect(selecting()).toBe(false);
  });

  it("does nothing when the tool is off", () => {
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => {
      document.body.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(false);
  });
});

describe("App: the search carries over between selections", () => {
  const search = () => host.querySelector(".property-search input") as HTMLInputElement;
  const type = (text: string) =>
    act(() => {
      search().value = text;
      search().dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("selecting another element keeps the query, selected so typing replaces it", () => {
    const other = document.createElement("button");
    document.body.append(other);
    act(() => cursor().click());
    act(() => page.click());
    type("col-span");
    act(() => other.click());
    expect(search().value).toBe("col-span");
    expect([search().selectionStart, search().selectionEnd]).toEqual([0, "col-span".length]);
    expect(host.querySelector('.editor[data-editor="grid-column"]')).not.toBeNull();
    other.remove();
  });

  it("starts empty again once nothing is selected", () => {
    act(() => cursor().click());
    act(() => page.click());
    type("gap");
    esc(); // clears the selection
    act(() => page.click());
    expect(search().value).toBe("");
  });
});

describe("App: tool shortcuts", () => {
  const altKey = (target: EventTarget, code: string) => {
    const e = new KeyboardEvent("keydown", { key: code === "KeyV" ? "√" : "ç", code, altKey: true, bubbles: true, cancelable: true, composed: true });
    act(() => {
      target.dispatchEvent(e);
    });
    return e;
  };

  it("Option+V in the comment box switches to Design, typing nothing", () => {
    chatOn();
    act(() => page.click());
    const box = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(box).not.toBeNull();
    const e = altKey(box, "KeyV");
    expect(e.defaultPrevented).toBe(true);
    expect(dialogOpen()).toBe(true);
  });

  it("not in the page's own fields", () => {
    const field = document.createElement("textarea");
    document.body.append(field);
    field.focus();
    const e = altKey(field, "KeyV");
    expect(e.defaultPrevented).toBe(false);
    expect(selecting()).toBe(false);
    field.remove();
  });
});

describe("App: changing an Appearance property hides the highlights", () => {
  const search = () => host.querySelector(".property-search input") as HTMLInputElement;
  const type = (text: string) =>
    act(() => {
      search().value = text;
      search().dispatchEvent(new Event("input", { bubbles: true }));
    });
  const outline = () => host.querySelector('.highlight[data-variant="selected"]');
  const field = (label: string) => host.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
  const focus = (el: HTMLElement) =>
    act(() => {
      el.focus();
    });
  const key = (el: HTMLElement, k: string) =>
    act(() => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    });
  const wait = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("not on focus; ↑/↓ and Enter hide them for a second after the last change", () => {
    act(() => cursor().click());
    act(() => page.click());
    type("opacity");
    focus(field("opacity"));
    expect(outline()).not.toBeNull(); // the focus alone keeps them
    key(field("opacity"), "ArrowDown");
    expect(outline()).toBeNull();
    expect(host.querySelector('.highlight[data-variant="dots"]')).toBeNull();
    wait(CHANGE_SHOWN_MS - 1);
    expect(outline()).toBeNull();
    wait(1);
    expect(outline()).not.toBeNull();
    // A new value, Enter: the same.
    act(() => {
      field("opacity").value = "50";
      field("opacity").dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(outline()).not.toBeNull(); // typing isn't a change yet
    key(field("opacity"), "Enter");
    expect(outline()).toBeNull();
    wait(CHANGE_SHOWN_MS);
    expect(outline()).not.toBeNull();
  });

  it("a wheel dragged hides them until it's let go, held still too: in a row, and in a panel, for a ::before", () => {
    act(() => cursor().click());
    act(() => page.click());
    const pointer = (target: EventTarget, type: string, clientY: number) =>
      act(() => {
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, pointerId: 1, clientX: 5, clientY }));
      });
    const drag = (wheel: Element) => {
      pointer(wheel, "pointerdown", 100);
      expect(outline()).toBeNull();
      pointer(wheel, "pointermove", 90);
      wait(CHANGE_SHOWN_MS * 3);
      expect(outline()).toBeNull();
      pointer(wheel, "pointerup", 90);
      wait(CHANGE_SHOWN_MS);
      expect(outline()).not.toBeNull();
    };
    type("opacity");
    drag(host.querySelector('.editor[data-editor="opacity"] .scrub-handle') as Element);
    type("before ");
    expect(host.querySelector(".property-dialog")?.textContent).toContain("before");
    type("transform");
    act(() => (host.querySelector('.editor[data-editor="transform"] button') as HTMLButtonElement).click());
    wait(100);
    const panel = host.querySelector(".property-panel") as HTMLElement;
    expect(panel.closest(".property-dialog")).toBeNull(); // drawn beside it
    drag(panel.querySelectorAll(".scrub-handle")[1] as Element); // translate-y
    act(() => cursor().click()); // off: the selection isn't kept for the next test
  });

  it("a Layout property keeps them", () => {
    act(() => cursor().click());
    act(() => page.click());
    type("width");
    focus(field("width"));
    key(field("width"), "ArrowUp");
    expect(outline()).not.toBeNull();
  });
});

describe("App: the width ruler with nothing selected", () => {
  it("a breakpoint clicked turns Select on, and the next selection opens with its width chip", () => {
    expect(selecting()).toBe(false);
    const width = host.querySelector(".viewport-width button.width") as HTMLButtonElement;
    const value = Number(width.textContent?.trim());
    act(() => width.click());
    expect(selecting()).toBe(true);
    act(() => page.click());
    expect(dialogOpen()).toBe(true);
    expect(host.querySelector(".property-dialog")?.textContent).toContain(`from-${value}`);
  });

  it("with Chat on, it switches to Design", () => {
    chatOn();
    act(() => (host.querySelector(".viewport-width button.width") as HTMLButtonElement).click());
    act(() => page.click());
    expect(dialogOpen()).toBe(true);
  });
});

describe("App: the panels' tabs", () => {
  it("Design and Chat swap the panel, the selection kept; Select opens the one used last", () => {
    act(() => cursor().click());
    act(() => page.click());
    expect(dialogOpen()).toBe(true);
    expect(tab("Design")?.getAttribute("aria-selected")).toBe("true");
    act(() => tab("Chat")?.click());
    expect(dialogOpen()).toBe(false);
    expect(host.querySelector(".comment-widget")).not.toBeNull();
    expect(tab("Chat")?.getAttribute("aria-selected")).toBe("true");
    act(() => tab("Design")?.click());
    expect(dialogOpen()).toBe(true);
    // Chat used last: Select, turned off and on, opens Chat.
    act(() => tab("Chat")?.click());
    esc(); // the selection
    esc(); // Select off
    expect(selecting()).toBe(false);
    act(() => cursor().click());
    act(() => page.click());
    expect(host.querySelector(".comment-widget")).not.toBeNull();
  });
});

describe("App: the panels' tabs, a draft", () => {
  it("what's written in Chat is there again after Design", () => {
    act(() => cursor().click());
    act(() => page.click());
    act(() => tab("Chat")?.click());
    const box = () => host.querySelector("textarea") as HTMLTextAreaElement;
    act(() => {
      box().value = "make it warmer";
      box().dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => tab("Design")?.click());
    act(() => tab("Chat")?.click());
    expect(box().value).toBe("make it warmer");
  });

  it("and the files attached, kept for that selection only", () => {
    act(() => cursor().click());
    act(() => page.click());
    act(() => tab("Chat")?.click());
    const input = host.querySelector('.comment-widget input[type="file"]') as HTMLInputElement;
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    act(() => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const attached = () => host.querySelectorAll(".comment-widget .attachment").length;
    expect(attached()).toBe(1);
    act(() => tab("Design")?.click());
    act(() => tab("Chat")?.click());
    expect(attached()).toBe(1);
    esc(); // the selection goes, and what was in the box with it; Select stays on
    act(() => page.click());
    expect(host.querySelector(".comment-widget")).not.toBeNull();
    expect(attached()).toBe(0);
  });
});
