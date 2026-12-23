import { describe, expect, it } from "vitest";
import { KEYWORD_CURVES } from "../transition/easing.ts";
import { EASE_STEPS, easedColorStops, easedSamples, easingOfStops, fitEasing, gradientCurve, placedPositions, positionAt, progressOf } from "./easing.ts";

const rounded = (points: Array<[number, number]>) => points.map(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(3))] as [number, number]);

describe("easing a gradient", () => {
  it("linear, or none, has no curve: the gradient's two stops as CSS draws them", () => {
    expect(gradientCurve(undefined)).toBeNull();
    expect(gradientCurve("linear")).toBeNull();
    expect(gradientCurve("cubic-bezier(0, 0, 1, 1)")).toBeNull();
    expect(gradientCurve("ease-in-out")).toEqual(KEYWORD_CURVES["ease-in-out"]);
  });

  it("is the curve sampled at even steps, from (0, 0) to (1, 1)", () => {
    const samples = easedSamples(KEYWORD_CURVES["ease-in-out"]);
    expect(samples).toHaveLength(EASE_STEPS + 1);
    expect(samples[0]).toEqual([0, 0]);
    expect(samples[EASE_STEPS]).toEqual([1, 1]);
    expect(samples[6]?.[0]).toBeCloseTo(0.5);
  });

  it("reads back as the curve it samples, from rounded stops", () => {
    for (const easing of ["cubic-bezier(0.37, 0, 0.63, 1)", "cubic-bezier(0.42, 0, 0.58, 1)", "cubic-bezier(0.65, 0, 0.35, 1)", "cubic-bezier(0.2, 0.6, 0.4, 1)"]) {
      const curve = gradientCurve(easing);
      expect(fitEasing(rounded(easedSamples(curve!))), easing).toBe(easing);
    }
  });

  it("stops spaced otherwise read back when they're on eased's curve or a CSS keyword's", () => {
    const points: Array<[number, number]> = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1].map((x) => [x, x === 0 || x === 1 ? x : NaN]);
    const curve = KEYWORD_CURVES["ease-out"];
    // y of ease-out at those x, by sampling finely.
    const fine = easedSamples(curve, 2000);
    const at = (x: number) => fine.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best))[1];
    expect(fitEasing(points.map(([x]) => [x, at(x)]))).toBe("cubic-bezier(0, 0, 0.58, 1)");
  });

  it("stops on a line are linear; stops on no curve, or too few, aren't eased", () => {
    expect(fitEasing([0, 0.25, 0.5, 0.75, 1].map((x) => [x, x]))).toBe("linear");
    expect(
      fitEasing([
        [0, 0],
        [0.2, 0.9],
        [0.4, 0.1],
        [0.6, 0.8],
        [1, 1],
      ]),
    ).toBeNull();
    expect(
      fitEasing([
        [0, 0],
        [0.5, 0.2],
        [1, 1],
      ]),
    ).toBeNull();
  });

  it("puts a stop between two positions: in their unit, or with CSS math when they differ, and reads it back", () => {
    expect(positionAt("0%", "100%", 0.2744)).toBe("27.44%");
    expect(positionAt("20px", "100px", 0.5)).toBe("60px");
    expect(positionAt("0%", "80px", 0.5)).toBe("40px");
    expect(positionAt("20px", "100%", 0.5)).toBe("calc(20px + (100% - 20px) * 0.5)");
    expect(progressOf("27.44%", "0%", "100%")).toBeCloseTo(0.2744);
    expect(progressOf("40px", "0%", "80px")).toBeCloseTo(0.5);
    expect(progressOf("calc(20px + (100% - 20px) * 0.5)", "20px", "100%")).toBe(0.5);
    expect(progressOf("var(--x)", "0%", "100%")).toBeNull();
  });
});

describe("easing a gradient's color stops", () => {
  const two = [
    { color: "#f43f5e", position: "" },
    { color: "#2563eb", position: "" },
  ];

  it("puts the easing's stops between each two, mixed in the gradient's space, the designer's stops as they were", () => {
    const eased = easedColorStops(two, "ease-in-out", "in oklab");
    expect(eased).toHaveLength(13);
    expect(eased[0]).toEqual(two[0]);
    expect(eased[12]).toEqual(two[1]);
    expect(eased[1]).toEqual({ color: "color-mix(in oklab, #2563eb 1.97%, #f43f5e)", position: "9.99%" });
    expect(easedColorStops(two, "linear", "in oklab")).toEqual(two);
  });

  it("places stops CSS spreads, as CSS does: the first at 0%, the last at 100%, the others evenly between", () => {
    expect(placedPositions([{ color: "a", position: "" }, { color: "b", position: "" }, { color: "c", position: "" }])).toEqual(["0%", "50%", "100%"]);
    expect(placedPositions([{ color: "a", position: "20%" }, { color: "b", position: "" }, { color: "c", position: "" }, { color: "d", position: "80%" }])).toEqual([
      "20%",
      "40%",
      "60%",
      "80%",
    ]);
  });

  it("reads back as the designer's stops and the easing, with three stops, positions and variables", () => {
    for (const [stops, easing, space] of [
      [two, "cubic-bezier(0, 0, 0.58, 1)", "in srgb"],
      [[{ color: "var(--brand)", position: "10%" }, { color: "white", position: "" }, { color: "rgb(0, 0, 0)", position: "90%" }], "cubic-bezier(0.37, 0, 0.63, 1)", "in oklch longer hue"],
      [[{ color: "black", position: "24px" }, { color: "transparent", position: "" }], "cubic-bezier(0.2, 0.6, 0.4, 1)", "in srgb"],
    ] as const) {
      const eased = easedColorStops(stops, easing, space);
      expect(easingOfStops(eased, space), easing).toEqual({ stops, easing });
    }
  });

  it("reads back as browsers rewrite it with plain colors: both percentages, none at 50%, no `in oklab`", () => {
    const stops = [{ color: "rgb(49, 46, 129)", position: "" }, { color: "rgb(244, 63, 94)", position: "" }];
    for (const space of ["in srgb", "in oklab"]) {
      const eased = easedColorStops(stops, "ease-in-out", space).map(({ color, position }) => {
        const m = /^color-mix\((in \w+), (.+) ([\d.]+)%, (.+)\)$/.exec(color);
        if (!m) return { color, position };
        const y = Number(m[3]);
        const mixed = y === 50 ? `${m[2]}, ${m[4]}` : `${m[2]} ${y}%, ${m[4]} ${Number((100 - y).toFixed(2))}%`;
        return { color: `color-mix(${m[1] === "in oklab" ? "" : `${m[1]}, `}${mixed})`, position };
      });
      expect(eased[6]?.color).toBe(space === "in oklab" ? "color-mix(rgb(244, 63, 94), rgb(49, 46, 129))" : "color-mix(in srgb, rgb(244, 63, 94), rgb(49, 46, 129))");
      expect(easingOfStops(eased, space)).toEqual({ stops, easing: "cubic-bezier(0.42, 0, 0.58, 1)" });
    }
  });

  it("stops of the gradient's own, color-mix()es too, aren't read as eased", () => {
    expect(easingOfStops(two, "in srgb")).toBeNull();
    const eased = easedColorStops(two, "ease-in", "in oklab");
    expect(easingOfStops(eased, "in srgb")).toBeNull();
    expect(easingOfStops([two[0]!, { color: "color-mix(in srgb, red 50%, blue)", position: "50%" }, two[1]!], "in srgb")).toBeNull();
  });
});
