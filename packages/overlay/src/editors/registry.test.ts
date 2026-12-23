import { describe, expect, it } from "vitest";
import { abbreviationPenalty, editors, matchEditors, searchEditors } from "./registry.ts";
import type { PropertyEditor } from "./types.ts";

const stub = (id: string, properties: string[]): PropertyEditor => ({
  id,
  label: id,
  properties,
  component: () => null,
});

const list = [stub("opacity", ["opacity"]), stub("padding", ["padding"]), stub("gap", ["gap", "row-gap", "column-gap"])];

/** The first `n` editors shown: the best matches come first, then every other editor the query is part of. */
const first = (ids: string[], n: number) => ids.slice(0, n);

describe("searchEditors", () => {
  it("matches by prefix", () => {
    expect(searchEditors("opa", list).map((e) => e.id)).toEqual(["opacity"]);
  });
  it("only searches names, properties and aliases: no extra keywords", () => {
    expect(searchEditors("fade", list)).toEqual([]);
  });
  it("ranks exact matches above partial ones", () => {
    expect(searchEditors("gap", list).map((e) => e.id)[0]).toBe("gap");
  });
  it("matches Tailwind-style aliases exactly, ranked first", () => {
    const withAliases = [stub("position", ["position"]), { ...stub("padding", ["padding-top"]), aliases: ["p", "pt", "px"] }];
    expect(searchEditors("p", withAliases).map((e) => e.id)[0]).toBe("padding");
    // Ranked first; weaker matches (position as an abbreviation of "pt") come
    // after it in the full ranking, but the dialog only shows the best.
    expect(searchEditors("pt", withAliases).map((e) => e.id)[0]).toBe("padding");
    expect(matchEditors("pt", withAliases).map((e) => e.id)).toEqual(["padding"]);
    expect(matchEditors("PX", withAliases).map((e) => e.id)).toEqual(["padding"]);
  });

  it("finds padding by p, pt, pr, pl, padding, padding-top", async () => {
    const { editors } = await import("./registry.ts");
    for (const q of ["p", "pt", "py", "pr", "pl", "pad", "padding", "padding-top"]) {
      expect(searchEditors(q, editors)[0]?.id, q).toBe("padding");
    }
  });

  it("finds the built-in width editor by w, width", async () => {
    const { editors } = await import("./registry.ts");
    for (const q of ["w", "wid", "width"]) {
      expect(searchEditors(q, editors)[0]?.id, q).toBe("width");
    }
  });

  it("transform lands on the Transform row (translate, rotate, scale and skew are in its panel), with transform-origin and transform-style", () => {
    const ids = (q: string) => matchEditors(q).map((e) => e.id);
    expect(first(ids("transform"), ["transform", "transform-origin", "transform-style"].length)).toEqual(["transform", "transform-origin", "transform-style"]);
    // translate, rotate and scale are its panel's rows: their names find it.
    for (const q of ["rotate", "translate", "scale"]) expect(ids(q)[0]).toBe("transform");
  });

  it("finds object-fit, isolation and overflow by their names and Tailwind's", async () => {
    const { editors } = await import("./registry.ts");
    const cases: Record<string, string[]> = {
      "object-fit": ["object-fit", "object", "object-cover", "object-scale-down"],
      isolation: ["isolation", "isolate", "isolation-auto"],
      overflow: ["overflow", "overflow-hidden", "overflow-auto"],
      "object-position": ["object-position", "object-top-left", "object-center", "object-bottom"],
    };
    for (const [id, queries] of Object.entries(cases)) {
      for (const q of queries) expect(searchEditors(q, editors)[0]?.id, q).toBe(id);
    }
  });

  it("finds the text, blend, interactivity and SVG editors by their names and Tailwind's", async () => {
    const { editors } = await import("./registry.ts");
    const cases: Record<string, string[]> = {
      "box-sizing": ["box-sizing", "box-border", "box-content"],
      float: ["float", "float-left", "float-start", "float-none"],
      "overscroll-behavior": ["overscroll", "overscroll-behavior", "overscroll-contain"],
      "font-variant-numeric": ["font-numeric", "font-variant-numeric", "tabular-nums", "slashed-zero"],
      "line-clamp": ["line-clamp", "-webkit-line-clamp"],
      "text-overflow": ["text-overflow", "text-ellipsis", "truncate"],
      "text-wrap": ["text-wrap", "text-balance", "text-pretty", "text-nowrap"],
      "text-indent": ["text-indent", "indent"],
      "vertical-align": ["vertical-align", "vertical", "align-middle", "align-text-top", "align-super"],
      "text-transform": ["text-transform", "uppercase", "lowercase", "capitalize", "normal-case"],
      "white-space": ["white-space", "whitespace"],
      "list-style-type": ["list-style-type", "list-disc", "list-decimal", "list-none"],
      "list-style-position": ["list-style-position", "list-position", "list-inside", "list-outside"],
      "mix-blend-mode": ["mix-blend-mode", "mix-blend"],
      "background-blend-mode": ["background-blend-mode", "bg-blend", "bg-blend-mode"],
      cursor: ["cursor"],
      "pointer-events": ["pointer-events"],
      "user-select": ["user-select", "select"],
      appearance: ["appearance"],
      "will-change": ["will-change"],
      fill: ["fill"],
      stroke: ["stroke"],
      "stroke-width": ["stroke-width"],
      // What line-clamp also writes doesn't find it.
      display: ["display"],
      overflow: ["overflow"],
    };
    for (const [id, queries] of Object.entries(cases)) {
      for (const q of queries) expect(searchEditors(q, editors)[0]?.id, q).toBe(id);
    }
  });

  it("returns everything for an empty query", () => {
    expect(searchEditors("  ", list)).toHaveLength(3);
  });
});

