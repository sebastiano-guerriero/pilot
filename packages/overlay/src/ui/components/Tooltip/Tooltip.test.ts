// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPEN_DELAY, WARM_FOR, resetTooltipDelay } from "./delay.ts";
import { placeTooltip, Tooltip } from "./Tooltip.tsx";

let container: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  resetTooltipDelay();
  container = document.createElement("div");
  document.body.append(container);
  act(() => {
    render(
      h("div", null, [
        h(Tooltip, { text: "One", children: h("button", null, "1") }),
        h(Tooltip, { text: "Two", children: h("button", null, "2") }),
      ]),
      container,
    );
  });
});
afterEach(() => {
  render(null, container);
  container.remove();
  vi.useRealTimers();
});

const anchors = () => [...container.querySelectorAll(".tooltip-anchor")] as HTMLElement[];
const isOpen = (i: number) => anchors()[i]?.querySelector(".tooltip")?.hasAttribute("data-open");
const pointer = (i: number, type: "pointerenter" | "pointerleave") =>
  act(() => {
    anchors()[i]?.dispatchEvent(new Event(type));
  });
const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe("Tooltip", () => {
  it("hideOnClick: a click closes it until the pointer leaves; hovered again, it opens", () => {
    act(() => {
      render(h(Tooltip, { text: "Next", hideOnClick: true, children: h("button", null, "n") }), container);
    });
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    expect(isOpen(0)).toBe(true);
    const click = () =>
      act(() => {
        (anchors()[0]?.querySelector("button") as HTMLButtonElement).click();
      });
    click();
    expect(isOpen(0)).toBe(false);
    wait(OPEN_DELAY * 2);
    click(); // clicked again and again, the pointer still on it
    wait(OPEN_DELAY * 2);
    expect(isOpen(0)).toBe(false);
    pointer(0, "pointerleave");
    wait(WARM_FOR + 1);
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    expect(isOpen(0)).toBe(true);
    pointer(0, "pointerleave");
  });

  it("without it, a click leaves it open", () => {
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    act(() => {
      (anchors()[0]?.querySelector("button") as HTMLButtonElement).click();
    });
    expect(isOpen(0)).toBe(true);
    pointer(0, "pointerleave");
  });

  it("opens after a pause on the first hover", () => {
    pointer(0, "pointerenter");
    expect(isOpen(0)).toBe(false);
    wait(OPEN_DELAY - 1);
    expect(isOpen(0)).toBe(false);
    wait(1);
    expect(isOpen(0)).toBe(true);
    pointer(0, "pointerleave");
    expect(isOpen(0)).toBe(false);
  });

  it("doesn't open when the pointer only passes by", () => {
    pointer(0, "pointerenter");
    wait(OPEN_DELAY / 2);
    pointer(0, "pointerleave");
    wait(OPEN_DELAY);
    expect(isOpen(0)).toBe(false);
    // And it didn't warm the next one up.
    pointer(1, "pointerenter");
    expect(isOpen(1)).toBe(false);
  });

  it("opens the next one at once when moving straight on", () => {
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    pointer(0, "pointerleave");
    wait(WARM_FOR / 2);
    pointer(1, "pointerenter");
    expect(isOpen(1)).toBe(true);
    // Without its entrance animation; the first one had it.
    expect(anchors()[1]?.querySelector(".tooltip")?.hasAttribute("data-instant")).toBe(true);
    // The one left behind is gone at once too (no fade).
    expect(anchors()[0]?.querySelector(".tooltip")?.hasAttribute("data-instant")).toBe(true);
    expect(isOpen(0)).toBe(false);
  });

  it("fades out when the pointer leaves for no other tooltip", () => {
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    pointer(0, "pointerleave");
    expect(anchors()[0]?.querySelector(".tooltip")?.hasAttribute("data-instant")).toBe(false);
  });

  it("waits again once the pointer has been away a while", () => {
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    pointer(0, "pointerleave");
    wait(WARM_FOR);
    pointer(1, "pointerenter");
    expect(isOpen(1)).toBe(false);
    wait(OPEN_DELAY);
    expect(isOpen(1)).toBe(true);
  });

  it("with no text it doesn't open; given some while hovered, it opens as if just hovered", () => {
    const show = (text: string) =>
      act(() => render(h("div", null, [h(Tooltip, { text, children: h("button", null, "1") })]), container));
    show("");
    pointer(0, "pointerenter");
    wait(OPEN_DELAY * 2);
    expect(isOpen(0)).toBe(false);
    show("= 180px");
    wait(OPEN_DELAY);
    expect(isOpen(0)).toBe(true);
    show("");
    expect(isOpen(0)).toBe(false);
  });

  it("fading out, it keeps the words it showed (Send's \"Sent\" ending, the pointer gone); faded, it follows its trigger", () => {
    const show = (text: string, forceOpen = false) =>
      act(() => render(h("div", null, [h(Tooltip, { text, forceOpen, children: h("button", null, "1") })]), container));
    const bubble = () => anchors()[0]?.querySelector(".tooltip");
    show("Sent", true);
    expect(isOpen(0)).toBe(true);
    expect(bubble()?.textContent).toBe("Sent");
    show("Nothing to send");
    expect(isOpen(0)).toBe(false);
    expect(bubble()?.textContent).toBe("Sent");
    act(() => {
      bubble()?.dispatchEvent(new Event("transitionend"));
    });
    show("Nothing to send");
    expect(bubble()?.textContent).toBe("Nothing to send");
  });
});

