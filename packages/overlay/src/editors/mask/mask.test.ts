import { describe, expect, it } from "vitest";
import { urlOf } from "../background/background.ts";
import { angleText, boxMaskOf, formatMask, type Mask, maskChanges, NEW_MASK, parseMask, readMasks, stopText } from "./mask.ts";

describe("mask-image as masks", () => {
  it("what + adds is a fade to the bottom over the whole element, from and to left to their defaults", () => {
    expect(formatMask([NEW_MASK])).toBe("linear-gradient(to bottom, black, transparent)");
  });

  it("a fade reads back as it was written: sides, corners, angles, radial at a position", () => {
    for (const value of [
      "linear-gradient(to bottom, black 50%, transparent)",
      "linear-gradient(to top right, black 10px, transparent calc(100% - 20px))",
      "linear-gradient(45deg, black, transparent 80%)",
      "radial-gradient(black 30%, transparent 70%)",
      "radial-gradient(at top left, black 30%, transparent)",
    ]) {
      expect(formatMask(parseMask(value) as never), value).toBe(value);
    }
  });

  it("both edges of an axis are two layers (as Tailwind's mask-x), one mask", () => {
    const x = "linear-gradient(to right, black 70%, transparent), linear-gradient(to left, black 70%, transparent)";
    const masks = parseMask(x);
    expect(masks).toEqual([{ type: "linear", direction: "left and right", angle: "", from: "70%", to: "" }]);
    expect(formatMask(masks as never)).toBe(x);
  });

  it("the page's ways of writing them: no direction, a side's words swapped, white, positions in other words", () => {
    expect(parseMask("linear-gradient(black, transparent)")).toEqual([{ type: "linear", direction: "to bottom", angle: "", from: "", to: "" }]);
    expect((parseMask("linear-gradient(to right top, white 5%, transparent)") as never[])[0]).toMatchObject({ direction: "to top right" });
    expect((parseMask("radial-gradient(at left top, black, transparent)") as never[])[0]).toMatchObject({ at: "top left" });
    expect((parseMask("radial-gradient(at center center, black, transparent)") as never[])[0]).toMatchObject({ at: "center" });
  });

  it("anything else is a custom mask, its text as it is; none and nothing set are their own", () => {
    expect(parseMask("var(--mask)")).toEqual([{ type: "custom", text: "var(--mask)" }]);
    expect(parseMask("url(mask.svg)")).toEqual([{ type: "image", url: "mask.svg", size: "", position: "", repeat: "" }]);
    expect(parseMask("linear-gradient(red, blue, green)")).toEqual([{ type: "custom", text: "linear-gradient(red, blue, green)" }]);
    expect(parseMask("radial-gradient(circle at top, black, transparent)")?.[0]).toMatchObject({ type: "custom" });
    expect(parseMask("none")).toBe("none");
    expect(parseMask("")).toBeNull();
  });
});