describe("matchEditors (what the dialog shows)", () => {
  const ids = async (q: string) => {
    const { editors } = await import("./registry.ts");
    return matchEditors(q, editors).map((e) => e.id);
  };

  it("a query on the family's main property brings the whole family", async () => {
    for (const q of ["w", "wid", "width", "WIDTH"]) expect(first((await ids(q)), ["width", "min-width", "max-width"].length), q).toEqual(["width", "min-width", "max-width"]);
  });

  it("a query on a member shows that member first", async () => {
    expect(first((await ids("min-w")), ["min-width"].length)).toEqual(["min-width"]);
    expect(first((await ids("min-width")), ["min-width"].length)).toEqual(["min-width"]);
    expect(first((await ids("min")), ["min-width", "min-height"].length)).toEqual(["min-width", "min-height"]); // tied: both
    expect(first((await ids("max-w")), ["max-width"].length)).toEqual(["max-width"]);
    expect(first((await ids("max")), ["max-width", "max-height"].length)).toEqual(["max-width", "max-height"]);
  });

  it("ignores hyphens and spaces: minw, min w, minwidth", async () => {
    for (const q of ["minw", "min w", "MIN-W", "minwidth", "min width"]) expect(first((await ids(q)), ["min-width"].length), q).toEqual(["min-width"]);
    for (const q of ["maxw", "max w", "maxwidth"]) expect(first((await ids(q)), ["max-width"].length), q).toEqual(["max-width"]);
    expect(first((await ids("paddingtop")), ["padding"].length)).toEqual(["padding"]);
  });

  it("abbreviations: the letters in order, from a word start", async () => {
    expect(first((await ids("wdt")), ["width", "min-width", "max-width"].length)).toEqual(["width", "min-width", "max-width"]);
    expect(first((await ids("wd")), ["width", "min-width", "max-width"].length)).toEqual(["width", "min-width", "max-width"]);
    expect(first((await ids("pdg")), ["padding"].length)).toEqual(["padding"]);
    expect(first((await ids("mxw")), ["max-width"].length)).toEqual(["max-width"]);
    expect(first((await ids("mnw")), ["min-width"].length)).toEqual(["min-width"]);
    expect(await ids("xyz")).toEqual([]);
  });

  it("padding uses Tailwind's aliases: one editor for all of them, first", async () => {
    for (const q of ["p", "pad", "padding", "PADDING", "px", "py", "pt", "pb", "padding-left"]) {
      expect(first((await ids(q)), ["padding"].length), q).toEqual(["padding"]);
    }
  });

  it("margin uses Tailwind's aliases", async () => {
    for (const q of ["m", "mt", "mx", "ms", "margin", "margin-top", "margin-inline"]) expect(first((await ids(q)), ["margin"].length), q).toEqual(["margin"]);
  });

  it("height works like width: h brings the family, min-h and max-h one each", async () => {
    for (const q of ["h", "height"]) expect(first((await ids(q)), ["height", "min-height", "max-height"].length), q).toEqual(["height", "min-height", "max-height"]);
    expect(first((await ids("min-h")), ["min-height"].length)).toEqual(["min-height"]);
    expect(first((await ids("max-height")), ["max-height"].length)).toEqual(["max-height"]);
  });

  it("other properties are unaffected", async () => {
    expect(first((await ids("m")), ["margin"].length)).toEqual(["margin"]);
    expect(await ids("")).toEqual([]);
    expect(await ids("zz")).toEqual([]);
  });

  it("shows every editor tied for a prefix-or-better match first; one letter, only the top later-word match", () => {
    const list = [stub("min-width", ["min-width"]), stub("min-height", ["min-height"]), stub("max-height", ["max-height"])];
    expect(matchEditors("min", list).map((e) => e.id)).toEqual(["min-width", "min-height"]);
    expect(matchEditors("h", list).map((e) => e.id)).toHaveLength(1);
  });
});

