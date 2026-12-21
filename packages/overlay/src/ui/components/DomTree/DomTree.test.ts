// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DomTree, panelPosition, typesText } from "./DomTree.tsx";

let container: HTMLElement;
let page: HTMLElement;
let selected: Element | null;
let hovered: Element | null;
let closed: number;
let typed: number;
let editListener: (() => void) | null;

const mount = () =>
  act(() => {
    render(
      h(DomTree, {
        selected,
        onHover: (el: Element | null) => (hovered = el),
        onSelect: (el: Element) => {
          selected = el;
          mount();
        },
        onClose: () => closed++,
        onType: () => typed++,
        watchEdits: (listener: () => void) => {
          editListener = listener;
          // Only this one's: an earlier tree's cleanup can come after a later one registered.
          return () => {
            if (editListener === listener) editListener = null;
          };
        },
      }),
      container,
    );
  });

beforeEach(() => {
  document.body.innerHTML = "";
  page = document.createElement("main");
  page.innerHTML = `<section id="hero"><h1>Title</h1><div class="actions"><a>One</a><a>Two</a></div></section><footer id="foot"></footer>`;
  container = document.createElement("pilot-root");
  document.body.append(page, container);
  selected = null;
  hovered = null;
  closed = 0;
  typed = 0;
  editListener = null;
});
afterEach(() => {
  render(null, container);
});

const rows = () => [...container.querySelectorAll(".row")].map((r) => `${r.getAttribute("aria-level")}:${r.querySelector(".tag")?.textContent}${r.querySelector(".identifiers")?.textContent ?? ""}${r.getAttribute("aria-selected") === "true" ? "*" : ""}`);
const tree = () => container.querySelector('[role="tree"]') as HTMLElement;
const key = (k: string) =>
  act(() => {
    tree().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });

