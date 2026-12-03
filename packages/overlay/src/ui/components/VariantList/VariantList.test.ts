import { describe, expect, it } from "vitest";
import type { VariantsReply } from "../../../bridge/session.ts";
import { compareWidths } from "../VariantCompare/VariantCompare.tsx";
import { checkLine, fontLine, systemLine, variantLetter } from "./VariantList.tsx";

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

describe("fontLine", () => {
  it("says which typefaces don't show, and why", () => {
    const fonts = {
      "0": [{ family: "Madeup Sans", why: "missing" as const }],
      "1": [
        { family: "A", why: "missing" as const },
        { family: "B", why: "missing" as const },
        { family: "Fraunces", why: "failed" as const },
      ],
    };
    expect(fontLine({ ...reply({}), fonts }, 0)).toBe("Madeup Sans isn't on Google Fonts");
    expect(fontLine({ ...reply({}), fonts }, 1)).toBe("A and B aren't on Google Fonts, couldn't load Fraunces");
    expect(fontLine({ ...reply({}), fonts: { "2": [{ family: "Fraunces", why: "failed" }] } }, 2)).toBe("Couldn't load Fraunces");
    expect(fontLine({ ...reply({}), fonts }, null)).toBeNull();
  });
});

describe("systemLine", () => {
  it("off the design system when asked to stay in it; new values otherwise; nothing for none or the original", () => {
    const off = { "1": ["`font-family: Georgia` on the `h3`", "`padding: 13px` on the `div`"] };
    expect(systemLine({ ...reply({}), offSystem: off, level: "system" }, 1)).toEqual({
      text: "2 values off the design system",
      detail: "• font-family: Georgia on the h3\n• padding: 13px on the div",
    });
    expect(systemLine({ ...reply({}), offSystem: off, level: "explore" }, 1)?.text).toBe("2 new values");
    expect(systemLine({ ...reply({}), offSystem: off }, 1)?.text).toBe("2 new values");
    expect(systemLine({ ...reply({}), offSystem: off }, 0)).toBeNull();
    expect(systemLine({ ...reply({}), offSystem: off }, null)).toBeNull();
  });
});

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
