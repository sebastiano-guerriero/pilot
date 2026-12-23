import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

// The lab (labs/glass) runs the script on its own, from its own folder: the same file as the package's.
test("the lab's copy of the script is the package's", () => {
  expect(read("../../../labs/glass/glass/glass.js")).toBe(read("./glass.js"));
});

// The rule that has a glass hold its layer never touches its position (the overlay's scriptOwn.test.ts), and loses to
// the page's own `will-change`: in a layer of its own, its sheet first in the head.
test("a glass holds its layer by a layered rule, declared before the page's", () => {
  const script = read("./glass.js");
  expect(script).toContain("`@layer usepilot-glass { :where([${HOST}]) { will-change: position; }");
  expect(script).toContain("document.head.prepend(sheet(hostCSS(), 'first'))");
  const base = script.slice(script.indexOf("const BASE_CSS"));
  expect(base).toMatch(/^:where\(\[\$\{HOST\}\]\) \{ isolation: isolate; \}$/m);
});