/** Triggers measured at 300, 200 (100 × 24); a tooltip's bubble, fixed at 0, 0, at `origin`. */
function measured(origin: { left: number; top: number }) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const box = this.classList.contains("tooltip") ? { ...origin, width: 0, height: 0 } : { left: 300, top: 200, width: 100, height: 24 };
    return { ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top, toJSON: () => ({}) } as DOMRect;
  });
}

describe("placed in the window", () => {
  it("open, it's fixed in the window, from its trigger: a panel's scrolling list can't cut it", () => {
    const rect = measured({ left: 0, top: 0 });
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    const bubble = anchors()[0]?.querySelector(".tooltip") as HTMLElement;
    expect(bubble.style.position).toBe("fixed");
    // Above the trigger, 4px away (happy-dom measures it 0 × 0): centered on it.
    expect(bubble.style.top).toBe("196px");
    expect(bubble.style.left).toBe("350px");
    rect.mockRestore();
  });

  it("in a moved container (the toolbar, centered with translate), from where its `fixed` starts", () => {
    // Fixed at 0, 0, the bubble lands at the container's corner: the window's 500, 700.
    const rect = measured({ left: 500, top: 700 });
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    const bubble = anchors()[0]?.querySelector(".tooltip") as HTMLElement;
    expect(bubble.style.top).toBe("-504px");
    expect(bubble.style.left).toBe("-150px");
    rect.mockRestore();
  });

  it("a value's words are in the box that cuts them after a few lines; an error's never are", () => {
    const tip = (props: object) => {
      act(() => {
        render(h(Tooltip, { text: "Long", children: h("button", null, "b"), ...props }), container);
      });
      return anchors()[0]?.querySelector(".tooltip");
    };
    expect(tip({})?.querySelector(".words")?.textContent).toBe("Long");
    expect(tip({ aside: "#ffffff" })?.querySelector(".words")?.textContent).toBe("Long#ffffff");
    expect(tip({ detail: "What to do", stacked: true })?.querySelector(".words")).toBeNull();
  });

  it("measured scaled from its top left corner: as it opens it's a touch smaller, which would move that corner", () => {
    const origins: string[] = [];
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("tooltip")) origins.push(this.style.cssText);
      return new DOMRect(0, 0, 100, 24);
    });
    pointer(0, "pointerenter");
    wait(OPEN_DELAY);
    expect(origins.length).toBeGreaterThan(0);
    expect(origins.every((css) => css.includes("transform-origin: 0 0") || css.includes("transform-origin: 0px 0px"))).toBe(true);
    rect.mockRestore();
  });

  it("above or below, centered or at an edge, kept 8px inside the window", () => {
    const trigger = { left: 300, right: 400, top: 200, bottom: 224 };
    const size = { width: 120, height: 24 };
    const win = { width: 1000, height: 800 };
    expect(placeTooltip(trigger, size, { side: "top", align: "center", gap: 4 }, win)).toEqual({ left: 290, top: 172 });
    expect(placeTooltip(trigger, size, { side: "bottom", align: "end", gap: 4 }, win)).toEqual({ left: 280, top: 228 });
    expect(placeTooltip(trigger, size, { side: "top", align: "start", gap: 4 }, win)).toEqual({ left: 300, top: 172 });
    // A long one at the left edge (a field's value at the dialog's edge): moved along.
    expect(placeTooltip({ left: 10, right: 110, top: 200, bottom: 224 }, { width: 530, height: 24 }, { side: "top", align: "end", gap: 4 }, win)).toEqual({ left: 8, top: 172 });
    // No room above (a selection's actions near the window's top): below, never over its trigger.
    expect(placeTooltip({ left: 300, right: 400, top: 10, bottom: 34 }, size, { side: "top", align: "center", gap: 4 }, win).top).toBe(38);
    // No room below: above.
    expect(placeTooltip({ left: 300, right: 400, top: 770, bottom: 794 }, size, { side: "bottom", align: "center", gap: 4 }, win).top).toBe(742);
    // Room on neither side (a window shorter than that): its own side, kept inside.
    expect(placeTooltip({ left: 300, right: 400, top: 20, bottom: 44 }, size, { side: "top", align: "center", gap: 4 }, { width: 1000, height: 60 }).top).toBe(8);
  });
});
