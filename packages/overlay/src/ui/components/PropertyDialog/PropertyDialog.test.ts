// @vitest-environment happy-dom
import type { ElementState, WidthRange } from "@pilot/protocol";
import type { WidthChip } from "../../../edits/widths.ts";
import { h, render } from "preact";
import { useContext, useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDIT_ATTRIBUTE, PREVIEW_ATTRIBUTE } from "../../../dom/preview.ts";
import { EditHistory } from "../../../edits/history.ts";
import type { PropertyEditor, PropertyEditorProps } from "../../../editors/types.ts";
import { PanelExit } from "../PropertyPanel/PropertyPanel.tsx";
import { rememberHeight, resizedHeight } from "../../panelSpot.ts";
import { MIN_HEIGHT, PropertyDialog, type WidthPick, dialogPosition, dialogSpot, movedWhole, panelRoom, raisedSpot, roomBelow, roomHeight } from "./PropertyDialog.tsx";

// Stub editors: render their id and the values they receive, expose onChange,
// record the focus requests they get, and can hand focus back to the search.
let focusRequests: Array<{ query: string; edge?: string } | undefined>;
let focusedEditors: string[];
const stub = (id: string, properties: string[]): PropertyEditor => ({
  id,
  label: id,
  properties,
  component: ({ values, declared, onChange, focusRequest, onReturnToSearch, onTabOut }: PropertyEditorProps) => {
    focusRequests.push(focusRequest);
    if (focusRequest) focusedEditors.push(`${id}${focusRequest.edge ? `@${focusRequest.edge}` : ""}`);
    return h("div", {}, [
      h(
        "button",
        { class: "stub", "data-declared": JSON.stringify(declared), onClick: () => onChange(properties[0] as string, "0.5") },
        `${id}:${JSON.stringify(values)}`,
      ),
      h("button", { class: "back", onClick: () => onReturnToSearch?.() }, "back"),
      h("button", { class: "next", onClick: () => onTabOut?.(1) }, "next"),
      h("button", { class: "prev", onClick: () => onTabOut?.(-1) }, "prev"),
    ]);
  },
});

const editors = [stub("opacity", ["opacity"]), stub("padding", ["padding"]), stub("gap", ["gap"])];

let container: HTMLElement;
let element: HTMLElement;

let closed: number;

beforeEach(() => {
  focusRequests = [];
  focusedEditors = [];
  closed = 0;
  container = document.createElement("div");
  element = document.createElement("div");
  document.body.append(container, element);
});

afterEach(() => {
  render(null, container);
  container.remove();
  element.remove();
});

const mount = () =>
  act(() => {
    render(
      // listAll off: these tests are about what the search shows.
      h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors, listAll: false, onClose: () => closed++ }),
      container,
    );
  });

