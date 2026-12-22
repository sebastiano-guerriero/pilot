// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EditHistory } from "../../edits/history.ts";
import { PropertyDialog } from "../../ui/components/PropertyDialog/PropertyDialog.tsx";
import { justifyContentEditor } from "../justify/JustifyContentEditor.tsx";
import { justifyItemsEditor } from "../justify/JustifyItemsEditor.tsx";
import { followedBy, propertiesOf } from "../types.ts";
import { alignContentEditor } from "./AlignContentEditor.tsx";
import { alignItemsEditor } from "./AlignItemsEditor.tsx";
import { ACROSS_COLUMN, ACROSS_ROW, ALONG_ROW, DOWN_COLUMN, flexIcons } from "./flexIcons.ts";
import { alignSelfEditor, justifySelfEditor } from "./SelfEditors.tsx";

const main = flexIcons({ axis: "main", row: ALONG_ROW, column: DOWN_COLUMN });
const items = flexIcons({ axis: "cross", row: ACROSS_ROW, column: ACROSS_COLUMN });
const lines = flexIcons({ axis: "cross", row: DOWN_COLUMN, column: ALONG_ROW });

/** The icons for an element declaring `css`. */
const on = (icons: typeof main, css: Record<string, string>) =>
  icons({ followed: { display: "", "flex-direction": "", "flex-wrap": "", ...css } });

describe("flexIcons", () => {
  it("a flex column turns them, inline-flex too", () => {
    for (const display of ["flex", "inline-flex"]) {
      const css = { display, "flex-direction": "column" };
      expect(on(main, css).end).toBe("align-content-end");
      expect(on(lines, css).end).toBe("justify-end");
      expect(on(items, css).end).toBe("justify-items-end");
      expect(on(items, css).baseline).toBe("align-baseline");
    }
  });

  it("a row, a grid and a block keep the row's, whatever flex-direction says", () => {
    const cases: Record<string, string>[] = [
      { display: "flex" },
      { display: "flex", "flex-direction": "row" },
      { display: "grid", "flex-direction": "column" },
      { display: "block", "flex-direction": "column" },
      { "flex-direction": "column" },
    ];
    for (const css of cases) {
      expect(on(main, css)).toEqual(ALONG_ROW);
      expect(on(items, css)).toEqual(ACROSS_ROW);
      expect(on(lines, css)).toEqual(DOWN_COLUMN);
    }
  });

  it("a reversed direction swaps flex-start and flex-end along it, not start and end, nor the other axis", () => {
    const row = on(main, { display: "flex", "flex-direction": "row-reverse" });
    expect([row["flex-start"], row["flex-end"], row.start]).toEqual(["justify-end", "justify-start", "justify-start"]);
    const column = on(main, { display: "flex", "flex-direction": "column-reverse" });
    expect([column["flex-start"], column["flex-end"], column.start]).toEqual(["align-content-end", "align-content-start", "align-content-start"]);
    expect(on(items, { display: "flex", "flex-direction": "row-reverse" })).toEqual(ACROSS_ROW);
  });

  it("wrap-reverse swaps them across it", () => {
    const css = { display: "flex", "flex-wrap": "wrap-reverse" };
    expect(on(items, css)["flex-end"]).toBe("align-start");
    expect(on(lines, css)["flex-start"]).toBe("align-content-end");
    expect(on(main, css)).toEqual(ALONG_ROW);
  });

  it("what they follow isn't theirs: not read, so not copied or cleared with them; justify-items follows nothing", () => {
    for (const editor of [justifyContentEditor, alignItemsEditor, alignContentEditor]) {
      expect(propertiesOf(editor)).toEqual([editor.id]);
      expect(followedBy(editor)).toEqual(["display", "flex-direction", "flex-wrap"]);
    }
    expect(followedBy(justifyItemsEditor)).toEqual([]);
    // align-self goes by the parent, justify-self (grid only) by nothing
    expect([propertiesOf(alignSelfEditor), followedBy(alignSelfEditor), alignSelfEditor.followsParent]).toEqual([
      ["align-self"],
      [],
      ["display", "flex-direction", "flex-wrap"],
    ]);
    expect(justifySelfEditor.followsParent).toBeUndefined();
  });
});

