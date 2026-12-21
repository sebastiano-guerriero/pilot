// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { menuOpened, menuOpen } from "../ui/openMenus.ts";
import { isMac } from "../ui/keys.ts";
import { useElementPicker } from "./useElementPicker.ts";

describe("useElementPicker", () => {
  let host: HTMLElement;
  let root: HTMLElement;
  let picks: Element[];
  let lists: { x: number; y: number }[];
  const Harness = () => {
    useElementPicker(true, host, (el) => picks.push(el), { onList: (at) => lists.push(at) });
    return null;
  };
  beforeEach(() => {
    picks = [];
    lists = [];
    host = document.createElement("pilot-root");
    root = document.createElement("div");
    document.body.append(host, root);
    act(() => render(h(Harness, null), host));
  });
  afterEach(() => {
    act(() => render(null, host));
    host.remove();
    root.remove();
  });
  const press = (el: Element, events: string[]) => {
    for (const type of events) {
      const init = { bubbles: true, composed: true, cancelable: true, button: 0 };
      el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, init) : new MouseEvent(type, init));
    }
  };

  it("where the page has nothing (the pointer on <html>), picks the body: the page itself", () => {
    press(document.documentElement, ["pointerdown", "pointerup", "click"]);
    expect(picks).toEqual([document.body]);
  });

  it("a click while a right-click menu is open only closes it: nothing picked; the next click picks", () => {
    const button = document.createElement("button");
    root.append(button);
    let gone = () => {};
    gone = menuOpened(() => gone());
    press(button, ["pointerdown", "pointerup", "click"]);
    expect(menuOpen()).toBe(false);
    expect(picks).toEqual([]);
    press(button, ["pointerdown", "pointerup", "click"]);
    expect(picks).toEqual([button]);
  });

  it("Cmd+right-click (Ctrl off a Mac) lists the elements under the pointer, as Figma's; a plain one doesn't, nor picks", () => {
    const menu = (mods: MouseEventInit) => {
      const e = new MouseEvent("contextmenu", { bubbles: true, composed: true, cancelable: true, button: 2, clientX: 40, clientY: 60, ...mods });
      root.dispatchEvent(e);
      return e;
    };
    expect(menu({}).defaultPrevented).toBe(true);
    expect(lists).toEqual([]);
    expect(menu(isMac ? { ctrlKey: true } : { metaKey: true }).defaultPrevented).toBe(true);
    expect(lists).toEqual([]);
    expect(menu(isMac ? { metaKey: true } : { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(lists).toEqual([{ x: 40, y: 60 }]);
    expect(picks).toEqual([]);
  });

  it("with a menu open, the list's shortcut opens it at the new spot; a plain right-click only closes the menu", () => {
    const rightClick = (mods: MouseEventInit) => {
      const init = { bubbles: true, composed: true, cancelable: true, button: 2, clientX: 70, clientY: 80, ...mods };
      root.dispatchEvent(new PointerEvent("pointerdown", init));
      root.dispatchEvent(new MouseEvent("contextmenu", init));
    };
    // A menu that's gone once closed, as ContextMenu's.
    let closed = 0;
    const open = () => {
      const gone = menuOpened(() => {
        closed++;
        gone();
      });
    };
    open();
    rightClick({});
    expect([closed, lists.length]).toEqual([1, 0]);
    open();
    rightClick(isMac ? { metaKey: true } : { ctrlKey: true });
    expect([closed, lists]).toEqual([2, [{ x: 70, y: 80 }]]);
    expect(picks).toEqual([]);
  });

  it("picks on click", () => {
    const button = document.createElement("button");
    root.append(button);
    press(button, ["pointerdown", "pointerup", "click"]);
    expect(picks).toEqual([button]);
  });

  it("a click whose press started in Pilot (a panel resized, moved) isn't a pick, even landing on the page", () => {
    const button = document.createElement("button");
    root.append(button);
    const inPilot = document.createElement("div");
    host.append(inPilot);
    // Pressed on Pilot's resize strip, let go over the page's button: the browser's click lands there.
    press(inPilot, ["pointerdown"]);
    const click = new MouseEvent("click", { bubbles: true, composed: true, cancelable: true, button: 0, detail: 1 });
    button.dispatchEvent(click);
    expect(picks).toEqual([]);
    expect(click.defaultPrevented).toBe(true);
    // The next press on the page picks as usual.
    press(button, ["pointerdown", "pointerup"]);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, cancelable: true, button: 0, detail: 1 }));
    expect(picks).toEqual([button]);
    // A click from Pilot that came back to Pilot leaves nothing pending: a key's click on the page still picks.
    press(inPilot, ["pointerdown", "pointerup", "click"]);
    press(button, ["click"]);
    expect(picks).toEqual([button, button]);
  });

  it("a disabled button, which gets no click, is picked on pointerup; once, if a click follows anyway", () => {
    const button = document.createElement("button");
    button.disabled = true;
    root.append(button);
    press(button, ["pointerdown", "pointerup"]);
    expect(picks).toEqual([button]);
    press(button, ["pointerdown", "pointerup", "click"]);
    expect(picks).toEqual([button, button]);
  });
});