const search = () => container.querySelector(".property-search .field input") as HTMLInputElement;
const key = (target: Element, key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
const lastFocusRequest = () => focusRequests.at(-1);

const type = (text: string) =>
  act(() => {
    const input = search();
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

const previewText = () => document.querySelector(`style[${PREVIEW_ATTRIBUTE}]`)?.textContent ?? "";
const editorIds = () => [...container.querySelectorAll(".editor")].map((e) => (e as HTMLElement).dataset.editor);

describe("PropertyDialog", () => {
  it("shows only the search field at first", () => {
    mount();
    expect(container.querySelector(".property-search input")).not.toBeNull();
    expect(editorIds()).toEqual([]);
  });

  it("shows just the best-matching editor as you type", () => {
    mount();
    type("opa");
    expect(editorIds()).toEqual(["opacity"]);
    type("pad");
    expect(editorIds()).toEqual(["padding"]);
  });

  it("shows no editor for a blank or unmatched query; unmatched, it says so", () => {
    mount();
    type("   ");
    expect(editorIds()).toEqual([]);
    expect(container.querySelector(".no-match")).toBeNull();
    type("zzz");
    expect(editorIds()).toEqual([]);
    expect(container.querySelector(".no-match")?.textContent).toBe("No property matches “zzz”");
    // The `/` modifiers have their own menu.
    type("/");
    expect(container.querySelector(".no-match")).toBeNull();
    // After `/`, never a property: "as" in "if it has" would find aspect-ratio, "opa" opacity.
    type("/opa");
    expect(editorIds()).toEqual([]);
  });

  it("records changes in the shared history, so they can be undone", () => {
    const history = new EditHistory();
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors, history }), container);
    });
    type("opacity");
    act(() => (container.querySelector(".stub") as HTMLButtonElement).click());
    expect(history.valueOf(element, "opacity")).toBe("0.5");
    expect(history.undo()).toBe(true);
    expect(history.valueOf(element, "opacity")).toBeNull();
  });

  it("several selected: a change goes to all of them as one undo step, and differing values read Mixed", () => {
    const history = new EditHistory();
    const other = document.createElement("div");
    const third = document.createElement("div");
    document.body.append(other, third);
    let seen: { declared?: Record<string, string>; mixed?: ReadonlySet<string> } = {};
    const probe: PropertyEditor = {
      id: "opacity",
      label: "opacity",
      properties: ["opacity"],
      component: ({ declared, mixed, onChange }: PropertyEditorProps) => {
        seen = { declared, mixed };
        return h("button", { class: "stub", onClick: () => onChange("opacity", "0.5") }, "set");
      },
    };
    history.apply(other, "opacity", "0.2");
    act(() => {
      render(h(PropertyDialog, { element, others: [other, third], anchor: element.getBoundingClientRect(), editors: [probe], history }), container);
    });
    type("opacity");
    // The first has none, the second 0.2: Mixed, an empty field.
    expect(seen.mixed?.has("opacity")).toBe(true);
    expect(seen.declared?.opacity).toBe("");
    act(() => (container.querySelector(".stub") as HTMLButtonElement).click());
    for (const el of [element, other, third]) expect(history.valueOf(el, "opacity")).toBe("0.5");
    expect(seen.mixed?.has("opacity")).toBe(false);
    // One undo takes it back on all three.
    expect(history.undo()).toBe(true);
    expect(history.valueOf(element, "opacity")).toBeNull();
    expect(history.valueOf(other, "opacity")).toBe("0.2");
    other.remove();
    third.remove();
  });

  it("shows editor changes on the page through Pilot's stylesheet, never the element's style", () => {
    mount();
    type("opacity");
    act(() => (container.querySelector(".stub") as HTMLButtonElement).click());
    expect(previewText()).toContain("opacity: 0.5");
    expect(element.hasAttribute(EDIT_ATTRIBUTE)).toBe(true);
    expect(element.style.cssText).toBe("");
  });

  describe("keyboard", () => {
    it("Tab or Enter moves into the matched editor, telling it what was typed", () => {
      mount();
      type(" Pad ");
      key(search(), "Tab");
      expect(lastFocusRequest()).toEqual({ query: "pad" });
      const first = lastFocusRequest();
      key(search(), "Enter");
      expect(lastFocusRequest()).toEqual({ query: "pad" });
      expect(lastFocusRequest()).not.toBe(first); // a new request each time
    });

    it("does nothing on Tab/Enter without a match, and keeps focus in the search", () => {
      mount();
      type("zzz");
      key(search(), "Tab");
      expect(editorIds()).toEqual([]);
    });

    it("drops the focus request as soon as the query changes", () => {
      mount();
      type("opacity");
      key(search(), "Enter");
      type("gap");
      expect(lastFocusRequest()).toBeUndefined();
    });

    it("returns to the search, text selected, when the editor asks", () => {
      mount();
      type("opacity");
      act(() => (container.querySelector(".back") as HTMLButtonElement).click());
      expect(document.activeElement).toBe(search());
      expect([search().selectionStart, search().selectionEnd]).toEqual([0, "opacity".length]);
    });

    it("an editor that takes no focus when asked: its first control has it (its last, Shift+Tabbed into)", async () => {
      mount();
      type("padding");
      key(search(), "Tab");
      await act(() => new Promise((r) => requestAnimationFrame(() => r(undefined))));
      expect(document.activeElement).toBe(container.querySelector('.editor[data-editor="padding"] .stub'));
    });

    it("Tab no editor handled goes through the editor's controls, then on to the next editor; never out to the page", () => {
      mount();
      type("p");
      const ids = editorIds();
      const first = container.querySelector(`.editor[data-editor="${ids[0]}"]`) as HTMLElement;
      const controls = [...first.querySelectorAll("button")];
      act(() => controls[0]!.focus());
      key(controls[0]!, "Tab");
      expect(document.activeElement).toBe(controls[1]);
      key(controls[1]!, "Tab", { shiftKey: true });
      expect(document.activeElement).toBe(controls[0]);
      act(() => controls.at(-1)!.focus());
      key(controls.at(-1)!, "Tab");
      // Past its last: on to the next editor (or the search, with none after it).
      expect(ids.length > 1 ? focusedEditors.at(-1) : document.activeElement).toBe(ids.length > 1 ? `${ids[1]}@first` : search());
    });

    it("a panel closed with Esc (PanelExit): on to the search, its text kept and selected", () => {
      const opener: PropertyEditor = {
        id: "shadow",
        label: "box-shadow",
        properties: ["box-shadow"],
        // What a panel does when Esc closes it: the dialog's exit.
        component: () => {
          const exit = useContext(PanelExit);
          return h("button", { class: "stub", onClick: () => exit?.() }, "close");
        },
      };
      act(() => render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: [opener], listAll: false, onClose: () => closed++ }), container));
      type("sha");
      act(() => (container.querySelector(".stub") as HTMLButtonElement).click());
      expect(document.activeElement).toBe(search());
      expect(search().value).toBe("sha");
      expect([search().selectionStart, search().selectionEnd]).toEqual([0, 3]);
      // Then as from the search: Esc empties it, the next closes the dialog.
      key(search(), "Escape");
      expect(search().value).toBe("");
      key(search(), "Escape");
      expect(closed).toBe(1);
    });

    it("Esc steps back: editor → search → clear search → close", () => {
      mount();
      type("opacity");
      key(container.querySelector(".stub") as Element, "Escape");
      expect(document.activeElement).toBe(search());
      expect(closed).toBe(0);
      key(search(), "Escape");
      expect(search().value).toBe("");
      expect(closed).toBe(0);
      key(search(), "Escape");
      expect(closed).toBe(1);
    });
  });

  describe("footer", () => {
    const footer = () => container.querySelector(".footer")?.textContent?.replace(/\s+/g, " ").trim() ?? null;

    it("only appears with a matched property", () => {
      mount();
      expect(footer()).toBeNull();
      type("zzz");
      expect(footer()).toBeNull();
      type("opa");
      expect(footer()).toBe("Tab or Enter to edit");
    });

    it("switches to the editor's keys while a property is being edited, and back", () => {
      mount();
      type("opacity");
      act(() => (container.querySelector(".stub") as HTMLButtonElement).focus());
      expect(footer()).toBe("Enter to apply, Esc to go back");
      key(container.querySelector(".stub") as Element, "Escape");
      expect(footer()).toBe("Tab or Enter to edit");
    });

    it("marks the keys up as <kbd>", () => {
      mount();
      type("opa");
      expect([...container.querySelectorAll(".footer kbd")].map((k) => k.textContent)).toEqual(["Tab", "Enter"]);
    });
  });

  describe("several editors", () => {
    const family = [
      stub("width", ["width"]),
      { ...stub("min-width", ["min-width"]), family: "width" },
      { ...stub("max-width", ["max-width"]), family: "width" },
    ];
    const mountFamily = () =>
      act(() => {
        render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: family }), container);
      });
    const click = (id: string, cls: string) =>
      act(() => (container.querySelector(`.editor[data-editor="${id}"] .${cls}`) as HTMLButtonElement).click());

    it("shows the whole family for its main property, in order", () => {
      mountFamily();
      type("width");
      expect(editorIds()).toEqual(["width", "min-width", "max-width"]);
      type("min-width");
      expect(editorIds()).toEqual(["min-width"]);
    });

    it("Tab from the search focuses the first; Tab out of each moves to the next, then back to the search", () => {
      mountFamily();
      type("width");
      key(search(), "Tab");
      click("width", "next");
      click("min-width", "next");
      expect(focusedEditors).toEqual(["width", "min-width@first", "max-width@first"]);
      click("max-width", "next");
      expect(document.activeElement).toBe(search());
    });

    it("Shift+Tab out goes to the previous editor's last field, and from the first back to the search", () => {
      mountFamily();
      type("width");
      key(search(), "Tab");
      click("width", "next");
      click("min-width", "prev");
      expect(focusedEditors.at(-1)).toBe("width@last");
      click("width", "prev");
      expect(document.activeElement).toBe(search());
    });
  });

  describe("page areas from several editors", () => {
    it("combines them, so one editor clearing doesn't wipe another's", () => {
      const shown: Array<string[] | null> = [];
      const reporter = (id: string, side: "top" | "right"): PropertyEditor => ({
        ...stub(id, [id]),
        aliases: ["both"],
        component: ({ onInspect }: PropertyEditorProps) =>
          h("div", {}, [
            h("button", { class: `${id}-on`, onClick: () => onInspect?.([{ box: "padding", side }]) }, "on"),
            h("button", { class: `${id}-off`, onClick: () => onInspect?.(null) }, "off"),
          ]),
      });
      act(() => {
        render(
          h(PropertyDialog, {
            element,
            anchor: element.getBoundingClientRect(),
            editors: [reporter("a", "top"), reporter("b", "right")],
            onInspect: (areas) => shown.push(areas ? areas.map((x) => ("side" in x ? x.side : x.box)) : null),
          }),
          container,
        );
      });
      type("both");
      const click = (cls: string) => act(() => (container.querySelector(`.${cls}`) as HTMLButtonElement).click());
      click("b-on");
      click("a-on");
      click("b-off"); // b reports "nothing" after a reported its area
      expect(shown.at(-1)).toEqual(["top"]);
      click("a-off");
      expect(shown.at(-1)).toBeNull();
    });
  });
});

