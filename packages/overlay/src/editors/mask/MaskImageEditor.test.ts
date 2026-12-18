// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EditHistory } from "../../edits/history.ts";
import { matchEditors } from "../registry.ts";
import { maskImageEditor } from "./MaskImageEditor.tsx";

let element: HTMLElement;
let container: HTMLElement;
let history: EditHistory;
let declared: Record<string, string>;
let changes: Array<[string, string]>;

// The editor reads what the element declares from `declared` (the dialog's
// job: history values over the page's), so this stands in for it.
const mount = () =>
  act(() => {
    render(
      h(maskImageEditor.component, {
        element,
        values: {},
        declared: { ...declared },
        onChange: (p: string, v: string, o?: { gesture?: object }) => {
          changes.push([p, v]);
          history.apply(element, p, v, o?.gesture);
          declared[p] = v;
          mount();
        },
      }),
      container,
    );
  });

beforeEach(() => {
  history = new EditHistory();
  declared = {};
  changes = [];
  element = document.createElement("div");
  container = document.createElement("div");
  document.body.append(element, container);
});
afterEach(() => {
  render(null, container);
  container.remove();
  element.remove();
});

const add = () => act(() => (container.querySelector(".layer-add") as HTMLButtonElement).click());
const chips = () => [...container.querySelectorAll(".layer-chip-name")].map((e) => e.textContent);
const panel = () => container.querySelector(".property-panel");

const pickType = (name: string) => {
  act(() => (container.querySelector('[role="combobox"][aria-label="mask type"]') as HTMLButtonElement).click());
  const option = [...container.querySelectorAll('[role="option"]')].find((o) => o.querySelector(".label")?.firstChild?.textContent === name);
  act(() => (option as HTMLElement).click());
};

describe("mask-image", () => {
  it("+ adds a fade to the bottom, from and to empty (0% and 100%), with mask-composite: intersect, as one undo step, and opens its panel", () => {
    mount();
    expect(chips()).toEqual([]);
    add();
    expect(changes).toEqual([
      ["mask-image", "linear-gradient(to bottom, black, transparent)"],
      ["mask-composite", "intersect"],
    ]);
    expect(chips()).toEqual(["linear"]);
    expect(panel()?.getAttribute("aria-label")).toBe("Mask");
    act(() => {
      history.undo();
    });
    expect(history.changes()).toEqual([]);
  });

  it("+ again stacks another mask; × takes one off, and the last one clears it all (the element declares none)", () => {
    declared["mask-image"] = "linear-gradient(to bottom, black 50%, transparent)";
    declared["mask-composite"] = "intersect";
    mount();
    add();
    expect(changes.at(-1)?.[1]).toBe("linear-gradient(to bottom, black 50%, transparent), linear-gradient(to bottom, black, transparent)");
    expect(chips()).toEqual(["linear", "linear"]);
    const remove = () => act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    remove();
    remove();
    expect(changes.slice(-2)).toEqual([
      ["mask-image", ""],
      ["mask-composite", ""],
    ]);
    expect(chips()).toEqual([]);
  });

  it("a mask the page sets some other way is a custom chip; none is its own", () => {
    declared["mask-image"] = "conic-gradient(black, transparent)";
    mount();
    expect(chips()).toEqual(["custom"]);
    declared["mask-image"] = "none";
    mount();
    expect(chips()).toEqual(["none"]);
  });

  it("custom can be picked from linear: it stays custom (its CSS would read back as linear), with that CSS as text", () => {
    mount();
    add();
    pickType("custom");
    expect(chips()).toEqual(["custom"]);
    const text = panel()?.querySelector('input[aria-label="custom mask"], input') as HTMLInputElement;
    expect(text.value).toBe("linear-gradient(to bottom, black, transparent)");
    pickType("radial");
    expect(chips()).toEqual(["radial"]);
  });

  it("none has no +: it's the whole value, nothing can join it", () => {
    declared["mask-image"] = "none";
    mount();
    expect(container.querySelector(".layer-add")).toBeNull();
    declared["mask-image"] = "linear-gradient(to bottom, black 50%, transparent)";
    mount();
    expect(container.querySelector(".layer-add")).not.toBeNull();
  });

  it("is found by mask-image, mask and Tailwind's mask classes", () => {
    for (const q of ["mask-image", "mask", "mask-linear", "mask-b"]) {
      expect(matchEditors(q).map((e) => e.id), q).toContain("mask-image");
    }
  });
});

