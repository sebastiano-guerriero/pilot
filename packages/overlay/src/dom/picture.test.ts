// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { backdrop, inRange, inWeight } from "./picture.ts";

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

describe("what's under the picture: what's behind the element on the page", () => {
  it("its ancestors' backgrounds from the first opaque one up, not its own (a glass's tint)", () => {
    document.body.innerHTML = `<div style="background-color: rgb(9, 9, 11)"><ul style="background-color: rgba(255, 0, 0, 0.5)"><li><button style="background-color: rgba(255, 255, 255, 0.09)"></button></li></ul></div>`;
    expect(backdrop(document.querySelector("button") as Element)).toEqual(["rgb(9, 9, 11)", "rgba(255, 0, 0, 0.5)"]);
  });

  it("the page's white under translucent ones, with nothing opaque behind", () => {
    document.body.innerHTML = `<p style="background-color: rgba(0, 0, 0, 0.2)"><span></span></p>`;
    expect(backdrop(document.querySelector("span") as Element)).toEqual(["#fff", "rgba(0, 0, 0, 0.2)"]);
  });
});
