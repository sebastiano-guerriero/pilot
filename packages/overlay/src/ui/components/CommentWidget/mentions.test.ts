// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  insertMention,
  kindsNamed,
  matchMentions,
  type MentionOption,
  mentionAt,
  mentionOptions,
  mentionsIn,
  projectOptions,
  splitMentions,
} from "./mentions.ts";

const token = (name: string, value: string): MentionOption => ({ group: "Tokens", label: name, insert: name, detail: value });
const component = (name: string): MentionOption => ({ group: "Components", label: name, insert: `@${name}` });

describe("mentions", () => {
  it("an @ at the start or after a space, up to the caret; not one in a word (an email)", () => {
    expect(mentionAt("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionAt("make it @col", 12)).toEqual({ start: 8, query: "col" });
    expect(mentionAt("mail me at a@b.c", 16)).toBeNull();
    expect(mentionAt("@col red", 8)).toBeNull(); // past a space: done
  });

  it("the page's tokens, components and elements as options: how each goes into the text, a swatch for colors", () => {
    const card = document.createElement("div");
    const options = mentionOptions({
      tokens: [
        { name: "--color-accent", value: "#1cf69e", kind: "color" },
        { name: "--radius", value: "8px", kind: "length" },
      ],
      components: [{ name: "ProductCard", element: card }],
      elements: [{ name: "section#features", element: card }],
    });
    expect(options.map((o) => [o.group, o.insert, o.swatch])).toEqual([
      ["Tokens", "--color-accent", "#1cf69e"],
      ["Tokens", "--radius", undefined],
      ["Components", "@ProductCard", undefined],
      ["Elements", "@section#features", undefined],
    ]);
  });

  it("matches by group, the ones starting with the query first, without case or prefixes", () => {
    const options = [
      token("--radius-lg", "8px"),
      token("--color-accent", "#1cf69e"),
      token("--color-red", "#ff4650"),
      component("ProductCard"),
    ];
    expect(matchMentions(options, "col").map((o) => o.label)).toEqual(["--color-accent", "--color-red"]);
    expect(matchMentions(options, "--rad").map((o) => o.label)).toEqual(["--radius-lg"]);
    expect(matchMentions(options, "product").map((o) => o.label)).toEqual(["ProductCard"]);
    expect(matchMentions(options, "").map((o) => o.group)).toEqual(["Tokens", "Tokens", "Tokens", "Components"]);
    // A token's value matches too.
    expect(matchMentions(options, "ff4650").map((o) => o.label)).toEqual(["--color-red"]);
  });

  it("a few per group with nothing typed; once something is, every match", () => {
    const many = Array.from({ length: 12 }, (_, i) => token(`--color-${i}`, "#000"));
    expect(matchMentions(many, "")).toHaveLength(5);
    expect(matchMentions(many, "--color")).toHaveLength(12);
    expect(matchMentions(many, "col")).toHaveLength(12);
  });

  it("a query naming a kind lists every token of it, whatever its name, after the names that match", () => {
    const options = mentionOptions({
      tokens: [
        { name: "--brand", value: "#6d28d9", kind: "color" },
        { name: "--radius", value: "8px", kind: "length" },
        { name: "--color-surface", value: "#fff", kind: "color" },
        { name: "--heading", value: "Inter, sans-serif", kind: "font" },
        { name: "--font-mono", value: "ui-monospace, monospace", kind: "font" },
        { name: "--lift", value: "0 1px 2px #0003", kind: "shadow" },
      ],
      components: [],
      elements: [],
    });
    expect(matchMentions(options, "color").map((o) => o.label)).toEqual(["--color-surface", "--brand"]);
    expect(matchMentions(options, "colors").map((o) => o.label)).toEqual(["--color-surface", "--brand"]);
    expect(matchMentions(options, "--color").map((o) => o.label)).toEqual(["--color-surface", "--brand"]);
    expect(matchMentions(options, "font").map((o) => o.label)).toEqual(["--font-mono", "--heading"]);
    expect(matchMentions(options, "fon").map((o) => o.label)).toEqual(["--font-mono", "--heading"]);
    expect(matchMentions(options, "shadow").map((o) => o.label)).toEqual(["--lift"]);
    // Typing past the kind's word is a name again.
    expect(matchMentions(options, "--color-s").map((o) => o.label)).toEqual(["--color-surface"]);
  });

  it("a query naming a group lists all of it, after the names that match: @com every component, @ele every element, @var every variable", () => {
    const element = (name: string): MentionOption => ({ group: "Elements", label: name, insert: `@${name}` });
    const breakpoint: MentionOption = { group: "Tokens", label: "768px", insert: "@768px", detail: "breakpoint", breakpoint: 768 };
    const options = [token("--brand", "#1cf69e"), breakpoint, component("Button"), component("Compose"), element("Hero")];
    expect(matchMentions(options, "com").map((o) => o.label)).toEqual(["Compose", "Button"]);
    expect(matchMentions(options, "compo").map((o) => o.label)).toEqual(["Compose", "Button"]);
    expect(matchMentions(options, "components").map((o) => o.label)).toEqual(["Button", "Compose"]);
    expect(matchMentions(options, "elements").map((o) => o.label)).toEqual(["Hero"]);
    // The variables, not the breakpoints.
    expect(matchMentions(options, "var").map((o) => o.label)).toEqual(["--brand"]);
    expect(matchMentions(options, "co").map((o) => o.label)).toEqual(["Compose"]);
  });

  it("names a kind from three letters, by one of its words or its plural", () => {
    expect(kindsNamed("co")).toEqual([]);
    expect(kindsNamed("col")).toEqual(["color"]);
    expect(kindsNamed("colour")).toEqual(["color"]);
    expect(kindsNamed("fonts")).toEqual(["font"]);
    expect(kindsNamed("duration")).toEqual(["time"]);
    expect(kindsNamed("color-s")).toEqual([]);
  });

  it("inserts the pick in place of @query, with a space, and puts the caret after it", () => {
    expect(insertMention("make it @col please", { start: 8, query: "col" }, "--color-accent")).toEqual({
      text: "make it --color-accent please",
      caret: 23,
    });
    expect(insertMention("@Pro", { start: 0, query: "Pro" }, "@ProductCard")).toEqual({ text: "@ProductCard ", caret: 13 });
  });

  it("what the text mentions, in its order, once each: picks still in it, typed names of listed things, the rest unlisted", () => {
    const accent = token("--color-accent", "#1cf69e");
    const card = component("ProductCard");
    const picked = [accent, card];
    expect(mentionsIn("make @ProductCard --color-accent, like @ProductCard", picked, []).map((o) => o.label)).toEqual([
      "ProductCard",
      "--color-accent",
    ]);
    // A pick taken out of the text is gone.
    expect(mentionsIn("make it green", picked, [])).toEqual([]);
    // Typed, not picked: the listed thing it names (without case when only one matches); punctuation and 's aren't part of it.
    const typed = mentionsIn("Like @productcard's title (and @Hero). Use --color-accent", [], [accent, card]);
    expect(typed.map((o) => [o.group, o.label])).toEqual([
      ["Components", "ProductCard"],
      ["Unlisted", "Hero"],
      ["Tokens", "--color-accent"],
    ]);
    // A --name the page doesn't define is just text; an email isn't a mention.
    expect(mentionsIn("--nope and a@b.c", [], [accent])).toEqual([]);
  });

  it("the project's components after the page's, with their folder; those on the page aren't listed twice", () => {
    const page = [component("ProductCard")];
    const options = projectOptions(
      [
        { name: "ProductCard", file: "src/ProductCard.tsx", line: 3 },
        { name: "PricingTable", file: "packages/ui/src/pricing/table.tsx", line: 12 },
      ],
      page,
    );
    expect(options).toEqual([
      {
        group: "Components",
        label: "PricingTable",
        insert: "@PricingTable",
        detail: "packages/ui/src/pricing",
        source: { file: "packages/ui/src/pricing/table.tsx", line: 12 },
      },
    ]);
  });

  it("splits a sent message into text and its mentions, for the thread", () => {
    const references = [
      { kind: "token" as const, name: "--color-accent", value: "#1cf69e" },
      { kind: "component" as const, name: "ProductCard" },
    ];
    expect(splitMentions("make @ProductCard use --color-accent.", references)).toEqual([
      { text: "make " },
      { text: "@ProductCard", mention: true },
      { text: " use " },
      { text: "--color-accent", mention: true },
      { text: "." },
    ]);
    expect(splitMentions("plain")).toEqual([{ text: "plain" }]);
    // Typed in another case, still the mention.
    expect(splitMentions("like @productcard", references)).toEqual([{ text: "like " }, { text: "@productcard", mention: true }]);
  });
});

describe("breakpoints", () => {
  it("the page's breakpoints come with the tokens, after them, mentioned as @768px, found by width or by the word", () => {
    const options = mentionOptions({ tokens: [{ name: "--gap", value: "8px", kind: "length" }], breakpoints: [768, 1200], components: [], elements: [] });
    expect(options.slice(0, 3).map((o) => [o.label, o.insert, o.detail])).toEqual([
      ["--gap", "--gap", "8px"],
      ["768px", "@768px", "breakpoint"],
      ["1200px", "@1200px", "breakpoint"],
    ]);
    // Counted apart: many variables don't push them out.
    const many = mentionOptions({ tokens: Array.from({ length: 9 }, (_, i) => ({ name: `--c${i}`, value: "#000", kind: "color" as const })), breakpoints: [768], components: [], elements: [] });
    expect(matchMentions(many, "").map((o) => o.label)).toEqual(["--c0", "--c1", "--c2", "--c3", "--c4", "768px"]);
    expect(matchMentions(options, "76").map((o) => o.label)).toEqual(["768px"]);
    expect(matchMentions(options, "break").map((o) => o.label)).toEqual(["768px", "1200px"]);
    // Typed without the list, the text counts too.
    expect(mentionsIn("more room from @768px.", [], options).map((o) => o.breakpoint)).toEqual([768]);
  });
});
