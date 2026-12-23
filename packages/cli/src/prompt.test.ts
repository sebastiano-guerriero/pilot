import type { Job } from "@pilot/protocol";
import { describe, expect, it } from "vitest";
import { jobPrompt, lookPrompt } from "./prompt.ts";

const target = (selector: string) => ({ selector, path: selector, tag: "div", classes: [] });
const edit = (selector: string) => ({ target: target(selector), changes: [{ property: "color", from: "", to: "red" }] });
const jobOf = (...selectors: string[]) =>
  ({ id: "j", changeSet: { page: { url: "http://localhost:5173/", title: "Home", viewport: { width: 1280, height: 800 } }, edits: selectors.map(edit) } }) as unknown as Job;

describe("conditions", () => {
  it("a job with a When asks for each condition back, labelled, with its CSS; a label only, not a hint about the code", () => {
    const job = jobOf(".card");
    (job.changeSet.edits[0]!.changes[0] as { condition?: unknown }).condition = { words: "the card is hovered" };
    const prompt = jobPrompt(job);
    expect(prompt).toContain('{"conditions": [{"element": 1, "words": "the When, as given", "label": "group-hover", "selector": ".card:hover &"}]}');
    expect(prompt).toContain("a label only, not a hint about the code, which follows the project's own way");
    expect(jobPrompt(jobOf(".card"))).not.toContain('"conditions"');
  });

  it("a follow-up for conditions it didn't name: asks for them only, without touching the code; with differences, both", () => {
    const job = jobOf(".card");
    (job.changeSet.edits[0]!.changes[0] as { condition?: unknown }).condition = { words: "the card is hovered" };
    const naming = jobPrompt({ ...job, attempt: 2, unnamed: [{ element: 1, words: "the card is hovered" }] } as Job);
    expect(naming).toContain("didn't give back these conditions (When) in your `conditions`");
    expect(naming).toContain('- Element 1: "the card is hovered"');
    expect(naming).toContain("don't change the code again");
    expect(naming).toContain('{"conditions": [{"element": 1');
    const both = jobPrompt({
      ...job,
      attempt: 2,
      differences: [{ selector: ".card", property: "color", expected: "red", actual: "blue", outcome: "differs" }],
      unnamed: [{ element: 1, words: "the card is hovered" }],
    } as unknown as Job);
    expect(both).toContain("these changes don't give the designer's value yet");
    expect(both).toContain("And give back these conditions (When)");
  });
});

describe("a follow-up", () => {
  const differences = [{ selector: ".card", property: "margin-bottom", expected: "4px", actual: "40px", ok: false }];

  it("of a comment's edits: where the agent followed the comment instead, it keeps it", () => {
    const base = jobOf(".card");
    const comment = {
      ...base,
      attempt: 2,
      differences,
      changeSet: { ...base.changeSet, request: { kind: "comment", target: target(".card"), thread: [{ from: "designer", text: "10× the spacing", at: "" }], breakpoints: [] } },
    } as unknown as Job;
    const prompt = jobPrompt(comment);
    expect(prompt).toContain("# Pilot design edits: follow-up");
    expect(prompt).toContain("keep it, don't switch to the edit's value");
  });

  it("names the page a difference is on when the job was sent from another, with that page's edit", () => {
    const base = jobOf("h1");
    const [edit] = base.changeSet.edits as [(typeof base.changeSet.edits)[number]];
    const elsewhere = { ...edit, page: "/pricing", target: { ...edit.target, path: "main > h1.price" } };
    const prompt = jobPrompt({ ...base, attempt: 2, changeSet: { ...base.changeSet, edits: [edit, elsewhere] }, differences: [{ ...differences[0], selector: "h1", page: "/pricing" }] } as unknown as Job);
    expect(prompt).toMatch(/main > h1\.price.* on `\/pricing`:/);
  });

  it("says where the page's value comes from, the classes that match no CSS first, and the element's classes", () => {
    const job = {
      ...jobOf(".hero"),
      attempt: 2,
      differences: [
        {
          selector: ".hero",
          property: "align-content",
          expected: "end",
          actual: "normal",
          outcome: "differs",
          source: "no rule of the page sets it: the browser's default",
          classes: "grid content-[end]justify-items-start",
          unmatched: ["content-[end]justify-items-start"],
        },
        { selector: ".hero", property: "justify-items", expected: "start", actual: "normal", outcome: "differs", unmatched: ["content-[end]justify-items-start"] },
      ],
    } as unknown as Job;
    const prompt = jobPrompt(job);
    expect(prompt).toContain("- `align-content` should be `end`, the page gives `normal` (no rule of the page sets it: the browser's default).");
    expect(prompt).toContain("**Classes you added that no CSS rule on the page matches:** `content-[end]justify-items-start`.");
    expect(prompt.match(/no CSS rule on the page matches/g)?.length).toBe(1);
    expect(prompt).toContain("Its `class` now: `grid content-[end]justify-items-start`");
    expect(prompt).toContain("Tailwind's `content-end` is `align-content: flex-end`");
  });

  it("of a Send's edits: no comment to follow", () => {
    const prompt = jobPrompt({ ...jobOf(".card"), attempt: 2, differences } as unknown as Job);
    expect(prompt).toContain("# Pilot design edits: follow-up");
    expect(prompt).not.toContain("don't switch to the edit's value");
  });
});

