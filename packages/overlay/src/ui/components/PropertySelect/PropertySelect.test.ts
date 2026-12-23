// @vitest-environment happy-dom
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { menuPosition, PropertySelect, typeaheadMatch } from "./PropertySelect.tsx";

let container: HTMLElement;
let changes: string[];
let tabs: Array<1 | -1>;
let escapes: number;

function Harness({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return h(
    "div",
    { onKeyDown: (e: KeyboardEvent) => e.key === "Escape" && escapes++ },
    h(PropertySelect, {
      value,
      options: ["block", "inline-block", "flex", "inline-flex", "grid"],
      label: "display",
      onChange: (v: string) => {
        changes.push(v);
        setValue(v);
      },
      onTab: (d: 1 | -1) => tabs.push(d),
    }),
  );
}

const mount = (initial = "") => act(() => render(h(Harness, { initial }), container));

beforeEach(() => {
  changes = [];
  tabs = [];
  escapes = 0;
  container = document.createElement("div");
  document.body.append(container);
});
afterEach(() => {
  render(null, container);
  container.remove();
});

const trigger = () => container.querySelector('[role="combobox"]') as HTMLButtonElement;
const menu = () => container.querySelector('[role="listbox"]');
const options = () => [...container.querySelectorAll('[role="option"]')] as HTMLElement[];
const active = () => options().find((o) => o.hasAttribute("data-active"))?.textContent;
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(() => {
    trigger().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
  });

describe("PropertySelect", () => {
  it("with no value, the trigger says Select, dimmed", () => {
    mount();
    expect(trigger().textContent).toBe("Select");
    expect(trigger().querySelector(".placeholder")).not.toBeNull();
    expect(menu()).toBeNull();
  });

  it("a click opens the menu; clicking an option picks it and closes", () => {
    mount();
    act(() => trigger().click());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(options().map((o) => o.textContent)).toEqual(["Select", "block", "inline-block", "flex", "inline-flex", "grid"]);
    act(() => options()[3]?.click());
    expect(changes).toEqual(["flex"]);
    expect(menu()).toBeNull();
    expect(trigger().textContent).toBe("flex");
  });

  it("a press anywhere else closes the menu (the panel's drag strip, which takes no focus); on it or its trigger, not", () => {
    mount();
    const press = (el: Element) =>
      act(() => {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }));
      });
    act(() => trigger().click());
    press(options()[2] as HTMLElement);
    press(trigger());
    expect(menu()).not.toBeNull();
    const strip = document.createElement("div");
    document.body.append(strip);
    press(strip);
    expect(menu()).toBeNull();
    expect(changes).toEqual([]);
    strip.remove();
  });

  it("the current value is checked, and highlighted when the menu opens", () => {
    mount("flex");
    key("Enter");
    const checked = options().filter((o) => o.getAttribute("aria-selected") === "true");
    expect(checked.map((o) => o.textContent)).toEqual(["flex"]);
    expect(checked[0]?.querySelector(".icon")).not.toBeNull();
    expect(active()).toBe("flex");
    expect(trigger().getAttribute("aria-activedescendant")).toBe(checked[0]?.id);
  });

  it("keyboard: ↓/↑ move, Home/End jump, Enter picks", () => {
    mount();
    key("ArrowDown");
    expect(active()).toBe("Select"); // opens on the current value: none
    key("ArrowDown");
    key("ArrowDown");
    key("ArrowDown");
    expect(active()).toBe("flex");
    key("ArrowUp");
    expect(active()).toBe("inline-block");
    key("End");
    expect(active()).toBe("grid");
    key("ArrowDown"); // stays on the last
    expect(active()).toBe("grid");
    key("Home");
    expect(active()).toBe("Select");
    key("ArrowDown");
    key("Enter");
    expect(changes).toEqual(["block"]);
    expect(menu()).toBeNull();
  });

  it("the Select option is dimmed, checked while nothing is set, and picking it removes the value", () => {
    mount();
    act(() => trigger().click());
    const select = options()[0] as HTMLElement;
    expect(select.querySelector(".placeholder")).not.toBeNull();
    expect(select.getAttribute("aria-selected")).toBe("true");
    act(() => options()[1]?.click()); // block
    act(() => trigger().click());
    expect(options()[0]?.getAttribute("aria-selected")).toBe("false");
    act(() => options()[0]?.click());
    expect(changes).toEqual(["block", ""]);
    expect(trigger().textContent).toBe("Select");
  });

  it("typing jumps to the first option starting with it", () => {
    mount();
    key(" ");
    key("i");
    key("n");
    key("l");
    expect(active()).toBe("inline-block");
    key("g");
    // "inlg" matches nothing: the highlight stays
    expect(active()).toBe("inline-block");
  });

  it("closed, typing picks right away, without opening the menu", () => {
    mount();
    key("f");
    expect(changes).toEqual(["flex"]);
    expect(menu()).toBeNull();
    expect(trigger().textContent).toBe("flex");
  });

  it("closed, repeating a letter cycles through the options starting with it", () => {
    let now = 1_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    mount();
    for (const _ of [1, 2, 3]) {
      key("i");
      now += 100; // within the type-ahead window: "i", "ii", "iii"
    }
    expect(changes).toEqual(["inline-block", "inline-flex", "inline-block"]);
    now += 1_000; // a pause starts a new search
    key("g");
    expect(changes.at(-1)).toBe("grid");
    clock.mockRestore();
  });

  it("closed, several letters narrow the match instead of cycling", () => {
    mount();
    key("i");
    key("n");
    key("l");
    key("i");
    key("n");
    key("e");
    key("-");
    key("f");
    expect(changes).toEqual(["inline-block", "inline-flex"]);
  });

  it("closed, typing never picks Select, and Space still opens the menu", () => {
    mount("grid");
    key("s"); // no option starts with "s": "Select" isn't matched
    expect(changes).toEqual([]);
    key(" ");
    expect(menu()).not.toBeNull();
  });

  it("Esc closes only the menu; closed, it reaches the dialog", () => {
    mount();
    key("Enter");
    key("Escape");
    expect(menu()).toBeNull();
    expect(escapes).toBe(0);
    expect(changes).toEqual([]);
    key("Escape");
    expect(escapes).toBe(1);
  });

  it("Tab closes the menu and moves on, without picking", () => {
    mount();
    key("Enter");
    key("ArrowDown");
    key("Tab", { shiftKey: true });
    expect(menu()).toBeNull();
    expect(tabs).toEqual([-1]);
    expect(changes).toEqual([]);
  });

  it("without onTab, Tab closes the menu and goes on as the dialog does it: not kept here", () => {
    let prevented: boolean | undefined;
    act(() =>
      render(
        h("div", { onKeyDown: (e: KeyboardEvent) => e.key === "Tab" && (prevented = e.defaultPrevented) }, h(PropertySelect, { value: "", options: ["solid", "dashed"], label: "style", onChange: () => {} })),
        container,
      ),
    );
    key("Enter");
    key("Tab");
    expect(menu()).toBeNull();
    expect(prevented).toBe(false);
  });

  it("Backspace removes the value; picking the same value changes nothing", () => {
    mount("grid");
    key("Enter");
    key("Enter");
    expect(changes).toEqual([]);
    key("Backspace");
    expect(changes).toEqual([""]);
    expect(trigger().textContent).toBe("Select");
  });

  it("hovering highlights an option", () => {
    mount();
    act(() => trigger().click());
    act(() => {
      options()[4]?.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
    });
    expect(active()).toBe("inline-flex");
  });

  it("a value that isn't offered is still listed, right after Select", () => {
    mount("table");
    act(() => trigger().click());
    expect(options()[1]?.textContent).toBe("table");
  });

  it("losing focus closes the menu", () => {
    mount();
    act(() => trigger().focus());
    key("Enter");
    act(() => trigger().blur());
    expect(menu()).toBeNull();
  });
});

