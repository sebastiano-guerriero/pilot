import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { GLASS_SETTINGS_HELP } from "@pilot/protocol";
import { describe, expect, test } from "vitest";
import { GLASS_SETTINGS, parseSetting, settingValue } from "./glass.ts";

/** The script's SETTINGS (packages/glass/src/glass.js), as it has them. */
function scriptSettings(): Array<{ name: string; initial: number; unit?: string; min: number; max: number; step: number }> {
  const source = readFileSync(fileURLToPath(new URL("../../../../glass/src/glass.js", import.meta.url)), "utf8");
  const list = /const SETTINGS = (\[[\s\S]*?\n {2}\]);/.exec(source)?.[1];
  if (!list) throw new Error("no SETTINGS in glass.js");
  return new Function(`return ${list}`)();
}

test("the settings are the glass script's, in its order", () => {
  expect(GLASS_SETTINGS.map(({ property, initial, unit, min, max, step }) => ({ property, initial, unit, min, max, step }))).toEqual(
    scriptSettings().map(({ name, initial, unit, min, max, step }) => ({ property: name, initial, unit: unit ?? "", min, max, step })),
  );
});

test("the prompt's settings (how glass works, for the agent) are the script's, with its defaults", () => {
  expect(GLASS_SETTINGS_HELP.map((s) => [s.name, s.initial])).toEqual(scriptSettings().map((s) => [s.name, `${s.initial}${s.unit ?? ""}`]));
});

describe("a setting's text", () => {
  const setting = (property: string) => {
    const found = GLASS_SETTINGS.find((s) => s.property === property);
    if (!found) throw new Error(property);
    return found;
  };
  const refraction = setting("--glass-refraction");
  const lip = setting("--glass-lip");
  const angle = setting("--glass-angle");
  test("a bare number takes the unit, out of range is brought in", () => {
    expect(parseSetting(refraction, "30")).toBe(30);
    expect(parseSetting(refraction, "30px")).toBe(30);
    expect(parseSetting(refraction, "500")).toBe(200);
    expect(parseSetting(refraction, "2em")).toBeNull();
    expect(parseSetting(lip, "0.333")).toBe(0.33);
    expect(parseSetting(lip, "2px")).toBeNull();
    expect(parseSetting(angle, "0.25turn")).toBe(90);
  });
  test("an angle has no limits: what's typed stays", () => {
    expect(parseSetting(angle, "225")).toBe(225);
    expect(parseSetting(angle, "-270deg")).toBe(-270);
    expect(parseSetting(angle, "1.5turn")).toBe(540);
  });
  test("written with its unit", () => {
    expect(settingValue(refraction, 24)).toBe("24px");
    expect(settingValue(lip, 0.1 + 0.2)).toBe("0.3");
    expect(settingValue(angle, -60)).toBe("-60deg");
  });
});