describe("matchEditors: an editor is always found by any word of its names (from two letters), never inside one", () => {
  const ids = (q: string) => matchEditors(q).map((e) => e.id);

  it("colu: grid-columns too, after gap (column-gap starts with it)", () => {
    expect(ids("colu")[0]).toBe("gap");
    expect(ids("colu")).toContain("grid-columns");
    expect(ids("column")).toContain("grid-columns");
    expect(ids("columns")).toContain("grid-columns");
  });

  it("by a word of its label, a CSS property it writes, or a Tailwind class, values too", () => {
    expect(ids("template")).toEqual(expect.arrayContaining(["grid-columns", "grid-rows"])); // grid-template-columns
    expect(ids("template-col")).toContain("grid-columns");
    expect(ids("spacing")).toContain("letter-spacing");
    expect(ids("tracking")).toContain("letter-spacing"); // Tailwind's
    expect(ids("grid-cols")).toContain("grid-columns");
    expect(ids("around")).toContain("justify-content"); // a value: justify-around
    expect(ids("row")).toContain("flex-direction"); // flex-row
  });

  it("never inside a word (the owner's rule, 2026-12-14: ro listed overflow, background, grow, justify-around)", () => {
    expect(ids("racking")).not.toContain("letter-spacing");
    expect(ids("rid-c")).not.toContain("grid-columns");
    for (const id of ["overflow", "flex-grow", "justify-content", "align-content", "stroke", "font-variant-numeric", "background-color"]) {
      expect(ids("ro"), id).not.toContain(id);
    }
    expect(ids("ro")).toEqual(expect.arrayContaining(["grid-row", "grid-rows", "border-radius"]));
  });

  it("what's inside a popover only from three characters: ro isn't transform's rotate, rot is", () => {
    expect(ids("ro")).not.toContain("transform");
    expect(ids("rot")).toContain("transform");
    expect(ids("rotate")[0]).toBe("transform");
    expect(ids("sc")).not.toContain("transform");
    expect(ids("scale")[0]).toBe("transform");
    expect(ids("bl")).not.toContain("filter"); // blur, in its panel
    expect(ids("blur")[0]).toBe("filter");
    expect(ids("tr")).toContain("transform"); // its own name
    expect(ids("bg").slice(0, 1)).toEqual(["background-color"]);
    expect(ids("bg")).toContain("background-image"); // bg-image, its row
  });

  it("a Tailwind class's later words only from three letters: ro isn't flex-row nor hue-rotate, rou and rot are", () => {
    for (const id of ["flex-direction", "background-image", "filter", "backdrop-filter"]) expect(ids("ro"), id).not.toContain(id);
    expect(ids("row")).toContain("flex-direction");
    expect(ids("rou")).toContain("background-image"); // bg-repeat-round
    expect(ids("rot")).toEqual(expect.arrayContaining(["filter", "backdrop-filter"])); // hue-rotate-90
    expect(ids("ro")).toContain("border-radius"); // rounded: a class's first word counts from the first letter
  });

  it("the best matches stay first", () => {
    expect(ids("width").slice(0, 3)).toEqual(["width", "min-width", "max-width"]);
    expect(ids("flex")[0]).toBe("display");
    expect(ids("flex")).toEqual(expect.arrayContaining(["flex-direction", "flex-wrap"]));
  });

  it("within a name's words as written: cols isn't found inside col-start", () => {
    expect(ids("cols")).toEqual(["grid-columns"]);
  });

  it("each editor once", () => {
    for (const q of ["colu", "width", "text", "grid", "flex", "color"]) expect(new Set(ids(q)).size, q).toBe(ids(q).length);
  });

  it("one letter keeps to the best matches: it's part of most names", () => {
    expect(ids("w")).toEqual(["width", "min-width", "max-width"]);
    expect(ids("p")).toEqual(["padding"]);
  });
});

