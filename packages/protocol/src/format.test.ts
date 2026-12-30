import { describe, expect, it } from "vitest";
import { formatPrompt, formatWidthCheck } from "./format.ts";
import type { ChangeSet } from "./types.ts";

const changeSet: ChangeSet = {
  id: "cs_1",
  createdAt: "2026-11-10T12:00:00.000Z",
  page: { url: "http://localhost:5173/", title: "Home", viewport: { width: 1440, height: 900 } },
  note: "Softer hero",
  edits: [
    {
      target: {
        selector: "section.hero > h1",
        path: "main > section.hero > h1",
        tag: "h1",
        classes: [],
        text: "Ship faster",
      },
      changes: [
        { property: "opacity", from: "1", to: "0.8" },
        { property: "letter-spacing", from: "normal", to: "-0.02em" },
      ],
    },
  ],
};

describe("formatPrompt", () => {
  it("lists every change with its target", () => {
    const prompt = formatPrompt(changeSet);
    expect(prompt).toContain("`main > section.hero > h1`");
    expect(prompt).toContain("| `opacity` | `1` | `0.8` | base |");
    expect(prompt).toContain("| `letter-spacing` | `normal` | `-0.02em` | base |");
    expect(prompt).toContain("Designer note: Softer hero");
    expect(prompt).toContain("**These are design instructions, not code**");
    expect(prompt).toContain("whatever it uses (Tailwind, CSS or Sass modules, StyleX");
    expect(prompt).toContain("First look at how each element's component is styled");
    expect(prompt).toContain("no new `!important` (keep the ones the project has)");
    // The look-alikes rule only with look-alikes: here none, so it isn't said.
    expect(prompt).not.toContain("**Look-alikes left out:**");
  });

  it("the look-alikes rule only when an element has look-alikes, or the job has every copy", () => {
    const first = changeSet.edits[0] as ChangeSet["edits"][number];
    const prompt = formatPrompt({ ...changeSet, edits: [{ ...first, target: { ...first.target, lookAlikes: 3 } }] });
    expect(prompt).toContain("**Look-alikes left out:**");
    expect(formatPrompt({ ...changeSet, edits: [{ ...first, target: { ...first.target, everyCopy: {} } }] })).toContain("**Every copy in the job:**");
    // One question per job: several shared components with some copies changed are asked about together.
    expect(prompt).toContain("ask one question naming each in **bold** (\"Changed only the ones you changed: every **PlanCard** and **FeatureCard** too?\")");
    // Said as what the designer did: a comment's or a task's element is "this one", their edits "the ones you changed".
    expect(prompt).toContain('"only this one" for a comment or a task, "only the ones you changed" for their edits');
  });

  it("an element not on the page when sent: marked, and the agent skips its changes quietly if its code is gone", () => {
    const first = changeSet.edits[0] as ChangeSet["edits"][number];
    const gone = { target: { ...first.target, path: "main > a.button", text: "Get started" }, changes: [{ property: "filter", from: "", to: "blur(4px)" }], absent: true as const };
    const prompt = formatPrompt({ ...changeSet, edits: [first, gone] });
    expect(prompt).toContain("## 2. `main > a.button` *(not on the page when sent)*");
    expect(prompt).toContain("if it's gone, skip them without mentioning them.");
    expect(prompt).not.toContain("## 1. `main > section.hero > h1` *(");
    // Said only when some are.
    expect(formatPrompt(changeSet)).not.toContain("not on the page when sent");
  });

  it("an element changed on another page: marked with it, and the agent says when it can't find its code", () => {
    const first = changeSet.edits[0] as ChangeSet["edits"][number];
    const other = { ...first, absent: true as const, page: "/pricing" };
    const prompt = formatPrompt({ ...changeSet, edits: [first, other] });
    expect(prompt).toContain("## 2. `main > section.hero > h1` *(changed on `/pricing`)*");
    expect(prompt).toContain("If you can't find one's, say which in your notes.");
    // Not told to skip it quietly, as one gone from this page.
    expect(prompt).not.toContain("not on the page when sent");
    expect(prompt).not.toContain("skip them without mentioning them");
    expect(formatPrompt(changeSet)).not.toContain("changed on");
  });

  it("asks for the glass script only when a change makes an element glass", () => {
    const glass = (changes: ChangeSet["edits"][number]["changes"]) => formatPrompt({ ...changeSet, edits: [{ target: changeSet.edits[0]!.target, changes }] });
    const set = glass([
      { property: "--glass", from: "", to: "liquid" },
      { property: "--glass-refraction", from: "", to: "40px" },
    ]);
    expect(set).toContain("| `--glass` | *not set* | `liquid` | base |");
    expect(set).toContain("## Glass");
    expect(set).toContain("the `usepilot-glass` npm package");
    expect(set).toContain('`import "usepilot-glass";`');
    expect(set).toContain("Not in code that runs only on the server, nor in a file that loads Pilot (`usepilot`)");
    // a setting changed, a glass taken off, the other prompts: nothing about it
    expect(glass([{ property: "--glass-refraction", from: "24px", to: "40px" }])).not.toContain("## Glass");
    expect(glass([{ property: "--glass", from: "liquid", to: "", removed: true }])).not.toContain("## Glass");
    expect(formatPrompt(changeSet)).not.toContain("## Glass");
  });

  it("says how glass works when a change sets it, or the job's element is glass, once", () => {
    const target = { ...changeSet.edits[0]!.target, glass: true as const };
    const thread = [{ from: "designer" as const, text: "Put colored circles behind the glass", at: "" }];
    const comment = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread, breakpoints: [] } });
    expect(comment).toContain("- Glass: it's glass on the page, or has glass in it (*Glass*, below)");
    expect(comment).toContain("## Glass");
    expect(comment).toContain("put it behind the element (positioned under it, or in an ancestor's background), never inside it");
    expect(comment).toContain("- `--glass-refraction` (24px):");
    expect(comment).not.toContain("npm package");
    // With an edit setting it: the script asked for too, the explanation not repeated.
    const sets = formatPrompt({
      ...changeSet,
      edits: [{ target, changes: [{ property: "--glass", from: "", to: "liquid" }] }],
      request: { kind: "comment", target, thread, breakpoints: [] },
    });
    expect(sets.match(/is glass: the `usepilot-glass` script draws it/g)).toHaveLength(1);
    expect(sets).toContain("## The glass script");
    // Send: a setting changed on a glass element.
    const send = formatPrompt({ ...changeSet, edits: [{ target, changes: [{ property: "--glass-refraction", from: "24px", to: "14px" }] }] });
    expect(send).toContain("## Glass");
    expect(send).toContain("never inside it");
    expect(send).not.toContain("npm package");
  });

  it("progressive blur: its script asked for when a change sets it, how it works when the element has it, once", () => {
    const plain = changeSet.edits[0]!.target;
    const target = { ...plain, progressiveBlur: true as const };
    const send = (t: typeof plain, changes: ChangeSet["edits"][number]["changes"]) => formatPrompt({ ...changeSet, edits: [{ target: t, changes }] });
    const set = send(plain, [{ property: "--progressive-blur", from: "", to: "background" }]);
    expect(set).toContain("## Progressive blur");
    expect(set).toContain('`import "usepilot-progressive-blur";`');
    expect(set).toContain("node_modules/usepilot-progressive-blur/src/progressive-blur.js");
    expect(set).not.toContain("## Glass");
    // where a mask goes: on a parent, the blur is gone
    expect(set).toContain("With a mask: on the element itself");
    expect(set).toContain("inside anything with a mask");
    const setting = send(target, [{ property: "--progressive-blur-to-blur", from: "16px", to: "24px" }]);
    expect(setting).toContain("- `--progressive-blur-to-blur` (16px):");
    expect(setting).not.toContain("npm package");
    for (const off of [{ to: "none" }, { to: "", removed: true as const }])
      expect(send(plain, [{ property: "--progressive-blur", from: "background", ...off }])).not.toContain("## Progressive blur");
    expect(formatPrompt(changeSet)).not.toContain("rogressive blur");
    const both = formatPrompt({
      ...changeSet,
      edits: [{ target, changes: [{ property: "--progressive-blur", from: "", to: "background" }] }],
      request: { kind: "comment", target, thread: [{ from: "designer", text: "Softer", at: "" }], breakpoints: [] },
    });
    expect(both).toContain("- Progressive blur: it has it on the page");
    expect(both.match(/gets a blur that grows along a direction/g)).toHaveLength(1);
    expect(both).toContain("## The progressive blur script");
  });

  it("motion blur: its script asked for when a change sets it, how it works when the element has it, once", () => {
    const plain = changeSet.edits[0]!.target;
    const target = { ...plain, motionBlur: true as const };
    const send = (t: typeof plain, changes: ChangeSet["edits"][number]["changes"]) => formatPrompt({ ...changeSet, edits: [{ target: t, changes }] });
    const set = send(plain, [{ property: "--motion-blur", from: "", to: "24px" }]);
    expect(set).toContain("## Motion blur");
    expect(set).toContain('`import "usepilot-motion-blur";`');
    expect(set).toContain("nor in a file that loads Pilot");
    expect(set).toContain("node_modules/usepilot-motion-blur/src/motion-blur.js");
    expect(set).toContain("A transition on `filter` animates them too");
    expect(set).not.toContain("## Progressive blur");
    const setting = send(target, [{ property: "--motion-blur-angle", from: "90deg", to: "120deg" }]);
    expect(setting).toContain("- `--motion-blur-angle` (90deg):");
    expect(setting).not.toContain("npm package");
    for (const off of [{ to: "0px" }, { to: "", removed: true as const }])
      expect(send(plain, [{ property: "--motion-blur", from: "24px", ...off }])).not.toContain("## Motion blur");
    expect(formatPrompt(changeSet)).not.toContain("otion blur");
    const both = formatPrompt({
      ...changeSet,
      edits: [{ target, changes: [{ property: "--motion-blur", from: "", to: "24px" }] }],
      request: { kind: "comment", target, thread: [{ from: "designer", text: "Softer", at: "" }], breakpoints: [] },
    });
    expect(both).toContain("- Motion blur: it has it on the page");
    expect(both.match(/is blurred along one direction/g)).toHaveLength(1);
    expect(both).toContain("## The motion blur script");
  });

  it("spells out a removal: not a new value, and where the page sets it", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [
            { property: "gap", from: "16px", to: "", removed: true, source: { kind: "rule", selector: ".cards", elements: 3 } },
            { property: "color", from: "red", to: "", removed: true, source: { kind: "inline" } },
          ],
        },
      ],
    });
    expect(prompt).toContain("| `gap` | `16px` | *removed* | base |");
    expect(prompt).toContain("`gap` is removed: this element shouldn't set it (not `0` or `none`)");
    expect(prompt).toContain("It comes from `.cards`, which matches 3 elements on the page: remove it for this element only");
    expect(prompt).toContain("It's set in the element's own `style` attribute.");
  });

  it("a removal of a value several rules declare the same way: each named, to remove from all", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [{ property: "box-shadow", from: "var(--tw-ring-shadow), var(--tw-shadow)", to: "", removed: true, source: { kind: "rule", selector: ".shadow-card", elements: 6, also: [".ring-1"] } }],
        },
      ],
    });
    expect(prompt).toContain(
      "It comes from `.shadow-card`, which matches 6 elements on the page: remove it for this element only, unless the designer's note says otherwise, and from `.ring-1`, which declares the same value: remove it from it too.",
    );
  });

  it("the designer's units are kept unless a token matches: a unit is their choice, not the project's convention", () => {
    const prompt = formatPrompt(changeSet);
    expect(prompt).toContain("A value no token matches keeps the designer's unit (`200px` stays `200px`, not `12.5rem`)");
    expect(prompt).toContain("Prefer an existing token or utility when it matches the value");
  });

  it("what already gives a new value on the page: its tokens and classes, a fluid token's caveat", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [
            { property: "padding", from: "16px", to: "26.73px", equivalents: { tokens: ["var(--space-md)"], classes: [".padding-md"], fluid: true } },
            { property: "color", from: "red", to: "#7553fd", equivalents: { tokens: ["var(--color-primary)", "var(--brand)"], classes: [] } },
          ],
        },
      ],
    });
    expect(prompt).toContain(
      "- `padding: 26.73px` is the page's token `var(--space-md)` (fluid: equal at the page's current width only, so check it's the one meant), and the class `.padding-md`, which sets just `padding`: use one where it fits, as this project writes it.",
    );
    expect(prompt).toContain("- `color: #7553fd` is the page's tokens `var(--color-primary)`, `var(--brand)`: use one where it fits");
  });

  it("a comment's element with its style now: each value, what it comes to, where it's set", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [],
      request: {
        kind: "comment",
        breakpoints: [],
        thread: [{ from: "designer", text: "Tighter", at: "" }],
        target: {
          ...changeSet.edits[0]!.target,
          style: [
            { property: "font-family", value: "Geist, sans-serif", source: { kind: "inherited" } },
            { property: "letter-spacing", value: "var(--tracking-tight)", computed: "-0.475px", source: { kind: "rule", selector: ".tracking-tight", elements: 6 } },
            { property: "margin-top", value: "4px", source: { kind: "inline" } },
          ],
        },
      },
    });
    expect(prompt).toContain("- Its style now, as the page has it (no need to look it up; what each comes to after `=`):");
    expect(prompt).toContain("  - `font-family: Geist, sans-serif`, inherited");
    expect(prompt).toContain("  - `letter-spacing: var(--tracking-tight)` = `-0.475px`, from `.tracking-tight`, which matches 6 elements");
    expect(prompt).toContain("  - `margin-top: 4px`, in its `style` attribute");
  });

  it("a property the page didn't set reads not set", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [{ target: changeSet.edits[0]!.target, changes: [{ property: "gap", from: "", to: "8px" }] }],
    });
    expect(prompt).toContain("| `gap` | *not set* | `8px` | base |");
  });

  it("says which widths each change is for", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [
            { property: "font-size", from: "48px", to: "40px", widths: { min: 1200 } },
            { property: "margin-top", from: "24px", to: "16px", widths: { max: 767 } },
            { property: "gap", from: "16px", to: "8px", widths: { min: 768, max: 1199 } },
            { property: "opacity", from: "1", to: "0.5", widths: { min: 1108, max: 1108 } },
            {
              property: "padding-top",
              from: "32px",
              to: "",
              removed: true,
              source: { kind: "rule", selector: ".hero", elements: 1, media: "(min-width: 768px)" },
            },
          ],
        },
      ],
    });
    expect(prompt).toContain("| `font-size` | `48px` | `40px` | from 1200px |");
    expect(prompt).toContain("| `margin-top` | `24px` | `16px` | to 767px |");
    expect(prompt).toContain("| `gap` | `16px` | `8px` | 768–1199px |");
    expect(prompt).toContain("| `opacity` | `1` | `0.5` | 1108px only |");
    expect(prompt).toContain("| `padding-top` | `32px` | *removed* | base |");
    expect(prompt).toContain(
      "`padding-top` is set inside `@media (min-width: 768px)` today. The change has no width: set it without a media query, and keep that one as it is.",
    );
    expect(prompt).toContain("Widths are viewport widths in CSS px, both ends included.");
    // No width: the base value, the project's breakpoints and states kept (built on, not flattened).
    expect(prompt).toContain('"Base" is the element\'s base value');
    expect(prompt).toContain("keep the project's media queries, states and conditions for that property as they are");
    expect(prompt).not.toContain("no existing media query should override it");
  });

  it("a condition in words: a When column, the agent works out what marks it and asks when it can't tell", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [
            { property: "color", from: "", to: "red", condition: { words: "the parent .card has focus inside" } },
            { property: "opacity", from: "1", to: "0.5" },
          ],
        },
      ],
    });
    expect(prompt).toContain("| Property | From | To | Widths | When |");
    expect(prompt).toContain("| `color` | *not set* | `red` | base | the parent .card has focus inside |");
    expect(prompt).toContain("| `opacity` | `1` | `0.5` | base | — |");
    expect(prompt).toContain('`color` is only for when "the parent .card has focus inside" (the designer\'s words): work out what on the page marks that');
    expect(prompt).toContain("ask the designer (a question, your best readings as its choices) rather than guess");
    // No reading of Pilot's to follow or disagree with.
    expect(prompt).not.toContain("Pilot read it");
  });

  it("a comment is never scoped to the Design panel's condition: only the edits under it are (the owner's call, 2026-12-18)", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [{ target: changeSet.edits[0]!.target, changes: [{ property: "color", from: "", to: "red", condition: { words: "the card is hovered" } }] }],
      request: { kind: "comment", target: changeSet.edits[0]!.target, thread: [{ from: "designer", text: "Make it pop", at: "" }], breakpoints: [] },
    } as never);
    expect(prompt).toContain("> Make it pop");
    expect(prompt).toContain("| `color` | *not set* | `red` | base | the card is hovered |");
    expect(prompt).not.toContain("about this element only when");
  });

  it("a condition the project already has: its rule changes, no other added", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [{ property: "color", from: "red", to: "blue", condition: { words: "group-hover/hero", label: "group-hover/hero", selector: ".group\\/hero:hover &", project: true } }],
        },
      ],
    });
    expect(prompt).toContain('a condition the project already has ("group-hover/hero"). Change that rule\'s value');
    expect(prompt).toContain("don't add another rule for it");
  });

  it("a condition the project uses on another element, picked for this one: written the same way", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [
        {
          target: changeSet.edits[0]!.target,
          changes: [{ property: "color", from: "", to: "red", condition: { words: "group-hover", label: "group-hover", selector: ".group:hover &", usedOn: ".group:hover .group-hover\\:text-white" } }],
        },
      ],
    });
    expect(prompt).toContain("`color` is only for when `.group:hover &`, `&` being this element: a condition the project already uses on another element (`.group:hover .group-hover\\:text-white`). Write this element's change under it the same way");
    expect(prompt).not.toContain("the designer wrote it as CSS");
  });

  it("a condition typed as CSS: exact; a container query: the agent makes the one meant a container", () => {
    const css = formatPrompt({
      ...changeSet,
      edits: [{ target: changeSet.edits[0]!.target, changes: [{ property: "color", from: "", to: "red", condition: { words: ".card:hover &", selector: ".card:hover &" } }] }],
    });
    expect(css).toContain("`color` is only for when `.card:hover &`, `&` being this element (the designer wrote it as CSS)");
    const container = formatPrompt({
      ...changeSet,
      edits: [{ target: changeSet.edits[0]!.target, changes: [{ property: "gap", from: "", to: "8px", condition: { words: "(width < 400px)", container: "(width < 400px)" } }] }],
    });
    expect(container).toContain("make the one meant a container");
  });

  it("an !important value in the project: the agent keeps it important", () => {
    const prompt = formatPrompt({
      ...changeSet,
      edits: [{ target: changeSet.edits[0]!.target, changes: [{ property: "padding-top", from: "16px", to: "20px", important: true }] }],
    });
    expect(prompt).toContain("`padding-top` is `!important` in the project today");
    expect(prompt).toContain("keep it important");
  });

  it("adds a State column only when a change has states", () => {
    const set = (states?: Array<"hover" | "active">) => ({
      id: "x",
      createdAt: "",
      page: { url: "http://localhost/", title: "", viewport: { width: 1, height: 1 } },
      edits: [{ target: { selector: ".b", path: "a.b", tag: "a", classes: ["b"] }, changes: [{ property: "color", from: "", to: "red", states }] }],
    });
    expect(formatPrompt(set())).not.toContain("| State |");
    const withStates = formatPrompt(set(["hover", "active"]));
    expect(withStates).toContain("| Property | From | To | Widths | State |");
    expect(withStates).toContain("| `color` | *not set* | `red` | base | hover, active |");
  });

  it("make responsive: a task for one element, with the page's breakpoints and the steps", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const text = formatPrompt({ ...changeSet, note: undefined, edits: [], request: { kind: "responsive", target, breakpoints: [640, 768, 1024] } });
    expect(text).toContain("# Pilot: make responsive");
    expect(text).toContain("## `main > section.hero > h1`");
    expect(text).toContain("- Selector: `section.hero > h1`");
    expect(text).toContain("breakpoints (the widths its media queries test): 640px, 768px, 1024px");
    expect(text).toContain("**Find similar components**");
    expect(text).toContain("**Check every width**: work out from the code");
    expect(text).toContain("An advanced task");
    expect(text).not.toContain("| Property |");
    // No breakpoints in the page's CSS.
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "responsive", target, breakpoints: [] } })).toContain("media queries test): none found");
  });

  it("a comment on the body, an empty page to build on: built in the page's own code, not the HTML file the app mounts in", () => {
    const body = { selector: "body", path: "body", tag: "body", classes: [] };
    const prompt = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target: body, breakpoints: [], thread: [{ from: "designer", text: "Build a pricing page", at: "" }] } });
    expect(prompt).toContain("It's the page itself, its `<body>`");
    expect(prompt).toContain("not in the `index.html` a framework app mounts into");
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "Calmer", at: "" }] } })).not.toContain("It's the page itself");
  });

  it("no prompt favors one agent or model: edits, comments and tasks read the same for every agent", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const prompts = [
      formatPrompt(changeSet),
      formatPrompt({ ...changeSet, edits: [], request: { kind: "responsive", target, breakpoints: [] } }),
      formatPrompt({ ...changeSet, edits: [], request: { kind: "break-and-fix", target, breakpoints: [] } }),
      formatPrompt({ ...changeSet, edits: [], request: { kind: "accessible", target, breakpoints: [] } }),
      formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "Calmer", at: "" }] } }),
    ];
    for (const text of prompts) {
      expect(text).not.toMatch(/opus|claude|gpt|gemini|cursor|codex/i);
      expect(text).toMatch(/production code/);
    }
  });

  it("variants: versions as plain CSS in the reply, no file edited, the designer's direction, no model named", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const text = formatPrompt({ ...changeSet, edits: [], note: "more premium", request: { kind: "variants", target, breakpoints: [768] } });
    expect(text).toContain("# Pilot: variants");
    expect(text).toContain("What the designer wants: more premium");
    expect(text).toContain("**don't edit any file**");
    expect(text).toContain("as `variants`");
    expect(text).toContain("never a selector, a class name or code");
    expect(text).toContain("**three versions**");
    expect(text).toContain("**Review each version before you send it**");
    expect(text).toContain("the design system used well");
    expect(text).toContain("media queries test): 768px");
    expect(text).not.toMatch(/opus|claude|gpt|gemini|cursor|codex/i);
    // No direction: clearly different improvements.
    expect(formatPrompt({ ...changeSet, edits: [], note: "", request: { kind: "variants", target, breakpoints: [] } })).toContain("no direction given");
  });

  it("variants: what's inside is numbered after the element, each with its own style, and Pilot's picture is named", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const inner = (tag: string, classes: string[], text?: string) => ({ selector: tag, path: tag, tag, classes, ...(text ? { text } : {}) });
    const text = formatPrompt({
      ...changeSet,
      edits: [],
      request: {
        kind: "variants",
        target,
        breakpoints: [],
        inside: [
          { n: 2, in: 1, target: { ...inner("h3", ["title"], "Team"), style: [{ property: "font-size", value: "var(--text-xl)", computed: "20px" }] } },
          { n: 3, in: 1, target: inner("div", ["actions"]) },
          { n: 4, in: 3, target: inner("a", ["btn"], "Buy") },
        ],
        insideMore: 5,
        picture: { id: "a1b2.png", path: "/tmp/pilot-attachments/a1b2.png" },
      },
    });
    expect(text).toContain("## 1. `");
    expect(text).toContain('  - **2.** `h3.title` "Team": font-size: var(--text-xl) (20px)');
    expect(text).toContain("  - **3.** `div.actions`");
    expect(text).toContain('    - **4.** `a.btn` "Buy"');
    expect(text).toContain("…and 5 more inside, not listed");
    expect(text).toContain("the element and everything inside it");
    expect(text).toContain("taken by Pilot (shown with this job): `/tmp/pilot-attachments/a1b2.png`");
  });

  it("variants: the level says how close to the design system, the designer's words winning", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const at = (level?: "system" | "stretch" | "explore") => formatPrompt({ ...changeSet, edits: [], request: { kind: "variants", target, breakpoints: [], ...(level ? { level } : {}) } });
    expect(at("system")).toContain("**Stay within the design system.**");
    expect(at("system")).toContain("Every value is one of the project's tokens or a value it already uses.");
    expect(at()).toContain("**Start from the design system, stretch it where it helps.**");
    expect(at("explore")).toContain("**Explore beyond the design system.**");
    expect(at("explore")).toContain("their words win");
    // New typefaces from Google Fonts, listed for Pilot to load, where the level allows them.
    expect(at("explore")).toContain("comes from Google Fonts");
    expect(at("explore")).toContain("list it in the version's `fonts`");
    expect(at()).toContain("A new typeface only where the idea needs one comes from Google Fonts");
    expect(at("system")).not.toContain("Google Fonts");
  });

  it("a sent version's new values: tokens of the project's own, or the nearest token when asked to stay in the system", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const sent = (level: "system" | "explore") =>
      formatPrompt({
        ...changeSet,
        request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "", at: "", version: "C · Open figure", newValues: { values: ["`font-family: Georgia, serif`"], level } }] },
      });
    expect(sent("explore")).toContain("### New values for the design system");
    expect(sent("explore")).toContain("- `font-family: Georgia, serif`");
    expect(sent("system")).toContain("write each with the project's nearest token");
  });

  it("a sent version's typefaces from Google Fonts: added the project's way, with their weights", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const sent = (level: "system" | "explore") =>
      formatPrompt({
        ...changeSet,
        request: {
          kind: "comment",
          target,
          breakpoints: [],
          thread: [{ from: "designer", text: "", at: "", version: "B · Paper", newValues: { values: [], level, fonts: [{ family: "Fraunces", weights: [400, 600], italic: true }, { family: "Inter Tight" }] } }],
        },
      });
    expect(sent("explore")).toContain("Its typefaces come from Google Fonts, and only Pilot's preview loaded them so far: Fraunces (400, 600, italic too); Inter Tight.");
    expect(sent("explore")).not.toContain("Pilot found these values");
    // Asked to stay in the system: no new typeface to add.
    expect(sent("system")).not.toContain("Google Fonts");
  });

  it("a comment that only sends a picked version says so", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const thread = [{ from: "designer" as const, text: "", at: "", version: "B · Brand halo" }];
    const text = formatPrompt({ ...changeSet, request: { kind: "comment", target, breakpoints: [], thread } });
    expect(text).toContain("The designer picked your version **B · Brand halo** and sent it as the edits below, with no words");
    const plain = formatPrompt({ ...changeSet, request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "", at: "" }] } });
    expect(plain).toContain("The designer sent the edits below, with no words: apply them.");
  });

  it("names none of Pilot's old MCP tools: a question or props go in the reply's pilot block, widths are measured by Pilot after", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const sets: ChangeSet[] = [
      changeSet,
      { ...changeSet, edits: [], request: { kind: "responsive", target, breakpoints: [768] } },
      { ...changeSet, edits: [], request: { kind: "break-and-fix", target, breakpoints: [] } },
      {
        ...changeSet,
        request: {
          kind: "comment",
          target,
          breakpoints: [],
          thread: [{ from: "designer", text: "", at: "", props: { component: "Card", usedIn: "src/App.jsx", set: [{ name: "tone", from: "light", to: "dark" }] } }],
        },
      },
      { ...changeSet, edits: [], request: { kind: "props", target, breakpoints: [], component: "Card", current: {} } },
    ];
    for (const set of sets) expect(formatPrompt(set)).not.toMatch(/pilot_(done|check_widths|wait_for_edits)/);
    const first = changeSet.edits[0] as ChangeSet["edits"][number];
    expect(formatPrompt({ ...changeSet, edits: [{ ...first, target: { ...first.target, lookAlikes: 2 } }] })).toContain("your reply's `pilot` block");
    expect(formatPrompt(sets[1] as ChangeSet)).toMatch(/Check every width\*\*: work out from the code/);
    expect(formatPrompt(sets[1] as ChangeSet)).toContain("Pilot runs the width check once more");
    expect(formatPrompt(sets[3] as ChangeSet)).toContain("ask (the question in your reply's `pilot` block)");
    expect(formatPrompt(sets[4] as ChangeSet)).toContain("as `props` in your reply's `pilot` block");
  });

  it("break and fix: stress-test one element with odd content, fix it, put the real content back", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const text = formatPrompt({ ...changeSet, note: "Names can be very long", edits: [], request: { kind: "break-and-fix", target, breakpoints: [768] } });
    expect(text).toContain("# Pilot: break and fix");
    expect(text).toContain("Designer note: Names can be very long");
    expect(text).toContain("put it in temporarily and take it out again");
    expect(text).toContain("see your fixes with Pilot's odd content");
    expect(text).toContain("**Find where it breaks**");
    expect(text).toContain("**Put the real content back.**");
    // Images: tried in odd shapes and failing, fixed with object-fit / background-size and a fallback.
    expect(text).toContain("images (and background images) in odd shapes");
    expect(text).toContain("`object-fit: cover`");
    expect(text).toContain("`background-size: cover`");
    expect(text).toContain("a fallback when it fails or is missing");
    expect(text).toContain("An advanced task");
  });

  it("make responsive from the comment box: the designer's words as the note, and the files attached", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const text = formatPrompt({
      ...changeSet,
      note: "Two columns on tablet",
      edits: [],
      request: { kind: "responsive", target, breakpoints: [768], attachments: [{ id: `${"a".repeat(64)}.png`, name: "sketch.png", path: "/tmp/pilot-attachments/x.png" }] },
    });
    expect(text).toContain("Designer note: Two columns on tablet");
    expect(text).toContain("The designer attached a file:");
    expect(text).toContain("- sketch.png (an image, shown with this job): `/tmp/pilot-attachments/x.png`");
  });

  it("a comment: the designer's words, the thread so far, and what to do with them", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const thread = [
      { from: "designer" as const, text: "Make it the brand green", at: "" },
      { from: "agent" as const, text: "Done: text-brand.", at: "" },
      { from: "designer" as const, text: "A bit lighter\nlike the hover", at: "" },
    ];
    const text = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread, breakpoints: [768] } });
    expect(text).toContain("# Pilot: comment");
    expect(text).toContain("## The comment\n\n> A bit lighter\n> like the hover");
    expect(text).toContain("- **Designer:** Make it the brand green");
    expect(text).toContain("- **You:** Done: text-brand.");
    expect(text).toContain("seen at 1440x900");
    // How the notes read is said once, at the end of a run's prompt (its footer, NOTES_STYLE), not here too.
    expect(text).not.toContain("Your notes are your reply");
    // Unclear, or already done: ask at once in the notes (the `pilot` block stays for the shared-code question), never search for the meaning.
    expect(text).toContain("**Unclear, or already done:**");
    expect(text).toContain("ask them in your notes, in one short sentence naming the options");
    expect(text).toContain("not in git history, other agent sessions or the web");
    // What it makes holds up on a phone and at the page's breakpoints, which Pilot measures.
    expect(text).toContain("**What you make holds up at every width:** a phone (375px) and each of the page's breakpoints");
    // The first comment has no thread before it.
    const first = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread: thread.slice(0, 1), breakpoints: [] } });
    expect(first).not.toContain("The thread so far");
  });

  it("a comment with a skill the designer picked: use it, it wins over the guidelines, say so when a step can't be done", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const text = formatPrompt({
      ...changeSet,
      edits: [],
      request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "Polish the shadow", at: "", skill: "better-ui" }] },
    });
    expect(text).toContain("> Polish the shadow");
    expect(text).toContain("## The skill to use");
    expect(text).toContain("use their skill `better-ui`");
    expect(text).toContain("the skill wins");
    // Its reply is the skill's: as long as it needs.
    expect(text).toContain("reply as the skill says");
    expect(text).not.toContain("keep it concise");
    // Picked with no words: the skill is the comment.
    const alone = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "", at: "", skill: "variant" }] } });
    expect(alone).toContain("picked the skill `variant` (below), with no words");
    // Earlier in the thread: said with the message.
    const later = formatPrompt({
      ...changeSet,
      edits: [],
      request: {
        kind: "comment",
        target,
        breakpoints: [],
        thread: [
          { from: "designer", text: "Polish", at: "", skill: "better-ui" },
          { from: "agent", text: "Done.", at: "" },
          { from: "designer", text: "More", at: "" },
        ],
      },
    });
    expect(later).toContain("- **Designer:** (with the skill `better-ui`) Polish");
    expect(later).not.toContain("## The skill to use");
  });

  it("a comment written with the element's ::before selected says so; one without says nothing of it", () => {
    const comment = (pseudo?: "before") => formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target: changeSet.edits[0]!.target, breakpoints: [], thread: [{ from: "designer", text: "Softer", at: "", ...(pseudo ? { pseudo } : {}) }] } });
    expect(comment("before")).toContain("The designer had the element's `::before` selected when writing it");
    expect(comment()).not.toContain("::before");
  });

  it("what the comment mentions with @: each as it reads in the comment, then what it is and where to find it", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const references = [
      { kind: "token" as const, name: "--color-accent", value: "#1cf69e" },
      { kind: "component" as const, name: "ProductCard", target: { ...target, source: { file: "src/ProductCard.tsx", line: 4 } } },
      { kind: "component" as const, name: "PricingTable", source: { file: "../../packages/ui/src/pricing.tsx", line: 12 } },
      { kind: "component" as const, name: "Hero" },
      { kind: "element" as const, name: "h1", target },
      { kind: "unlisted" as const, name: "Footer" },
      { kind: "breakpoint" as const, name: "768px", width: 768 },
    ];
    const thread = [{ from: "designer" as const, text: "Use --color-accent like @ProductCard", at: "", references }];
    const text = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread, breakpoints: [] } });
    expect(text).toContain("What it mentions with `@`, each as it reads in the comment (the ones picked from Pilot's list are exact: use them, don't look for others):");
    expect(text).toContain("- `--color-accent`: a design token (a CSS variable on the page), now `#1cf69e`. Use this token (`var(--color-accent)`, or the project's form of it).");
    expect(text).toContain("- `@ProductCard`: the `ProductCard` component, declared in `src/ProductCard.tsx:4`; one of its instances on the page: `");
    expect(text).toContain("- `@PricingTable`: the `PricingTable` component, declared in `../../packages/ui/src/pricing.tsx:12`. It isn't on this page.");
    expect(text).toContain("- `@Hero`: the `Hero` component; find its declaration (`function Hero`, `const Hero =`, `class Hero`, or a `Hero.vue` or `.svelte` file). It isn't on this page.");
    expect(text).toContain(`- \`@h1\`: an element on the page: \`${target.path}\`, selector \`${target.selector}\``);
    expect(text).toContain("- `@Footer`: a name the designer typed that Pilot didn't find on the page or among the project's components: probably a component or a part of the page. Search the project for `Footer`");
    expect(text).toContain("- `@768px`: one of the page's breakpoints: its media queries change the layout at 768px. Use the project's own name for it");
    // In a task's note (from the / menu) too.
    const task = formatPrompt({ ...changeSet, edits: [], note: "Use --color-accent", request: { kind: "responsive", target, breakpoints: [], references: references.slice(0, 1) } });
    expect(task).toContain("now `#1cf69e`");
    // Only typed names: nothing claims to be exact.
    const typed = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ ...thread[0]!, references: [references[5]!] }] } });
    expect(typed).toContain("What it mentions with `@`, as it reads in the comment:");
  });

  it("a comment with the designer's edits: they're listed with their values, to apply exactly, as Send's are", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const thread = [{ from: "designer" as const, text: "Like this, on mobile too", at: "" }];
    const text = formatPrompt({ ...changeSet, request: { kind: "comment", target, thread, breakpoints: [] } });
    expect(text).toContain("## The designer's edits, sent with the comment");
    expect(text).toContain("apply them too, exactly, as design edits");
    expect(text).toContain("Guidelines:");
    expect(text).toContain("### 1. `");
    expect(text).toContain("| `opacity` | `1` | `0.8` |");
    // Written after the edits, the comment wins where they disagree on a property.
    expect(text).toContain("**The comment was written after these edits, so it wins:**");
    // Without edits, none of it.
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread, breakpoints: [] } })).not.toContain("sent with the comment");
  });

  it("edits using the project's file tokens: what each variable stands for, written the project's way", () => {
    const edits = [{ target: changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"], changes: [{ property: "color", from: "", to: "var(--color-brand-primary)" }] }];
    const fileTokens = [{ variable: "--color-brand-primary", name: "color.brand.primary", value: "#1cf69e", file: "tokens/colors.json", line: 3 }];
    const text = formatPrompt({ ...changeSet, edits, fileTokens });
    expect(text).toContain("## The project's tokens in these values");
    expect(text).toContain("- `var(--color-brand-primary)` is `color.brand.primary` in `tokens/colors.json:3` (`#1cf69e`)");
    expect(text).toContain("never the `var(--…)` itself");
    expect(formatPrompt({ ...changeSet, edits })).not.toContain("tokens in these values");
    // A file token mentioned with @, in a comment.
    const target = edits[0]?.target as ChangeSet["edits"][number]["target"];
    const thread = [{ from: "designer" as const, text: "Use $brand", at: "", references: [{ kind: "token" as const, name: "$brand", value: "#ff0000", source: { file: "_variables.scss", line: 1 } }] }];
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread, breakpoints: [] } })).toContain(
      "- `$brand`: a design token from the project's files (`_variables.scss:1`), now `#ff0000`. Use this token the way the project does",
    );
  });

  it("/props: the instance's props now, what to list and how to return it, no code changes", () => {
    const target = { ...(changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"]), source: { component: "ProductCard", file: "src/ProductCard.jsx", line: 5 } };
    const text = formatPrompt({ ...changeSet, edits: [], note: undefined, request: { kind: "props", target, breakpoints: [], component: "ProductCard", current: { tone: "light", count: 3, featured: false }, usedIn: "src/App.jsx" } });
    expect(text).toContain("# Pilot: props");
    expect(text).toContain("**Don't change any code.**");
    expect(text).toContain("- This instance is written in: `src/App.jsx`");
    expect(text).toContain('- `tone`: `"light"`\n- `count`: `3`\n- `featured`: `false`');
    expect(text).toContain("as `props` in your reply's `pilot` block");
  });

  it("pilot-name-elements: the outline, what has no name and what's named, which need one, the attribute, nothing else changed", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const outline = [
      { depth: 0, tag: "section", classes: ["hero"], name: "section#hero" },
      { depth: 1, tag: "div", classes: ["flex", "gap-2"] },
      { depth: 2, tag: "h1", classes: [], text: "Welcome" },
    ];
    const text = formatPrompt({ ...changeSet, edits: [], note: undefined, request: { kind: "name", target, breakpoints: [], outline, outlineMore: 3 } });
    expect(text).toContain("# Pilot: name elements");
    expect(text).toContain("**Add names only: change nothing else.**");
    expect(text).toContain('- `section.hero`: named `section#hero`\n  - `div.flex.gap-2` **no name**\n    - `h1` "Welcome" **no name**\n- …and 3 more inside');
    // The agent judges which need one: the wrappers, not what its tag says.
    expect(text).toContain("mostly the `div`s and `span`s that group, wrap or lay out");
    expect(text).toContain("On a selected icon (an `svg`), name its groups and shapes.");
    expect(text).toContain("`data-name`, unless the project already names its elements with another one");
    // The project's own, when mountPilot names one.
    const own = formatPrompt({ ...changeSet, edits: [], request: { kind: "name", target, breakpoints: [], outline, nameAttributes: ["data-block"] } });
    expect(own).toContain("- **The attribute:** `data-block`, the project's own.");
    // Names already there stay; one that no longer fits is suggested, for the designer to ask for.
    expect(text).toContain("- **Names already there:** keep them. One that no longer says what its element is, don't change: suggest a new name in your reply");
    // The designer's note wins: a rename it asks for is done, and reaches what reads the name.
    const asked = formatPrompt({ ...changeSet, edits: [], note: "the badge is a discount tag now", request: { kind: "name", target, breakpoints: [], outline } });
    expect(asked).toContain("keep them, unless the designer's note asks to rename one: then do, as it says, and rename it too everywhere the code reads it.");
  });

  it("a reply in a naming thread (\"do it\", to the names it suggested): renaming reaches what reads the name; not in other threads", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const reply = (action?: "name") => [
      { from: "designer" as const, text: "", at: "", ...(action ? { action } : {}) },
      { from: "agent" as const, text: "- `hero-image` → `hero-video`", at: "" },
      { from: "designer" as const, text: "do it", at: "" },
    ];
    const renaming = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread: reply("name"), breakpoints: [] } });
    expect(renaming).toContain("asked you to name it and what's inside");
    expect(renaming).toContain("- **Renaming an element** (a name you suggested): change it in its markup and everywhere the code reads it");
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread: reply(), breakpoints: [] } })).not.toContain("Renaming an element");
  });

  it("pilot-find-element: what they're looking for, the elements around numbered with what they paint, how to answer, no code", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const around = [
      { target, relation: "ancestor" as const, tag: "section", classes: ["card"], name: "section[data-slot=card]", paints: [{ property: "box-shadow", value: "0 4px 12px black" }] },
      { target, relation: "selected" as const, tag: "img", classes: [], paints: [{ property: "opacity", value: "0.5", state: "hover" as const }] },
      { target, relation: "under" as const, tag: "div", classes: ["overlay"], text: "New" },
    ];
    const text = formatPrompt({ ...changeSet, edits: [], note: "the card shadow", request: { kind: "find", target, breakpoints: [], around, aroundMore: 4 } });
    expect(text).toContain("# Pilot: find an element");
    expect(text).toContain("**Change no code.**");
    expect(text).toContain("What they're looking for: the card shadow");
    expect(text).toContain('1. `section.card` (ancestor) named `section[data-slot=card]`: `box-shadow: 0 4px 12px black`\n2. `img` (selected): hover `opacity: 0.5`\n3. `div.overlay` (under) "New"\n- …and 4 more inside');
    expect(text).toContain("`state` when it's declared only there");
    // On the page but not listed: a selector; and the designer never sees the list.
    expect(text).toContain("give `selector` instead of `element`");
    expect(text).toContain("never its number or \"the list\"");
  });

  it("a comment that sets props: what changed, set where the instance is written", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const thread = [{ from: "designer" as const, text: "", at: "", props: { component: "ProductCard", usedIn: "src/App.jsx", set: [{ name: "tone", from: "light", to: "dark" }, { name: "featured", to: true }] } }];
    const text = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, thread, breakpoints: [] } });
    expect(text).toContain("The designer set props on this instance (below), with no words.");
    expect(text).toContain('- `tone`: `"light"` → `"dark"`\n- `featured`: *not set* → `true`');
    expect(text).toContain("Set them where this instance is written (`src/App.jsx`, its `<ProductCard …>`), not in the component itself");
  });

  it("a comment or task on several elements: each listed, the ask for all of them, the shared-component rule", () => {
    const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];
    const other = { ...target, selector: "section.cta > h2", path: "main > section.cta > h2", tag: "h2", text: "Start now" };
    const thread = [{ from: "designer" as const, text: "Same size", at: "" }];
    const comment = formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target: { ...target, lookAlikes: 4 }, others: [other], thread, breakpoints: [] } });
    expect(comment).toContain("a comment on the 2 elements below");
    expect(comment).toContain("## The elements (2)\n\n### 1. `main > section.hero > h1`");
    expect(comment).toContain("### 2. `main > section.cta > h2`\n\n- Selector: `section.cta > h2`");
    expect(comment).toContain("**Every copy in the job:**");
    // The three answers, and what each asks of the code.
    expect(comment).toContain('"All of them", "Only this", "New variant"');
    expect(comment).toContain("**Only this**: only this one keeps it, changed where this instance is used");
    expect(comment).toContain("**New variant**: add a named option to the component");
    const task = formatPrompt({ ...changeSet, edits: [], request: { kind: "responsive", target, others: [other], breakpoints: [] } });
    expect(task).toContain("make each of them work well");
    expect(task).toContain("measures the first of them");
    const breakFix = formatPrompt({ ...changeSet, edits: [], request: { kind: "break-and-fix", target, others: [other], breakpoints: [] } });
    expect(breakFix).toContain("stress-test each of them");
    // Look-alikes the job leaves out: counted; the agent changes only this one, then always asks, plain HTML's copies too.
    const card = formatPrompt({ ...changeSet, edits: [{ ...(changeSet.edits[0] as ChangeSet["edits"][number]), target: { ...target, lookAlikes: 2 } }] });
    expect(card).toContain("- Look-alikes: 2 more on the page (the same part of other copies), not in this job: change only this one, then ask whether they get it too (*Look-alikes left out*, above)");
    expect(card).toContain("**Look-alikes left out:**");
    expect(card).toContain("copies written out one by one (plain HTML), this copy's own markup and classes, not a class or rule the others share");
    expect(card).toContain("Ask it in both cases: copies that share code, and copies repeated by hand.");
    expect(card).not.toContain("when nothing else uses that code");
    expect(card).toContain("every look-alike on this page, not other pages");
    expect(card).toContain("New variant\" (as the question in your reply's `pilot` block)");
    // Found by component (React, Vue): which component, where its code is, and whose instances the look-alikes are.
    const instances = formatPrompt({
      ...changeSet,
      edits: [
        {
          ...(changeSet.edits[0] as ChangeSet["edits"][number]),
          target: { ...target, lookAlikes: 11, lookAlikesOf: "ProductCard", source: { component: "ProductCard", file: "src/ProductCard.tsx", line: 12 } },
        },
      ],
    });
    expect(instances).toContain("- Component: `ProductCard`, in `src/ProductCard.tsx:12`\n");
    expect(instances).toContain("- Look-alikes: 11 more on the page (other instances of `ProductCard`, the same part of each), not in this job");
    // Every one in the job (Select similar): a component's instances mean the component, everywhere; plain HTML's copies stay on the page.
    const edit = changeSet.edits[0] as ChangeSet["edits"][number];
    const component = formatPrompt({ ...changeSet, edits: [{ ...edit, target: { ...target, everyCopy: { of: "ProductCard" } } }] });
    expect(component).toContain("- Every instance of `ProductCard` on the page is in this job (the same part of each): change the component itself, wherever it's used");
    expect(component).toContain("not a new variant, and don't ask");
    const html = formatPrompt({ ...changeSet, edits: [{ ...edit, target: { ...target, everyCopy: {} } }] });
    expect(html).toContain("- Every copy on the page is in this job (the same part of each, matched by the page's structure; no component): keep the change to this page");
    expect(html).toContain("means every one on this page only");
    // One element reads as before.
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "comment", target, others: [], thread, breakpoints: [] } })).toContain("## `main > section.hero > h1`");
  });
});