describe("mask: padding-only", () => {
  it("picked, it writes the owner's utility as longhands, one step: two solid masks, the first clipped to the content box, excluded", () => {
    mount();
    add();
    changes = [];
    pickType("padding-only");
    expect(changes).toEqual([
      ["mask-image", "linear-gradient(black, black), linear-gradient(black, black)"],
      ["mask-clip", "content-box, border-box"],
      ["mask-composite", "exclude"],
    ]);
    expect(chips()).toEqual(["padding-only"]);
    // The whole mask, as none: nothing to add to it.
    expect(container.querySelector(".layer-add")).toBeNull();
    act(() => void history.undo());
    expect(history.changes().map((c) => c.property)).toEqual(["mask-image", "mask-composite"]);
  });

  it("the page's own (the `mask` shorthand as the browser expands it) reads as padding-only; back to a fade, its clip and exclude go", () => {
    declared = { "mask-image": "linear-gradient(#000 0 0), linear-gradient(#000 0 0)", "mask-clip": "content-box, border-box", "mask-composite": "exclude" };
    mount();
    expect(chips()).toEqual(["padding-only"]);
    act(() => (container.querySelector(".layer-chip-name") as HTMLElement).click());
    changes = [];
    pickType("linear");
    expect(changes).toEqual([
      ["mask-image", "linear-gradient(to bottom, black, transparent)"],
      ["mask-clip", ""],
      ["mask-composite", "intersect"],
    ]);
  });

  it("found as `mask`, its label", () => {
    expect(matchEditors("mask").map((e) => e.id)).toContain("mask-image");
  });
});

describe("mask: the panel's footer", () => {
  it("says what the mask's type does, and follows the type", () => {
    mount();
    add();
    const footer = () => panel()?.querySelector(".panel-footer, footer")?.textContent ?? panel()?.textContent ?? "";
    expect(footer()).toContain("Fades the element out in a direction");
    pickType("padding-only");
    expect(footer()).toContain("Hides the content area");
  });
});

