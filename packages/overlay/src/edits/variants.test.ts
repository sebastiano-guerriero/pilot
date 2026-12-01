// @vitest-environment happy-dom
import type { Variant } from "@pilot/protocol";
import { beforeEach, describe, expect, it } from "vitest";
import { inlinePreview } from "../test/inlinePreview.ts";
import { EditHistory } from "./history.ts";
import { compareProblems, problemKey, showVariant } from "./variants.ts";

let card: HTMLElement;
let title: HTMLElement;
let history: EditHistory;
let renders: number;
const variants: Variant[] = [
  {
    name: "Compact",
    changes: [
      { element: 1, property: "padding", value: "8px" },
      { element: 1, property: "gap", value: "4px" },
    ],
  },
  {
    name: "Bold",
    changes: [
      { element: 1, property: "padding", value: "32px" },
      { element: 2, property: "font-weight", value: "700" },
    ],
    texts: [{ element: 1, from: "Team plan", to: "For teams" }],
  },
];

beforeEach(() => {
  document.body.innerHTML = '<div class="card"><h3>Team plan</h3></div>';
  card = document.querySelector(".card") as HTMLElement;
  title = card.querySelector("h3") as HTMLElement;
  history = new EditHistory(inlinePreview());
  renders = 0;
  history.subscribe(() => renders++);
});

const show = (index: number | null) =>
  showVariant(history, { jobId: "j1", variants, index, width: 1200, elementAt: (n) => (n === 1 ? card : n === 2 ? title : null) });

describe("showVariant", () => {
  it("shows a version as one undo step, drawn once, its changes tagged", () => {
    show(0);
    expect([card.style.padding, card.style.gap]).toEqual(["8px", "4px"]);
    expect(renders).toBe(1);
    expect(history.variantOn("j1")).toBe(0);
    expect(history.changes().map((c) => c.variant)).toEqual(["j1:0", "j1:0"]);
    history.undo();
    expect([card.style.padding, card.style.gap]).toEqual(["", ""]);
    expect(history.variantOn("j1")).toBeNull();
  });

  it("switching takes back what the shown version set that the next doesn't; undo shows the one before", () => {
    show(0);
    show(1);
    expect([card.style.padding, card.style.gap, title.style.fontWeight]).toEqual(["32px", "", "700"]);
    expect(title.textContent).toBe("For teams");
    expect(history.variantOn("j1")).toBe(1);
    history.undo();
    expect([card.style.padding, card.style.gap, title.style.fontWeight]).toEqual(["8px", "4px", ""]);
    expect(title.textContent).toBe("Team plan");
    expect(history.variantOn("j1")).toBe(0);
  });

  it("the original takes every version's change back; the designer's own edits stay", () => {
    history.apply(card, "color", "red");
    show(1);
    show(null);
    expect([card.style.padding, card.style.color, title.style.fontWeight, title.textContent]).toEqual(["", "red", "", "Team plan"]);
    expect(history.variantOn("j1")).toBeNull();
    expect(history.changes().map((c) => c.property)).toEqual(["color"]);
  });

  it("a tweak over a version is the designer's: it stays when switching", () => {
    show(0);
    history.apply(card, "border-radius", "12px");
    show(1);
    expect([card.style.borderRadius, card.style.padding]).toEqual(["12px", "32px"]);
  });

  it("skips what it can't show: an element not on the page, a text that isn't there", () => {
    const shown = showVariant(history, {
      jobId: "j2",
      variants: [{ name: "X", changes: [{ element: 3, property: "color", value: "red" }], texts: [{ element: 1, from: "Nope", to: "Yes" }] }],
      index: 0,
      width: 1200,
      elementAt: (n) => (n === 1 ? card : null),
    });
    expect(shown.skipped).toBe(2);
  });

  it("a variable the page doesn't define, with no fallback, isn't shown; with a fallback it is", () => {
    const shown = showVariant(history, {
      jobId: "j3",
      variants: [
        {
          name: "X",
          changes: [
            { element: 1, property: "border-radius", value: "var(--radius-3xl)" },
            { element: 1, property: "padding", value: "var(--space-9, 36px)" },
          ],
        },
      ],
      index: 0,
      width: 1200,
      elementAt: () => card,
    });
    expect(shown.skipped).toBe(1);
    expect([card.style.borderRadius, card.style.padding]).toEqual(["", "var(--space-9, 36px)"]);
  });

  it("showing the version already shown does nothing", () => {
    show(0);
    const steps = renders;
    show(0);
    expect(renders).toBe(steps);
  });
});

describe("compareProblems", () => {
  it("what a version adds and fixes against the original, by key", () => {
    const a = { key: "a", text: "A" };
    const b = { key: "b", text: "B" };
    const c = { key: "c", text: "C" };
    expect(compareProblems([a, b], [b, c])).toEqual({ adds: [c], fixes: [a] });
    expect(compareProblems([a], [a])).toEqual({ adds: [], fixes: [] });
  });
});

describe("problemKey", () => {
  it("the same problem at other widths or sizes has the same key", () => {
    const a = problemKey("stress", "With a long word, at 768px: `span` spills 63px out of `p`.");
    const b = problemKey("stress", "With a long word, at 768 and 1024px: `span` spills 79px out of `p`.");
    expect(a).toBe(b);
    expect(problemKey("widths", "375px: `div` sticks out by 40px.")).toBe(problemKey("widths", "640px: `div` sticks out by 12px."));
    expect(a).not.toBe(problemKey("stress", "With long text, at 768px: `span` spills 63px out of `p`."));
  });
});
