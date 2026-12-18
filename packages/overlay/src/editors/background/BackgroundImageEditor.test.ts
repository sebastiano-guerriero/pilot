// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setProjectImages } from "../../dom/images.ts";
import { EditHistory } from "../../edits/history.ts";
import { matchEditors, searchEditors } from "../registry.ts";
import { backgroundImageEditor } from "./BackgroundImageEditor.tsx";

let element: HTMLElement;
let container: HTMLElement;
let history: EditHistory;
let declared: Record<string, string>;
let changes: Array<[string, string]>;
// The page's own CSS (what `declared` was at the first mount) and what Pilot set itself, as the dialog passes them.
let page: Record<string, string> | null;
let own: Set<string>;
// Several selected: the properties whose values differ across them (the dialog's `mixed`); a write evens one out.
let mixed: Set<string>;

// The editor reads what the element declares from `declared` (the dialog's job), so this stands in for it.
const mount = () =>
  act(() => {
    page ??= { ...declared };
    render(
      h(backgroundImageEditor.component, {
        element,
        values: {},
        declared: { ...declared },
        page,
        own,
        mixed,
        onChange: (p: string, v: string, o?: { gesture?: object }) => {
          changes.push([p, v]);
          mixed.delete(p);
          if (v) own.add(p);
          else own.delete(p);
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
  page = null;
  own = new Set();
  mixed = new Set();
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
const chips = () => [...container.querySelectorAll(".layer-chip-label")].map((e) => e.textContent);
const panel = () => container.querySelector(".property-panel");
const last = () => changes.at(-1)?.[1];
const button = (label: string) => panel()?.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
const input = (label: string) => panel()?.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
// Separate acts, as typing does: the field takes the focus, then the text, then Enter.
const commit = (field: HTMLInputElement, text: string) => {
  act(() => field.focus());
  act(() => {
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
};

const pick = (within: Element | null | undefined, label: string, name: string) => {
  act(() => (within?.querySelector(`[role="combobox"][aria-label="${label}"]`) as HTMLButtonElement).click());
  const option = [...container.querySelectorAll('[role="option"]')].find((o) => o.querySelector(".label")?.firstChild?.textContent === name);
  act(() => (option as HTMLElement).click());
};
const pickType = (name: string) => pick(panel(), "background image type", name);
const openChip = () => act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());

describe("background-image", () => {
  it("+ adds an image and opens its panel, for its url", () => {
    mount();
    expect(chips()).toEqual([]);
    add();
    expect(changes).toEqual([["background-image", 'url("")']]);
    expect(chips()).toEqual(["image"]);
    expect(panel()?.getAttribute("aria-label")).toBe("Background Image");
    expect(input("background image url")).toBeTruthy();
  });

  it("a gradient starts black to white, top to bottom, with a row per stop", () => {
    mount();
    add();
    pickType("linear-gradient");
    expect(last()).toBe("linear-gradient(to bottom, #000000, #ffffff)");
    expect(chips()).toEqual(["linear-gradient"]);
    expect(input("stop 1 position")).toBeTruthy();
    expect(input("stop 2 position")).toBeTruthy();
    // Two stops: neither can go.
    expect(button("Remove color stop 1")).toBeNull();
  });

  it("easing: linear with none set; picked, the stops in between are written, and only the designer's two show", () => {
    mount();
    add();
    pickType("linear-gradient");
    expect(panel()?.querySelector('[role="combobox"][aria-label="gradient easing"]')?.textContent).toContain("linear");
    pick(panel(), "gradient easing", "eased");
    expect(last()?.startsWith("linear-gradient(to bottom, #000000, color-mix(in srgb, #ffffff 1.97%, #000000) 9.03%, ")).toBe(true);
    expect(input("stop 1 position")).toBeTruthy();
    expect(input("stop 2 position")).toBeTruthy();
    expect(input("stop 3 position")).toBeFalsy();
    expect(panel()?.querySelector('[aria-label="gradient easing curve"]')).not.toBeNull();
    pick(panel(), "gradient easing", "linear");
    expect(last()).toBe("linear-gradient(to bottom, #000000, #ffffff)");
  });

  it("interpolation: a space picked is written after the line; a polar one shows the hue; cleared, none", () => {
    declared["background-image"] = "linear-gradient(to right, red, blue)";
    mount();
    openChip();
    const combo = (label: string) => panel()?.querySelector(`[role="combobox"][aria-label="${label}"]`);
    expect(combo("gradient hue interpolation")).toBeNull();
    pick(panel(), "gradient interpolation", "oklab");
    expect(last()).toBe("linear-gradient(to right in oklab, red, blue)");
    expect(combo("gradient hue interpolation")).toBeNull();
    pick(panel(), "gradient interpolation", "oklch");
    pick(panel(), "gradient hue interpolation", "longer");
    expect(last()).toBe("linear-gradient(to right in oklch longer hue, red, blue)");
    // Back to a space without a hue: the hue goes with it.
    pick(panel(), "gradient interpolation", "srgb");
    expect(last()).toBe("linear-gradient(to right in srgb, red, blue)");
    expect(combo("gradient hue interpolation")).toBeNull();
    // Cleared (Backspace on the select): none written, the browser's.
    act(() => {
      (combo("gradient interpolation") as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
    });
    expect(last()).toBe("linear-gradient(to right, red, blue)");
  });

  it("the stops' + adds a copy of the last; × takes one off; a position goes after its color", () => {
    declared["background-image"] = "linear-gradient(to right, red, blue)";
    mount();
    act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());
    act(() => button("Add a color stop").click());
    expect(last()).toBe("linear-gradient(to right, red, blue, blue)");
    commit(input("stop 3 position"), "90");
    expect(last()).toBe("linear-gradient(to right, red, blue, blue 90%)");
    act(() => button("Remove color stop 2").click());
    expect(last()).toBe("linear-gradient(to right, red, blue 90%)");
  });

  it("a position typed out of order moves its stop to where it falls", () => {
    declared["background-image"] = "linear-gradient(to right, red, green 50%, blue, white)";
    mount();
    act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());
    commit(input("stop 3 position"), "20");
    expect(last()).toBe("linear-gradient(to right, red, blue 20%, green 50%, white)");
    expect(input("stop 2 position").value).toBe("20%");
  });

  it("a position stepped out of order moves its stop when the field is left, not while it steps", () => {
    declared["background-image"] = "linear-gradient(to right, red, green 50%, blue 52%, white)";
    mount();
    act(() => (container.querySelector(".layer-chip-open") as HTMLButtonElement).click());
    const field = input("stop 3 position");
    act(() => field.focus());
    for (let i = 0; i < 3; i++) act(() => {
        field.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
      });
    expect(last()).toBe("linear-gradient(to right, red, green 50%, blue 49%, white)");
    act(() => field.blur());
    expect(last()).toBe("linear-gradient(to right, red, blue 49%, green 50%, white)");
    expect(input("stop 2 position").value).toBe("49%");
  });

  it("a stop's color is a chip: its value without the #, and clicking it opens the color picker", () => {
    mount();
    add();
    pickType("linear-gradient");
    const chip = panel()?.querySelector('button[aria-label="stop 1 color"]') as HTMLButtonElement;
    expect(chip.textContent).toBe("000000");
    expect(panel()?.querySelector("input[aria-label='stop 1 color']")).toBeNull();
    act(() => chip.click());
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    // The positions' placeholders say where the browser puts them.
    expect(input("stop 1 position").placeholder).toBe("0%");
    expect(input("stop 2 position").placeholder).toBe("100%");
  });

  it("a stop's color takes the page's variables from its chip; its position doesn't offer them", () => {
    const style = document.createElement("style");
    style.textContent = ":root { --space-4: 16px; --color-accent: #1cf69e; }";
    document.head.append(style);
    try {
      mount();
      add();
      pickType("linear-gradient");
      expect(input("stop 1 position").closest(".input-wrap")?.querySelector(".token-button") ?? null).toBeNull();
      act(() => button("Variables for stop 1 color").click());
      const names = [...container.querySelectorAll(".token-option .token-name")].map((e) => e.textContent);
      expect(names).toEqual(["--color-accent"]);
      act(() => (container.querySelector(".token-option") as HTMLElement).click());
      expect(last()).toBe("linear-gradient(to bottom, var(--color-accent), #ffffff)");
      expect(container.querySelector(".token-menu")).toBeNull();
      expect(button("stop 1 color").textContent).toBe("--color-accent");
    } finally {
      style.remove();
    }
  });

  it("an image is its url, typed bare or as url(…)", () => {
    mount();
    add();
    expect(last()).toBe('url("")');
    expect(chips()).toEqual(["image"]);
    commit(input("background image url"), "url('/images/hero.jpg')");
    expect(last()).toBe('url("/images/hero.jpg")');
    expect(container.querySelector(".layer-chip-hint")?.textContent).toBe("hero.jpg");
  });

  it("the url's images button: the page's images and the project's, narrowed by what's typed; a pick is the url", () => {
    const img = document.createElement("img");
    img.src = "/images/hero.jpg";
    document.body.append(img);
    setProjectImages([{ url: "/logo.svg", file: "public/logo.svg" }]);
    try {
      mount();
      add();
      const rows = () => [...container.querySelectorAll('[aria-label="Images"] [role="option"]')].map((o) => o.textContent);
      act(() => button("Images for background image url").click());
      expect(rows()).toEqual(["/images/hero.jpg", "/logo.svg"]);
      const field = input("background image url");
      act(() => {
        field.value = "logo";
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(rows()).toEqual(["/logo.svg"]);
      act(() => (container.querySelector('[aria-label="Images"] [role="option"]') as HTMLElement).click());
      expect(last()).toBe('url("/logo.svg")');
      expect(container.querySelector('[aria-label="Images"]')).toBeNull();
    } finally {
      img.remove();
      setProjectImages([]);
    }
  });

  it("the images button shows the first 20 and says how many more; typing shows every match", () => {
    setProjectImages(Array.from({ length: 25 }, (_, i) => ({ url: `/img/photo-${i + 1}.jpg`, file: `public/img/photo-${i + 1}.jpg` })));
    try {
      mount();
      add();
      const rows = () => container.querySelectorAll('[aria-label="Images"] [role="option"]').length;
      const note = () => container.querySelector('[aria-label="Images"] .token-none')?.textContent;
      act(() => button("Images for background image url").click());
      expect(rows()).toBe(20);
      expect(note()).toBe("5 more: type to search");
      const field = input("background image url");
      act(() => {
        field.value = "photo";
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(rows()).toBe(25);
      expect(note()).toBeUndefined();
    } finally {
      setProjectImages([]);
    }
  });

  it("a gradient picked as custom stays custom, its CSS in the field, though nothing new is written", () => {
    declared["background-image"] = "linear-gradient(to bottom, #000000, #ffffff)";
    mount();
    openChip();
    pickType("custom");
    expect(changes).toEqual([]);
    expect(chips()).toEqual(["custom"]);
    expect(input("background image value")?.value).toBe("linear-gradient(to bottom, #000000, #ffffff)");
  });

  it("an image with no url yet picked as custom: an empty field with its placeholder, not url(\"\")", () => {
    declared["background-image"] = 'url("")';
    mount();
    openChip();
    pickType("custom");
    expect(changes).toEqual([]);
    expect(input("background image value")?.value).toBe("");
    expect(input("background image value")?.placeholder).toBe("url(…)");
  });

  it("what the page sets some other way is a custom chip; none is its own, with no +; × on the last clears it", () => {
    declared["background-image"] = "linear-gradient(var(--tw-gradient-stops))";
    mount();
    expect(chips()).toEqual(["custom"]);
    declared["background-image"] = "none";
    mount();
    expect(chips()).toEqual(["none"]);
    expect(container.querySelector(".layer-add")).toBeNull();
    act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    expect(last()).toBe("");
  });

  it("a layer's size is background-size: one value while every layer has the same; bg-color is left as it is", () => {
    declared = { "background-image": 'url("a.jpg")', "background-color": "#0f172a" };
    mount();
    openChip();
    pick(panel(), "size", "cover");
    expect(changes).toEqual([["background-size", "cover"]]);
  });

  it("CSS's own value picked shows as picked: auto, repeat", () => {
    declared = { "background-image": 'url("a.jpg")' };
    mount();
    openChip();
    pick(panel(), "size", "auto");
    pick(panel(), "repeat", "repeat");
    expect(changes).toEqual([
      ["background-size", "auto"],
      ["background-repeat", "repeat"],
    ]);
    expect(panel()?.querySelector('[role="combobox"][aria-label="size"]')?.textContent).toContain("auto");
    expect(panel()?.querySelector('[role="combobox"][aria-label="repeat"]')?.textContent).toContain("repeat");
  });

  it("layers that differ write a list, an entry per layer, CSS's own value where one sets none", () => {
    declared = { "background-image": 'url("a.jpg"), url("b.jpg")', "background-size": "cover" };
    mount();
    openChip();
    pick(panel(), "repeat", "no-repeat");
    // The size the page gives both stays as it is.
    expect(changes).toEqual([["background-repeat", "no-repeat, repeat"]]);
  });

  it("an image alone stays background-image", () => {
    declared = { "background-color": "#0f172a" };
    mount();
    add();
    commit(input("background image url"), "/hero.jpg");
    expect(changes).toEqual([
      ["background-image", 'url("")'],
      ["background-image", 'url("/hero.jpg")'],
    ]);
  });

  it("× on the last layer clears its longhands: nothing set, never none", () => {
    declared = { "background-image": 'url("a.jpg")', "background-size": "cover" };
    mount();
    expect(container.querySelector('[aria-label="bg-size"]')).toBeNull();
    act(() => (container.querySelector(".layer-chip-remove") as HTMLButtonElement).click());
    expect(changes).toEqual([
      ["background-image", ""],
      ["background-size", ""],
    ]);
  });

  it("several selected: differing images are Mixed, + gives them all a layer; a differing size is said in its field", () => {
    declared = { "background-image": "" };
    mixed.add("background-image");
    mount();
    expect(container.querySelector(".layer-mixed")).not.toBeNull();
    add();
    expect(changes).toEqual([["background-image", 'url("")']]);
    expect(chips()).toEqual(["image"]);
    expect(panel()).not.toBeNull();
  });

  it("several selected with the same image, their sizes differing: the layer's editable, its size says Mixed", () => {
    declared = { "background-image": 'url("a.jpg")', "background-size": "" };
    mixed.add("background-size");
    mount();
    expect(chips()).toEqual(["image"]);
    openChip();
    expect(panel()?.querySelector('[role="combobox"][aria-label="size"]')?.textContent).toContain("Mixed");
  });

  it("is found by background-image, bg-image, its layers' longhands and Tailwind's classes for them", () => {
    for (const q of ["background-image", "bg-image", "bg-linear", "bg-radial", "bg-gradient", "bg-none", "background-size", "bg-cover", "bg-center", "bg-no-repeat"]) {
      expect(matchEditors(q).map((e) => e.id), q).toContain("background-image");
    }
  });
});

describe("background-image: noise", () => {
  // Separate acts, as typing does: the field takes the focus, then the text, then Enter.
  const type = (label: string, text: string) => {
    const field = input(label);
    act(() => field.focus());
    act(() => {
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
  };

  it("picked, it writes the owner's look; its grain, opacity and saturation go into its SVG, not the element's opacity or filter", () => {
    mount();
    add();
    expect(panel()?.textContent).toContain("repeat");
    pickType("noise");
    expect(chips()).toEqual(["noise"]);
    expect(input("noise grain").value).toBe("0.8");
    expect(input("noise opacity").value).toBe("20%");
    // Each field has its drag handle.
    for (const label of ["noise grain", "noise opacity", "noise saturation"]) expect(input(label).closest("[data-scrub]")).not.toBeNull();
    expect(input("noise saturation").value).toBe("0%");
    // No size, position or repeat: noise fills the element.
    expect(panel()?.textContent).not.toContain("repeat");
    expect(panel()?.textContent).not.toContain("position");
    type("noise opacity", "25");
    expect(last()).toContain("opacity='0.25'");
    type("noise saturation", "50%");
    expect(last()).toContain("values='0.5'");
    type("noise grain", "0.5");
    expect(last()).toContain("baseFrequency='0.5'");
    expect(changes.every(([p]) => p === "background-image")).toBe(true);
    expect(input("noise opacity").value).toBe("25%");
  });
});

describe("background-image: found by noise", () => {
  it("searching noise (or its start) shows bg-image first", () => {
    for (const q of ["noise", "nois"]) {
      expect(searchEditors(q)[0]?.id, q).toBe("background-image");
      expect(matchEditors(q).map((e) => e.id), q).toContain("background-image");
    }
  });
});
