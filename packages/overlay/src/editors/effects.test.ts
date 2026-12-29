import { EFFECT_EXAMPLES, effectsGuide, variantsOf } from "@pilot/protocol";
import { describe, expect, it } from "vitest";
import { parseBackground } from "./background/background.ts";
import { formatBoxShadow, parseBoxShadow } from "./box-shadow/boxShadow.ts";
import { smoothLayers } from "./box-shadow/smooth.ts";
import { EASED } from "./gradient-easing/easing.ts";
import { parseMask } from "./mask/mask.ts";

// The effects file agents read (packages/protocol, effects.ts): an example Pilot can't read back would give the
// designer an effect they can't edit.
const eased = `cubic-bezier(${EASED.join(", ")})`;

describe("the effects file's examples are read back by their panels", () => {
  it("noise", () => {
    expect(parseBackground(EFFECT_EXAMPLES.noise)).toEqual([{ type: "noise", grain: 0.8, opacity: 20, saturation: 0 }]);
  });

  it("a smooth shadow, the one its four numbers give", () => {
    expect(EFFECT_EXAMPLES.shadow).toBe(smoothLayers({ distance: 16, direction: 180, elevation: 32, layers: 4, color: "#00000029" }, false).join(", "));
    const read = parseBoxShadow(EFFECT_EXAMPLES.shadow);
    expect(read).toHaveLength(1);
    expect(formatBoxShadow(read as never)).toBe(EFFECT_EXAMPLES.shadow);
  });

  it("an eased gradient: its two stops and the easing", () => {
    expect(parseBackground(EFFECT_EXAMPLES.gradient)).toMatchObject([{ type: "linear-gradient", easing: eased, stops: [{ color: "#2563eb" }, { color: "#f43f5e" }] }]);
  });

  it("an eased fade", () => {
    expect(parseMask(EFFECT_EXAMPLES.mask)).toMatchObject([{ type: "linear", easing: eased }]);
  });

  it("all in the file; a version takes all but noise", () => {
    const guide = effectsGuide();
    for (const example of Object.values(EFFECT_EXAMPLES)) expect(guide).toContain(example);
    const changes = [
      ["--glass", "liquid"],
      ["--progressive-blur", "background"],
      ["--motion-blur", "24px"],
      ["box-shadow", EFFECT_EXAMPLES.shadow],
      ["background-image", EFFECT_EXAMPLES.gradient],
      ["mask-image", EFFECT_EXAMPLES.mask],
    ].map(([property, value]) => ({ element: 1, property, value }));
    expect(variantsOf([{ name: "All", changes }])?.[0]?.changes).toHaveLength(6);
    expect(variantsOf([{ name: "Noise", changes: [{ element: 1, property: "background-image", value: EFFECT_EXAMPLES.noise }] }])).toBeUndefined();
  });
});
