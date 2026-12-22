// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isMac } from "../ui/keys.ts";
import { menuOpen, menuOpened } from "../ui/openMenus.ts";
import { useElementsShortcut } from "./useElementsShortcut.ts";

describe("Cmd+right-click (Ctrl off a Mac) with Select off", () => {
  let host: HTMLElement;
  let button: HTMLElement;
  let lists: { x: number; y: number }[];
  let heard: string[];
  const Harness = ({ active }: { active: boolean }) => {
    useElementsShortcut(active, host, (at) => lists.push(at));
    return null;
  };
  const draw = (active: boolean) => act(() => render(h(Harness, { active }), host));
  const TYPES = ["pointerdown", "mousedown", "contextmenu", "pointerup", "mouseup", "auxclick", "click"];
  beforeEach(() => {
    lists = [];
    heard = [];
    host = document.createElement("pilot-root");
    button = document.createElement("button");
    document.body.append(host, button);
    for (const type of TYPES) button.addEventListener(type, () => heard.push(type));
    draw(true);
  });
  afterEach(() => {
    act(() => render(null, host));
    host.remove();
    button.remove();
  });
  const press = (types: string[], init: MouseEventInit, el: Element = button) => {
    for (const type of types) {
      const all = { bubbles: true, composed: true, cancelable: true, clientX: 40, clientY: 60, detail: 1, ...init };
      el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, all) : new MouseEvent(type, all));
    }
  };
  const key: MouseEventInit = isMac ? { metaKey: true } : { ctrlKey: true };
  const right = ["pointerdown", "mousedown", "contextmenu", "pointerup", "mouseup", "auxclick"];
  const left = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"];

  it("lists what's there, the page hearing none of it", () => {
    press(right, { button: 2, ...key });
    expect(lists).toEqual([{ x: 40, y: 60 }]);
    expect(heard).toEqual([]);
  });

  it("every other press is the page's: a click, one with the key held, a plain right-click", () => {
    press(left, { button: 0 });
    press(left, { button: 0, ...key });
    press(right, { button: 2 });
    expect(heard).toEqual([...left, ...left, ...right]);
    expect(lists).toEqual([]);
  });

  it("with a menu open, a press only closes it; the shortcut opens the list there", () => {
    let gone = () => {};
    const open = () => (gone = menuOpened(() => gone()));
    open();
    press(left, { button: 0 });
    expect([menuOpen(), heard, lists]).toEqual([false, [], []]);
    open();
    press(right, { button: 2, ...key });
    expect([menuOpen(), heard, lists.length]).toEqual([false, [], 1]);
    // A key's click right after (Enter on the page's button) is the page's.
    press(["click"], { detail: 0 });
    expect(heard).toEqual(["click"]);
  });

  it("not on Pilot's own UI, nor when it isn't on (Pilot hidden; with Select on, the picker's)", () => {
    press(right, { button: 2, ...key }, host);
    draw(false);
    press(right, { button: 2, ...key });
    expect(lists).toEqual([]);
    expect(heard).toEqual(right);
  });
});