describe("matchEditors: a group's name, from three letters, lists the group (the owner's ask)", () => {
  const ids = (q: string) => matchEditors(q).map((e) => e.id);

  it("every editor of the group, in the list's order, any case", () => {
    const effects = ["box-shadow", "outline-width", "outline-style", "outline-color", "outline-offset", "mix-blend-mode", "background-blend-mode", "filter", "backdrop-filter", "progressive-blur", "glass"];
    expect(ids("effects")).toEqual(effects);
    expect(ids("Effects ")).toEqual(effects);
    expect(ids("typography").slice(0, 3)).toEqual(["color", "font-family", "font-size"]);
  });

  it("then what the name finds otherwise; a property of that very name first", () => {
    expect(ids("image")).toEqual(["image-src", "image-alt", "background-image", "mask-image"]);
    expect(ids("appearance")).toEqual(["appearance", "background-color", "background-image", "background-clip", "border", "border-radius", "corner-shape", "opacity"]);
    expect(ids("position").slice(0, 3)).toEqual(["position", "z-index", "isolation"]);
  });

  it("from three letters of its start, as the search's other later words; two search the names as before", () => {
    expect(ids("eff")).toEqual(ids("effects"));
    expect(ids("effect")).toEqual(ids("effects"));
    expect(ids("typo")).toEqual(ids("typography"));
    expect(ids("ef")).toEqual([]);
    // Every group that starts so, in the list's order: Transform, then Transition.
    expect(ids("tra").slice(0, 7)).toEqual(["transform", "transform-origin", "transform-style", "backface-visibility", "perspective", "perspective-origin", "transition"]);
    // Not from inside a name.
    expect(ids("fects")).toEqual([]);
  });

  it("a row its editor always shows isn't listed again: transition's duration, easing and delay; alone, it shows", () => {
    const timings = ["transition-duration", "transition-timing-function", "transition-delay"];
    for (const q of ["tr", "tra", "transition", "transition-d"]) {
      const found = ids(q);
      if (found.includes("transition")) expect(found.filter((id) => timings.includes(id)), q).toEqual([]);
    }
    expect(ids("duration")).toContain("transition-duration");
  });

  it("only the editors the element gets (an image's src and alt only for an image)", () => {
    const notImage = editors.filter((e) => e.id !== "image-src" && e.id !== "image-alt");
    expect(matchEditors("image", notImage).map((e) => e.id)).toEqual(["background-image", "mask-image"]);
  });
});

