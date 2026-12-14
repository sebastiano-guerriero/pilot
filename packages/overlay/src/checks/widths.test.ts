// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { absoluteUrls, buildCheck, compareSnapshots, type Measured, pageCopy, problemLines, type StyleSnapshot, widthsToCheck } from "./widths.ts";

describe("widthsToCheck", () => {
  it("a phone, each breakpoint and 1px below it, a wide desktop, and the designer's width", () => {
    expect(widthsToCheck([640, 1024], 1280)).toEqual([375, 639, 640, 1023, 1024, 1280, 1440]);
    expect(widthsToCheck([], 1108)).toEqual([375, 1108, 1440]);
  });

  it("with many breakpoints, drops the ones just below them", () => {
    const widths = widthsToCheck([480, 640, 768, 1024, 1280, 1536], 1200);
    expect(widths).toEqual([375, 480, 640, 768, 1024, 1200, 1280, 1440, 1536]);
  });
});

describe("buildCheck", () => {
  const m = (problems: string[], extra: Partial<Measured> = {}): Measured => ({
    found: true,
    size: "100×20",
    layout: "block",
    problems: problems.map((key) => ({ key, text: `problem ${key}` })),
    notes: [],
    ...extra,
  });

  it("leaves out the problems the designer's width has too: that width is the designer's", () => {
    const measured = new Map([
      [375, m(["viewport:0", "overlap:1:2"])],
      [1280, m(["overlap:1:2"])],
    ]);
    const check = buildCheck(".card", [375, 1280], 1280, measured);
    expect(check.widths[0]?.issues).toEqual(["problem viewport:0"]);
    expect(check.widths[1]?.issues).toEqual([]);
    expect(check.problems).toBe(1);
  });

  it("counts an element not found, and what changed at the designer's width, as problems", () => {
    const measured = new Map([[1280, m([])]]);
    const check = buildCheck(".card", [375, 1280], 1280, measured, ["`div` width: 100px → 90px"]);
    expect(check.widths[0]?.found).toBe(false);
    expect(check.problems).toBe(2);
    expect(problemLines(check)).toEqual([
      "375px: the element isn't found at this width.",
      "At the designer's width (1280px), changed: `div` width: 100px → 90px",
    ]);
  });
});

describe("compareSnapshots", () => {
  const snap = (styles: Array<Record<string, string>>): StyleSnapshot => ({
    width: 1280,
    elements: styles.map((s, i) => ({ label: `\`div\` ${i}`, styles: s })),
  });

  it("lists the styles that changed, element by element", () => {
    const before = snap([{ display: "grid", "grid-template-columns": "100px 100px" }, { width: "50px" }]);
    const after = snap([{ display: "grid", "grid-template-columns": "200px" }, { width: "50px" }]);
    expect(compareSnapshots(before, after)).toEqual(["`div` 0 grid-template-columns: 100px 100px → 200px"]);
  });

  it("says when what's inside changed, or the element is gone", () => {
    expect(compareSnapshots(snap([{}, {}]), snap([{}]))).toEqual(["what's inside the element changed: 2 elements before, 1 now."]);
    expect(compareSnapshots(snap([{}]), null)).toEqual(["the element isn't found there anymore."]);
  });
});

describe("pageCopy", () => {
  it("the page as it is, without scripts, Pilot's UI or its previews, with a base for relative URLs", () => {
    const doc = document.implementation.createHTMLDocument("Page");
    doc.body.innerHTML = `
      <div class="modal" data-open="true" style="width: 300px">Open modal</div>
      <script>track()</script>
      <noscript>No JS</noscript>
      <pilot-root></pilot-root>`;
    const preview = doc.createElement("style");
    preview.setAttribute("data-pilot-preview", "");
    preview.textContent = ".modal { padding: 99px !important; }";
    doc.head.append(preview);
    const own = doc.createElement("style");
    own.textContent = ".modal { color: red; }";
    doc.head.append(own);
    const html = pageCopy(doc);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<div class="modal" data-open="true" style="width: 300px">Open modal</div>');
    expect(html).toContain(".modal { color: red; }");
    for (const gone of ["<script", "track()", "<noscript", "pilot-root", "99px"]) expect(html).not.toContain(gone);
    expect(html).toMatch(/<head><base href=/);
  });

  it("without the glass script's nodes: its copy of what's behind a glass button, holding buttons, would spill out of it", () => {
    const doc = document.implementation.createHTMLDocument("Page");
    doc.body.innerHTML = `<ul><li><button data-glass="1"><glass-layer data-glass-own=""><ul><li><button>Home</button></li></ul></glass-layer>Add</button></li></ul><svg data-glass-own=""><filter id="glass-1-1"></filter></svg>`;
    const own = doc.createElement("style");
    own.setAttribute("data-glass-own", "");
    own.textContent = ".glass-layer { position: absolute; }";
    doc.head.append(own);
    for (const html of [pageCopy(doc), pageCopy(doc, { live: true })]) {
      expect(html).toContain('<button data-glass="1">Add</button>');
      for (const gone of ["data-glass-own", "Home", "glass-1-1", ".glass-layer"]) expect(html).not.toContain(gone);
    }
  });
});

describe("pageCopy, live (a version of a variants job)", () => {
  it("keeps Pilot's previews, writes every sheet from the CSSOM (rules inserted there too) and the version's texts", () => {
    const doc = document.implementation.createHTMLDocument("Page");
    doc.body.innerHTML = `<div class="card"><h3>Team plan</h3></div>`;
    const preview = doc.createElement("style");
    preview.setAttribute("data-pilot-preview", "");
    preview.textContent = ".card { gap: 9px; }";
    const own = doc.createElement("style");
    own.textContent = ".card { color: red; }";
    doc.head.append(own, preview);
    // Pilot's rule beside the project's, inserted into its sheet: not in the <style>'s text.
    own.sheet?.insertRule(".card:where([data-pilot-edit]) { padding: 32px; }", 1);
    const h3 = doc.querySelector("h3") as HTMLElement;
    const html = pageCopy(doc, { live: true, texts: [{ element: h3, run: 0, text: "For teams" }] });
    expect(html).toContain("padding: 32px");
    expect(html).toContain("gap: 9px");
    expect(html).toContain("<h3>For teams</h3>");
    // The page itself is untouched.
    expect(h3.textContent).toBe("Team plan");
  });

  it("makes a stylesheet's relative URLs absolute once its text is in the page", () => {
    expect(absoluteUrls('a { background: url("img/a.png") } b { background: url(data:image/png;base64,x) } c { src: url(https://x.test/f.woff2) }', "http://localhost:5173/src/app.css")).toBe(
      'a { background: url("http://localhost:5173/src/img/a.png") } b { background: url(data:image/png;base64,x) } c { src: url(https://x.test/f.woff2) }',
    );
  });
});