describe("declared values", () => {
  it("editors get the CSS that applies to the element, from stylesheets and inline styles", () => {
    const style = document.createElement("style");
    style.textContent = ".box { max-width: 50%; padding: 10px 18px; }";
    document.head.append(style);
    element.className = "box";
    element.style.paddingTop = "4px";
    let received: Record<string, string> | undefined;
    const probe: PropertyEditor = {
      id: "probe",
      label: "probe",
      properties: ["max-width", "padding-top", "padding-right", "width"],
      component: ({ declared }: PropertyEditorProps) => {
        received = declared;
        return null;
      },
    };
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: [probe] }), container);
    });
    type("probe");
    expect(received).toEqual({ "max-width": "50%", "padding-top": "4px", "padding-right": "18px", width: "" });
    style.remove();
  });

  it("an editor also gets the values of the editors it embeds", () => {
    element.style.justifyContent = "center";
    let received: Record<string, string> | undefined;
    const embedded: PropertyEditor = { ...stub("justify-content", ["justify-content"]) };
    const host: PropertyEditor = {
      id: "host",
      label: "host",
      properties: ["display"],
      embeds: [embedded],
      component: ({ declared }: PropertyEditorProps) => {
        received = declared;
        return null;
      },
    };
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: [host] }), container);
    });
    type("host");
    expect(received).toEqual({ display: "", "justify-content": "center" });
  });

  it("clearing a value the page's CSS sets removes it: the editor gets nothing, the page shows the fallback", () => {
    const style = document.createElement("style");
    style.textContent = ".box { gap: 16px; }";
    document.head.append(style);
    element.className = "box";
    let received: Record<string, string> | undefined;
    let change: PropertyEditorProps["onChange"] | undefined;
    const probe: PropertyEditor = {
      id: "probe",
      label: "probe",
      properties: ["gap"],
      component: ({ declared, onChange }: PropertyEditorProps) => {
        received = declared;
        change = onChange;
        return null;
      },
    };
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: [probe] }), container);
    });
    type("probe");
    expect(received).toEqual({ gap: "16px" });
    act(() => change?.("gap", ""));
    expect(received).toEqual({ gap: "" });
    // A removal: the page's rule skips the element (dom/excluded.ts). This test DOM can't change a rule's
    // selector, so it falls back to Pilot's layer, the next value or revert (the browser test is the demo page's).
    expect(previewText()).toContain("gap: revert !important");
    style.remove();
  });

  it("with nothing typed, shows the editors for the properties the element has a value for", () => {
    const style = document.createElement("style");
    style.textContent = ".box { gap: 16px; }";
    document.head.append(style);
    element.className = "box";
    element.style.opacity = "0.5";
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors, listAll: false }), container);
    });
    // gap (stylesheet) and opacity (inline), in LIST_ORDER (layout before
    // appearance); padding has no value.
    expect(editorIds()).toEqual(["gap", "opacity"]);
    type("pad");
    expect(editorIds()).toEqual(["padding"]);
    type("");
    expect(editorIds()).toEqual(["gap", "opacity"]);
    style.remove();
  });

  it("leaves an embedded editor to the one that shows it as a row", () => {
    element.style.display = "grid";
    element.style.gap = "8px";
    const gap = stub("gap", ["gap"]);
    const display: PropertyEditor = { ...stub("display", ["display"]), embeds: [gap] };
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: [display, gap], listAll: false }), container);
    });
    expect(editorIds()).toEqual(["display"]);
  });

  it("listing every editor: a revealed one is left out only while it's shown (gap without display: on its own)", () => {
    const gap = stub("gap", ["gap"]);
    const display: PropertyEditor = { ...stub("display", ["display"]), embeds: [gap] };
    const open = () =>
      act(() => {
        render(null, container);
        render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: [display, gap], listAll: true }), container);
      });
    open();
    expect(editorIds()).toEqual(["display", "gap"]);
    element.style.display = "grid";
    open();
    expect(editorIds()).toEqual(["display"]); // display's row: not twice
  });
});