describe("the review's follow-up", () => {
  const comment = (props?: unknown) => {
    const job = jobOf(".card");
    (job.changeSet as { request?: unknown }).request = {
      kind: "comment",
      target: target(".card"),
      breakpoints: [],
      thread: [{ from: "designer", text: "Make it editorial", at: "", ...(props ? { props } : {}) }],
    };
    return job;
  };

  it("what Pilot measured that the agent added, then the comment", () => {
    const prompt = jobPrompt({ ...comment(), attempt: 2, issues: ["`p`: lines of about 110 characters, hard to read."] } as Job);
    expect(prompt).toContain("# Pilot: review, follow-up");
    expect(prompt).toContain("which the page as the designer left it didn't have");
    expect(prompt).toContain("- `p`: lines of about 110 characters, hard to read.");
    expect(prompt).toContain("change nothing else");
    expect(prompt).not.toContain("And the edits that came with the comment");
  });

  it("with the comment's edits that didn't land, both", () => {
    const differences = [{ selector: ".card", property: "padding-top", expected: "24px", actual: "16px", outcome: "differs" }];
    const prompt = jobPrompt({ ...comment(), attempt: 2, issues: ["A problem."], differences } as unknown as Job);
    expect(prompt).toContain("And the edits that came with the comment: you applied them, but Pilot checked the page");
    expect(prompt).toContain("`padding-top` should be `24px`, the page gives `16px`");
  });

  it("with Pilot's picture of the result: looked at first, as a designer", () => {
    const picture = { id: "abc.png", path: "/tmp/pilot-attachments/abc.png" };
    const prompt = jobPrompt({ ...comment(), attempt: 2, issues: ["A problem."], picture } as Job);
    expect(prompt).toContain("Pilot's picture of the result, as the designer's page shows it now: `/tmp/pilot-attachments/abc.png`");
    expect(prompt).toContain("anything else in the picture that looks wrong to you");
  });

  it("something new and nothing measured wrong: the picture alone, to judge", () => {
    const picture = { id: "abc.png", path: "/tmp/pilot-attachments/abc.png" };
    const prompt = jobPrompt({ ...comment(), attempt: 2, picture } as Job);
    expect(prompt).toContain("# Pilot: review, follow-up");
    expect(prompt).toContain("made something new. Pilot took a picture of it as the designer's page shows it now: `/tmp/pilot-attachments/abc.png`");
    expect(prompt).toContain("If it's right as it is, change nothing and say so in a few words.");
    expect(prompt).not.toContain("It found these problems");
  });

  it("props set from the thread keep their own follow-up", () => {
    const prompt = jobPrompt({ ...comment({ component: "Card", set: [] }), attempt: 2, issues: ["`tone` is `light`, not `dark`."] } as Job);
    expect(prompt).toContain("# Pilot: props, follow-up");
  });
});

