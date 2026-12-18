import { describe, expect, it } from "vitest";
import { asType, type BgLayer, fileName, formatBackground, impliedPositions, layerText, NEW_LAYER, NEW_NOISE, NEW_STOPS, noiseOf, noiseUrl, parseBackground, placeStop, withStop } from "./background.ts";

/** The layers of a value that has some (not none, not nothing). */
const layersOf = (value: string): BgLayer[] => {
  const layers = parseBackground(value);
  if (!Array.isArray(layers)) throw new Error(`no layers in ${value}`);
  return layers;
};

describe("parseBackground", () => {
  it("reads nothing, none, and a url however it's quoted", () => {
    expect(parseBackground("")).toBeNull();
    expect(parseBackground("none")).toBe("none");
    for (const v of ['url("/a b.png")', "url('/a b.png')"]) expect(parseBackground(v)).toEqual([{ type: "image", url: "/a b.png" }]);
    expect(parseBackground("url(/a.png)")).toEqual([{ type: "image", url: "/a.png" }]);
    expect(parseBackground('url("")')).toEqual([{ type: "image", url: "" }]);
  });

  it("reads linear gradients with a side, a corner in any order, an angle, or none (to bottom), and their stops", () => {
    expect(parseBackground("linear-gradient(to right top, red, blue 80%)")).toEqual([
      {
        type: "linear-gradient",
        direction: "to top right",
        angle: "",
        stops: [
          { color: "red", position: "" },
          { color: "blue", position: "80%" },
        ],
        space: "",
        hue: "",
      },
    ]);
    expect(parseBackground("linear-gradient(45deg, #000 0%, rgb(0 0 0 / 50%) 50%, var(--brand))")).toEqual([
      {
        type: "linear-gradient",
        direction: "angle",
        angle: "45deg",
        stops: [
          { color: "#000", position: "0%" },
          { color: "rgb(0 0 0 / 50%)", position: "50%" },
          { color: "var(--brand)", position: "" },
        ],
        space: "",
        hue: "",
      },
    ]);
    expect(parseBackground("linear-gradient(red, blue)")).toMatchObject([{ type: "linear-gradient", direction: "to bottom" }]);
  });

  it("reads radial gradients centered or at a position", () => {
    expect(parseBackground("radial-gradient(red, blue)")).toMatchObject([{ type: "radial-gradient", at: "center" }]);
    expect(parseBackground("radial-gradient(at left top, red, blue)")).toMatchObject([{ type: "radial-gradient", at: "top left" }]);
  });

  it("keeps what it doesn't write as custom layers: shapes, hints, Tailwind's stops variable, conic, image-set", () => {
    for (const layer of [
      "radial-gradient(circle, red, blue)",
      "radial-gradient(closest-side at top, red, blue)",
      "linear-gradient(red, 30%, blue)",
      "linear-gradient(red 10% 20%, blue)",
      "linear-gradient(var(--tw-gradient-stops))",
      // Interpolations it doesn't write: another space, a hue on a space without one.
      "linear-gradient(to right in lab, red, blue)",
      "linear-gradient(in srgb longer hue, red, blue)",
      "conic-gradient(red, blue)",
      'image-set("a.png" 1x)',
    ]) {
      expect(parseBackground(layer), layer).toEqual([{ type: "custom", text: layer }]);
    }
  });

  it("reads and writes the interpolation, before or after the direction or the center, a hue only in a polar space", () => {
    expect(parseBackground("linear-gradient(to right in oklch longer hue, red, blue)")).toMatchObject([
      { type: "linear-gradient", direction: "to right", space: "oklch", hue: "longer" },
    ]);
    expect(parseBackground("linear-gradient(in OKLab 45deg, red, blue)")).toMatchObject([{ direction: "angle", angle: "45deg", space: "oklab", hue: "" }]);
    expect(parseBackground("linear-gradient(in hsl, red, blue)")).toMatchObject([{ direction: "to bottom", space: "hsl" }]);
    expect(parseBackground("radial-gradient(in srgb, red, blue)")).toMatchObject([{ type: "radial-gradient", at: "center", space: "srgb" }]);
    expect(parseBackground("radial-gradient(at top in oklch decreasing hue, red, blue)")).toMatchObject([{ at: "top", space: "oklch", hue: "decreasing" }]);
    // Written back after the line, the way Tailwind writes it (`to right in oklab`); none when it's the default.
    for (const css of [
      "linear-gradient(to right in oklch longer hue, red, blue)",
      "linear-gradient(45deg in srgb, red, blue)",
      "radial-gradient(in hsl increasing hue, red, blue)",
      "radial-gradient(at top in oklab, red, blue)",
      "linear-gradient(to bottom, red, blue)",
    ]) {
      expect(formatBackground(layersOf(css)), css).toBe(css);
    }
    // A hue left on a space without one isn't written.
    const [layer] = layersOf("linear-gradient(to right in oklch longer hue, red, blue)");
    expect(layerText({ ...(layer as BgLayer & { space: string }), space: "oklab" } as BgLayer)).toBe("linear-gradient(to right in oklab, red, blue)");
  });

  it("reads several layers, each on its own", () => {
    expect(layersOf('linear-gradient(red, blue), url("a.png")').map((l) => l.type)).toEqual(["linear-gradient", "image"]);
  });
});

