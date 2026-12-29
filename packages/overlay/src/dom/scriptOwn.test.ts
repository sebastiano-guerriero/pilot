import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packages = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const scripts = ["glass/src/glass.js", "progressive-blur/src/progressive-blur.js"];

/**
 * The glass and progressive blur scripts never set the position of the page's elements (the owner's rule, 2026-12-23):
 * a sticky, absolute or fixed one stays so, whatever the page's CSS sets it with. `will-change: position` holds their
 * layers; `position: relative` is only for a browser without it, never on dialogs and popovers.
 */
describe.each(scripts)("%s leaves the position of the page's elements alone", (file) => {
  // without its comments
  const source = readFileSync(join(packages, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const host = String.raw`\[\$\{(?:HOST|HELD|CLIPS)\}\]`;
  const relative = source.split("\n").filter((line) => new RegExp(host).test(line) && /position:\s*(relative|absolute|fixed|sticky)/.test(line.replace(/will-change:\s*position/g, "")));

  it("holds its layers with will-change", () => {
    expect(source).toMatch(/will-change: position;/);
  });

  it("sets a position only in the fallback, without dialogs and popovers", () => {
    expect(relative).toHaveLength(1);
    expect(relative[0]).toMatch(/^\s*: `/);
    expect(relative[0]).toContain("${PLACED}");
  });
});

it("the motion blur script writes nothing on the page's elements but its mark: its filter is an animation's", () => {
  const source = readFileSync(join(packages, "motion-blur/src/motion-blur.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  expect(source.match(/\w+\.style\.\w+ ?=[^=]/g)).toEqual(["svg.style.cssText = "]);
  expect(source).not.toMatch(/createElement\(/);
});