describe("menuPosition", () => {
  const viewport = { width: 1000, height: 800 };
  const menu = { width: 136, height: 224 };

  it("puts the current option over the trigger, options lined up with its edges", () => {
    // The 6th option (index 5) is 4px padding + 5 × 24px down the menu.
    expect(menuPosition({ trigger: { left: 300, top: 400 }, menu, optionTop: 4 + 5 * 24, viewport })).toEqual({
      left: 296,
      top: 276,
    });
  });

  it("with no value, the first option covers the trigger", () => {
    expect(menuPosition({ trigger: { left: 300, top: 400 }, menu, optionTop: 4, viewport })).toEqual({ left: 296, top: 396 });
  });

  it("moves left by the label shift, so the option's label lands on the trigger's", () => {
    expect(menuPosition({ trigger: { left: 300, top: 400 }, menu, optionTop: 4, labelShift: 18, viewport }).left).toBe(278);
  });

  it("where the option can't sit over the trigger, it opens below it, clear of it, the option no longer moved off it", () => {
    // Near the top: lined up, the menu would start above the window.
    expect(menuPosition({ trigger: { left: 300, top: 40, height: 24 }, menu, optionTop: 4 + 8 * 24, viewport }).top).toBe(40 + 24 + 4);
  });

  it("near the bottom, above it instead", () => {
    // Lined up, the menu would end below the window; below the trigger there's no room either.
    expect(menuPosition({ trigger: { left: 300, top: 700, height: 24 }, menu, optionTop: 4, viewport }).top).toBe(700 - 4 - 224);
  });

  it("with no room on either side, where there's more, kept on screen; sideways, inside the viewport", () => {
    const short = { width: 1000, height: 300 };
    expect(menuPosition({ trigger: { left: 300, top: 60, height: 24 }, menu, optionTop: 4 + 8 * 24, viewport: short }).top).toBe(300 - 8 - 224);
    expect(menuPosition({ trigger: { left: 950, top: 400, height: 24 }, menu, optionTop: 4, viewport }).left).toBe(1000 - 8 - 136);
  });
});

