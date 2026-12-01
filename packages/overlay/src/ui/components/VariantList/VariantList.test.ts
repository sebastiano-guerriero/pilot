import { describe, expect, it } from "vitest";
import type { VariantsReply } from "../../../bridge/session.ts";
import { compareWidths } from "../VariantCompare/VariantCompare.tsx";
import { checkLine, variantLetter } from "./VariantList.tsx";

const reply = (checks: VariantsReply["checks"]): VariantsReply => ({
  list: [
    { name: "Airy", changes: [] },
    { name: "Dense", changes: [] },
  ],
  targets: [],
  breakpoints: [],
  url: "",
  checks,
});
const p = (key: string) => ({ key, text: key });

describe("checkLine", () => {
  it("still checking, couldn't check, the original's count", () => {
    expect(checkLine(reply({}), null)).toBeNull();
    expect(checkLine(reply({ original: null }), null)).toEqual({ text: "Pilot couldn't check it" });
    expect(checkLine(reply({ original: [] }), null)).toEqual({ text: "No problems found" });
    expect(checkLine(reply({ original: [p("a"), p("b")] }), null)?.text).toBe("2 problems");
  });

  it("a version against the original: what it fixes and adds, or the same", () => {
    const r = reply({ original: [p("a")], 0: [], 1: [p("a"), p("b")] });
    expect(checkLine(r, 0)).toEqual({ text: "Fixes 1", detail: "Fixes:\n• a" });
    expect(checkLine(r, 1)).toEqual({ text: "Adds 1", detail: "Adds:\n• b" });
    expect(checkLine(reply({ original: [p("a")], 0: [p("a")] }), 0)).toEqual({ text: "Same as the original" });
    expect(checkLine(reply({ original: [p("a")], 0: [p("b")] }), 0)?.text).toBe("Fixes 1, adds 1");
  });

  it("letters", () => {
    expect([0, 1, 2].map(variantLetter)).toEqual(["A", "B", "C"]);
  });
});

describe("compareWidths", () => {
  it("a phone, the designer's, a wide desktop; the designer's once when it's one of them", () => {
    expect(compareWidths(1180).map((w) => w.width)).toEqual([375, 1180, 1440]);
    expect(compareWidths(1440).map((w) => w.label)).toEqual(["Phone", "Yours"]);
  });
});
