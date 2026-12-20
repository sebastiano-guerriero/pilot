import { describe, expect, it } from "vitest";
import { parseValue } from "../../css/values.ts";
import { formatInset, parseInset } from "./inset.ts";

describe("clip-path inset()", () => {
  it("reads its sides and its radius, four each, CSS's way; zeros as none", () => {
    expect(parseInset("inset(10px)")).toEqual({ sides: ["10px", "10px", "10px", "10px"], radius: ["", "", "", ""] });
    expect(parseInset("inset(0 0 20% 0 round 12px)")).toEqual({ sides: ["", "", "20%", ""], radius: ["12px", "12px", "12px", "12px"] });
    expect(parseInset("inset(1px 2px round 4px 0)")).toEqual({ sides: ["1px", "2px", "1px", "2px"], radius: ["4px", "", "4px", ""] });
    expect(parseInset("inset(1px 2px 3px)")?.sides).toEqual(["1px", "2px", "3px", "2px"]);
  });

  it("variables and math are values like any other", () => {
    expect(parseInset("inset(var(--space-2) calc(1rem + 2px) round var(--radius-md))")).toEqual({
      sides: ["var(--space-2)", "calc(1rem + 2px)", "var(--space-2)", "calc(1rem + 2px)"],
      radius: ["var(--radius-md)", "var(--radius-md)", "var(--radius-md)", "var(--radius-md)"],
    });
  });

  it("isn't one with an elliptical radius, a box after it, or another shape", () => {
    for (const v of ["inset(10px round 4px / 8px)", "inset(10px) padding-box", "circle()", "inset()", "inset(1px 2px 3px 4px 5px)"]) {
      expect(parseInset(v), v).toBeNull();
    }
  });

  it("writes the fewest values, a zero as 0, and round only with a radius", () => {
    expect(formatInset({ sides: ["10px", "10px", "10px", "10px"], radius: ["", "", "", ""] })).toBe("inset(10px)");
    expect(formatInset({ sides: ["", "", "20%", ""], radius: ["12px", "12px", "12px", "12px"] })).toBe("inset(0 0 20% round 12px)");
    expect(formatInset({ sides: ["1px", "2px", "1px", "2px"], radius: ["4px", "", "4px", ""] })).toBe("inset(1px 2px round 4px 0)");
    expect(formatInset({ sides: ["", "", "", ""], radius: ["", "", "", ""] })).toBe("inset(0)");
    // As the clip kind writes it, and back.
    const v = "inset(var(--space-2) 0 round var(--radius-md))";
    expect(parseValue("clip-path", v)).toBe(v);
    expect(formatInset(parseInset(v) as never)).toBe(v);
  });
});