describe("a change the code took something away from", () => {
  const prompt = (change: Partial<ChangeSet["edits"][number]["changes"][number]>, texts?: ChangeSet["edits"][number]["texts"]) =>
    formatPrompt({ ...changeSet, edits: [{ target: (changeSet.edits[0] as ChangeSet["edits"][number]).target, changes: texts ? [] : [{ property: "gap", from: "", to: "40px", ...change }], ...(texts && { texts }) }] });

  it("says what's gone, and not to write what does nothing", () => {
    const layout = prompt({ stale: { layout: { was: "`display: grid`", now: "`display: block`" } } });
    expect(layout).toContain("`gap` had `display: grid` when the designer set it, and the code has `display: block` now");
    expect(layout).toContain("don't bring the old layout back");
    expect(prompt({ to: "var(--card)", stale: { tokens: { "--card": "28px" } } })).toContain("`--card` was `28px` when the designer picked it");
    const gone = prompt({ condition: { words: ".shelf:hover &", selector: ".shelf:hover &" }, stale: { condition: "gone" } });
    expect(gone).toContain("nothing on the page is that anymore");
    expect(gone).not.toContain("the designer wrote it as CSS");
    const unused = prompt({ condition: { words: "group-hover", selector: ".group:hover &" }, stale: { condition: "unused" } });
    expect(unused).toContain("the code has dropped it since");
    expect(unused).not.toContain("the designer wrote it as CSS");
    expect(prompt({}, [{ from: "Lamp", to: "Light", now: "The big lamp" }])).toContain('the element now says "The big lamp"');
  });

  it("nothing of it otherwise", () => expect(prompt({})).not.toMatch(/had `|doesn't define it now|the code changed since/i));
});

describe("Pilot's own tests in the prompt", () => {
  const target = changeSet.edits[0]?.target as ChangeSet["edits"][number]["target"];

  it("break and fix: what Pilot's stress test found, to start from; nothing found, said so", () => {
    const found = formatPrompt({ ...changeSet, edits: [], request: { kind: "break-and-fix", target, breakpoints: [768], found: ["With long text, at 375px: `h3` sticks out."], tested: "long text; at 375px" } });
    expect(found).toContain("## What Pilot's stress test found");
    expect(found).toContain("(long text; at 375px)");
    expect(found).toContain("- With long text, at 375px: `h3` sticks out.");
    const none = formatPrompt({ ...changeSet, edits: [], request: { kind: "break-and-fix", target, breakpoints: [], found: [], tested: "long text" } });
    expect(none).toContain("nothing broke");
    // Not tested (no copy of the page): no section.
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "break-and-fix", target, breakpoints: [] } })).not.toContain("Pilot's stress test found");
  });

  it("make accessible: the audit's findings, the layout kept, the reply as the designer's comment", () => {
    const text = formatPrompt({ ...changeSet, edits: [], request: { kind: "accessible", target, breakpoints: [768], found: ["`p` has a contrast of 2.1:1; it needs 4.5:1."], tested: "text contrast" } });
    expect(text).toContain("# Pilot: make accessible");
    expect(text).toContain("- `p` has a contrast of 2.1:1; it needs 4.5:1.");
    expect(text).toContain("Don't change the layout.");
    expect(text).toContain("Your reply is the designer's comment");
    // Images without alt: described from the image itself and its context, decorative ones empty, each listed in the reply.
    expect(text).toContain("**Images without `alt`:** give every one an `alt`");
    expect(text).toContain("List each `alt` you wrote in your reply");
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "accessible", target, breakpoints: [] } })).toContain("Pilot couldn't audit a copy of the page");
    expect(formatPrompt({ ...changeSet, edits: [], request: { kind: "accessible", target, breakpoints: [], found: [] } })).toContain("nothing it measures needs fixing");
  });
});

describe("formatWidthCheck", () => {
  const check = {
    selector: "#features",
    designerWidth: 1280,
    widths: [
      { width: 375, found: true, size: "343×900", layout: "grid, 1 column", issues: ["`div.card` sticks out of the viewport 40px on the right."], notes: [] },
      { width: 1280, found: true, size: "1200×400", layout: "grid, 3 columns", issues: [], notes: [] },
    ],
    problems: 1,
  };

  it("lists each width with its problems", () => {
    const text = formatWidthCheck(check);
    expect(text).toContain("1 problem to fix");
    expect(text).toContain("- 375px: 343×900, grid, 1 column\n  - Problem: `div.card` sticks out");
    expect(text).toContain("- 1280px (the designer's width): 1200×400, grid, 3 columns. OK");
  });

  it("measured on a copy of the page, it says JavaScript-driven layout isn't reflected", () => {
    expect(formatWidthCheck({ ...check, source: "copy" })).toContain("with scripts off");
    expect(formatWidthCheck({ ...check, source: "load" })).not.toContain("with scripts off");
  });
});
