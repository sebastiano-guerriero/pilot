// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { colorKey, offSystem, splitTop } from "./designSystem.ts";

const target = { selector: "button", path: "button", tag: "button", classes: ["btn"] };
const version = (changes: Array<{ property: string; value: string }>) => ({ name: "A", changes: changes.map((c) => ({ element: 1, ...c })) });

describe("a version's values against the design system", () => {
  it("tokens are the system's when each is the project's: the page's, the theme's, or Tailwind's defaults in a Tailwind project", () => {
    const theme = { tokens: [{ name: "--radius-3xl", value: "1.5rem" }], tailwind: true };
    const off = offSystem(
      [
        version([
          { property: "border-radius", value: "var(--radius-3xl, 1.5rem)" },
          { property: "color", value: "var(--color-violet-900, #4c1d95)" },
          { property: "padding", value: "calc(var(--spacing) * 4)" },
        ]),
        version([{ property: "box-shadow", value: "0 1px 2px var(--brand-glow, #f0f)" }]),
      ],
      [target],
      theme,
    );
    // The first: all the system's. The second: a variable that's nobody's.
    expect(off).toEqual({ "1": ["`box-shadow: 0 1px 2px var(--brand-glow, #f0f)` on the `button.btn`"] });
    // Without Tailwind, its palette isn't anyone's.
    expect(Object.keys(offSystem([version([{ property: "color", value: "var(--color-violet-900)" }])], [target], { tokens: [] }))).toEqual(["0"]);
  });

  it("Tailwind's default font names aren't the project's unless it has them: a serif a sans project never set is new", () => {
    const off = offSystem([version([{ property: "font-family", value: "var(--font-serif, Georgia, serif)" }, { property: "font-weight", value: "var(--font-weight-medium, 500)" }])], [target], { tokens: [{ name: "--font-sans", value: "Inter, sans-serif" }], tailwind: true });
    expect(off).toEqual({ "0": ["`font-family: var(--font-serif, Georgia, serif)` on the `button.btn`"] });
    expect(offSystem([version([{ property: "font-family", value: "var(--font-sans)" }])], [target], { tokens: [{ name: "--font-sans", value: "Inter" }] })).toEqual({});
  });

  it("a token with other values around it is judged whole: Georgia before the project's serif is a new typeface", () => {
    const theme = { tokens: [{ name: "--font-serif", value: "Lora, serif" }] };
    expect(Object.keys(offSystem([version([{ property: "font-family", value: "Georgia, var(--font-serif), serif" }])], [target], theme))).toEqual(["0"]);
  });

  it("keywords, zero and percentages always are; what has no scale isn't judged", () => {
    const off = offSystem(
      [
        version([
          { property: "box-shadow", value: "none" },
          { property: "margin", value: "0 auto" },
          { property: "width", value: "317px" },
          { property: "display", value: "grid" },
          { property: "border-radius", value: "50%" },
        ]),
      ],
      [target],
    );
    expect(off).toEqual({});
  });

  it("a color is compared by its sRGB channels, whatever its opacity (a token at 10% is the token)", () => {
    expect(colorKey("color(srgb 0.499887 0.133781 0.996057 / 0.1)")).toBe("0.50,0.13,1.00");
    expect(colorKey("rgba(127, 34, 254, 0.5)")).toBe(colorKey("color(srgb 0.499887 0.133781 0.996057)"));
    expect(colorKey("oklab(0.5 0.1 0.1)")).toBeNull();
    expect(colorKey(null)).toBeNull();
  });

  it("splits a value at its top level only", () => {
    expect(splitTop("8px  calc(1px + 2px) var(--a, 3px)")).toEqual(["8px", "calc(1px + 2px)", "var(--a, 3px)"]);
  });
});