describe("formatBackground", () => {
  it("writes back what it reads", () => {
    for (const v of [
      'url("/images/hero.jpg")',
      "linear-gradient(to top right, red, blue 80%)",
      "linear-gradient(45deg, #000 0%, #fff)",
      "radial-gradient(red, blue)",
      "radial-gradient(at top left, red 10%, blue)",
      'linear-gradient(to bottom, #000000, #ffffff), url("a.png")',
    ]) {
      const layers = parseBackground(v);
      expect(layers && formatBackground(layers), v).toBe(v);
    }
    expect(formatBackground("none")).toBe("none");
  });

  it("quotes urls, escaping their quotes", () => {
    expect(layerText({ type: "image", url: 'a"b.png' })).toBe('url("a\\"b.png")');
  });

  it("writes a new layer as an image with no url yet", () => {
    expect(layerText(NEW_LAYER)).toBe('url("")');
  });
});

describe("asType", () => {
  const gradient = layersOf("linear-gradient(to right, red, blue)")[0] as BgLayer;
  it("keeps a gradient's stops between linear and radial (and its interpolation), and starts custom from the layer's CSS", () => {
    expect(layerText(asType(gradient, "radial-gradient") as BgLayer)).toBe("radial-gradient(red, blue)");
    const blended = layersOf("linear-gradient(to right in oklch longer hue, red, blue)")[0] as BgLayer;
    expect(layerText(asType(blended, "radial-gradient") as BgLayer)).toBe("radial-gradient(in oklch longer hue, red, blue)");
    expect(asType(gradient, "custom")).toEqual({ type: "custom", text: "linear-gradient(to right, red, blue)" });
    expect(asType(gradient, "image")).toEqual({ type: "image", url: "" });
    expect(asType(gradient, "none")).toBe("none");
  });
});

describe("helpers", () => {
  it("names an image by its file", () => {
    expect(fileName("/images/hero.jpg?v=2")).toBe("hero.jpg");
    expect(fileName("https://example.com/a/b.png")).toBe("b.png");
  });

  it("adds a stop as a copy of the last one, at the end", () => {
    expect(withStop([{ color: "red", position: "" }, { color: "blue", position: "80%" }]).at(-1)).toEqual({ color: "blue", position: "" });
  });
});

describe("placeStop", () => {
  const colors = (s: { color: string; position: string }[]) => s.map((x) => `${x.color} ${x.position}`.trim());
  const list = () => [
    { color: "a", position: "" },
    { color: "b", position: "50%" },
    { color: "c", position: "" },
    { color: "d", position: "" },
    { color: "e", position: "" },
  ];
  it("moves a stop typed out of order to where it falls, the empty ones staying the browser's", () => {
    // c at 20%: before b (50%).
    expect(colors(placeStop(list(), 2, "20%"))).toEqual(["a", "c 20%", "b 50%", "d", "e"]);
    // d at 10%: before b, past c (left to the browser).
    expect(colors(placeStop(list(), 3, "10%"))).toEqual(["a", "d 10%", "b 50%", "c", "e"]);
    // b at 90%: c and d, left to the browser, follow it (between 90% and 100%): b stays.
    expect(colors(placeStop(list(), 1, "90%"))).toEqual(["a", "b 90%", "c", "d", "e"]);
    // Past the end, and before the start.
    expect(colors(placeStop(list(), 1, "120%"))).toEqual(["a", "c", "d", "e", "b 120%"]);
    expect(colors(placeStop(list(), 4, "-10%"))).toEqual(["e -10%", "a", "b 50%", "c", "d"]);
  });
  it("keeps a stop in its row where it fits, the first one at 30% included", () => {
    expect(colors(placeStop(list(), 2, "60%"))).toEqual(["a", "b 50%", "c 60%", "d", "e"]);
    expect(colors(placeStop(list(), 0, "30%"))).toEqual(["a 30%", "b 50%", "c", "d", "e"]);
  });
  it("moves only for a percentage, past only stops it can compare", () => {
    expect(colors(placeStop(list(), 2, "20px"))).toEqual(["a", "b 50%", "c 20px", "d", "e"]);
    expect(colors(placeStop(list(), 2, ""))).toEqual(["a", "b 50%", "c", "d", "e"]);
    const mixed = [{ color: "a", position: "" }, { color: "b", position: "40px" }, { color: "c", position: "" }];
    // b in px can't be told apart from c's 5%: c stays.
    expect(colors(placeStop(mixed, 2, "5%"))).toEqual(["a", "b 40px", "c 5%"]);
  });
});