describe("mask: image", () => {
  const typeUrl = (url: string) => {
    const input = container.querySelector('input[aria-label="mask image url"]') as HTMLInputElement;
    // Separate acts, as typing does: focus, the text, then Enter.
    act(() => input.focus());
    act(() => {
      input.value = url;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
  };

  it("picked, nothing is written until it has a url (an empty one hides the element); then the url, as an image chip", () => {
    mount();
    add();
    pickType("image");
    // The + wrote a fade; picking image took it off again, and wrote no url("").
    expect(declared["mask-image"]).toBe("");
    expect(chips()).toEqual(["image"]);
    expect(panel()).not.toBeNull();
    typeUrl("/icons/star.svg");
    expect(declared["mask-image"]).toBe('url("/icons/star.svg")');
    expect(chips()).toEqual(["image"]);
  });

  it("with no url yet, it stays when its panel closes (its chip clicked again), until × takes it off", () => {
    mount();
    add();
    pickType("image");
    const chip = () => container.querySelector(".layer-chip-name") as HTMLElement;
    act(() => chip().click());
    expect(panel()).toBeNull();
    expect(chips()).toEqual(["image"]);
    act(() => chip().click());
    expect(panel()).not.toBeNull();
    typeUrl("/i.svg");
    expect(declared["mask-image"]).toBe('url("/i.svg")');
  });

  it("its size, position and repeat rows write mask-size, mask-position and mask-repeat", () => {
    declared = { "mask-image": 'url("/i.svg")' };
    mount();
    act(() => (container.querySelector(".layer-chip-name") as HTMLElement).click());
    expect(panel()?.textContent).toContain("size");
    expect(panel()?.textContent).toContain("position");
    expect(panel()?.textContent).toContain("repeat");
    act(() => (container.querySelector('[role="combobox"][aria-label="Mask repeat"], [role="combobox"][aria-label*="repeat"]') as HTMLButtonElement).click());
    const option = [...container.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes("no-repeat"));
    act(() => (option as HTMLElement).click());
    expect(declared["mask-repeat"]).toBe("no-repeat");
  });
});

describe("mask: border-only", () => {
  it("picked, its clip is the padding box: only the border shows", () => {
    mount();
    add();
    changes = [];
    pickType("border-only");
    expect(changes).toEqual([
      ["mask-image", "linear-gradient(black, black), linear-gradient(black, black)"],
      ["mask-clip", "padding-box, border-box"],
      ["mask-composite", "exclude"],
    ]);
    expect(chips()).toEqual(["border-only"]);
    expect(container.querySelector(".layer-add")).toBeNull();
  });
});

describe("mask: the type select's icons", () => {
  it("each type shows the icon its chip has: image's and the box masks' own", () => {
    mount();
    add();
    act(() => (container.querySelector('[role="combobox"][aria-label="mask type"]') as HTMLButtonElement).click());
    const iconOf = (name: string) =>
      [...container.querySelectorAll('[role="option"]')].find((o) => o.querySelector(".label")?.firstChild?.textContent === name)?.innerHTML ?? "";
    expect(iconOf("image")).toContain("M8.14645 3.85355");
    expect(iconOf("image")).not.toBe(iconOf("none"));
    expect(iconOf("padding-only")).toBe(iconOf("border-only").replace("border-only", "padding-only"));
  });
});

describe("mask: from-opacity and to-opacity", () => {
  const typeIn = (label: string, text: string) => {
    const input = container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
    act(() => input.focus());
    act(() => {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
  };

  it("rows of their own under from and to, empty at the usual ends; typed, the stop's color carries it; typed back, it's black to transparent", () => {
    mount();
    add();
    expect(panel()?.textContent).toContain("from-opacity");
    expect(panel()?.textContent).toContain("to-opacity");
    expect((container.querySelector('input[aria-label="mask to opacity"]') as HTMLInputElement).placeholder).toBe("0%");
    expect((container.querySelector('input[aria-label="mask from opacity"]') as HTMLInputElement).placeholder).toBe("100%");
    typeIn("mask to opacity", "30");
    expect(declared["mask-image"]).toBe("linear-gradient(to bottom, black, rgb(0 0 0 / 30%))");
    typeIn("mask to opacity", "0");
    expect(declared["mask-image"]).toBe("linear-gradient(to bottom, black, transparent)");
    typeIn("mask from opacity", "80%");
    expect(declared["mask-image"]).toBe("linear-gradient(to bottom, rgb(0 0 0 / 80%), transparent)");
  });

  it("to-opacity at 100%, as opaque as from (a drag to its limit): still the linear fade, its rows kept", () => {
    mount();
    add();
    typeIn("mask to opacity", "100");
    expect(declared["mask-image"]).toBe("linear-gradient(to bottom, black, black)");
    expect(container.querySelector('input[aria-label="mask to opacity"]')).not.toBeNull();
    expect((container.querySelector('input[aria-label="mask to opacity"]') as HTMLInputElement).value).toBe("100%");
  });
});

describe("mask: easing", () => {
  const pick = (label: string, name: string) => {
    act(() => (container.querySelector(`[role="combobox"][aria-label="${label}"]`) as HTMLButtonElement).click());
    const option = [...container.querySelectorAll('[role="option"]')].find((o) => o.querySelector(".label")?.firstChild?.textContent === name);
    act(() => (option as HTMLElement).click());
  };

  it("linear with none set: the two stops, no graph; eased, the stops in between are written on sine in-out and only the easing shows", () => {
    mount();
    add();
    const select = () => container.querySelector('[role="combobox"][aria-label="mask easing"]');
    expect(select()?.textContent).toContain("linear");
    expect(container.querySelector('[aria-label="mask easing curve"]')).toBeNull();
    pick("mask easing", "eased");
    expect(declared["mask-image"]?.startsWith("linear-gradient(to bottom, black, rgb(0 0 0 / 0.98) 9.03%, ")).toBe(true);
    expect(declared["mask-image"]?.endsWith(", transparent)")).toBe(true);
    expect(select()?.textContent).toContain("eased");
    expect(container.querySelector('[aria-label="mask easing curve"]')).not.toBeNull();
    // From and to still show what the designer set: empty, at their defaults.
    expect((container.querySelector('input[aria-label="mask from"]') as HTMLInputElement).value).toBe("");
    expect((container.querySelector('input[aria-label="mask to"]') as HTMLInputElement).value).toBe("");
    expect(chips()).toEqual(["linear"]);
    pick("mask easing", "linear");
    expect(declared["mask-image"]).toBe("linear-gradient(to bottom, black, transparent)");
    expect(container.querySelector('[aria-label="mask easing curve"]')).toBeNull();
  });

  it("the curve's numbers typed shape it, still eased, its y held to 0–1", () => {
    mount();
    add();
    pick("mask easing", "eased");
    const input = container.querySelector('input[aria-label="mask easing curve numbers"]') as HTMLInputElement;
    act(() => input.focus());
    act(() => {
      input.value = "0.65, -0.5, 0.35, 1.4";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[role="combobox"][aria-label="mask easing"]')?.textContent).toContain("eased");
    expect((container.querySelector('input[aria-label="mask easing curve numbers"]') as HTMLInputElement).value).toBe("0.65, 0, 0.35, 1");
  });
});
