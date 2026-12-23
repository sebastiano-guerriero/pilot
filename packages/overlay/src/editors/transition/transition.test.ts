import { GLASS_SETTINGS } from "../glass/glass.ts";
import { describe, expect, it } from "vitest";
import { formatShorthand, newItem, parseEasing, parsePropertyName, parseShorthand, parseTime, parseTransitionProperty, stepTime } from "./transition.ts";

describe("transition's lists", () => {
  it("reads the properties as chips: none on its own, nothing set as null", () => {
    expect(parseTransitionProperty("opacity, transform")).toEqual(["opacity", "transform"]);
    expect(parseTransitionProperty("none")).toBe("none");
    expect(parseTransitionProperty("")).toBeNull();
  });

  it("the shorthand's transitions: each its property, then its own timing; written back the same way", () => {
    expect(parseShorthand("opacity 300ms ease-out, transform 0.2s 50ms")).toEqual([
      { name: "opacity", duration: "300ms", easing: "ease-out", delay: "", behavior: "" },
      { name: "transform", duration: "0.2s", easing: "", delay: "50ms", behavior: "" },
    ]);
    // No property named: all.
    expect(parseShorthand("0.2s")?.[0]).toMatchObject({ name: "all", duration: "0.2s" });
    expect(parseShorthand("none")).toBe("none");
    expect(parseShorthand("")).toBeNull();
    expect(parseShorthand("var(--transition)")).toBeNull();
    // A delay needs a duration before it.
    expect(formatShorthand([{ name: "opacity", duration: "", easing: "", delay: "50ms", behavior: "" }])).toBe("opacity 0s 50ms");
    expect(formatShorthand(parseShorthand("opacity 300ms cubic-bezier(0, 0, 0.58, 1), --x 1s") as never)).toBe(
      "opacity 300ms cubic-bezier(0, 0, 0.58, 1), --x 1s",
    );
  });
});

describe("transition's values", () => {
  it("times: a bare number is ms; a delay may be negative, a duration not", () => {
    expect(parseTime("transition-duration", "300")).toBe("300ms");
    expect(parseTime("transition-duration", "0.3S")).toBe("0.3s");
    expect(parseTime("transition-duration", "-100")).toBeNull();
    expect(parseTime("transition-delay", "-100ms")).toBe("-100ms");
    expect(parseTime("transition-duration", "fast")).toBeNull();
  });

  it("steps 10ms (0.1s in seconds), never below 0 but for a delay", () => {
    expect(stepTime("transition-duration", "150ms", 1)).toBe("160ms");
    expect(stepTime("transition-duration", "0.3s", 10)).toBe("1.3s");
    expect(stepTime("transition-duration", "", -1)).toBe("0ms");
    expect(stepTime("transition-delay", "", -1)).toBe("-10ms");
  });

  it("a custom property's name keeps its case; keywords aren't names", () => {
    expect(parsePropertyName("Grid-Template-Rows")).toBe("grid-template-rows");
    expect(parsePropertyName("--Progress")).toBe("--Progress");
    expect(parsePropertyName("none")).toBeNull();
    expect(parsePropertyName("two words")).toBeNull();
    expect(parseEasing("cubic-bezier(0.4,  0, 0.2, 1)")).toBe("cubic-bezier(0.4, 0, 0.2, 1)");
  });
});

describe("progressive blur in the property select", () => {
  it("as glass: one, written as each of its settings, read back as one beside glass's", () => {
    const item = (name: string) => ({ name, duration: "300ms", easing: "", delay: "", behavior: "" });
    const written = formatShorthand([item("glass"), item("progressive-blur"), item("opacity")]);
    expect(written).toContain("--progressive-blur-to-blur 300ms");
    expect(parseShorthand(written)).toEqual([item("glass"), item("progressive-blur"), item("opacity")]);
  });
});

describe("glass in the property select", () => {
  const glass = { name: "glass", duration: "300ms", easing: "ease-out", delay: "", behavior: "" };

  it("is written as every glass setting, with the same timing", () => {
    const written = formatShorthand([glass]);
    expect(written.split(", ")).toHaveLength(GLASS_SETTINGS.length);
    expect(written).toContain("--glass-angle 300ms ease-out");
    expect(written).not.toMatch(/(^|, )glass /);
  });

  it("is read back as one, among the others, in any order", () => {
    const shuffled = [...GLASS_SETTINGS].reverse().map((s) => `${s.property} 300ms ease-out`).join(", ");
    expect(parseShorthand(`opacity 150ms, ${shuffled}`)).toEqual([{ name: "opacity", duration: "150ms", easing: "", delay: "", behavior: "" }, glass]);
    expect(parseShorthand(formatShorthand([glass]))).toEqual([glass]);
  });

  it("stays as it is when only some settings transition, or their timings differ", () => {
    expect(parseShorthand("--glass-angle 300ms")).toEqual([{ name: "--glass-angle", duration: "300ms", easing: "", delay: "", behavior: "" }]);
    const uneven = GLASS_SETTINGS.map((s, i) => `${s.property} ${i ? 300 : 200}ms`).join(", ");
    expect((parseShorthand(uneven) as unknown[]).length).toBe(GLASS_SETTINGS.length);
  });
});

describe("a transition added", () => {
  const item = (name: string, duration: string, easing = "", delay = "") => ({ name, duration, easing, delay, behavior: "" });

  it("takes the last one's duration and easing, not its delay", () => {
    expect(newItem([item("opacity", "150ms"), item("translate", "300ms", "ease-out", "50ms")], "scale", false)).toEqual(
      item("scale", "300ms", "ease-out"),
    );
  });

  it("the first: Tailwind's 150ms, none under a duration row; after one with no duration, the same", () => {
    expect(newItem([], "opacity", false)).toEqual(item("opacity", "150ms"));
    expect(newItem([], "opacity", true)).toEqual(item("opacity", ""));
    expect(newItem([item("opacity", "", "ease-in")], "scale", false)).toEqual(item("scale", "150ms", "ease-in"));
  });

  it("not the last one's behavior: allow-discrete is its property's", () => {
    expect(newItem([{ ...item("display", "200ms"), behavior: "allow-discrete" }], "opacity", false).behavior).toBe("");
  });
});
