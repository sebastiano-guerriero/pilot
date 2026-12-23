// @vitest-environment happy-dom
import { formatPrompt } from "@pilot/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildChangeSet } from "./changeSet.ts";
import { clearProperty } from "./clear.ts";
import { EditHistory } from "./history.ts";

let style: HTMLStyleElement;
let card: HTMLElement;
let history: EditHistory;

beforeEach(() => {
  style = document.createElement("style");
  style.textContent = ".card { padding-top: 10px; gap: 16px; }";
  document.head.append(style);
  card = document.createElement("div");
  card.className = "card";
  card.textContent = "Hello";
  document.body.append(card);
  history = new EditHistory(); // the real preview: the element's own style stays the page's
});
afterEach(() => {
  style.remove();
  card.remove();
});

describe("buildChangeSet", () => {
  it("one edit per element: from is the page's own value, with where it's declared", () => {
    history.apply(card, "padding-top", "24px");
    history.apply(card, "margin-top", "8px", undefined, { widths: { min: 768 } });
    const set = buildChangeSet(history);
    expect(set.edits).toHaveLength(1);
    expect(set.edits[0]?.target.selector).toBe("div.card");
    expect(set.edits[0]?.changes).toEqual([
      { property: "padding-top", from: "10px", to: "24px", source: { kind: "rule", selector: ".card", elements: 1 } },
      { property: "margin-top", from: "", to: "8px", widths: { min: 768 } },
    ]);
  });

  it("an element no longer on the page: its edit says so (absent), with its target as it was; one on the page doesn't", () => {
    const gone = document.createElement("a");
    gone.className = "button";
    gone.textContent = "Get started";
    document.body.append(gone);
    history.apply(gone, "filter", "blur(4px)");
    history.apply(card, "padding-top", "24px");
    gone.remove();
    const edits = buildChangeSet(history).edits;
    expect(edits.map((e) => [e.target.text, e.absent ?? false])).toEqual([
      ["Get started", true],
      ["Hello", false],
    ]);
  });

  it("an element changed on another page: its edit names that page; one gone from this page, or in both, doesn't", () => {
    const start = location.pathname;
    const inHeader = document.createElement("a"); // stays, as a shared header does in an app that swaps its pages
    const onPricing = document.createElement("h1");
    const dialog = document.createElement("dialog");
    document.body.append(inHeader, onPricing, dialog);
    window.history.pushState(null, "", "/pricing?plan=pro");
    history.apply(inHeader, "color", "red");
    history.apply(onPricing, "color", "red");
    onPricing.remove();
    window.history.pushState(null, "", "/about");
    history.apply(dialog, "color", "red");
    dialog.remove();
    const set = buildChangeSet(history);
    expect(set.page.url).toContain("/about");
    expect(set.edits.map((e) => [e.target.tag, e.absent, e.page])).toEqual([
      ["a", undefined, undefined],
      ["h1", true, "/pricing"],
      ["dialog", true, undefined],
    ]);
    inHeader.remove();
    window.history.pushState(null, "", start);
  });

  it("an element changed on another page keeps what its page says: the value it had and where it's declared, after a reload too", async () => {
    const start = location.pathname;
    window.history.pushState(null, "", "/cards");
    await Promise.resolve();
    history.apply(card, "padding-top", "24px");
    history.apply(card, "margin-top", "8px");
    card.remove();
    window.history.pushState(null, "", "/about");
    const own = { from: "10px", to: "24px", source: { kind: "rule", selector: ".card", elements: 1 } };
    const after = new EditHistory();
    after.load(JSON.parse(JSON.stringify(history.serialize())), () => document.createElement("div"));
    for (const h of [history, after]) {
      const [edit] = buildChangeSet(h).edits;
      expect(edit).toMatchObject({ page: "/cards", changes: [{ property: "padding-top", ...own }, { property: "margin-top", from: "" }] });
    }
    window.history.pushState(null, "", start);
  });

  it("look-alikes left out on another page are counted, and every one changed is every copy", async () => {
    const start = location.pathname;
    window.history.pushState(null, "", "/cards");
    const list = document.createElement("section");
    list.innerHTML = ["One", "Two", "Three"].map((t) => `<article><h3>${t}</h3><p>${t} text</p></article>`).join("");
    document.body.append(list);
    const titles = [...list.querySelectorAll("h3")] as HTMLElement[];
    history.apply(titles[1] as HTMLElement, "color", "red");
    history.apply(titles[1] as HTMLElement, "gap", "2px");
    const others = new EditHistory();
    for (const t of titles) others.apply(t, "color", "red");
    list.remove();
    window.history.pushState(null, "", "/about");
    const one = buildChangeSet(history).edits;
    expect(one.map((e) => [e.target.lookAlikes, e.target.everyCopy])).toEqual([[2, undefined]]);
    expect(formatPrompt(buildChangeSet(history))).toContain("Look-alikes: 2 more on the page");
    expect(buildChangeSet(others).edits.map((e) => [e.target.lookAlikes, e.target.everyCopy])).toEqual([[undefined, {}], [undefined, {}], [undefined, {}]]);
    window.history.pushState(null, "", start);
  });

  it("a removal says so, with the removed value", async () => {
    await Promise.resolve(); // declared values are cached for the task
    clearProperty(history, card, "gap");
    expect(buildChangeSet(history).edits[0]?.changes[0]).toMatchObject({ property: "gap", from: "16px", to: "", removed: true });
  });

  it("undone changes aren't in it; nothing changed, nothing to copy", () => {
    history.apply(card, "padding-top", "24px");
    history.undo();
    expect(buildChangeSet(history).edits).toEqual([]);
  });

  it("formats into the prompt the agent gets", () => {
    history.apply(card, "padding-top", "24px");
    const prompt = formatPrompt(buildChangeSet(history));
    expect(prompt).toContain("| `padding-top` | `10px` | `24px` | base |");
    expect(prompt).toContain("`div.card`");
  });
});

