// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { menuOpened, menuOpen } from "../ui/openMenus.ts";
import { useClickAway } from "./useClickAway.ts";

describe("useClickAway", () => {
  let host: HTMLElement;
  let page: HTMLElement;
  let inPilot: HTMLElement;
  let aways: number;
  let reached: string[];
  const Harness = ({ active }: { active: boolean }) => {
    useClickAway(active, host, () => aways++);
    return h("div", { class: "panel" });
  };
  const draw = (active: boolean) => act(() => render(h(Harness, { active }), host));
  const press = (down: Element, up: Element = down) => {
    const init = { bubbles: true, composed: true, cancelable: true, button: 0 };
    down.dispatchEvent(new PointerEvent("pointerdown", init));
    down.dispatchEvent(new MouseEvent("mousedown", init));
    up.dispatchEvent(new PointerEvent("pointerup", init));
    up.dispatchEvent(new MouseEvent("mouseup", init));
    // A click goes to what both were on: the page's, when the press moved out of Pilot.
    up.dispatchEvent(new MouseEvent("click", init));
  };
  beforeEach(() => {
    aways = 0;
    reached = [];
    host = document.createElement("pilot-root");
    page = document.createElement("a");
    page.setAttribute("href", "#elsewhere");
    for (const type of ["pointerdown", "mousedown", "click"]) page.addEventListener(type, () => reached.push(type));
    document.body.append(host, page);
    draw(true);
    inPilot = host.querySelector(".panel") as HTMLElement;
  });
  afterEach(() => {
    act(() => render(null, host));
    host.remove();
    page.remove();
  });

  it("a click on the page closes, and the page gets none of it (a link isn't followed)", () => {
    press(page);
    expect(aways).toBe(1);
    expect(reached).toEqual([]);
  });

  it("a click on the page while a right-click menu is open closes only the menu; the page gets none of it", () => {
    let gone = () => {};
    gone = menuOpened(() => gone());
    press(page);
    expect(menuOpen()).toBe(false);
    expect(aways).toBe(0);
    expect(reached).toEqual([]);
  });

  it("a click in Pilot is Pilot's: nothing closes", () => {
    press(inPilot);
    expect(aways).toBe(0);
  });

  it("a press started in Pilot (a drag, a resize) and released over the page closes nothing", () => {
    press(inPilot, page);
    expect(aways).toBe(0);
  });

  it("off, the page is the page's", () => {
    draw(false);
    press(page);
    expect(aways).toBe(0);
    expect(reached).toEqual(["pointerdown", "mousedown", "click"]);
  });
});