describe("an eased fade", () => {
  it("is written as the easing's stops between from and to, and reads back as the two stops and its easing", () => {
    for (const mask of [
      { type: "linear", direction: "to bottom", angle: "", from: "", to: "", easing: "cubic-bezier(0.42, 0, 0.58, 1)" },
      { type: "linear", direction: "to top", angle: "", from: "20%", to: "80%", easing: "cubic-bezier(0, 0, 0.58, 1)" },
      { type: "linear", direction: "left and right", angle: "", from: "70%", to: "", easing: "cubic-bezier(0.42, 0, 1, 1)" },
      { type: "linear", direction: "to right", angle: "", from: "24px", to: "", easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
      { type: "radial", at: "center", from: "30%", to: "70%", fromOpacity: "80%", toOpacity: "10%", easing: "cubic-bezier(0.25, 0.1, 0.25, 1)" },
    ] as Mask[]) {
      const value = formatMask([mask]);
      expect(value.split(", rgb(").length, value).toBeGreaterThan(5);
      expect(parseMask(value), value).toEqual([mask]);
    }
  });

  it("keeps black and transparent at its ends, with their positions as the designer set them", () => {
    const value = formatMask([{ type: "linear", direction: "to bottom", angle: "", from: "", to: "", easing: "cubic-bezier(0.42, 0, 0.58, 1)" }]);
    expect(value).toMatch(/^linear-gradient\(to bottom, black, rgb\(0 0 0 \/ 0\.98\) 9\.99%, .* transparent\)$/);
    expect(formatMask([{ type: "linear", direction: "to bottom", angle: "", from: "24px", to: "", easing: "cubic-bezier(0.42, 0, 1, 1)" }])).toContain("calc(24px + (100% - 24px) * ");
  });

  it("linear writes the two stops only", () => {
    expect(formatMask([{ type: "linear", direction: "to bottom", angle: "", from: "", to: "", easing: "linear" }])).toBe(
      "linear-gradient(to bottom, black, transparent)",
    );
  });

  it("the page's own eased stops read too, written with rgba() and their own count", () => {
    const value =
      "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.98) 10%, rgba(0,0,0,0.92) 20%, rgba(0,0,0,0.81) 30%, rgba(0,0,0,0.5) 50%, rgba(0,0,0,0.19) 70%, rgba(0,0,0,0.08) 80%, rgba(0,0,0,0.02) 90%, rgba(0,0,0,0) 100%)";
    expect((parseMask(value) as Mask[])[0]).toMatchObject({ type: "linear", direction: "to top", easing: expect.stringMatching(/^cubic-bezier\(/) });
    expect(parseMask("linear-gradient(black, rgb(0 0 0 / 0.2) 10%, rgb(0 0 0 / 0.9) 50%, rgb(0 0 0 / 0.1) 60%, transparent)")?.[0]).toMatchObject({
      type: "custom",
    });
  });
});

describe("mask-composite with it", () => {
  const declared = (composite: string) => (p: string) => (p === "mask-composite" ? composite : "");
  it("a fade writes intersect, unless it's set; custom masks leave it", () => {
    const fade = formatMask([NEW_MASK]);
    expect(maskChanges([NEW_MASK], declared(""))).toEqual([
      ["mask-image", fade],
      ["mask-composite", "intersect"],
    ]);
    expect(maskChanges([NEW_MASK], declared("intersect"))).toEqual([["mask-image", fade]]);
    expect(maskChanges([{ type: "custom", text: "var(--m)" }], declared(""))).toEqual([["mask-image", "var(--m)"]]);
  });

  it("cleared or none, an intersect goes with it; another composite stays", () => {
    expect(maskChanges(null, declared("intersect"))).toEqual([
      ["mask-image", ""],
      ["mask-composite", ""],
    ]);
    expect(maskChanges("none", declared("intersect"))).toEqual([
      ["mask-image", "none"],
      ["mask-composite", ""],
    ]);
    expect(maskChanges(null, declared("exclude"))).toEqual([["mask-image", ""]]);
  });
});

describe("the fields", () => {
  it("a bare number is a percentage in from/to, degrees in an angle", () => {
    expect(stopText("50")).toBe("50%");
    expect(stopText("calc(100% - 40px)")).toBe("calc(100% - 40px)");
    expect(angleText("45")).toBe("45deg");
    expect(angleText("0.25turn")).toBe("0.25turn");
    expect(angleText("wide")).toBeNull();
  });
});

describe("padding-only and border-only", () => {
  it("two solid masks, the first clipped to the content box (padding-only) or the padding box (border-only), excluded; anything else isn't", () => {
    const image = "linear-gradient(black, black), linear-gradient(black, black)";
    expect(boxMaskOf(image, "content-box, border-box", "exclude")).toBe("padding-only");
    expect(boxMaskOf(image, "padding-box, border-box", "exclude")).toBe("border-only");
    expect(boxMaskOf("linear-gradient(#000 0 0), linear-gradient(white 0 0)", "content-box", "exclude, add")).toBe("padding-only");
    expect(boxMaskOf(image, "content-box, border-box", "add")).toBeNull();
    expect(boxMaskOf(image, "border-box", "exclude")).toBeNull();
    expect(boxMaskOf("linear-gradient(black, transparent), linear-gradient(black, black)", "content-box", "exclude")).toBeNull();
  });

  it("from one to the other, only the clip changes; to a fade, the clip goes and exclude becomes intersect", () => {
    const page: Record<string, string> = {
      "mask-image": "linear-gradient(black, black), linear-gradient(black, black)",
      "mask-clip": "content-box, border-box",
      "mask-composite": "exclude",
    };
    const declared = (p: string) => page[p] ?? "";
    expect(maskChanges([{ type: "border-only" }], declared)).toEqual([
      ["mask-image", page["mask-image"]],
      ["mask-clip", "padding-box, border-box"],
    ]);
    expect(maskChanges([NEW_MASK], declared)).toEqual([
      ["mask-image", formatMask([NEW_MASK])],
      ["mask-clip", ""],
      ["mask-composite", "intersect"],
    ]);
  });
});

describe("image", () => {
  const svg = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>";
  it("a url reads as an image, its size, position and repeat its layer's entries in their lists", () => {
    const page: Record<string, string> = {
      "mask-image": `linear-gradient(to bottom, black 50%, transparent), url("${svg}")`,
      "mask-size": "auto, contain",
      "mask-position": "0% 0%, center center",
      "mask-repeat": "no-repeat",
    };
    expect(readMasks((p) => page[p] ?? "")).toEqual([
      { type: "linear", direction: "to bottom", angle: "", from: "50%", to: "" },
      { type: "image", url: svg, size: "contain", position: "center", repeat: "no-repeat" },
    ]);
  });

  it("written with its options as lists, an entry per layer; no composite for an image alone; options go with the last image", () => {
    const image = { type: "image" as const, url: "/i.svg", size: "contain", position: "center", repeat: "no-repeat" };
    expect(maskChanges([image], () => "")).toEqual([
      ["mask-image", 'url("/i.svg")'],
      ["mask-size", "contain"],
      ["mask-position", "center"],
      ["mask-repeat", "no-repeat"],
    ]);
    // A fade of two layers (both edges), then the image: the fade's entries are CSS's own.
    const x = { ...NEW_MASK, direction: "left and right" as const };
    const both = new Map(maskChanges([x, image], () => ""));
    expect(both.get("mask-size")).toBe("auto, auto, contain");
    expect(both.get("mask-repeat")).toBe("repeat, repeat, no-repeat");
    expect(both.get("mask-composite")).toBe("intersect");
    const page: Record<string, string> = { "mask-image": 'url("/i.svg")', "mask-size": "contain", "mask-position": "center", "mask-repeat": "no-repeat" };
    expect(maskChanges([NEW_MASK], (p) => page[p] ?? "")).toEqual([
      ["mask-image", formatMask([NEW_MASK])],
      ["mask-composite", "intersect"],
      ["mask-size", ""],
      ["mask-position", ""],
      ["mask-repeat", ""],
    ]);
  });

  it("with no url yet it isn't written: an empty url would hide the element", () => {
    expect(maskChanges([{ type: "image", url: "", size: "", position: "", repeat: "" }], () => "")).toEqual([["mask-image", ""]]);
  });

  it("page options with no image stay untouched", () => {
    expect(maskChanges([NEW_MASK], (p) => (p === "mask-size" ? "50%" : ""))).toEqual([
      ["mask-image", formatMask([NEW_MASK])],
      ["mask-composite", "intersect"],
    ]);
  });
});

describe("image: a data URI as the url", () => {
  it("pasted bare or in url(…), quotes inside or not, it's written as CSS that reads back as the same url", () => {
    const svg = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2l3 7h7l-6 4 2 7-6-4-6 4 2-7-6-4h7z"/></svg>`;
    for (const typed of [svg, `url('${svg}')`, `url("data:image/svg+xml;base64,PHN2Zy8+")`]) {
      const url = urlOf(typed);
      const image = { type: "image" as const, url, size: "", position: "", repeat: "" };
      const [[, value]] = maskChanges([image], () => "") as [[string, string]];
      expect(parseMask(value), typed).toEqual([image]);
      if (typeof CSS !== "undefined" && typeof CSS.supports === "function") expect(CSS.supports("mask-image", value)).toBe(true);
    }
  });
});

describe("a fade's end opacities", () => {
  it("an end that isn't fully clear (or a start not fully shown) reads into the fade, and back the same", () => {
    const end = "linear-gradient(to bottom, black 50%, rgb(0 0 0 / 30%))";
    expect(parseMask(end)).toEqual([{ type: "linear", direction: "to bottom", angle: "", from: "50%", to: "", toOpacity: "30%" }]);
    expect(formatMask(parseMask(end) as never)).toBe(end);
    const both = "radial-gradient(rgb(0 0 0 / 80%) 20%, rgb(0 0 0 / 10%))";
    expect(parseMask(both)).toEqual([{ type: "radial", at: "center", from: "20%", to: "", fromOpacity: "80%", toOpacity: "10%" }]);
    expect(formatMask(parseMask(both) as never)).toBe(both);
  });

  it("the page's other ways: rgba with a fraction, white; usual ends left out; two solid stops aren't a fade", () => {
    expect(parseMask("linear-gradient(black, rgba(0, 0, 0, 0.25))")?.[0]).toMatchObject({ toOpacity: "25%" });
    expect(parseMask("linear-gradient(rgb(255 255 255 / 50%), transparent)")?.[0]).toMatchObject({ fromOpacity: "50%" });
    expect(parseMask("linear-gradient(black, transparent)")?.[0]).not.toHaveProperty("toOpacity");
    // Ends equally opaque: still a fade (to-opacity dragged up to 100%), written back the same.
    expect(parseMask("linear-gradient(to bottom, black 50%, black)")?.[0]).toMatchObject({ type: "linear", from: "50%", toOpacity: "100%" });
    expect(formatMask(parseMask("linear-gradient(to bottom, black 50%, black)") as never)).toBe("linear-gradient(to bottom, black 50%, black)");
    expect(parseMask("linear-gradient(black, rgb(255 0 0 / 50%))")?.[0]).toMatchObject({ type: "custom" });
  });

  it("both edges of an axis stay one mask only with the same opacities", () => {
    const x = (o: string) => `linear-gradient(to right, black 70%, ${o}), linear-gradient(to left, black 70%, ${o})`;
    expect(parseMask(x("rgb(0 0 0 / 20%)"))).toHaveLength(1);
    expect(parseMask("linear-gradient(to right, black 70%, rgb(0 0 0 / 20%)), linear-gradient(to left, black 70%, transparent)")).toHaveLength(2);
  });
});