describe("in the dialog", () => {
  let container: HTMLElement;
  let parent: HTMLElement;
  let child: HTMLElement;
  let history: EditHistory;
  beforeEach(() => {
    container = document.createElement("div");
    parent = document.createElement("div");
    child = document.createElement("div");
    parent.append(child);
    document.body.append(container, parent);
    history = new EditHistory();
  });
  afterEach(() => {
    render(null, container);
    container.remove();
    parent.remove();
  });

  /** The icon `editor`'s select shows for `element` (justify-content's unless said). */
  const icon = (element: HTMLElement, others: HTMLElement[] = [], editor = justifyContentEditor, more: object = {}) => {
    act(() => render(null, container));
    act(() =>
      render(
        h(PropertyDialog, {
          element,
          others,
          history,
          anchor: element.getBoundingClientRect(),
          editors: [editor],
          listAll: false,
          onClose: () => {},
          ...more,
        }),
        container,
      ),
    );
    act(() => {
      const input = container.querySelector(".property-search .field input") as HTMLInputElement;
      input.value = editor.id;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return container.querySelector('[role="combobox"] .option-icon svg')?.outerHTML;
  };
  const style = (el: HTMLElement, direction: string) => {
    el.style.cssText = `display: flex; flex-direction: ${direction}; justify-content: flex-end`;
  };

  it("goes by the element's own direction, never its parent's or its children's", () => {
    style(parent, "row");
    style(child, "row");
    const row = icon(parent);
    expect(row).toBeTruthy();
    style(child, "column");
    expect(icon(parent)).toBe(row);
    const column = icon(child);
    expect(column).not.toBe(row);
    style(parent, "column");
    style(child, "row");
    expect(icon(child)).toBe(row);
    expect(icon(parent)).toBe(column);
  });

  it("follows a direction changed in Pilot, and its undo, writing nothing itself", () => {
    style(parent, "row");
    const row = icon(parent);
    history.apply(parent, "flex-direction", "column");
    const column = icon(parent);
    expect(column).not.toBe(row);
    expect(history.changes().map((c) => c.property)).toEqual(["flex-direction"]);
    history.undo();
    expect(icon(parent)).toBe(row);
  });

  it("several selected with different directions: the row's", () => {
    style(parent, "column");
    style(child, "row");
    const row = icon(child);
    expect(icon(parent, [child])).toBe(row);
  });

  it("a state or a breakpoint that sets no direction keeps the element's", () => {
    // Its justify-content is its own there: hover's end, a column's or a row's.
    const sheet = document.createElement("style");
    sheet.textContent = `
      .col { display: flex; flex-direction: column } .row { display: flex }
      .col:hover, .row:hover { justify-content: end }
      @media (min-width: 100px) { .col, .row { justify-content: end } }`;
    document.head.append(sheet);
    for (const more of [{ states: ["hover"] }, { widths: { min: 100 } }]) {
      parent.className = "col";
      const column = icon(parent, [], justifyContentEditor, more);
      parent.className = "row";
      const row = icon(parent, [], justifyContentEditor, more);
      expect(row).toBeTruthy();
      expect(column).toBeTruthy();
      expect(column, JSON.stringify(more)).not.toBe(row);
    }
    sheet.remove();
  });

  it("align-self goes by the parent's direction, never the element's own", () => {
    const self = (own: string) => {
      child.style.cssText = `display: flex; flex-direction: ${own}; align-self: flex-end`;
      return icon(child, [], alignSelfEditor);
    };
    style(parent, "row");
    const row = self("row");
    expect(row).toBeTruthy();
    expect(self("column")).toBe(row);
    style(parent, "column");
    const column = self("row");
    expect(column).not.toBe(row);
    expect(self("column")).toBe(column);
    // Changed in Pilot, on the parent
    history.apply(parent, "flex-direction", "row");
    expect(self("column")).toBe(row);
    history.undo();
    // A grid with a leftover direction, or no layout at all: the row's.
    parent.style.display = "grid";
    expect(self("row")).toBe(row);
  });

  it("align-self looks past a parent with no box of its own (display: contents)", () => {
    const wrapper = document.createElement("div");
    wrapper.style.display = "contents";
    parent.append(wrapper);
    wrapper.append(child);
    child.style.cssText = "align-self: end";
    style(parent, "row");
    const row = icon(child, [], alignSelfEditor);
    style(parent, "column");
    expect(icon(child, [], alignSelfEditor)).not.toBe(row);
  });
});