describe("the run's footer", () => {
  it("versions: `fonts` from Google Fonts only where the level allows new typefaces", () => {
    const variants = (level?: string) => {
      const job = jobOf(".card");
      (job.changeSet as { request?: unknown }).request = { kind: "variants", target: target(".card"), breakpoints: [], ...(level ? { level } : {}) };
      return jobPrompt(job);
    };
    expect(variants("explore")).toContain('"fonts": [{"family": "Fraunces", "weights": [400, 600]}]');
    expect(variants()).toContain("`fonts` only when it uses a typeface from Google Fonts");
    expect(variants("system")).not.toContain('"fonts"');
  });

  it("on several elements, a question says which one it's about (asked there)", () => {
    const prompt = jobPrompt(jobOf(".card", "footer a"));
    expect(prompt).toContain('"element": 2');
    expect(prompt).toContain("`element`: the number of the element it's about");
  });

  it("a question's choices are asked as a button's few words", () => {
    expect(jobPrompt(jobOf(".card"))).toContain("A question's choices are its buttons: a few words each");
  });

  it("on one, no element to name", () => {
    const prompt = jobPrompt(jobOf(".card"));
    expect(prompt).not.toContain('"element"');
  });

  it("every agent is asked to list what it was refused, so Pilot can say how to allow it", () => {
    const prompt = jobPrompt(jobOf(".card"));
    expect(prompt).toContain("list it in that block as `refused`");
    expect(prompt).toContain('{"refused": [{"mcp": ');
  });

  it("every agent reads with its own file tools and leaves the page to Pilot: what runs were refused most, for nothing", () => {
    const prompt = jobPrompt(jobOf(".card"));
    expect(prompt).toContain("Read, search and edit files with your own file tools, not shell commands (`cat`, `cd`, `grep`, `sed`)");
    expect(prompt).toContain("don't fetch or open the page");
  });
});

