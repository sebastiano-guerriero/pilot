import { describe, expect, it } from "vitest";
import { chipText } from "./ColorChip.tsx";

describe("chipText", () => {
  it("writes a hex in capitals without its #, a variable by its name, anything else as it is, without its opacity", () => {
    expect(chipText("#000000")).toBe("000000");
    expect(chipText("#00000080")).toBe("000000");
    expect(chipText("var(--brand)")).toBe("--brand");
    expect(chipText("oklch(0.5 0.1 200)")).toBe("oklch(0.5 0.1 200)");
    expect(chipText("rgb(255 0 0)")).toBe("FF0000");
  });
});
