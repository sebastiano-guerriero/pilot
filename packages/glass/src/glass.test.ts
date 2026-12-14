import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

// The lab (labs/glass) runs the script on its own, from its own folder: the same file as the package's.
test("the lab's copy of the script is the package's", () => {
  expect(read("../../../labs/glass/glass/glass.js")).toBe(read("./glass.js"));
});