describe("look-alikes and every copy", () => {
  it("plain HTML: some copies changed count the rest; every one changed (Select similar) is every copy, kept to the page", () => {
    const list = document.createElement("section");
    list.innerHTML = ["One", "Two", "Three"].map((t) => `<article><h3>${t}</h3><p>${t} text</p></article>`).join("");
    document.body.append(list);
    const titles = [...list.querySelectorAll("h3")] as HTMLElement[];
    history.apply(titles[0] as HTMLElement, "color", "red");
    const one = buildChangeSet(history)?.edits[0]?.target;
    expect(one?.lookAlikes).toBe(2);
    expect(one?.everyCopy).toBeUndefined();
    for (const t of titles.slice(1)) history.apply(t, "color", "red");
    const all = buildChangeSet(history)?.edits.map((e) => e.target) ?? [];
    expect(all.map((t) => t.everyCopy)).toEqual([{}, {}, {}]);
    expect(all.some((t) => t.lookAlikes)).toBe(false);
    list.remove();
  });
});

describe("a base change's source", () => {
  it("is the base value, where it's declared without a media query, even where a breakpoint wins at this width", () => {
    const media = document.createElement("style");
    media.textContent = "@media (min-width: 1px) { .card { padding-top: 30px; } }";
    document.head.append(media);
    history.apply(card, "padding-top", "24px");
    const change = buildChangeSet(history).edits[0]?.changes[0];
    expect(change?.from).toBe("10px");
    expect(change?.source).toMatchObject({ kind: "rule", selector: ".card" });
    expect(change?.source && "media" in change.source ? change.source.media : undefined).toBeUndefined();
    // For a width: the project's rule for exactly that breakpoint; none there (a new one): not set.
    history.apply(card, "padding-top", "40px", undefined, { widths: { min: 1 } });
    expect(buildChangeSet(history).edits[0]?.changes.find((c) => c.widths)?.from).toBe("30px");
    history.apply(card, "padding-top", "44px", undefined, { widths: { min: 900 } });
    expect(buildChangeSet(history).edits[0]?.changes.find((c) => c.widths?.min === 900)?.from).toBe("");
    media.remove();
  });
});