describe("impliedPositions", () => {
  const stops = (...positions: string[]) => positions.map((position) => ({ color: "red", position }));
  it("says where the browser puts stops with no position: 0%, 100%, and evenly between placed ones", () => {
    expect(impliedPositions(stops("", ""))).toEqual(["0%", "100%"]);
    expect(impliedPositions(stops("", "", "", ""))).toEqual(["0%", "33.33%", "66.67%", "100%"]);
    expect(impliedPositions(stops("", "20%", "", "", "80%"))).toEqual(["0%", "", "40%", "60%", ""]);
  });

  it("can't say next to a stop placed in px or by a variable", () => {
    expect(impliedPositions(stops("10px", "", "100%"))).toEqual(["", "", ""]);
    expect(impliedPositions(stops("", "var(--p)"))).toEqual(["0%", ""]);
  });
});

describe("noise", () => {
  it("a new one is the owner's look: fine grain, gray, faint; its CSS reads back as the same noise", () => {
    const noise = asType("none", "noise");
    expect(noise).toEqual({ type: "noise", grain: 0.8, opacity: 20, saturation: 0 });
    const css = formatBackground([noise as BgLayer]);
    expect(css).toContain("baseFrequency='0.8'");
    expect(css).toContain("values='0'");
    expect(css).toContain("opacity='0.2'");
    // `#` in a data URI is a fragment: written as %23.
    expect(css).toContain("url(%23n)");
    expect(parseBackground(css)).toEqual([noise]);
  });

  it("its values round-trip, with others layers around it", () => {
    const noise: BgLayer = { type: "noise", grain: 0.35, opacity: 22.5, saturation: 140 };
    const layers: BgLayer[] = [noise, { type: "image", url: "/a.png" }];
    expect(parseBackground(formatBackground(layers))).toEqual(layers);
  });

  it("the same SVG written another way (double quotes, escaped, spaced) is noise; anything else an image", () => {
    const svg = noiseUrl(NEW_NOISE).replace("data:image/svg+xml,", "");
    const doubled = svg.replace(/'/g, '"');
    expect(noiseOf(`data:image/svg+xml;utf8,${doubled}`)).toEqual(NEW_NOISE);
    expect(noiseOf(`data:image/svg+xml,${svg.replace(/</g, "%3C").replace(/>/g, "%3E")}`)).toEqual(NEW_NOISE);
    expect(noiseOf(`data:image/svg+xml,${svg.replace("><filter", ">\n  <filter")}`)).toEqual(NEW_NOISE);
    // More than Pilot writes (octaves): the page's own, an image Pilot leaves as it is.
    const octaves = noiseUrl(NEW_NOISE).replace("stitchTiles", "numOctaves='3' stitchTiles");
    expect(noiseOf(octaves)).toBeNull();
    expect(parseBackground(`url("${octaves}")`)).toEqual([{ type: "image", url: octaves }]);
  });
});

describe("an eased gradient", () => {
  it("is written with the easing's stops between the designer's, mixed in its space, and reads back as them and the easing", () => {
    for (const layer of [
      { type: "linear-gradient", direction: "to right", angle: "", stops: NEW_STOPS, space: "", hue: "", easing: "cubic-bezier(0.42, 0, 0.58, 1)" },
      { type: "linear-gradient", direction: "to bottom", angle: "", stops: [{ color: "oklch(0.7 0.2 20)", position: "" }, { color: "#2563eb", position: "80%" }], space: "", hue: "", easing: "cubic-bezier(0, 0, 0.58, 1)" },
      { type: "radial-gradient", at: "top", stops: [{ color: "red", position: "" }, { color: "white", position: "" }, { color: "blue", position: "" }], space: "oklch", hue: "longer", easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
    ] as BgLayer[]) {
      const value = formatBackground([layer]);
      expect(value).toContain("color-mix(");
      expect(parseBackground(value), value).toEqual([layer]);
    }
  });

  it("mixes in sRGB with the browser's legacy colors and no space named, in oklab with any other, as CSS blends them", () => {
    expect(formatBackground([{ type: "linear-gradient", direction: "to right", angle: "", stops: NEW_STOPS, space: "", hue: "", easing: "cubic-bezier(0.42, 0, 1, 1)" }])).toContain(
      "color-mix(in srgb, #ffffff ",
    );
    expect(
      formatBackground([
        { type: "linear-gradient", direction: "to right", angle: "", stops: [{ color: "oklch(0 0 0)", position: "" }, NEW_STOPS[1]!], space: "", hue: "", easing: "cubic-bezier(0.42, 0, 1, 1)" },
      ]),
    ).toContain("color-mix(in oklab, #ffffff ");
  });

  it("linear writes the stops as they are; another type keeps the easing", () => {
    const layer: BgLayer = { type: "linear-gradient", direction: "to right", angle: "", stops: NEW_STOPS, space: "", hue: "", easing: "cubic-bezier(0.42, 0, 1, 1)" };
    expect(formatBackground([{ ...layer, easing: "linear" }])).toBe("linear-gradient(to right, #000000, #ffffff)");
    expect(asType(layer, "radial-gradient")).toMatchObject({ easing: "cubic-bezier(0.42, 0, 1, 1)" });
  });
});