describe("width chip", () => {
  // The dialog with the chip's state kept outside, as App does.
  let pick: (p: WidthPick) => void;
  const mountWithWidths = (history: EditHistory, viewportWidth = 1440, initial: WidthRange | null = null) => {
    function Host() {
      const [widths, setWidths] = useState<WidthChip | null>(initial);
      const [states, setStateList] = useState<ElementState[]>([]);
      const [defaultState, setDefaultState] = useState(false);
      // As App: changing the states switches back to their pill.
      const setStates = (next: ElementState[]) => {
        setStateList(next);
        setDefaultState(false);
      };
      const [widthPick, setWidthPick] = useState<WidthPick | undefined>();
      pick = setWidthPick;
      return h(PropertyDialog, {
        widthPick,
        element,
        anchor: element.getBoundingClientRect(),
        editors,
        history,
        widths,
        onWidthsChange: setWidths,
        states,
        onStatesChange: setStates,
        defaultState,
        onDefaultStateChange: setDefaultState,
        viewportWidth,
        listAll: false,
      });
    }
    act(() => {
      render(h(Host, {}), container);
    });
  };
  // The modifiers are one pill (`from-768:hover:active`): its width part is the chip, the rest the states.
  const modifiers = () => container.querySelector('.pill[data-pill="modifiers"]');
  const label = () => modifiers()?.querySelector(".pill-label")?.textContent ?? "";
  const isWidth = (t: string) => /^(from|to)-\d|^base$|^all-widths$/.test(t);
  const chip = () => (label().split(":").some(isWidth) ? modifiers() : null);
  const statePills = () => {
    const states = label()
      .split(":")
      .filter((t) => t && !isWidth(t));
    return states.length ? [states.join(":")] : [];
  };

  it("`hover:` at the start becomes a state pill; states combine, with widths too, in any order", () => {
    mountWithWidths(new EditHistory());
    type("hover");
    expect(statePills()).toEqual([]);
    type("active:hover:from-768 opa");
    // The states together are one pill.
    expect(statePills()).toEqual(["hover:active"]);
    expect(chip()?.textContent).toContain("from-768:hover:active");
    expect(search().value).toBe("opa");
  });

  it("the / menu sets a state right away; Backspace at the start removes the last pill, states first", () => {
    mountWithWidths(new EditHistory(), 1440, { min: 768 });
    type("/foc");
    key(search(), "ArrowDown");
    key(search(), "Enter");
    expect(statePills()).toEqual(["focus-visible"]);
    expect(search().value).toBe("");
    key(search(), "Backspace");
    expect(statePills()).toEqual([]);
    expect(chip()).not.toBeNull();
    key(search(), "Backspace");
    expect(chip()).toBeNull();
  });

  it("with a state pill, the list shows what's set for that state, not the element's own (its fields would be empty)", () => {
    const history = new EditHistory();
    history.apply(element, "padding", "8px");
    history.apply(element, "opacity", "0.5", undefined, { states: ["hover"] });
    mountWithWidths(history);
    expect(editorIds()).toEqual(["padding"]);
    type("hover:");
    expect(statePills()).toEqual(["hover"]);
    expect(editorIds()).toEqual(["opacity"]);
    history.clear();
  });

  it("default and the states' pill switch what the fields show and where changes go, the states kept", () => {
    const history = new EditHistory();
    history.apply(element, "opacity", "0.8");
    history.apply(element, "opacity", "0.3", undefined, { states: ["hover"] });
    mountWithWidths(history);
    const defaultPill = () => container.querySelector('.pill[data-pill="default"]') as HTMLButtonElement | null;
    expect(defaultPill()).toBeNull();
    type("hover:opacity");
    expect(defaultPill()?.getAttribute("aria-pressed")).toBe("false");
    const field = () => (container.querySelector('[data-editor="opacity"] .stub') as HTMLElement).dataset.declared;
    expect(field()).toContain("0.3");
    act(() => defaultPill()?.click());
    expect(defaultPill()?.getAttribute("aria-pressed")).toBe("true");
    expect(statePills()).toEqual(["hover"]);
    expect(field()).toContain("0.8");
    // A change now is the element's own.
    act(() => (container.querySelector('[data-editor="opacity"] .stub') as HTMLButtonElement).click());
    expect(history.valueOf(element, "opacity", "base")).toBe("0.5");
    expect(history.valueOf(element, "opacity", "base", ["hover"])).toBe("0.3");
    // The states' pill switches back.
    act(() => (container.querySelector('.pill[data-pill="modifiers"] .pill-label') as HTMLButtonElement).click());
    expect(defaultPill()?.getAttribute("aria-pressed")).toBe("false");
    expect(field()).toContain("0.3");
    history.clear();
  });

  it("default drops a width modifier too: the element with none, where the rule applies at the window's width", () => {
    const history = new EditHistory();
    mountWithWidths(history);
    type("from-1200 hover:opacity");
    expect(label()).toBe("from-1200:hover");
    act(() => (container.querySelector('.pill[data-pill="default"]') as HTMLButtonElement).click());
    act(() => (container.querySelector('[data-editor="opacity"] .stub') as HTMLButtonElement).click());
    expect(history.changes().map((c) => [c.property, c.value, c.widths ?? null, c.states ?? null])).toEqual([["opacity", "0.5", null, null]]);
    // The modifiers are kept, to switch back.
    expect(label()).toBe("from-1200:hover");
    history.clear();
  });

  it("before/after alone: no default (nothing to drop); with other modifiers, default keeps the pseudo-element", () => {
    const history = new EditHistory();
    mountWithWidths(history);
    const defaultPill = () => container.querySelector('.pill[data-pill="default"]') as HTMLButtonElement | null;
    type("after:opacity");
    expect(label()).toBe("after");
    expect(defaultPill()).toBeNull();
    // With dark too: default is the ::after without dark.
    act(() => (container.querySelector('.pill[data-pill="modifiers"] .pill-remove') as HTMLButtonElement).click());
    type("dark:after:opacity");
    expect(label()).toBe("dark:after");
    act(() => defaultPill()?.click());
    act(() => (container.querySelector('[data-editor="opacity"] .stub') as HTMLButtonElement).click());
    // For the ::after, not the element (with the `content` that makes it show, as any edit of it), and not for dark.
    expect(history.changes().map((c) => [c.property, c.value, c.states ?? null])).toEqual([
      ["content", '""', ["after"]],
      ["opacity", "0.5", ["after"]],
    ]);
    expect(label()).toBe("dark:after");
    history.clear();
  });

  it("a change made with state pills is for those states", () => {
    const history = new EditHistory();
    mountWithWidths(history);
    type("hover:active:opacity");
    act(() => (container.querySelector('[data-editor="opacity"] .stub') as HTMLButtonElement).click());
    expect(history.changes().map((c) => [c.property, c.value, c.states])).toEqual([["opacity", "0.5", ["hover", "active"]]]);
    // Its rule is for those states, and only them: the element isn't shown in them while the pills are set.
    const sheet = document.querySelector(`style[${PREVIEW_ATTRIBUTE}]`)?.textContent ?? "";
    expect(sheet).toContain(":hover:active { opacity: 0.5; }");
    expect(sheet).not.toMatch(/\[data-pilot-edit="\d+"\] \{ opacity: 0\.5; \}/);
    history.clear();
  });

  it("`from-1200 ` at the start becomes the chip; the rest is the search", () => {
    const history = new EditHistory();
    mountWithWidths(history);
    type("from-1200");
    expect(chip()).toBeNull();
    type("from-1200 opa");
    expect(chip()?.textContent).toContain("from-1200");
    expect(search().value).toBe("opa");
    expect(editorIds()).toEqual(["opacity"]);
  });

  it("changes made with the chip are recorded for its widths", () => {
    const history = new EditHistory();
    mountWithWidths(history, 1440, { min: 768, max: 1199 });
    type("opacity");
    act(() => (container.querySelector(".stub") as HTMLButtonElement).click());
    expect(history.changes()[0]?.widths).toEqual({ min: 768, max: 1199 });
  });

  it("Backspace at the start of the field removes the chip", () => {
    mountWithWidths(new EditHistory(), 1440, { min: 1200 });
    search().setSelectionRange(0, 0);
    key(search(), "Backspace");
    expect(chip()).toBeNull();
  });

  it("marks the chip when the window is outside its range", () => {
    mountWithWidths(new EditHistory(), 900, { min: 1200 });
    expect(chip()?.hasAttribute("data-outside")).toBe(true);
  });

  it("/ opens the modifiers menu; typing filters it", () => {
    mountWithWidths(new EditHistory(), 1108);
    const rows = () => [...container.querySelectorAll(".modifier .modifier-name")].map((n) => n.textContent);
    type("/");
    expect(rows()).toEqual([
      "From width",
      "To width",
      "No breakpoint",
      "All widths",
      "Dark",
      "Light",
      "Hover",
      "Focus",
      "Focus visible",
      "Active",
      "Before",
      "After",
      "Placeholder",
    ]);
    expect(search().getAttribute("aria-expanded")).toBe("true");
    type("/to");
    expect(rows()).toEqual(["To width"]);
    type("/xyz");
    expect(container.querySelector(".modifier-none")).not.toBeNull();
    type("pt");
    expect(container.querySelector(".modifiers")).toBeNull();
  });

  it("↓ and Enter pick a modifier: its syntax goes in the search, then Tab takes the suggested width", () => {
    mountWithWidths(new EditHistory(), 1108);
    type("/");
    key(search(), "ArrowDown");
    expect(container.querySelector(".modifier[data-active] .modifier-name")?.textContent).toBe("To width");
    key(search(), "Enter");
    expect(search().value).toBe("to-");
    // The widths to finish it with: the window's first, the one Tab takes (and suggested after the text).
    expect(container.querySelector(".modifier[data-active] .modifier-name")?.textContent).toBe("Window width");
    expect(container.querySelector(".suggestion")?.textContent).toBe("to-1108");
    key(search(), "Tab");
    expect(chip()?.textContent).toContain("to-1108");
  });

  it("Esc in the widths picked from the / menu goes back to the menu, as it was", () => {
    mountWithWidths(new EditHistory(), 1108);
    type("/fro");
    key(search(), "Enter");
    expect(search().value).toBe("from-");
    key(search(), "Escape");
    expect(search().value).toBe("/fro");
    expect(container.querySelector(".modifier .modifier-name")?.textContent).toBe("From width");
    // Typed straight, Esc clears it.
    type("from-");
    key(search(), "Escape");
    expect(search().value).toBe("");
  });

  it("`from-` lists the window's width, then the page's breakpoints, filtered by the digits typed", () => {
    const style = document.createElement("style");
    style.textContent = "@media (min-width: 768px) { .nothing { color: red; } } @media (min-width: 1200px) { .nothing { color: blue; } }";
    document.head.append(style);
    try {
      mountWithWidths(new EditHistory(), 1108);
      const rows = () => [...container.querySelectorAll(".modifier .modifier-syntax")].map((n) => n.textContent);
      type("from-");
      // No breakpoint is from 0px: first.
      expect(rows()).toEqual(["from-1108", "base", "from-768", "from-1200"]);
      expect(container.querySelectorAll(".modifier .modifier-name")[1]?.textContent).toBe("0px");
      type("from-7");
      expect(rows()).toEqual(["from-768"]);
      type("to-");
      // No breakpoint is up to ∞: last.
      expect(rows()).toEqual(["to-1108", "to-767", "to-1199", "base"]);
      // ↓ to a breakpoint: the suggestion after the text is its width now, and Enter takes it.
      key(search(), "ArrowDown");
      expect(container.querySelector(".suggestion")?.textContent).toBe("to-767");
      key(search(), "Enter");
      expect(chip()?.textContent).toContain("to-767");
      expect(search().value).toBe("");
    } finally {
      style.remove();
    }
  });

  it("Esc closes the menu and clears the / text; the dialog stays", () => {
    let closed = 0;
    function Host() {
      const [widths, setWidths] = useState<WidthChip | null>(null);
      return h(PropertyDialog, {
        element,
        anchor: element.getBoundingClientRect(),
        editors,
        widths,
        onWidthsChange: setWidths,
        viewportWidth: 1108,
        onClose: () => closed++,
      });
    }
    act(() => {
      render(h(Host, {}), container);
    });
    type("/fr");
    key(search(), "Escape");
    expect(container.querySelector(".modifiers")).toBeNull();
    expect(search().value).toBe("");
    expect(closed).toBe(0);
  });

  it("`from-` suggests the window's width, dimmed; Tab takes it", () => {
    mountWithWidths(new EditHistory(), 1108);
    type("from");
    expect(container.querySelector(".suggestion")).toBeNull();
    type("from-1");
    expect(container.querySelector(".suggestion")?.textContent).toBe("from-1108");
    key(search(), "Tab");
    expect(chip()?.textContent).toContain("from-1108");
    expect(search().value).toBe("");
    type("to-9");
    expect(container.querySelector(".suggestion")).toBeNull();
  });

  it("clicking the width with `from`/`to` typed: that word decides, and it goes", () => {
    mountWithWidths(new EditHistory(), 1108, { min: 768 });
    type("to");
    act(() => pick({ width: 1108, shift: false }));
    expect(chip()?.textContent).toContain("from-768:to-1108");
  });

  it("the same width at both ends reads `1108px only`", () => {
    mountWithWidths(new EditHistory(), 1108, { min: 1108 });
    type("to");
    act(() => pick({ width: 1108, shift: false }));
    expect(chip()?.textContent).toContain("from-1108:to-1108");
    expect(search().value).toBe("");
  });

  it("clicking the width with a search typed: the chip as usual, the search stays", () => {
    mountWithWidths(new EditHistory(), 1108);
    type("pad");
    act(() => pick({ width: 1108, shift: true }));
    expect(chip()?.textContent).toContain("to-1108");
    expect(search().value).toBe("pad");
  });
});

