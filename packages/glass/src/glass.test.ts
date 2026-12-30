import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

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

// The copy of what's behind is inside the glass: it's given what the original inherits, or a glass set in bold turned
// the text behind it bold, wrapping elsewhere. Looked at in Chrome, Firefox and Safari; here, what's given.
describe("text behind the glass keeps the page's font", () => {
  const script = read("./glass.js");
  const from = script.indexOf("const INHERITED = [");
  const code = script.slice(from, script.indexOf("function copyOf("));
  const styles = new Map<unknown, Record<string, string>>();
  const computed = (el: unknown) => {
    const style = styles.get(el) ?? {};
    return { ...style, fontSize: style["font-size"], lineHeight: style["line-height"], getPropertyValue: (name: string) => style[name] ?? "" };
  };
  const inheritedBy = new Function("getComputedStyle", `${code}; return inheritedBy;`)(computed) as (source: unknown, glass: unknown) => [string, string][];
  const page = { "font-weight": "400", "font-size": "16px", "line-height": "24px", color: "rgb(0, 0, 0)" };
  const given = (glass: Record<string, string>) => {
    const parent = {}, el = {};
    styles.set(parent, page).set(el, { ...page, ...glass });
    return Object.fromEntries(inheritedBy({ parentElement: parent }, el));
  };

  test("only what the glass sets differently", () => {
    expect(given({})).toEqual({});
    expect(given({ "font-weight": "700", color: "rgb(255, 255, 255)" })).toEqual({ "font-weight": "400", color: "rgb(0, 0, 0)" });
  });

  test("a line height goes as a number, so text of another size keeps its own", () => {
    expect(given({ "font-size": "32px" })).toEqual({ "font-size": "16px", "line-height": "1.5" });
  });

  test("the page's <html> inherits nothing", () => {
    expect(inheritedBy({ parentElement: null }, {})).toEqual([]);
  });

  test("the copy gets it, and loses what it had been given before", () => {
    const put = script.slice(script.indexOf("putCopy({"));
    expect(put.indexOf("removeProperty(name)")).toBeGreaterThan(0);
    expect(put.indexOf("this.backdrop.style.setProperty(name, value)")).toBeGreaterThan(put.indexOf("removeProperty(name)"));
  });
});