describe("a disabled option", () => {
  it("is shown, and never picked: clicked, by the arrows, or typed", () => {
    act(() =>
      render(h(PropertySelect, { value: "content", options: ["content", "background", "none"], disabled: ["background"], label: "type", clearable: false, onChange: (v: string) => changes.push(v) }), container),
    );
    key("b");
    expect(changes).toEqual([]);
    key("Enter");
    const off = options()[1]!;
    expect([off.textContent, off.getAttribute("aria-disabled")]).toEqual(["background", "true"]);
    act(() => off.click());
    expect(menu()).not.toBeNull();
    key("ArrowDown");
    expect(active()).toBe("none");
    key("ArrowUp");
    expect(active()).toBe("content");
    expect(changes).toEqual([]);
  });
});

describe("typeaheadMatch", () => {
  const list = ["", "block", "inline-block", "inline", "flex", "inline-flex", "grid"];

  it("one letter goes to the next option starting with it, wrapping around", () => {
    expect(typeaheadMatch(list, "i", 0)).toBe(2);
    expect(typeaheadMatch(list, "i", 2)).toBe(3);
    expect(typeaheadMatch(list, "i", 5)).toBe(2);
    expect(typeaheadMatch(list, "g", 6)).toBe(6); // the only g: stays
  });

  it("a repeated letter cycles like a single one", () => {
    expect(typeaheadMatch(list, "ii", 2)).toBe(3);
  });

  it("several letters match from the current option itself", () => {
    expect(typeaheadMatch(list, "in", 2)).toBe(2);
    expect(typeaheadMatch(list, "inline-f", 2)).toBe(5);
    expect(typeaheadMatch(list, "x", 0)).toBe(-1);
  });
});

describe("icon variant", () => {
  const icons: Record<string, string> = { block: "B", flex: "F" };
  const mountIcons = (initial = "") =>
    act(() =>
      render(
        h(PropertySelect, {
          value: initial,
          options: ["block", "flex", "grid"],
          label: "display",
          onChange: (v: string) => changes.push(v),
          iconFor: (v: string) => (icons[v] ? h("i", {}, icons[v]) : null),
        }),
        container,
      ),
    );

  it("shows the value's icon before its text on the trigger", () => {
    mountIcons("flex");
    expect(trigger().querySelector(".option-icon")?.textContent).toBe("F");
    expect(trigger().querySelector(".option-icon + .value")?.textContent).toBe("flex");
  });

  it("every option has an icon slot, empty where a value has none, so labels line up", () => {
    mountIcons("flex");
    act(() => trigger().click());
    const slots = options().map((o) => o.querySelector(".content .option-icon")?.textContent);
    expect(slots).toEqual(["", "B", "F", ""]); // Select, block, flex, grid
    // The checkmark column comes first, then the icon and label together.
    const checked = options().find((o) => o.getAttribute("aria-selected") === "true") as HTMLElement;
    expect([...checked.children].map((c) => c.className)).toEqual(["check", "content"]);
  });

  it("without iconFor, there are no icon slots", () => {
    mount("flex");
    act(() => trigger().click());
    expect(container.querySelector(".option-icon")).toBeNull();
  });
});

describe("PropertySelect: scrolling", () => {
  it("anything else scrolling closes the menu, as a native select; its own list scrolling doesn't", () => {
    const list = document.createElement("div"); // the dialog's list, say
    document.body.append(list);
    mount("flex");
    act(() => trigger().click());
    expect(menu()).toBeTruthy();
    act(() => void menu()?.dispatchEvent(new Event("scroll")));
    expect(menu()).toBeTruthy();
    act(() => void list.dispatchEvent(new Event("scroll")));
    expect(menu()).toBeNull();
    expect(changes).toEqual([]); // nothing picked
    list.remove();
  });

  /** A list of five 24px options in 60px (happy-dom has no layout). */
  const short = () => {
    const list = menu() as HTMLElement;
    Object.defineProperties(list, { clientHeight: { value: 60 }, scrollHeight: { value: 152 } });
    options().forEach((o, i) => Object.defineProperties(o, { offsetTop: { value: 4 + i * 24 }, offsetHeight: { value: 24 } }));
    return list;
  };
  const fades = () => [...container.querySelectorAll(".fade[data-shown]")].map((f) => f.getAttribute("data-edge"));

  it("fades the ends with more to scroll to", () => {
    mount();
    act(() => trigger().click());
    const list = short();
    const at = (top: number) => {
      list.scrollTop = top;
      act(() => void list.dispatchEvent(new Event("scroll")));
      return fades();
    };
    expect(at(0)).toEqual(["bottom"]);
    expect(at(40)).toEqual(["top", "bottom"]);
    expect(at(92)).toEqual(["top"]);
  });

  it("the keys bring an option into view clear of the fade; hovering one never scrolls the list", () => {
    mount();
    act(() => trigger().click());
    const list = short();
    list.scrollTop = 0;
    act(() => void options()[2]?.dispatchEvent(new Event("pointermove", { bubbles: true }))); // half under the end
    expect(active()).toBe("inline-block");
    expect(list.scrollTop).toBe(0);
    key("ArrowDown");
    expect(active()).toBe("flex");
    expect(list.scrollTop).toBe(4 + 4 * 24 + 12 - 60);
  });
});

