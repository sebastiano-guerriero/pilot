import { describe, expect, it } from "vitest";
import { evaluateMath } from "./math.ts";

describe("evaluateMath: the owner's case", () => {
  it("400px, a space, + 80 → 480px", () => {
    expect(evaluateMath("400px + 80")).toBe("480px");
  });
});

describe("evaluateMath: a plain number takes the value's unit", () => {
  it.each([
    ["400px + 80", "480px"],
    ["400px - 80", "320px"],
    ["80 + 400px", "480px"],
    ["100% - 20", "80%"],
    ["2rem + 0.5", "2.5rem"],
    ["1.5em - 0.25", "1.25em"],
    ["200ms + 100", "300ms"],
    ["0.3s + 0.2", "0.5s"],
    ["45deg + 15", "60deg"],
    ["10vw + 5", "15vw"],
    ["1fr + 1", "2fr"],
  ])("%s → %s", (typed, result) => expect(evaluateMath(typed)).toBe(result));

  it("the same unit on both sides", () => {
    expect(evaluateMath("400px + 80px")).toBe("480px");
    expect(evaluateMath("50% - 10%")).toBe("40%");
  });

  it("units in any case come out lowercase", () => {
    expect(evaluateMath("400PX + 80")).toBe("480px");
    expect(evaluateMath("400px + 80PX")).toBe("480px");
  });
});

describe("evaluateMath: multiplying and dividing scale the value", () => {
  it.each([
    ["400px * 2", "800px"],
    ["2 * 400px", "800px"],
    ["400px / 2", "200px"],
    ["400px * 0.5", "200px"],
    ["50% * 2", "100%"],
    ["1.5rem / 3", "0.5rem"],
  ])("%s → %s", (typed, result) => expect(evaluateMath(typed)).toBe(result));
});

describe("evaluateMath: unitless values stay unitless", () => {
  it.each([
    ["1.5 + 0.25", "1.75"],
    ["400 + 100", "500"],
    ["50 + 10", "60"],
    ["2 * 3", "6"],
    ["1 / 4", "0.25"],
    ["10 - 15", "-5"],
  ])("%s → %s", (typed, result) => expect(evaluateMath(typed)).toBe(result));
});

describe("evaluateMath: precedence and parentheses", () => {
  it("* and / before + and -", () => {
    expect(evaluateMath("400px + 80 * 2")).toBe("560px");
    expect(evaluateMath("400px - 100 / 4")).toBe("375px");
    expect(evaluateMath("10px * 2 + 5")).toBe("25px");
  });

  it("left to right at the same level", () => {
    expect(evaluateMath("100px - 20 - 30")).toBe("50px");
    expect(evaluateMath("100px / 2 / 5")).toBe("10px");
    expect(evaluateMath("100px / 2 * 5")).toBe("250px");
  });

  it("parentheses first, nested too", () => {
    expect(evaluateMath("(400px + 80) * 2")).toBe("960px");
    expect(evaluateMath("400px * (1 + 0.5)")).toBe("600px");
    expect(evaluateMath("((10 + 5) * 2)px")).toBeNull(); // a unit after `)` isn't a number's
    expect(evaluateMath("((10px + 5) * 2)")).toBe("30px");
    expect(evaluateMath("(80 + 20) + 400px")).toBe("500px");
  });

  it("a plain part worked out first still takes the unit after", () => {
    expect(evaluateMath("400px + 2 * 3")).toBe("406px");
    expect(evaluateMath("2 * 3 + 400px")).toBe("406px");
  });
});

describe("evaluateMath: signs", () => {
  it("a negative value", () => {
    expect(evaluateMath("-10px + 5")).toBe("-5px");
    expect(evaluateMath("-10px - 5")).toBe("-15px");
    expect(evaluateMath("400px - -80")).toBe("480px");
    expect(evaluateMath("400px + -80")).toBe("320px");
    expect(evaluateMath("-(10px + 5)")).toBe("-15px");
    expect(evaluateMath("400px * -1")).toBe("-400px");
  });

  it("a result of 0 is 0, never -0", () => {
    expect(evaluateMath("-5px + 5")).toBe("0px");
    expect(evaluateMath("0 * -1")).toBe("0");
  });
});