describe("DomTree", () => {
  it("<html> first, then <body>, open; then down to the selection, one level into it", () => {
    selected = page.querySelector(".actions");
    mount();
    expect(rows()).toEqual(["1:html", "2:body", "3:main", "4:section#hero", "5:h1", "5:div*", "6:a", "6:a", "4:footer#foot"]);
  });

  it("hovering a row highlights its element; clicking selects it", () => {
    selected = page.querySelector("#hero");
    mount();
    const h1 = [...container.querySelectorAll(".row")].find((r) => r.querySelector(".tag")?.textContent === "h1") as HTMLElement;
    act(() => {
      h1.dispatchEvent(new PointerEvent("pointerenter"));
    });
    expect(hovered).toBe(page.querySelector("h1"));
    act(() => h1.click());
    expect(selected).toBe(page.querySelector("h1"));
  });

  it("↓/↑ select the next/previous row without opening it; → opens it, ← closes it", () => {
    selected = page.querySelector("h1");
    mount();
    key("ArrowDown");
    expect(selected).toBe(page.querySelector(".actions"));
    expect(rows()).toEqual(["1:html", "2:body", "3:main", "4:section#hero", "5:h1", "5:div*", "4:footer#foot"]);
    key("ArrowDown");
    expect(selected).toBe(page.querySelector("#foot"));
    key("ArrowUp");
    key("ArrowRight");
    expect(rows()).toEqual(["1:html", "2:body", "3:main", "4:section#hero", "5:h1", "5:div*", "6:a", "6:a", "4:footer#foot"]);
    key("ArrowRight");
    expect(selected).toBe(page.querySelector(".actions a"));
    key("ArrowLeft");
    expect(selected).toBe(page.querySelector(".actions"));
    key("ArrowLeft");
    expect(rows()).toEqual(["1:html", "2:body", "3:main", "4:section#hero", "5:h1", "5:div*", "4:footer#foot"]);
    key("ArrowUp");
    expect(selected).toBe(page.querySelector("h1"));
  });

  it("clicking a row doesn't open it; selecting on the page opens the tree down to it", () => {
    selected = page.querySelector("#hero");
    mount();
    const div = [...container.querySelectorAll(".row")].find((r) => r.querySelector(".tag")?.textContent === "div") as HTMLElement;
    act(() => div.click());
    expect(rows()).toEqual(["1:html", "2:body", "3:main", "4:section#hero", "5:h1", "5:div*", "4:footer#foot"]);
    selected = page.querySelector("#hero");
    mount();
    selected = page.querySelector(".actions");
    mount();
    expect(rows()).toEqual(["1:html", "2:body", "3:main", "4:section#hero", "5:h1", "5:div*", "6:a", "6:a", "4:footer#foot"]);
  });

  it("→ and ← never scroll the list sideways", () => {
    selected = page.querySelector("h1");
    mount();
    for (const k of ["ArrowRight", "ArrowLeft"]) {
      const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
      act(() => {
        tree().dispatchEvent(e);
      });
      expect(e.defaultPrevented).toBe(true);
    }
  });

  it("each row has a swatch before the tag, filled with the element's own background; it follows an edit", async () => {
    const foot = page.querySelector("#foot") as HTMLElement;
    foot.style.backgroundColor = "rgb(28, 246, 158)";
    selected = foot;
    mount();
    const footRow = () => [...container.querySelectorAll(".row")].find((r) => r.querySelector(".identifiers")?.textContent === "#foot") as HTMLElement;
    expect(container.querySelectorAll(".row .swatch").length).toBe(container.querySelectorAll(".row").length);
    expect((footRow().querySelector(".swatch .fill") as HTMLElement).style.getPropertyValue("--_color")).toBe("rgb(28, 246, 158)");
    expect(container.querySelectorAll(".row .fill").length).toBe(1);
    // The others, painting nothing of their own: the empty circle, crossed out.
    expect(container.querySelectorAll(".row .swatch svg").length).toBe(container.querySelectorAll(".row").length - 1);
    // An edit (here, the page's own style changed with it): the row reads it again, a frame later.
    expect(editListener).not.toBeNull();
    foot.style.backgroundColor = "rgb(255, 70, 80)";
    await act(async () => {
      editListener?.();
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect((footRow().querySelector(".swatch .fill") as HTMLElement).style.getPropertyValue("--_color")).toBe("rgb(255, 70, 80)");
  });

  it("Esc closes it", () => {
    mount();
    key("Escape");
    expect(closed).toBe(1);
  });
});

describe("panelPosition", () => {
  const viewport = { width: 1000, height: 800 };
  it("opens 8px from the left edge, centered top to bottom with nothing selected", () => {
    expect(panelPosition(null, 300, viewport)).toEqual({ left: 8, top: 250 });
  });
  it("opens level with the selected element's top, kept on screen", () => {
    expect(panelPosition(null, 300, viewport, 340.4)).toEqual({ left: 8, top: 340 });
    expect(panelPosition(null, 300, viewport, 700)).toEqual({ left: 8, top: 800 - 300 - 8 });
    expect(panelPosition(null, 300, viewport, -120)).toEqual({ left: 8, top: 8 });
  });
  it("keeps a spot as it is while it fits", () => {
    expect(panelPosition({ left: 200, top: 100 }, 300, viewport)).toEqual({ left: 200, top: 100 });
  });
  it("moves up, and in from the edges, to stay on screen", () => {
    expect(panelPosition({ left: 900, top: 600 }, 300, viewport)).toEqual({ left: 1000 - 276 - 8, top: 800 - 300 - 8 });
    expect(panelPosition({ left: -50, top: -20 }, 300, viewport)).toEqual({ left: 8, top: 8 });
  });
});

describe("<html> and <body>, the top rows", () => {
  it("selectable, and ← from their children goes up to them", () => {
    selected = page;
    mount();
    key("ArrowLeft");
    key("ArrowLeft");
    expect(selected).toBe(document.body);
    const body = [...container.querySelectorAll(".row")].find((r) => r.querySelector(".tag")?.textContent === "body") as HTMLElement;
    act(() => body.click());
    expect(selected).toBe(document.body);
    key("ArrowLeft");
    key("ArrowLeft");
    expect(selected).toBe(document.documentElement);
  });
});

describe("DomTree: typing goes to the selection's panel", () => {
  it("a character typed in the tree is handed over; its own keys, a space and shortcuts aren't", () => {
    selected = page.querySelector("h1");
    mount();
    for (const k of ["p", "P", "4", "/", "-"]) key(k);
    expect(typed).toBe(5);
    for (const k of ["ArrowDown", "ArrowLeft", " ", "Enter", "Tab", "Backspace"]) key(k);
    expect(typed).toBe(5);
    const base = { key: "d", metaKey: false, ctrlKey: false, altKey: false, isComposing: false };
    expect(typesText(base)).toBe(true);
    expect(typesText({ ...base, metaKey: true })).toBe(false);
    expect(typesText({ ...base, ctrlKey: true })).toBe(false);
    expect(typesText({ ...base, altKey: true })).toBe(false);
    expect(typesText({ ...base, isComposing: true })).toBe(false);
  });
});
