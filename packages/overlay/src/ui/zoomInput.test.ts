// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetForTests, pageZoom } from "../dom/pageZoom.ts";
import { followZoomInput } from "./zoomInput.ts";

let stop: () => void;
beforeEach(() => {
  _resetForTests();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  stop = followZoomInput();
});
afterEach(() => {
  stop();
  _resetForTests();
  vi.restoreAllMocks();
});

const wheel = (init: WheelEventInit) => {
  const e = new WheelEvent("wheel", { cancelable: true, bubbles: true, ...init });
  // happy-dom's WheelEvent leaves out the modifier keys.
  for (const k of ["ctrlKey", "metaKey"] as const) Object.defineProperty(e, k, { value: !!init[k] });
  window.dispatchEvent(e);
  return e;
};
const key = (code: string, init: KeyboardEventInit = { metaKey: true }) => {
  const e = new KeyboardEvent("keydown", { code, cancelable: true, bubbles: true, ...init });
  window.dispatchEvent(e);
  return e;
};

describe("zooming the page while Pilot shows", () => {
  it("Cmd + the wheel zooms, the browser's zoom kept out", () => {
    const e = wheel({ deltaY: -100, metaKey: true, clientX: 10, clientY: 10 });
    expect(e.defaultPrevented).toBe(true);
    expect(pageZoom()).toBeCloseTo(2 ** (1 / 3));
    wheel({ deltaY: 100, metaKey: true });
    expect(pageZoom()).toBe(1);
  });

  it("a pinch (Ctrl, small steps) follows the fingers", () => {
    wheel({ deltaY: -10, ctrlKey: true });
    expect(pageZoom()).toBeCloseTo(Math.exp(0.1));
  });

  it("the wheel alone scrolls, as it does", () => {
    const e = wheel({ deltaY: -100 });
    expect(e.defaultPrevented).toBe(false);
    expect(pageZoom()).toBe(1);
  });

  it("Cmd+= and Cmd+− step, Cmd+0 is back at 100%", () => {
    expect(key("Equal").defaultPrevented).toBe(true);
    expect(pageZoom()).toBe(1.25);
    key("Equal", { ctrlKey: true });
    expect(pageZoom()).toBe(1.5);
    key("Minus");
    expect(pageZoom()).toBe(1.25);
    key("Digit0");
    expect(pageZoom()).toBe(1);
  });

  it("other shortcuts are left alone", () => {
    expect(key("KeyZ").defaultPrevented).toBe(false);
    expect(key("Equal", {}).defaultPrevented).toBe(false);
  });

  it("stopped: nothing zooms", () => {
    stop();
    wheel({ deltaY: -100, metaKey: true });
    key("Equal");
    expect(pageZoom()).toBe(1);
    stop = () => {};
  });
});