describe("looks", () => {
  const comment = (text: string, ...selectors: string[]) => {
    const base = jobOf();
    const [first, ...others] = selectors.map(target);
    return { ...base, changeSet: { ...base.changeSet, request: { kind: "comment", target: first, ...(others.length ? { others } : {}), thread: [{ from: "designer", text, at: "" }], breakpoints: [] } } } as unknown as Job;
  };

  it("a comment that asks for something says the agent can look at it, with how to ask; edits alone don't", () => {
    const prompt = jobPrompt(comment("Add a pricing table", ".pricing"));
    expect(prompt).toContain("See what you made before you finish");
    expect(prompt).toContain('{"look": [{"element": 1}, {"element": 1, "width": 375}, {"selector": ".what-you-added"}, {"element": 1, "state": "hover", "inside": ".the-button"}]}');
    expect(prompt).toContain("`element`: 1, the element above");
    expect(jobPrompt(comment("Line them up", ".a", ".b"))).toContain("`element`: the number of the element, as numbered above");
    expect(jobPrompt(jobOf(".card"))).not.toContain('"look"');
  });

  it("a plain comment that asks for something may say it's done as asked; not a skill's, nor a task's, versions' or edits'", () => {
    const line = '`"done": true` to that block';
    expect(jobPrompt(comment("Make it red", ".card"))).toContain(line);
    const skilled = comment("Polish it", ".card");
    (skilled.changeSet.request as { thread: Array<{ skill?: string }> }).thread[0]!.skill = "polish";
    expect(jobPrompt(skilled)).not.toContain(line);
    const task = jobOf(".card");
    (task.changeSet as { request?: unknown }).request = { kind: "responsive", target: target(".card"), breakpoints: [] };
    expect(jobPrompt(task)).not.toContain(line);
    const variants = jobOf(".card");
    (variants.changeSet as { request?: unknown }).request = { kind: "variants", target: target(".card"), breakpoints: [] };
    expect(jobPrompt(variants)).not.toContain(line);
    expect(jobPrompt(jobOf(".card"))).not.toContain(line);
  });

  it("after a look, a comment that may end quietly is reminded: notes on what changed, and `done`", () => {
    const looks = [{ element: 1 }];
    const results = [{ look: looks[0]!, picture: { id: "a.png", path: "/tmp/pilot-attachments/a.png" } }];
    expect(lookPrompt(looks, results, 2, { quiet: true })).toContain('`"done": true` if you did just what was asked');
    expect(lookPrompt(looks, results, 2)).not.toContain('"done"');
  });

  it("the run goes on with what Pilot drew: each picture's path, what it measured, why one is missing, the looks left", () => {
    const looks = [{ element: 1 }, { element: 1, width: 375 }, { element: 2, state: "hover" as const, inside: ".cta" }];
    const prompt = lookPrompt(
      looks,
      [
        { look: looks[0]!, picture: { id: "a.png", path: "/tmp/pilot-attachments/a.png" } },
        { look: looks[1]!, picture: { id: "b.png", path: "/tmp/pilot-attachments/b.png" }, notes: ["375px: `span` sticks out of the viewport 12px on the right."] },
        { look: looks[2]!, error: "Nothing matches `.cta` inside it." },
      ],
      2,
    );
    expect(prompt).toContain("- Element 1, at the designer's width: `/tmp/pilot-attachments/a.png`");
    expect(prompt).toContain("- Element 1, at 375px: `/tmp/pilot-attachments/b.png`\n  - 375px: `span` sticks out");
    expect(prompt).toContain("- Element 2, at the designer's width, `.cta` inside it hovered: no picture. Nothing matches `.cta` inside it.");
    expect(prompt).toContain("2 more at most");
    expect(lookPrompt([{ selector: ".trust" }], [{ look: { selector: ".trust" }, picture: { id: "t.png", path: "/p/t.png" } }], 1)).toContain("- `.trust`, at the designer's width: `/p/t.png`");
    expect(lookPrompt(looks, [], 0)).toContain("the designer's page didn't answer");
    expect(lookPrompt(looks, null, 2)).toContain("Don't ask again");
    expect(lookPrompt([looks[0]!], [{ look: looks[0]!, picture: { id: "a.png", path: "/p/a.png" } }], 0)).toContain("No looks left");
  });

  it("Make responsive: the agent is asked to see it at each width, from the page's breakpoints, and judges it width by width", () => {
    const responsive = (breakpoints: number[], ...selectors: string[]) => {
      const job = jobOf(...selectors);
      const [first, ...others] = selectors.map(target);
      (job.changeSet as { request?: unknown }).request = { kind: "responsive", target: first, ...(others.length ? { others } : {}), breakpoints };
      return jobPrompt(job);
    };
    const prompt = responsive([640, 768, 1024, 1280], ".card");
    expect(prompt).toContain("See it at each width before you finish");
    expect(prompt).toContain('{"look": [{"width": 375}, {"width": 639}, {"width": 640}, {"width": 767}, {"width": 768}, {"width": 1440}]}');
    expect(prompt).toContain("if this run lets you look");
    expect(responsive([], ".a", ".b")).toContain('{"look": [{"element": 1, "width": 375}, {"element": 1, "width": 1440}]}');
    const looks = [{ element: 1, width: 375 }];
    const after = lookPrompt(looks, [{ look: looks[0]!, picture: { id: "a.png", path: "/p/a.png" } }], 2, { task: "responsive" });
    expect(after).toContain("width by width");
    expect(after).toContain("- Element 1, at 375px: `/p/a.png`");
  });

  it("Make accessible: the agent is asked to see its focus styles focused; Break and fix, with the odd content Pilot tried", () => {
    const task = (kind: string, extra: object) => {
      const job = jobOf(".card");
      (job.changeSet as { request?: unknown }).request = { kind, target: target(".card"), breakpoints: [768], ...extra };
      return jobPrompt(job);
    };
    const accessible = task("accessible", { found: [] });
    expect(accessible).toContain("See what you changed before you finish");
    expect(accessible).toContain('{"look": [{}, {"state": "focus", "inside": ".the-button"}, {"state": "focus", "inside": "a.the-link"}]}');
    expect(accessible).toContain("Then see your focus styles focused");
    const breakFix = task("break-and-fix", { found: [], tested: "long text, many more items, images that fail to load; at 375 and 768px" });
    expect(breakFix).toContain("See it with odd content before you finish");
    expect(breakFix).toContain('{"look": [{}, {"content": "long-text", "width": 375}, {"content": "many-items", "width": 375}, {"content": "broken-images", "width": 375}]}');
    expect(breakFix).toContain("`long-word` (a long word with no spaces (a URL))");
    expect(task("break-and-fix", {})).toContain('{"look": [{}, {"content": "long-text", "width": 375}]}');
    const looks = [{ element: 1, content: "long-text" as const, width: 375 }, { element: 1, state: "focus" as const, inside: ".cta" }];
    const results = looks.map((look) => ({ look, picture: { id: "a.png", path: `/p/${looks.indexOf(look)}.png` } }));
    expect(lookPrompt(looks, results, 1, { task: "break-and-fix" })).toContain("- Element 1, with long text, at 375px: `/p/0.png`");
    expect(lookPrompt(looks, results, 1, { task: "break-and-fix" })).toContain("with each odd content");
    expect(lookPrompt(looks, results, 1, { task: "accessible" })).toContain("- Element 1, at the designer's width, `.cta` inside it focused: `/p/1.png`");
    expect(lookPrompt(looks, results, 1, { task: "accessible" })).toContain("is each focus style clearly visible");
  });

  it("pilot-variants: the agent is asked to see its versions, named in what Pilot drew, and to give them back in full", () => {
    const job = jobOf(".card");
    (job.changeSet as { request?: unknown }).request = { kind: "variants", target: target(".card"), breakpoints: [] };
    const footer = jobPrompt(job);
    expect(footer).toContain("See your versions before you finish");
    expect(footer).toContain('"look": [{"variant": 1}, {"variant": 2}, {"variant": 3}, {"variant": 1, "width": 375}]');
    const variants = [{ name: "Airy", changes: [] }, { name: "Dense", changes: [] }];
    const looks = [{ element: 1, variant: 2, width: 375 }, { element: 1 }];
    const prompt = lookPrompt(looks, [{ look: looks[0]!, picture: { id: "a.png", path: "/p/a.png" } }, { look: looks[1]!, picture: { id: "b.png", path: "/p/b.png" } }], 0, { variants });
    expect(prompt).toContain("- Version 2 (Dense), at 375px: `/p/a.png`");
    expect(prompt).toContain("- The original, at the designer's width: `/p/b.png`");
    expect(prompt).toContain("your `variants` in full");
    expect(lookPrompt(looks, null, 1, { variants })).toContain("your `variants` in full");
  });
});

describe("the prompt's length", () => {
  // Every instruction added costs attention: a prompt too long risks some being ignored (the owner, 2026-12-15).
  // A plain one-line comment on one element, with nothing to explain (no look-alikes, no edits, no skill), is the
  // floor every comment pays. Raising the budget is a decision: trim first, say only what the job needs.
  it("a plain comment stays within its budget", () => {
    const target = { selector: "button.circle", path: "body > ul > li > button.circle", tag: "button", classes: ["circle"], text: "" };
    const job = {
      id: "j1",
      origin: "http://localhost:3000",
      status: "queued",
      createdAt: "",
      updatedAt: "",
      changeSet: {
        id: "j1",
        createdAt: "",
        page: { url: "http://localhost:3000/", title: "", viewport: { width: 1440, height: 900 } },
        edits: [],
        request: { kind: "comment", target, thread: [{ from: "designer", text: "Make it gray", at: "" }], breakpoints: [] },
      },
    } as unknown as Job;
    const words = jobPrompt(job, "", { effectsFile: "/tmp/pilot-attachments/pilot-effects-0123456789ab.md" }).split(/\s+/).filter(Boolean).length;
    expect(words).toBeLessThanOrEqual(1200);
  });
});