describe("placement", () => {
  const viewport = { width: 1000, height: 800 };
  const noScroll = { x: 0, y: 0 };

  it("picks a spot beside the element: right, else left, else overlapping its right edge", () => {
    expect(dialogSpot({ left: 100, right: 200, top: 50 }, 260, 1000, noScroll)).toEqual({ left: 208, top: 50 });
    expect(dialogSpot({ left: 700, right: 900, top: 50 }, 260, 1000, noScroll)).toEqual({ left: 432, top: 50 });
    expect(dialogSpot({ left: 100, right: 950, top: 50 }, 260, 1000, noScroll)).toEqual({ left: 732, top: 50 });
    // Too wide, at the window's top (the page itself): below the selection's actions, inside its corner then.
    expect(dialogSpot({ left: 0, right: 1000, top: 0 }, 260, 1000, noScroll)).toEqual({ left: 732, top: 32 });
  });


  it("the spot is in page coordinates: scrolling moves the dialog with the page", () => {
    const spot = dialogSpot({ left: 100, right: 200, top: 300 }, 260, 1000, { x: 0, y: 100 });
    expect(spot).toEqual({ left: 208, top: 400 });
    expect(dialogPosition(spot, { width: 260, height: 200 }, viewport, { x: 0, y: 150 })).toEqual({ left: 208, top: 250 });
  });

  it("stays on screen, 8px from the edges: scrolled past the top; grown past the bottom, it stays, its rows scrolling", () => {
    const spot = { left: 208, top: 400 };
    expect(dialogPosition(spot, { width: 260, height: 200 }, viewport, { x: 0, y: 600 }).top).toBe(8);
    // 500px tall at 400: it doesn't move (the owner's call, 2026-12-14), drawn down to 8px from the bottom.
    expect(dialogPosition(spot, { width: 260, height: 500 }, viewport, noScroll).top).toBe(400);
    expect(roomBelow(400, { top: 0, bottom: 800 })).toBe(392);
  });

  it("a panel whose rows can't scroll (the comment box but its thread) moves up for all of its least height", () => {
    const spot = { left: 208, top: 700 };
    // 380px it needs, its thread none: all of it shows, not just MIN_HEIGHT.
    expect(dialogPosition(spot, { width: 280, height: 380, least: 380 }, viewport, noScroll).top).toBe(800 - 8 - 380);
    expect(raisedSpot(spot, { width: 280, height: 380, least: 380 }, viewport, noScroll)).toEqual({ left: 208, top: 800 - 8 - 380 });
    // Taller than the window: from its top, the rest below (its inner panel scrolls nothing then; the window is the limit).
    expect(dialogPosition(spot, { width: 280, height: 900, least: 900 }, viewport, noScroll).top).toBe(8);
  });

  it("with less than MIN_HEIGHT below, however short it is, it moves up for that much, and the spot with it: shrinking keeps the top", () => {
    const spot = { left: 208, top: 700 };
    // 500px tall at 700: 92px below, so up to 800 - 8 - MIN_HEIGHT; the spot moves there.
    const raised = raisedSpot(spot, { width: 260, height: 500 }, viewport, noScroll);
    expect(raised).toEqual({ left: 208, top: 800 - 8 - MIN_HEIGHT });
    expect(dialogPosition(spot, { width: 260, height: 500 }, viewport, noScroll).top).toBe(800 - 8 - MIN_HEIGHT);
    // Shorter than MIN_HEIGHT (the search alone): as far up all the same, the panel's least on both tabs, so switching
    // to Chat (which needs that room) doesn't move it.
    expect(dialogPosition(spot, { width: 260, height: 50 }, viewport, noScroll).top).toBe(800 - 8 - MIN_HEIGHT);
    // Shrunk to 100px (the / menu): drawn at the raised spot.
    expect(dialogPosition(raised, { width: 260, height: 100 }, viewport, noScroll).top).toBe(800 - 8 - MIN_HEIGHT);
    // Room enough below, however tall: the spot stays.
    expect(raisedSpot({ left: 208, top: 400 }, { width: 260, height: 900 }, viewport, noScroll)).toEqual({ left: 208, top: 400 });
    // In page coordinates.
    expect(raisedSpot({ left: 208, top: 700 }, { width: 260, height: 900 }, viewport, { x: 0, y: 100 })).toEqual({
      left: 208,
      top: 800 - 8 - MIN_HEIGHT + 100,
    });
  });

  it("stays clear of the toolbar: above it when in line with it, shorter when it doesn't fit; beside it, the whole window", () => {
    // Where it starts: centered 24px above the bottom edge.
    const toolbar = { left: 350, top: 728, right: 650, bottom: 776 };
    // In line with it (across): its room ends 8px above the toolbar.
    expect(panelRoom(400, 280, viewport, toolbar)).toEqual({ top: 0, bottom: 728 });
    expect(roomHeight(panelRoom(400, 280, viewport, toolbar))).toBe(712);
    // 300px tall at 600: 120px above the toolbar, less than MIN_HEIGHT: moved up for that much.
    expect(dialogPosition({ left: 400, top: 600 }, { width: 280, height: 300 }, viewport, noScroll, toolbar)).toEqual({
      left: 400,
      top: 728 - 8 - MIN_HEIGHT,
    });
    // Beside it: the whole window, as before.
    expect(panelRoom(660, 280, viewport, toolbar)).toEqual({ top: 0, bottom: 800 });
    expect(dialogPosition({ left: 660, top: 600 }, { width: 280, height: 300 }, viewport, noScroll, toolbar).top).toBe(800 - 8 - MIN_HEIGHT);
    // Taller than its room: it stays, drawn down to 8px above the toolbar (its max-height).
    const tall = dialogPosition({ left: 400, top: 300 }, { width: 280, height: 712 }, viewport, noScroll, toolbar);
    expect(tall.top).toBe(300);
    expect(tall.top + roomBelow(tall.top, panelRoom(400, 280, viewport, toolbar))).toBe(toolbar.top - 8);
    // Pushed up by the toolbar, the spot moves up with it (shrinking keeps its top).
    expect(raisedSpot({ left: 400, top: 600 }, { width: 280, height: 300 }, viewport, noScroll, toolbar)).toEqual({
      left: 400,
      top: 728 - 8 - MIN_HEIGHT,
    });
    // The toolbar dragged to the top: below it.
    const high = { left: 350, top: 8, right: 650, bottom: 56 };
    expect(panelRoom(400, 280, viewport, high)).toEqual({ top: 56, bottom: 800 });
    expect(dialogPosition({ left: 400, top: 20 }, { width: 280, height: 300 }, viewport, noScroll, high).top).toBe(64);
  });

  it("editing the element doesn't move the dialog: its box changing later is ignored", () => {
    const at = (rect: Partial<DOMRect>) => ({ left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30, ...rect }) as DOMRect;
    const draw = (anchor: DOMRect) =>
      act(() => {
        render(h(PropertyDialog, { element, anchor, editors }), container);
      });
    const dialog = () => container.querySelector(".property-dialog") as HTMLElement;
    draw(at({}));
    const before = [dialog().style.left, dialog().style.top];
    draw(at({ right: 400, top: 120, width: 300 })); // the element grew and moved
    expect([dialog().style.left, dialog().style.top]).toEqual(before);
  });

  it("dragging the top strip moves the dialog, kept on screen", () => {
    // happy-dom's page is 0px wide: give it a real width for the horizontal moves.
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1024, configurable: true });
    const anchor = { left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30 } as DOMRect;
    act(() => {
      render(h(PropertyDialog, { element, anchor, editors }), container);
    });
    const dialog = () => container.querySelector(".property-dialog") as HTMLElement;
    const handle = container.querySelector(".drag-handle") as HTMLElement;
    const start = [Number.parseFloat(dialog().style.left), Number.parseFloat(dialog().style.top)] as [number, number];
    const pointer = (type: string, x: number, y: number) =>
      act(() => {
        handle.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
      });
    pointer("pointerdown", 10, 4);
    expect(dialog().hasAttribute("data-dragging")).toBe(true);
    pointer("pointermove", 60, 34);
    expect([Number.parseFloat(dialog().style.left), Number.parseFloat(dialog().style.top)]).toEqual([start[0] + 50, start[1] + 30]);
    pointer("pointermove", -5000, -5000); // way off screen: held 8px inside
    expect([dialog().style.left, dialog().style.top]).toEqual(["8px", "8px"]);
    pointer("pointerup", -5000, -5000);
    expect(dialog().hasAttribute("data-dragging")).toBe(false);
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
  });

  it("moving it keeps its height: kept whole on screen toward the bottom, no taller away from it", () => {
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1024, configurable: true });
    // happy-dom lays nothing out: the dialog is 300px tall.
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("property-dialog") ? 300 : 0;
    });
    const anchor = { left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30 } as DOMRect;
    act(() => {
      render(h(PropertyDialog, { element, anchor, editors }), container);
    });
    const dialog = () => container.querySelector(".property-dialog") as HTMLElement;
    const handle = container.querySelector(".drag-handle") as HTMLElement;
    const pointer = (type: string, x: number, y: number) =>
      act(() => {
        handle.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
      });
    pointer("pointerdown", 10, 4);
    // Far toward the bottom: stopped with its whole 300px on screen, 8px from the bottom; not shortened.
    pointer("pointermove", 10, 5000);
    expect(dialog().style.top).toBe(`${window.innerHeight - 8 - 300}px`);
    expect(dialog().style.maxHeight).toBe("300px");
    // Back up: no taller than it was, though there's room below now.
    pointer("pointermove", 10, 4);
    expect(dialog().style.maxHeight).toBe("300px");
    pointer("pointerup", 10, 4);
    expect(dialog().style.maxHeight).toBe("300px");
    tall.mockRestore();
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
  });

  it("resizing sets a height only when it makes it shorter than its rows: a drag up that can't shrink it, or a press, sets none", () => {
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1024, configurable: true });
    // happy-dom lays nothing out: the dialog's height and its rows' are given.
    let dialogHeight = 162;
    let rows = { scroll: 0, client: 0 };
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("property-dialog") ? dialogHeight : 0;
    });
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("properties") ? rows.scroll : 0;
    });
    const client = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("properties") ? rows.client : 0;
    });
    const anchor = { left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30 } as DOMRect;
    act(() => render(h(PropertyDialog, { element, anchor, editors }), container));
    type("padding");
    const dialog = () => container.querySelector(".property-dialog") as HTMLElement;
    const edge = () => container.querySelector(".resize-handle") as HTMLElement;
    const pointer = (type: string, y: number) =>
      act(() => {
        edge().dispatchEvent(new PointerEvent(type, { clientX: 10, clientY: y, button: 0, bubbles: true, cancelable: true }));
      });
    const capped = () => parseFloat(dialog().style.maxHeight);
    const before = capped();
    // Short (its rows all shown, under MIN_HEIGHT): dragged up, it can't shrink, and no height is kept.
    pointer("pointerdown", 200);
    pointer("pointermove", 100);
    pointer("pointerup", 100);
    expect(resizedHeight()).toBeNull();
    expect(capped()).toBe(before);
    // Pressed without moving: as it was.
    pointer("pointerdown", 200);
    pointer("pointerup", 200);
    expect(resizedHeight()).toBeNull();
    expect(capped()).toBe(before);
    // Tall, its rows scrolling: dragged up, it's shorter, and that's kept.
    dialogHeight = 600;
    rows = { scroll: 800, client: 400 };
    act(() => render(h(PropertyDialog, { element, anchor, editors }), container));
    pointer("pointerdown", 600);
    pointer("pointermove", 400);
    pointer("pointerup", 400);
    expect(resizedHeight()).toBe(400);
    expect(dialog().style.maxHeight).toBe("400px");
    rememberHeight(null);
    tall.mockRestore();
    scroll.mockRestore();
    client.mockRestore();
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
  });

  it("moved, it still grows for rows an editor reveals (clip-path's polygon)", () => {
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1024, configurable: true });
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("property-dialog") ? 300 : 0;
    });
    // The rows' own height (happy-dom lays nothing out): taller once the editor shows more.
    let rows = 200;
    const content = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("properties") ? rows : 0;
    });
    const anchor = { left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30 } as DOMRect;
    act(() => render(h(PropertyDialog, { element, anchor, editors }), container));
    type("padding");
    const dialog = () => container.querySelector(".property-dialog") as HTMLElement;
    const handle = container.querySelector(".drag-handle") as HTMLElement;
    const pointer = (type: string, x: number, y: number) =>
      act(() => {
        handle.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
      });
    pointer("pointerdown", 10, 4);
    pointer("pointermove", 10, 40);
    pointer("pointerup", 10, 40);
    expect(dialog().style.maxHeight).toBe("300px");
    // The same list, a value picked that reveals rows: held no longer, it grows down to the room below.
    rows = 420;
    act(() => render(h(PropertyDialog, { element, anchor, editors }), container));
    expect(dialog().style.maxHeight).not.toBe("300px");
    tall.mockRestore();
    content.mockRestore();
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
  });

  it("dragged or resized by hand, it goes over the toolbar, within the window", () => {
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1024, configurable: true });
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("property-dialog") ? 300 : 0;
    });
    // The toolbar across the window's bottom.
    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    vi.spyOn(toolbar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, window.innerHeight - 72, 1024, 48));
    container.append(toolbar);
    const anchor = { left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30 } as DOMRect;
    act(() => {
      render(h(PropertyDialog, { element, anchor, editors }), container);
    });
    const dialog = () => container.querySelector(".property-dialog") as HTMLElement;
    const handle = container.querySelector(".drag-handle") as HTMLElement;
    const pointer = (type: string, x: number, y: number) =>
      act(() => {
        handle.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
      });
    pointer("pointerdown", 10, 4);
    pointer("pointermove", 10, 5000);
    pointer("pointerup", 10, 5000);
    // Its bottom 8px from the window's, over the toolbar (whose top is 72px up), and it stays there.
    expect(dialog().style.top).toBe(`${window.innerHeight - 8 - 300}px`);
    act(() => render(h(PropertyDialog, { element, anchor, editors }), container));
    expect(dialog().style.top).toBe(`${window.innerHeight - 8 - 300}px`);
    tall.mockRestore();
    toolbar.remove();
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
  });

  it("movedWhole: its whole height in the room, 8px from the edges", () => {
    const room = { top: 0, bottom: 800 };
    expect(movedWhole({ left: 10, top: 700 }, 300, room)).toEqual({ left: 10, top: 492 });
    expect(movedWhole({ left: 10, top: 100 }, 300, room)).toEqual({ left: 10, top: 100 });
    // Taller than the room: at its top.
    expect(movedWhole({ left: 10, top: 100 }, 900, room)).toEqual({ left: 10, top: 8 });
  });

  it("with nothing typed, the list is grouped: a label per group; searching shows no labels", async () => {
    const { editors: registry } = await import("../../../editors/registry.ts");
    element.style.width = "100px";
    element.style.paddingTop = "4px";
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: registry, listAll: false }), container);
    });
    const labels = () => [...container.querySelectorAll(".group-label")].map((l) => l.textContent);
    expect(labels()).toEqual(["Layout"]);
    expect(container.querySelector(".group-divider")).toBeNull(); // one group: nothing to separate
    type("pad");
    expect(labels()).toEqual([]);
  });

  it("an image has an Image section first, its src and alt, which edit the history, not the element; nothing else has one", async () => {
    const { editors: registry } = await import("../../../editors/registry.ts");
    const img = document.createElement("img");
    img.setAttribute("src", "/images/a.png");
    document.body.append(img);
    const history = new EditHistory();
    act(() => {
      render(h(PropertyDialog, { element: img, anchor: img.getBoundingClientRect(), editors: registry, history, listAll: false }), container);
    });
    const labels = () => [...container.querySelectorAll(".group-label")].map((l) => l.textContent);
    expect(labels()[0]).toBe("Image");
    expect(editorIds().slice(0, 2)).toEqual(["image-src", "image-alt"]);
    const field = (label: string) => container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
    expect(field("image source").value).toBe("/images/a.png");
    // Previewed at the field's left, as background-image's chips.
    expect((container.querySelector(".input-icon .bg-fill") as HTMLElement | null)?.style.backgroundImage).toContain("/images/a.png");
    expect(field("image alt text").value).toBe("");
    act(() => field("image alt text").focus());
    act(() => {
      field("image alt text").value = "A cat";
      field("image alt text").dispatchEvent(new Event("input", { bubbles: true }));
    });
    key(field("image alt text"), "Enter");
    expect(history.changes().map((c) => [c.property, c.value, c.widths, c.states])).toEqual([["attr:alt", "A cat", undefined, undefined]]);
    expect(img.getAttribute("alt")).toBeNull();
    const typeIn = (label: string, text: string) => {
      act(() => field(label).focus());
      act(() => {
        field(label).value = text;
        field(label).dispatchEvent(new Event("input", { bubbles: true }));
      });
      key(field(label), "Enter");
    };
    // Emptied, alt is `alt=""`: decorative, said in the empty field.
    typeIn("image alt text", "");
    expect(history.changes().map((c) => [c.property, c.value])).toEqual([["attr:alt", '""']]);
    expect(field("image alt text").value).toBe("");
    expect(field("image alt text").placeholder).toBe("decorative");
    // Emptied, src isn't a change: the field shows its image again.
    typeIn("image source", "");
    expect(history.changes().map((c) => c.property)).toEqual(["attr:alt"]);
    expect(field("image source").value).toBe("/images/a.png");
    img.remove();
    // A div: no Image section, and the search doesn't find src or alt.
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: registry, listAll: false }), container);
    });
    expect(labels()).not.toContain("Image");
    type("alt");
    expect(editorIds()).not.toContain("image-alt");
  });

  it("with nothing typed, a reset's values (a `*` rule) aren't listed; the element's own rules and Pilot's edits are", async () => {
    const { editors: registry } = await import("../../../editors/registry.ts");
    const style = document.createElement("style");
    style.textContent = "*, ::before, ::after { box-sizing: border-box; margin: 0; } .own { box-sizing: content-box; }";
    document.head.append(style);
    const history = new EditHistory();
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: registry, history, listAll: false }), container);
    });
    expect(editorIds()).not.toContain("box-sizing");
    expect(editorIds()).not.toContain("margin");
    type("box-sizing"); // searching still finds it
    expect(editorIds()).toEqual(["box-sizing"]);
    // The list is taken when the search empties: change things while searching.
    history.apply(element, "margin-top", "0px"); // Pilot's own edit, even to the reset's value
    type("");
    expect(editorIds()).toContain("margin");
    expect(editorIds()).not.toContain("box-sizing");
    type("box");
    element.className = "own"; // its own rule
    type("");
    expect(editorIds()).toContain("box-sizing");
    style.remove();
  });

  it("listAll (off by default): with nothing typed, every editor, with a value or not, in list order", async () => {
    const { editors: registry } = await import("../../../editors/registry.ts");
    act(() => {
      render(h(PropertyDialog, { element, anchor: element.getBoundingClientRect(), editors: registry, listAll: true }), container);
    });
    const ids = editorIds();
    // Content's group first (what draws a ::before or ::after), then Layout's display.
    expect(ids.slice(0, 2)).toEqual(["content", "display"]);
    // No display set: its grid and flex rows aren't shown by it, so they're listed on their own, right after it.
    for (const row of ["grid-columns", "gap", "flex-direction", "justify-content", "align-items"]) {
      expect(ids.indexOf(row)).toBeGreaterThan(0);
      expect(ids.indexOf(row)).toBeLessThan(ids.indexOf("float"));
    }
    expect(ids.slice(ids.indexOf("float"), ids.indexOf("float") + 7)).toEqual(["float", "width", "min-width", "max-width", "height", "min-height", "max-height"]);
    expect(ids).toContain("padding");
    expect(ids).toContain("aspect-ratio");
    expect(ids).not.toContain("inset"); // position shows it always, as its row
    expect(ids).not.toContain("size"); // writes nothing of its own
  });

  it("a row's signature: Pilot's changes on its elements for its properties, their shorthands and longhands (what skipping its render could miss)", async () => {
    const { signatureOf } = await import("./PropertyDialog.tsx");
    const { editors } = await import("../../../editors/registry.ts");
    const padding = editors.find((e) => e.id === "padding") as (typeof editors)[number];
    const el = document.createElement("div");
    const other = document.createElement("div");
    const history = new EditHistory();
    const sig = () => signatureOf({ editor: padding, element: el, changes: history.changes() });
    const empty = sig();
    history.apply(el, "color", "red");
    history.apply(other, "padding-top", "4px");
    expect(sig()).toBe(empty); // another property, another element
    history.apply(el, "padding-top", "4px");
    const longhand = sig();
    expect(longhand).not.toBe(empty);
    history.apply(el, "padding", "8px");
    expect(sig()).not.toBe(longhand); // its shorthand
  });
});

