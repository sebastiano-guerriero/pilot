import { describe, expect, it } from "vitest";
import { inRange, inWeight } from "./picture.ts";

describe("the picture's fonts: only the faces it uses", () => {
  it("a unicode-range with one of its characters", () => {
    const codes = [..."Hi"].map((c) => c.codePointAt(0) as number);
    expect(inRange("U+0000-00FF, U+0131", codes)).toBe(true);
    expect(inRange("U+0400-045F", codes)).toBe(false);
    expect(inRange("U+00??", codes)).toBe(true);
    expect(inRange("", codes)).toBe(true);
  });

  it("a weight, or a weight range, it uses", () => {
    expect(inWeight("700", new Set([400, 700]))).toBe(true);
    expect(inWeight("bold", new Set([400]))).toBe(false);
    expect(inWeight("100 900", new Set([650]))).toBe(true);
    expect(inWeight("", new Set([400]))).toBe(true);
  });
});