describe("evaluateMath: spaces", () => {
  it("none, or any amount, around + and *", () => {
    expect(evaluateMath("400px+80")).toBe("480px");
    expect(evaluateMath("400px-80")).toBe("320px");
    expect(evaluateMath("400px*2")).toBe("800px");
    expect(evaluateMath("400px/2")).toBe("200px");
    expect(evaluateMath("  400px   +   80  ")).toBe("480px");
    expect(evaluateMath("400px +80")).toBe("480px");
    expect(evaluateMath("400px+ 80")).toBe("480px");
  });

  it("` -80` after a value is a second, negative value (as CSS reads it), not a subtraction", () => {
    expect(evaluateMath("400px -80")).toBeNull();
    expect(evaluateMath("10px -5px")).toBeNull();
  });

  it("`- 80` and `-80` with no space before subtract", () => {
    expect(evaluateMath("400px - 80")).toBe("320px");
    expect(evaluateMath("400px-80")).toBe("320px");
    expect(evaluateMath("400px- 80")).toBe("320px");
  });
});

describe("evaluateMath: decimals", () => {
  it("rounded to 3 decimals, without float noise", () => {
    expect(evaluateMath("400px / 3")).toBe("133.333px");
    expect(evaluateMath("0.1 + 0.2")).toBe("0.3");
    expect(evaluateMath("1.1px * 3")).toBe("3.3px");
    expect(evaluateMath("2 / 3")).toBe("0.667");
  });

  it("numbers written without a leading zero", () => {
    expect(evaluateMath(".5rem + .25")).toBe("0.75rem");
  });
});

describe("evaluateMath: what doesn't come to one value", () => {
  it.each([
    ["two units added", "100% - 20px"],
    ["two units, through a plain one", "10px + 5 + 2em"],
    ["a unit times a unit", "400px * 2px"],
    ["divided by a length", "400px / 2px"],
    ["a number divided by a length", "2 / 400px"],
    ["divided by zero", "400px / 0"],
    ["divided by a zero worked out", "400px / (2 - 2)"],
  ])("%s: %s → null", (_, typed) => expect(evaluateMath(typed)).toBeNull());
});

describe("evaluateMath: nothing to work out", () => {
  it.each([
    ["a value alone", "400px"],
    ["a plain number", "80"],
    ["a negative number", "-5"],
    ["a positive sign", "+5"],
    ["in parentheses", "(400px)"],
    ["empty", ""],
    ["spaces", "   "],
  ])("%s: %j → null", (_, typed) => expect(evaluateMath(typed)).toBeNull());
});

describe("evaluateMath: not math, left as typed", () => {
  it.each([
    ["a token", "var(--space-4) + 8px"],
    ["a token's name", "--space-4 + 8"],
    ["a keyword", "auto + 10"],
    ["a function", "min(10px, 5%) + 4"],
    ["calc()", "calc(400px + 80)"],
    ["two values", "10px 20px"],
    ["two values with a sum", "10px + 5 20px"],
    ["a color", "#ff0000"],
    ["a word", "red"],
    ["a font", "Inter"],
    ["a space between number and unit", "400 px + 80"],
    ["an operator at the end", "400px +"],
    ["an operator at the start only", "* 80"],
    ["two operators", "400px + * 80"],
    ["an open parenthesis", "(400px + 80"],
    ["a closing one too many", "400px + 80)"],
    ["empty parentheses", "400px + ()"],
    ["a number after a parenthesis", "(1 + 2)3"],
    ["exponent notation", "1e3px + 1"],
    ["a comma", "1,5 + 2"],
  ])("%s: %j → null", (_, typed) => expect(evaluateMath(typed)).toBeNull());
});