describe("abbreviationPenalty", () => {
  it("counts the letters skipped, starting at a word start", () => {
    expect(abbreviationPenalty("wdt", "width")).toBe(1);
    expect(abbreviationPenalty("mxw", "max-width")).toBe(1);
    expect(abbreviationPenalty("wdt", "min-width")).toBe(2); // from a later word: one step worse
    expect(abbreviationPenalty("dt", "width")).toBeNull(); // d doesn't start a word
    expect(abbreviationPenalty("wtd", "width")).toBeNull(); // out of order
  });

  it("a word being typed beats letters inside one: spa is col-span", () => {
    expect(first(matchEditors("spa").map((e) => e.id), ["grid-column"].length)).toEqual(["grid-column"]);
    expect(first(matchEditors("span").map((e) => e.id), ["grid-column"].length)).toEqual(["grid-column"]);
    expect(first(matchEditors("ite").map((e) => e.id), ["align-items"].length)).toEqual(["align-items"]);
    expect(first(matchEditors("items").map((e) => e.id), ["align-items"].length)).toEqual(["align-items"]);
    expect(first(matchEditors("justify").map((e) => e.id), ["justify-content", "justify-items", "justify-self"].length)).toEqual(["justify-content", "justify-items", "justify-self"]);
  });

  it("flex-direction and flex-wrap: their names and Tailwind's; flex stays display", async () => {
    const { editors } = await import("./registry.ts");
    const ids = async (q: string) => matchEditors(q, editors).map((e) => e.id);
    for (const q of ["flex-direction", "flex-row", "flex-col", "flex-col-reverse"]) expect(first((await ids(q)), ["flex-direction"].length), q).toEqual(["flex-direction"]);
    for (const q of ["flex-wrap", "flex-nowrap", "flex-wrap-reverse"]) expect(first((await ids(q)), ["flex-wrap"].length), q).toEqual(["flex-wrap"]);
    expect(first((await ids("flex")), ["display"].length)).toEqual(["display"]);
  });

  it("typography: by name and Tailwind's font-*, text, italic, leading, tracking", async () => {
    const { editors } = await import("./registry.ts");
    const ids = async (q: string) => matchEditors(q, editors).map((e) => e.id);
    // All five: prefix ties aren't capped.
    expect(first((await ids("font")), ["font-family", "font-size", "font-style", "font-weight", "font-variant-numeric"].length)).toEqual(["font-family", "font-size", "font-style", "font-weight", "font-variant-numeric"]);
    for (const [q, id] of [
      ["font-family", "font-family"],
      ["font-sans", "font-family"],
      ["font-size", "font-size"],
      ["italic", "font-style"],
      ["font-bold", "font-weight"],
      ["weight", "font-weight"],
      ["line-height", "line-height"],
      ["leading", "line-height"],
      ["letter-spacing", "letter-spacing"],
      ["tracking", "letter-spacing"],
      ["text-align", "text-align"],
      ["text-left", "text-align"],
      ["text-justify", "text-align"],
      ["text-end", "text-align"],
      ["text-lg", "font-size"],
      ["text-2xl", "font-size"],
    ] as const) {
      expect(first((await ids(q)), [id].length), q).toEqual([id]);
    }
    // text is the text-* properties (Tailwind's text-lg still finds font-size).
    expect(first((await ids("text")), [
      "text-align",
      "text-indent",
      "text-wrap",
      "text-overflow",
      "text-decoration-line",
      "text-decoration-color",
      "text-decoration-style",
      "text-decoration-thickness",
      "text-underline-offset",
      "text-transform",
    ].length)).toEqual([
      "text-align",
      "text-indent",
      "text-wrap",
      "text-overflow",
      "text-decoration-line",
      "text-decoration-color",
      "text-decoration-style",
      "text-decoration-thickness",
      "text-underline-offset",
      "text-transform",
    ]);
    // size still finds the size editor (width and height), not font-size.
    expect(first((await ids("size")), ["size"].length)).toEqual(["size"]);
  });

  it("flex-grow, flex-shrink, flex-basis: by name and Tailwind's grow, shrink, basis", async () => {
    const { editors } = await import("./registry.ts");
    const ids = async (q: string) => matchEditors(q, editors).map((e) => e.id);
    for (const [q, id] of [
      ["flex-grow", "flex-grow"],
      ["grow", "flex-grow"],
      ["flex-shrink", "flex-shrink"],
      ["shrink", "flex-shrink"],
      ["flex-basis", "flex-basis"],
      ["basis", "flex-basis"],
    ] as const) {
      expect(first((await ids(q)), [id].length), q).toEqual([id]);
    }
  });
});

