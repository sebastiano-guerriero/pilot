import { asksToMake, EFFECT_PACKAGES, type WidthCheck } from "./bridge.ts";
import { effectsLine, effectsLineForVariants } from "./effects.ts";
import { attachmentKind, mentionText, requestTargets } from "./types.ts";
import type {
  AccessibleRequest,
  AttributeChange,
  BreakFixRequest,
  ChangeSet,
  CommentAction,
  CommentAttachment,
  CommentMessage,
  CommentReference,
  CommentRequest,
  CurrentStyle,
  ElementEdit,
  ElementState,
  ElementTarget,
  AgentRequest,
  NameRequest,
  FindRequest,
  PropsRequest,
  PropValue,
  ResponsiveRequest,
  SystemLevel,
  VariantsRequest,
  StyleChange,
  StyleCondition,
  WidthRange,
} from "./types.ts";

/**
 * Turn a change set into the instructions Pilot gives the agent it runs for
 * a job (docs/handoff.md, *Agent runs*): a question or a props list goes in
 * the reply's `pilot` block (described by the run's own footer, prompt.ts in
 * the CLI), and widths are worked out from the code, Pilot measuring them
 * after the run.
 */
export interface PromptOptions {
  /**
   * The edits go to a session that ran the editor's jobs before (Pilot's
   * session pool): it has read the guidelines, so they're one line, not the
   * whole list. Edits only; a fresh session always gets them in full.
   */
  guidelinesKnown?: boolean;
  /**
   * The run resumes the session that did the element's (or the thread's) last comment. A thread that closed by itself
   * shows no earlier messages, so the prompt says this one follows: "a bit more" read as a comment of its own (Cursor
   * asked "of what?", 2026-12-23).
   */
  resumed?: boolean;
  /**
   * Where Pilot saved the file on its effects (effectsGuide), for a job that may ask for one: said in a line
   * (effectsLine). Left out when it couldn't be saved.
   */
  effectsFile?: string;
}

export function formatPrompt(changeSet: ChangeSet, options: PromptOptions = {}): string {
  if (changeSet.request?.kind === "responsive") return formatResponsive(changeSet, changeSet.request);
  if (changeSet.request?.kind === "break-and-fix") return formatBreakFix(changeSet, changeSet.request);
  if (changeSet.request?.kind === "accessible") return formatAccessible(changeSet, changeSet.request);
  if (changeSet.request?.kind === "comment") return formatComment(changeSet, changeSet.request, options);
  if (changeSet.request?.kind === "props") return formatProps(changeSet, changeSet.request);
  if (changeSet.request?.kind === "variants") return formatVariants(changeSet, changeSet.request, options);
  if (changeSet.request?.kind === "name") return formatName(changeSet, changeSet.request);
  if (changeSet.request?.kind === "find") return formatFind(changeSet, changeSet.request);
  const { page, edits, note } = changeSet;
  const lines: string[] = [
    "# Pilot design edits",
    "",
    "A designer adjusted the UI below in the browser with Pilot. Apply these changes to the source code.",
    "",
    ...(options.guidelinesKnown
      ? ["Guidelines: the same as for the earlier edits in this session (design intent, the project's own conventions, no builds or browser)."]
      : ["Guidelines:", ...editGuidelines(hasLookAlikes(changeSet))]),
    "",
    `Page: ${page.url} (${page.title || "untitled"}) at ${page.viewport.width}x${page.viewport.height}`,
  ];

  if (note?.trim()) {
    lines.push("", `Designer note: ${note.trim()}`);
  }

  edits.forEach((edit, index) => {
    lines.push("", ...formatEdit(edit, index + 1));
  });
  // Only when some are (an element removed since, or one hidden now): the designer doesn't need to hear about a change
  // whose element is gone (the owner's call, 2026-12-18), and Pilot can't tell gone from hidden, so the code decides.
  if (edits.some((e) => e.absent && !e.page))
    lines.push(
      "",
      `Elements marked ${ABSENT} were removed since, or aren't shown now (a closed dialog, another view). Apply their changes if you find their code; if it's gone, skip them without mentioning them.`,
    );
  // Changed on another page of the site, then sent from this one: the designer can't see they didn't land, so it's said.
  if (edits.some((e) => e.page))
    lines.push(
      "",
      "Elements marked *(changed on …)* are on that page of the site, not the one above: find their code there. If you can't find one's, say which in your notes.",
    );
  lines.push(...fileTokenLines(changeSet.fileTokens));
  lines.push(...glassLines(edits), ...blurLines(edits), ...motionLines(edits));

  return `${lines.join("\n")}\n`;
}

/** The npm package that draws glass (packages/glass): Pilot runs its own copy for the preview, the project needs its own. */
const GLASS_PACKAGE = EFFECT_PACKAGES[0];

/**
 * The glass script's settings, for the agent: each `--glass-*` variable, its default and what it does (the script's
 * SETTINGS, packages/glass; the overlay's glass.test.ts checks they're the script's).
 */
export const GLASS_SETTINGS_HELP: ReadonlyArray<{ name: string; initial: string; does: string }> = [
  { name: "--glass-refraction", initial: "24px", does: "how far the rim bends what's behind (at most 60% of the glass's smaller side)" },
  { name: "--glass-depth", initial: "16px", does: "how wide the curved rim is (the middle, inside it, shows what's behind as it is)" },
  { name: "--glass-lip", initial: "0", does: "0 to 1: a raised lip at the edge, the rim dipping behind it, so what it shows looks smaller" },
  { name: "--glass-dispersion", initial: "0", does: "0 to 1: colors split at the rim" },
  { name: "--glass-blur", initial: "0px", does: "frost" },
  { name: "--glass-saturation", initial: "1", does: "how vivid what's behind looks" },
  { name: "--glass-angle", initial: "0deg", does: "where the light comes from: 0deg from the top, 90deg from the right" },
  { name: "--glass-highlight", initial: "0.3", does: "0 to 1: the light on the rim, on the edge facing the light" },
  { name: "--glass-backlight", initial: "0.15", does: "0 to 1: the light on the far edge, as strong as the highlight at the same number" },
  { name: "--glass-shadow", initial: "0", does: "0 to 1: a shade on the rim where the light doesn't fall, in the deep colors behind" },
  { name: "--glass-stroke", initial: "1px", does: "how wide the line of light and shade along the edge is" },
];

/**
 * How glass works, for an agent changing glass or what's around it: the script's source is often outside the folders
 * it may read (a package), and what it does can't be guessed from the CSS (a run put circles inside a glass button to
 * be bent, 2026-12-14).
 */
export function glassWorks(): string[] {
  return [
    `An element whose CSS sets \`--glass: liquid\` is glass: the \`${GLASS_PACKAGE}\` script draws it in the browser. Its source may be outside the folders you can read; this is how it works:`,
    "",
    "- It shows what the page paints behind the element, bent at its rim like a lens; the middle shows it as it is. What's behind is the element's nearest ancestor that paints a background (a color or an image), with everything in it that's under the element: siblings or other elements positioned beneath it, and that ancestor's background.",
    "- Its own content (its children: text, icons) sits on top, not bent, and so does what's in front of it (a later sibling over it, a higher z-index). To have something bent by the glass, put it behind the element (positioned under it, or in an ancestor's background), never inside it.",
    "- The element's background color is a tint over what it shows (translucent, or nothing shows through); its border, radius and shadow stay its own, and its corners shape the glass.",
    "- The settings are CSS variables, written like any property, in any rule (at a width, on hover: transitions animate them):",
    ...GLASS_SETTINGS_HELP.map((s) => `  - \`${s.name}\` (${s.initial}): ${s.does}`),
    "- The script adds nodes of its own inside each glass and at the end of `<body>` (with `data-glass-own`: its copy of what's behind, its SVG filters): they aren't the project's. Don't edit, style or select them.",
    "- A look at an element (`look`) shows glass as the page draws it.",
  ];
}

/**
 * What glass asks of the project, when a change makes an element glass (`--glass`, not `none`): the script that
 * draws it, installed and loaded once, if the project doesn't have it; and how glass works, when a change sets it or
 * an element changed is glass (unless `explained`: the job's elements said it, elementsSection). Said only then, so
 * other prompts stay as they were.
 */
function glassLines(edits: ChangeSet["edits"], explained = false): string[] {
  const sets = edits.some((edit) => edit.changes.some((c) => c.property === "--glass" && !c.removed && c.to.trim() !== "none"));
  const works = explained ? [] : ["", ...glassWorks()];
  if (!sets) return !explained && edits.some((edit) => edit.target.glass) ? ["", "## Glass", ...works] : [];
  return [
    "",
    explained ? "## The glass script" : "## Glass",
    ...works,
    "",
    `\`--glass\` and its \`--glass-*\` settings are drawn by a script, which Pilot ran on the page for the preview.`,
    "",
    ...glassSteps(),
    "",
    "The element's background color is the glass's tint: leave it as it is.",
  ];
}

/** What glass asks of the project: its script, and how its variables are written. Also in the effects file (effects.ts). */
export function glassSteps(): string[] {
  return [
    ...scriptSteps(GLASS_PACKAGE, "glass.js", "the glass"),
    "",
    "Write the variables the project's way, like any CSS (with Tailwind, as arbitrary properties: `[--glass:liquid]`).",
  ];
}

/** The same for progressive blur. */
export function blurSteps(): string[] {
  return [
    ...scriptSteps(BLUR_PACKAGE, "progressive-blur.js", "the blur"),
    "",
    "Write the variables the project's way, like any CSS (with Tailwind, as arbitrary properties: `[--progressive-blur:background]`).",
  ];
}

/** How a project gets a script that draws an effect (glass, the blurs): its package, its file and what it draws. */
function scriptSteps(name: string, file: string, draws: string): string[] {
  return [
    `The script is the \`${name}\` npm package (one file, no dependencies). If the project doesn't have it yet (look in its package.json):`,
    "",
    `- Add it as a regular dependency, with the project's package manager: it runs on the real site, since it's what draws ${draws}.`,
    `- Import it once, in code that runs in the browser on every page: the app's entry, or the root layout's client side (\`import "${name}";\`). Not in code that runs only on the server, nor in a file that loads Pilot (\`usepilot\`): that one goes when Pilot does, and the effect stays.`,
    `- With no bundler (a server-rendered site), copy \`node_modules/${name}/src/${file}\` into the folder the site serves, and load it with one \`<script>\` in the layout every page shares.`,
    `- If you can't add it (you're refused, or there's no network), don't import or load it: a missing package breaks the page. Write the CSS, and list the command in your reply's \`refused\`. Leave it out of your notes: Pilot tells the designer it isn't installed and how to, and you add the import then.`,
  ];
}

/** The npm package that draws progressive blur (packages/progressive-blur), as glass's. */
const BLUR_PACKAGE = EFFECT_PACKAGES[1];

/** Its script's settings, for the agent (the overlay's progressiveBlur.test.ts checks they're the script's). */
export const BLUR_SETTINGS_HELP: ReadonlyArray<{ name: string; initial: string; does: string }> = [
  { name: "--progressive-blur-direction", initial: "180deg", does: "the way it goes, as a CSS gradient's angle; or `left-and-right`, `top-and-bottom`: to both edges on one element, the places as going to the right or the bottom, mirrored, `from` at 50% (the middle) at least" },
  { name: "--progressive-blur-from", initial: "0%", does: "where the blur starts to change, along the direction" },
  { name: "--progressive-blur-from-blur", initial: "0px", does: "the blur there (a length)" },
  { name: "--progressive-blur-to", initial: "100%", does: "where it stops changing" },
  { name: "--progressive-blur-to-blur", initial: "16px", does: "the blur there (a length)" },
];

/** How progressive blur works, for an agent changing it or what's around it (glassWorks). */
export function blurWorks(): string[] {
  return [
    `An element whose CSS sets \`--progressive-blur\` gets a blur that grows along a direction, a \`backdrop-filter: blur()\` that grows, drawn in the browser by the \`${BLUR_PACKAGE}\` script. Never rebuild it with masks or \`backdrop-filter\`:`,
    "",
    "- `--progressive-blur: background` blurs what's behind the element and its own background, its content sharp; `none` is no blur. Behind an opaque background or photo, nothing shows: to blur a photo, put the blur on an element over it (an empty one, or its caption's).",
    "- Its settings are CSS variables, written like any property, in any rule. A transition on `backdrop-filter` animates them too: don't list them in it.",
    ...BLUR_SETTINGS_HELP.map((s) => `  - \`${s.name}\` (${s.initial}): ${s.does}`),
    "- With a mask: on the element itself, and the blur fades with it. Other `backdrop-filter`s go on it too, but no `blur()`.",
    "- The blur is lost, or drawn wrong, inside anything with a mask, `opacity` below 1, `filter` or `clip-path`, and on an element with `opacity`, `filter` or `clip-path` of its own: put those on an element that doesn't hold the blur.",
    "- The script adds nodes of its own (`<progressive-blur>`, first in the element, or right before it): they aren't the project's. Don't edit, style or select them.",
  ];
}

/** What a progressive blur asks of the project, said when glass's is (glassLines). */
function blurLines(edits: ChangeSet["edits"], explained = false): string[] {
  const sets = edits.some((edit) => edit.changes.some((c) => c.property === "--progressive-blur" && !c.removed && c.to.trim() !== "none"));
  const works = explained ? [] : ["", ...blurWorks()];
  if (!sets) return !explained && edits.some((edit) => edit.target.progressiveBlur) ? ["", "## Progressive blur", ...works] : [];
  return [
    "",
    explained ? "## The progressive blur script" : "## Progressive blur",
    ...works,
    "",
    "It's drawn by a script, which Pilot ran on the page for the preview.",
    "",
    ...blurSteps(),
  ];
}

/** The npm package that draws motion blur (packages/motion-blur), as glass's. */
const MOTION_PACKAGE = EFFECT_PACKAGES[2];

/** Its script's settings, for the agent (the overlay's motionBlur.test.ts checks they're the script's). */
export const MOTION_SETTINGS_HELP: ReadonlyArray<{ name: string; initial: string; does: string }> = [
  { name: "--motion-blur", initial: "0px", does: "how long the streak is (a length), `0px` is none" },
  { name: "--motion-blur-angle", initial: "90deg", does: "the way it goes, as a CSS gradient's angle: 90deg is across, 0deg is up and down" },
];

/** How motion blur works, for an agent changing it or what's around it (glassWorks). */
export function motionWorks(): string[] {
  return [
    `An element whose CSS sets \`--motion-blur\` is blurred along one direction, content and all, as a photo of something moving is, still or not. The \`${MOTION_PACKAGE}\` script draws it in the browser. Never rebuild it with an SVG filter or \`blur()\`:`,
    "",
    ...MOTION_SETTINGS_HELP.map((s) => `- \`${s.name}\` (${s.initial}): ${s.does}`),
    "- They're CSS variables, written like any property, in any rule. A transition on `filter` animates them too: don't list them in it. In `@keyframes`, set them as they are.",
    "- The element's own `filter` still applies, before the streak. Don't write the script's `url(#motion-blur-…)`, and leave its nodes (an `<svg data-motion-blur-own>` in `<body>`) alone.",
    "- Not on a `::before` or `::after`: on an element of its own instead.",
  ];
}

/** What motion blur asks of the project: its script, and how its variables are written. Also in the effects file (effects.ts). */
export function motionSteps(): string[] {
  return [
    ...scriptSteps(MOTION_PACKAGE, "motion-blur.js", "the blur"),
    "",
    "Write the variables the project's way, like any CSS (with Tailwind, as arbitrary properties: `[--motion-blur:24px]`).",
  ];
}

/** What a motion blur asks of the project, said when glass's is (glassLines). */
function motionLines(edits: ChangeSet["edits"], explained = false): string[] {
  const sets = edits.some((edit) => edit.changes.some((c) => c.property === "--motion-blur" && !c.removed && Number.parseFloat(c.to) !== 0));
  const works = explained ? [] : ["", ...motionWorks()];
  if (!sets) return !explained && edits.some((edit) => edit.target.motionBlur) ? ["", "## Motion blur", ...works] : [];
  return [
    "",
    explained ? "## The motion blur script" : "## Motion blur",
    ...works,
    "",
    "It's drawn by a script, which Pilot ran on the page for the preview.",
    "",
    ...motionSteps(),
  ];
}

/** What the changes' file-token variables stand for (ChangeSet.fileTokens), as a section; none without any. */
function fileTokenLines(tokens: ChangeSet["fileTokens"]): string[] {
  if (!tokens?.length) return [];
  return [
    "",
    "## The project's tokens in these values",
    "",
    "Some values use tokens from the project's files, which Pilot previewed as CSS variables of its own: they're not in the code. Write each the way the project uses that token (its utility, its variable, its theme), never the `var(--…)` itself:",
    "",
    ...tokens.map((t) => `- \`var(${t.variable})\` is \`${t.name}\` in \`${t.file}${t.line ? `:${t.line}` : ""}\` (\`${t.value}\`)`),
  ];
}

/**
 * Tasks come in two kinds. Edits ("basic") carry every value: speed
 * matters, any model does them. Tasks like Make responsive ("advanced") need
 * judgment: they say so, and an agent that can hands them to its most
 * capable model.
 */
function advancedTask(): string {
  return "**An advanced task: it needs judgment more than speed.** If you can hand work to a more capable model than the one you run on (a subagent, or another model your agent offers), do: give it this whole prompt, have it make the changes, and report back with what it did.";
}

/**
 * What every job says about the code it asks for, whatever the agent and
 * the project: the values are the designer's intent, and the code is the
 * project's own, ready to ship. The same for edits, comments and tasks.
 */
const DESIGN_INTENT =
  "**These are design instructions, not code**: the designer's intent, shown as plain CSS values. Use your judgment and write production code the way this project already styles things, whatever it uses (Tailwind, CSS or Sass modules, StyleX, vanilla-extract, Panda, styled-components, Emotion, a component library's props…). First look at how each element's component is styled, and follow that: its tokens and scale, its variants and props, and the rule that already styles it rather than a new override.";
/**
 * The designer's units are theirs (the owner's call, 2026-12-07): a lab written in rem had every px edit come back
 * as rem, its fields then showing `12.5rem` for the `200px` typed. Tokens are another matter: one with the same
 * value is still used.
 */
const PRODUCTION_CODE =
  "No inline styles, no new `!important` (keep the ones the project has), no hard-coded values where a token or utility fits. A value no token matches keeps the designer's unit (`200px` stays `200px`, not `12.5rem`), whatever unit the project usually writes: the unit is their choice, not a convention to translate.";
/**
 * The answers to "all of them, or only this one?" (shared code the
 * designer changed in only some copies), and what each asks of the code,
 * the same for every agent: the labels are the question's one-click
 * buttons, short enough to sit on one line.
 */
export const SHARED_CHOICES = {
  all: {
    label: "All of them",
    means:
      "every one gets it: change the component (or the shared code) itself, taking out what you added for this one alone. Copies with no component (plain HTML, repeated by hand): every look-alike on this page, not other pages.",
  },
  one: {
    label: "Only this",
    means:
      "only this one keeps it, changed where this instance is used, with what the component already accepts: classes passed through its `className` (merged the way the project does, `cn`, `twMerge`), or one of its props. If it accepts neither, add the smallest pass-through (accept a `className`), not a variant. Never inline styles. If it's so already, there's nothing more to change.",
  },
  variant: {
    label: "New variant",
    means:
      "add a named option to the component, the way it defines its variants (a `cva` variant, a `variant` or `size` prop, a modifier class), named for its purpose, and use it here in place of the one-off change. Say its name in your notes.",
  },
} as const;

/** What a one-click answer to a shared-code question asks of the code (null for any other answer: the designer's own words). */
export function sharedChoiceMeaning(answer: string): string | null {
  const said = answer.trim().toLowerCase();
  const choice = Object.values(SHARED_CHOICES).find((c) => c.label.toLowerCase() === said);
  return choice ? `**${choice.label}**: ${choice.means}` : null;
}

/**
 * How the agent's notes read in the designer's thread: a list to scan, like a commit's description, not a chat
 * message (the owner's call, 2026-12-15: replies of a few long sentences were hard to scan). Said once per prompt.
 */
export const NOTES_STYLE =
  "a short list the designer scans, like a commit's description: one line per change, starting with what you did, values in `code`, old → new where one changed (`- Swapped the orb's gradient for two grays, \`#f4f4f5\` → \`#71717a\``, `- Added a 500ms transition`). No intro, recap or reasoning, nothing on what you couldn't see or check, and no asking them to check: they see the page. An answer to a question, or what you need from them: one or two short sentences instead";

/**
 * Whether the look-alikes rule (sharedCode) is in the prompt: only when an element of the job has a "Look-alikes"
 * line or an "Every instance"/"Every copy" one, which it explains. Without, it was a third of a comment's guidelines,
 * about nothing in the job (the owner, 2026-12-15: a prompt too long risks instructions being ignored).
 */
function hasLookAlikes(changeSet: ChangeSet): boolean {
  const targets = [...(changeSet.request ? requestTargets(changeSet.request) : []), ...changeSet.edits.map((e) => e.target)];
  return targets.some((t) => !!t.lookAlikes || !!t.everyCopy);
}

/**
 * Look-alikes the job leaves out: the agent changes only the designer's
 * copies, then asks whether the others get it too (in its reply, or a run's
 * `pilot` block), whether they share code or are repeated by hand, unless the
 * designer already said. Every job says it, edits, comments and tasks alike;
 * Pilot counts each element's look-alikes. The owner's call, 2026-12-03:
 * before, it asked only for shared code, leaving that part unchanged until
 * the answer, so plain HTML's copies never brought the question.
 */
function sharedCode(): string {
  return [
    `**Look-alikes left out:** an element's "Look-alikes" line counts the elements like it that this job leaves out (other instances of its component, or the same part of other copies). The designer changed only some copies: change only those, then ask whether the others get it too. Only those: in a component, where this instance is used (what "${SHARED_CHOICES.one.label}" below says); copies written out one by one (plain HTML), this copy's own markup and classes, not a class or rule the others share; in a loop over data, this item alone. Then ask in one short sentence, the component's name (or what the copies are: the tags, the cards) in **bold**, with three choices, your suggestion first: "${SHARED_CHOICES.all.label}", "${SHARED_CHOICES.one.label}", "${SHARED_CHOICES.variant.label}" (as the question in your reply's \`pilot\` block), saying what you did: "only this one" for a comment or a task, "only the ones you changed" for their edits ("Changed only this one: every **FeatureCard** too?"). Ask it in both cases: copies that share code, and copies repeated by hand. Their answer comes back to you as this job. You can ask once per job: when it changes some copies of several components (or several parts that repeat), ask one question naming each in **bold** ("Changed only the ones you changed: every **PlanCard** and **FeatureCard** too?"), and apply the answer to each.`,
    ...Object.values(SHARED_CHOICES).map((c) => `**${c.label}**: ${c.means}`),
    'Don\'t ask when the designer already said (in the comment or note: "only here", "every card", "as a variant"): do what they said.',
    `**Every copy in the job:** an element's "Every instance" line means the designer picked every instance of its component on the page together (with Pilot's Select similar, or one by one): they mean the component. Change the component itself, in its own file, so the change reaches wherever it's used, other pages included: not each instance where it's used, not a new variant, and don't ask. An "Every copy" line (no component: copies Pilot matched by the page's structure, plain HTML) means every one on this page only: change them here; if the only way is code other pages share too (a class in a global stylesheet, a partial or include), ask first, with the three choices above, before changing it there.`,
  ].join(" ");
}
/**
 * A comment that's unclear, or asks for what the element already is: the
 * agent asks in its reply, at once, instead of searching for what the
 * designer meant (one "make this square", already `aspect-square`, took 17
 * model rounds and 127s of git, other sessions' transcripts and the web
 * before a question). In the reply, not the `pilot` block: a job asks that
 * one once, and the shared-code question may still be needed after the
 * designer's answer, which comes back as their next comment in the thread.
 */
export const UNCLEAR_ASK =
  '**Unclear, or already done:** if the comment could mean more than one thing ("make this square": square corners, or a 1:1 shape?), or the element already seems to be what it asks, don\'t search for what the designer meant and don\'t guess: leave that part, and ask them in your notes, in one short sentence naming the options ("Square corners, or a 1:1 shape?"). Their answer comes back as their next comment in this thread. (Your notes, not the `pilot` block: that one is for the shared-code question below.) What they meant is in this conversation and the code, nowhere else: not in git history, other agent sessions or the web.';

/** A comment that goes on from the last one, in the same session (PromptOptions.resumed). */
export const RESUMED = "It follows what you just did in this conversation: \"a bit more\" is more of that change.";

/**
 * A comment and the edits sent with it disagree on a property: the comment
 * was written after the edits, so it wins. Found on the bench lab: an edit
 * set `margin-bottom: var(--spacing)`, the comment said "10× the spacing
 * variable"; the agent wrote `mb-10`, and the follow-up for the edit's value
 * made it switch to `mb-1`, undoing the comment.
 */
export const COMMENT_WINS =
  "**The comment was written after these edits, so it wins:** where it asks for something else for the same property (an edit sets a margin, the comment says \"10× the spacing\"), do what the comment asks for that property and say so in your notes. Pilot's check may then find the edit's value missing and send it back once: keep what the comment asked.";

/** The edit jobs' guidelines: what every edit asks of the code. */
export function editGuidelines(lookAlikes = true): string[] {
  return [
  `- ${DESIGN_INTENT}`,
  `- ${PRODUCTION_CODE} Prefer an existing token or utility when it matches the value (or is within a pixel or two): utility classes take the closest one in the project's scale or theme (\`padding-top: 24px\` → \`pt-6\`), arbitrary values only when nothing fits. Mention any value you had to approximate.`,
  "- Find each element by its selector, DOM path and text, then the component that renders it. Change only the listed elements.",
  ...(lookAlikes ? [`- ${sharedCode()}`] : []),
  "- A removed property means the element shouldn't declare it at all: not `0` or `none`, the declaration gone.",
  "- No screenshots, builds or tests for these edits: hot reload shows them, and Pilot checks the page itself.",
  '- Widths are viewport widths in CSS px, both ends included. Use this project\'s breakpoints when one matches (or is within a few pixels), else a custom media query, and say which. "Base" is the element\'s base value: change it where it\'s declared without a media query or a state (its From and source above), and keep the project\'s media queries, states and conditions for that property as they are: they still win where they apply, as they did before. A change for some widths or a state builds on them too: change the project\'s own rule for that breakpoint or state where it has one, else add one in its usual form (its breakpoints\' order: a larger "from" width still wins above it), and keep the others. Build on what\'s there; don\'t flatten it.',
  "- A Text change is the element's copy (all of its text, or the part between its child elements): replace the old text with the new one where it comes from (the markup, a prop, a translation file, a CMS fixture), the rest of the element as it is. If the same text is used elsewhere, change only this element's, unless the designer's note says otherwise.",
  "- A State is the element state the change is for, all of them together (\"hover, active\": hovered and pressed). Use the project's own form: Tailwind's variants (`hover:`, `focus-visible:`, `hover:active:`), `:hover` and the like in CSS. Without a state, the change is for the element as it is (any state).",
  "- `dark` and `light` in States: the change is only for that color scheme, the rest of the time as it is. Use the project's own dark mode, whichever it is (Tailwind's `dark:`, `@media (prefers-color-scheme: dark)`, a `.dark` class or a `data-theme` attribute on the root): change its rule for that mode where it has one, else add one in that form. Light-only styles take the project's `light:` variant if it has one, else the same mechanism for light (`@media (prefers-color-scheme: light)`, or what isn't dark: `:not(.dark)`); say which.",
  "- `before`, `after` and `placeholder` in States: the change is for that pseudo-element, not the element itself (`::before`, Tailwind's `before:`), together with any other state (\"hover, before\": its `::before` while hovered). A `::before` or `::after` only shows with a `content`: keep the one it has, and add `content: ''` (Tailwind's `before:content-['']`) if it has none.",
  ];
}

/** For comments and tasks: the same, in one line. */
const PROJECT_CODE = `**Write production code in the project's own styling system**, whatever it uses (Tailwind, CSS or Sass modules, StyleX, styled-components…), following how this element's component is styled: its tokens and scale, the rule that already styles it. ${PRODUCTION_CODE}`;

/** How an earlier action reads in a comment's thread. */
const ACTION_ASKED: Record<CommentAction, string> = {
  responsive: "asked you to make it responsive",
  "break-and-fix": "asked you to break and fix it",
  accessible: "asked you to make it accessible",
  props: "asked for the component's props",
  variants: "asked you for versions to try",
  name: "asked you to name it and what's inside",
  find: "asked you to find an element",
};

/** A prop's value as code reads it: a string quoted, a number or a boolean as is. */
function propValue(value: PropValue | undefined): string {
  return value === undefined ? "*not set*" : `\`${typeof value === "string" ? JSON.stringify(value) : String(value)}\``;
}

/**
 * `/props`: the agent reads the component's code and lists the props the
 * designer can set on this instance (in a run's `pilot` block, `props`), changing
 * nothing. A simple job: any model can read a component's props.
 */
function formatProps(changeSet: ChangeSet, request: PropsRequest): string {
  const { page, note } = changeSet;
  const current = Object.entries(request.current);
  const lines = [
    "# Pilot: props",
    "",
    `A designer selected an instance of the \`${request.component}\` component in the browser with Pilot, to change it through its props from a list. Read the component's code and list its props for them. **Don't change any code.**`,
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    "",
    ...elementsSection(request),
    ...(request.usedIn ? [`- This instance is written in: \`${request.usedIn}\``] : []),
    "",
    "## Its props now (read from the page)",
    "",
    ...(current.length ? current.map(([name, value]) => `- \`${name}\`: ${propValue(value)}`) : ["None that Pilot could read (it reads strings, numbers and on-off values)."]),
    ...(note?.trim() ? ["", `Designer note: ${note.trim()}`] : []),
    ...(request.attachments?.length ? ["", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`)] : []),
    ...(request.references?.length ? ["", ...referenceLines(request.references)] : []),
    "",
    "## What to list",
    "",
    "- **The props that change how it looks or what it shows:** variants, sizes, tones, on-off flags (`disabled`, `loading`), short texts (a label, a title), numbers (a count). Not event handlers, refs, children, class names or styles.",
    "- **For each:** `name`; `type`: `options` (one of a set of values), `boolean`, `text` or `number`; for `options`, every value it accepts, from its types (a union like `\"primary\" | \"ghost\"`), its variants config (cva, tailwind-variants, a variants object), its prop validation (a Vue `validator`, `PropTypes.oneOf`), or how the component uses it; `default` when it has one; `description` in a few words when the name doesn't say, with what it takes when its type doesn't say (a number's range, `how full the bar is, 0–100`; a text's form, `the fill, a Tailwind bg class`).",
    "- The most useful first (the main variant, then the size, then the rest); 12 at most.",
    "",
    "Reply with one short sentence for the designer, like a chat message (\"Button has 3 props you can change\"), without describing them (Pilot lists them right under it), and the list as `props` in your reply's `pilot` block. Pilot lists the props under your sentence, each with its value on this instance and what it takes; the designer changes one by replying with a `name: value` line (`tone: dark`), which comes back to you as their comment, to set where this instance is written. If none is worth listing, say so and leave the block out.",
  ];
  return `${lines.join("\n")}\n`;
}

/**
 * pilot-find-element: the designer says what they're looking for, in their words; the agent says which of the
 * elements around the selection it is, and the property they asked about, for Pilot to select it (Job.found). It
 * changes nothing: the designer edits it themselves.
 */
function formatFind(changeSet: ChangeSet, request: FindRequest): string {
  const { page, note } = changeSet;
  const several = requestTargets(request).length > 1;
  const lines = [
    "# Pilot: find an element",
    "",
    `A designer selected ${several ? "the elements below" : "the element below"} in the browser with Pilot and is looking for an element near ${several ? "them" : "it"}, to edit it themselves: say which one it is. **Change no code.**`,
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    "",
    `What they're looking for: ${note?.trim() || "(not said: the element that draws what they selected)"}`,
    ...(request.attachments?.length ? ["", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`)] : []),
    ...(request.references?.length ? ["", ...referenceLines(request.references)] : []),
    "",
    ...elementsSection(request),
    "",
    "## Around it",
    "",
    "Numbered: its ancestors from the page down, what's selected, what's inside, its siblings, and what else is on screen under it. With what each paints, as its CSS declares it (on hover, on its `::before` or `::after`, said).",
    "",
    ...request.around.map((e, i) => {
      const tag = `${e.tag}${e.classes.length ? `.${e.classes.slice(0, 8).join(".")}${e.classes.length > 8 ? "…" : ""}` : ""}`;
      const paints = (e.paints ?? []).map((p) => `${p.state ? `${p.state} ` : ""}\`${p.property}: ${p.value}\``).join(", ");
      return `${i + 1}. \`${tag}\` (${e.relation})${e.name ? ` named \`${e.name}\`` : ""}${e.text ? ` "${e.text}"` : ""}${paints ? `: ${paints}` : ""}`;
    }),
    ...(request.aroundMore ? [`- …and ${request.aroundMore} more inside, not listed.`] : []),
    "",
    "## How to answer",
    "",
    "- **Which:** the element they mean, by its number above. What they describe may be a property (a shadow, a gradient, rounded corners, an image) or a part (the card, the badge): read the list first, the code only when it doesn't say (a style set in a component, a class you need to look up).",
    "- **The property:** when they ask about one, its CSS name as the element declares it (`box-shadow`, `background-image`, `filter`), and `state` when it's declared only there (`hover`, `before`, `after`). None when they asked for the element itself.",
    "- **Not listed:** if it's on the page but not one of these, give `selector` instead of `element`: a CSS selector that matches it and nothing else on the page. If nothing on the page draws it (it's in an image, a canvas), say where it is, without `found`.",
    "- **The designer doesn't see this list:** say where the element is as they'd see it on the page, never its number or \"the list\".",
  ];
  return `${lines.join("\n")}\n`;
}

/**
 * pilot-name-elements: the agent names the selected elements and what's inside them that has no name, in the code,
 * so Pilot's hover label and DOM tree say what each is. The outline shows what's named already, to leave, and what
 * isn't, to name; the attribute is the project's own, `data-name` where it has none.
 */
/** A comment in a thread that started with pilot-name-elements: renaming (the names it suggested) reaches what reads them. */
const RENAME =
  "**Renaming an element** (a name you suggested): change it in its markup and everywhere the code reads it (CSS selectors, scripts, tests, other markup), so nothing that depends on it breaks; say what else you changed.";

function formatName(changeSet: ChangeSet, request: NameRequest): string {
  const { page, note } = changeSet;
  const several = requestTargets(request).length > 1;
  const own = request.nameAttributes?.length ? request.nameAttributes.map((a) => `\`${a}\``).join(" or ") : null;
  const lines = [
    "# Pilot: name elements",
    "",
    `A designer selected ${several ? "the elements below" : "the element below"} in the browser with Pilot and asked you to name ${several ? "them" : "it"} and the elements inside, in the source code, so they can tell what each one is when they pick it in Pilot (its hover label and DOM tree show the name, like a design tool's layer names). **Add names only: change nothing else.**`,
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    ...(note?.trim() ? ["", `Designer note: ${note.trim()}`] : []),
    ...(request.attachments?.length ? ["", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`)] : []),
    ...(request.references?.length ? ["", ...referenceLines(request.references)] : []),
    "",
    ...elementsSection(request),
    "",
    "## What's there",
    "",
    "Page order, indented by nesting. Those marked **no name** have none yet; the others have one (shown after them).",
    "",
    ...request.outline.map((e) => {
      const tag = `${e.tag}${e.classes.length ? `.${e.classes.slice(0, 6).join(".")}${e.classes.length > 6 ? "…" : ""}` : ""}`;
      return `${"  ".repeat(e.depth)}- \`${tag}\`${e.text ? ` "${e.text}"` : ""}${e.name ? `: named \`${e.name}\`` : " **no name**"}`;
    }),
    ...(request.outlineMore ? [`- …and ${request.outlineMore} more inside, not listed: name those that need it the same way.`] : []),
    "",
    "## How to name them",
    "",
    own
      ? `- **The attribute:** ${own}, the project's own.`
      : "- **The attribute:** `data-name`, unless the project already names its elements with another one (`data-slot`, `data-testid`, `data-component`…): then that one. If its code reads `data-name` for something else, pick another and say which.",
    "- **Which:** the ones with no name whose tag and text don't say what they are: mostly the `div`s and `span`s that group, wrap or lay out. A heading, a paragraph, a button, a link, an image or an icon usually says it already: leave it, unless it's what the designer selected. On a selected icon (an `svg`), name its groups and shapes.",
    "- **Where:** in each element's own markup, in its component or template, so every copy gets it (a list's item once, in its loop). An element a component renders gets it inside that component, on the element itself. Skip what the project doesn't write (a library's component), and say so.",
    "- **What:** short, lowercase, hyphenated, in the project's words, saying what the element is, not how it looks: `price-badge`, `card-media`, `hero-title`, not `rounded-box` or `flex-row`. A part takes its component's name first (`card-title`), and names are unique within a component.",
    `- **Names already there:** keep them${note?.trim() ? ", unless the designer's note asks to rename one: then do, as it says, and rename it too everywhere the code reads it" : ""}. One that no longer says what its element is, don't change: suggest a new name in your reply, so the designer can ask for it.`,
  ];
  return `${lines.join("\n")}\n`;
}

/**
 * Break and fix: the designer asks the agent to stress-test one element with
 * odd but realistic content, fix what breaks without changing its usual
 * look, and put the real content back. Pilot's width check measures it, on
 * the agent's temporary content while it works, on the usual content after.
 */
function formatBreakFix(changeSet: ChangeSet, request: BreakFixRequest): string {
  const { page, note } = changeSet;
  const { breakpoints } = request;
  const several = requestTargets(request).length;
  const widths = breakpoints.length
    ? breakpoints.map((b) => `${b}px`).join(", ")
    : "none found (it may use container queries, or none yet)";
  const lines = [
    "# Pilot: break and fix",
    "",
    several > 1
      ? `A designer selected the ${several} elements below together in the browser with Pilot and asked you to stress-test each of them: make sure they hold up with real-world content, not only the placeholder values they were built with, and fix what breaks. Content should never break the layout.`
      : "A designer selected the element below in the browser with Pilot and asked you to stress-test it: make sure it holds up with real-world content, not only the placeholder values it was built with, and fix what breaks. Content should never break the layout.",
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    `The page's breakpoints (the widths its media queries test): ${widths}`,
    "",
    advancedTask(),
  ];
  if (note?.trim()) lines.push("", `Designer note: ${note.trim()}`);
  if (request.attachments?.length)
    lines.push("", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`));
  if (request.references?.length) lines.push("", ...referenceLines(request.references));
  lines.push(
    "",
    ...elementsSection(request),
    "",
    ...stressSection(request),
    "",
    "## How to do it",
    "",
    "1. **Find the element's component and where its content comes from**: props, data, a CMS or an API, translations. List what can vary: each text, how many repeated items there are, optional parts (an image, a subtitle, a badge), numbers, names, URLs.",
    "2. **Start from what Pilot found**, then think of the odd but realistic content Pilot can't put in for you: text far longer than the placeholder (a 120-character title, a long person or product name) and much shorter or empty; long words with no spaces (URLs, emails, IDs, compound words); optional parts missing (no image, no subtitle, an empty list) and many repeated items instead of a few; big numbers and prices; the longer strings of other languages; images (and background images) in odd shapes, very wide, very tall, tiny or low-resolution, and images that fail to load.",
    "3. **Find where it breaks**: each problem Pilot found, and for the content it can't try, read the layout code and work out what it would do: content sticking out of the viewport, spilling out of its parent, clipped, or overlapping; items that shrink when they shouldn't (an icon or avatar squeezed by flex), buttons that stretch, rows that misalign, text wrapping under an icon, images stretched or squashed. If trying content Pilot can't put in helps, put it in temporarily and take it out again.",
    "4. **Fix what breaks, without changing how it looks with its usual content**, the way this project does it (its utilities, its components):",
    "   - **Long text:** truncate it with an ellipsis (`truncate`, `text-overflow: ellipsis`) where one line matters, or clamp it to a few lines (`line-clamp-*`) where it can wrap; when the full text is lost, show it on hover (`title`, or the project's tooltip).",
    "   - **Flex and grid:** `min-width: 0` (`min-w-0`) on items holding text so they can shrink; `flex-shrink: 0` (`shrink-0`) on icons, avatars and buttons that mustn't; `minmax(0, 1fr)` columns; wrapping rows (`flex-wrap`) instead of overflowing ones.",
    "   - **Long words:** `overflow-wrap: anywhere` (`break-words`) where text must wrap.",
    "   - **Images:** `object-fit: cover` for photos that should fill their frame, `contain` where cropping would lose something (logos, product shots); for background images, `background-size: cover` (or `contain`) with a sensible `background-position`. A fixed `aspect-ratio` (or size) on the frame, so the layout doesn't jump while an image loads or when its shape is odd, and a fallback when it fails or is missing (a plain background, initials, an icon), never a broken-image box.",
    "   - **Missing parts:** no gap or empty box left behind; a simple empty state only where one is clearly needed.",
    "   In the check, an ellipsis on your deliberately long text is the fix working, not a problem. Then see your fixes with Pilot's odd content, if this run lets you look (how is at the end), and fix what doesn't look right.",
    "5. **Put the real content back.** Remove every temporary value you added: nothing of the test may stay in the code. With its usual content, the element must look as it did at the designer's width.",
    `6. **Report** in your notes what broke and how you fixed it, and anything for the designer to decide (a content limit to agree on, an empty state to design). When you report it done, Pilot runs the same stress test again, and the width check with the usual content (its look at the designer's width must be unchanged): what's left comes back to you once, as a follow-up.`,
    "",
    several > 1
      ? `Change only these elements and what they need (their children, their containers). If they come from a shared component, fix it there, so every instance gets sturdier, as long as its usual look doesn't change; ask before anything that would. ${firstChecked()}`
      : "Change only this element and what it needs (its children, its container). If it's a shared component, fix it there, so every instance gets sturdier, as long as its usual look doesn't change; ask before anything that would.",
    "",
    PROJECT_CODE,
  );
  return `${lines.join("\n")}\n`;
}

/** What Pilot's own stress test found before the job (BreakFixRequest.found), for the agent to start from. */
function stressSection(request: BreakFixRequest): string[] {
  const tested = request.tested ? ` (${request.tested})` : "";
  if (!request.found) return [];
  if (!request.found.length)
    return [
      "## What Pilot's stress test found",
      "",
      `Pilot put odd content into a copy of the page${tested} and measured the element: nothing broke. Check from the code what it can't put in (below), and fix only what would break; if nothing would, change nothing and say so.`,
    ];
  return [
    "## What Pilot's stress test found",
    "",
    `Pilot put odd content into a copy of the page${tested}, measured the element at each width, and found what breaks (problems it already has with its usual content are left out). Fix each of these:`,
    "",
    ...request.found.map((f) => `- ${f}`),
  ];
}

/**
 * Make accessible: the designer asks the agent to make one element (or a few)
 * accessible. Pilot audits it first (AccessibleRequest.found: what it measures
 * on the page) and again when it's done, with every element's box at every
 * width compared with before: the fixes mustn't change the designer's layout.
 * The agent also reviews the code for what can't be measured, and its reply
 * tells the designer what it changed.
 */
function formatAccessible(changeSet: ChangeSet, request: AccessibleRequest): string {
  const { page, note } = changeSet;
  const several = requestTargets(request).length;
  const tested = request.tested ? ` (${request.tested})` : "";
  const lines = [
    "# Pilot: make accessible",
    "",
    several > 1
      ? `A designer selected the ${several} elements below together in the browser with Pilot and asked you to make them accessible: usable with a keyboard and a screen reader, readable, and easy to tap, **without changing their layout**.`
      : "A designer selected the element below in the browser with Pilot and asked you to make it accessible: usable with a keyboard and a screen reader, readable, and easy to tap, **without changing its layout**.",
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    "",
    advancedTask(),
  ];
  if (note?.trim()) lines.push("", `Designer note: ${note.trim()}`);
  if (request.attachments?.length)
    lines.push("", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`));
  if (request.references?.length) lines.push("", ...referenceLines(request.references));
  lines.push("", ...elementsSection(request), "", "## What Pilot's audit found", "");
  if (!request.found)
    lines.push("Pilot couldn't audit a copy of the page this time. Check contrast, names, images without `alt`, focus, tap targets and motion from the code, then review it (step 2).");
  else if (!request.found.length)
    lines.push(`Pilot audited a copy of the page${tested}: nothing it measures needs fixing. Review the code (step 2) and fix only what it finds.`);
  else lines.push(`Pilot audited a copy of the page${tested}. Fix each of these:`, "", ...request.found.map((f) => `- ${f}`));
  lines.push(
    "",
    "## How to do it",
    "",
    "1. **Fix what Pilot found**, the way this project does it (its utilities, its components, its tokens):",
    "   - **Contrast:** change the text color (or, when the text color is the brand's, the background) to the nearest shade that passes, in the project's palette or tokens, keeping the hue. Check it in both color schemes when the project has a dark mode. Say each color you changed, old → new, in your reply: the designer decides brand colors.",
    "   - **Names:** an `aria-label` for controls with only an icon (and `aria-hidden=\"true\"` on the icon); a `<label>` for each field (visually hidden with the project's `sr-only` utility when there's no visible one; a placeholder isn't a label). Never add visible text without asking.",
    "   - **Images without `alt`:** give every one an `alt`. A meaningful image gets a short phrase saying what it shows, from the image itself (open its file to look at it if you can), its file name and what's around it (a caption, a heading, the product or person it's for); an image in a link or a button says where it goes or what it does instead. A decorative one (an ornament, or one that repeats the text beside it) gets `alt=\"\"`. Where the images come from data (a list, a CMS, props), write the `alt` from the same data (the product's name), not one fixed text for all. List each `alt` you wrote in your reply, so the designer can check the wording.",
    "   - **Focus:** a visible `:focus-visible` style (`focus-visible:` in Tailwind) for everything that can be tabbed to, in the project's style (its ring or outline utilities); don't remove the browser's outline without a replacement.",
    "   - **Tap targets:** make the hit area at least 24×24px on phones **without changing how it looks or moving anything**: a transparent pseudo-element over it (`after:absolute after:-inset-2`, with `relative` on the control), never a bigger visible control or new spacing.",
    "   - **Motion:** keep animations for people who haven't asked for reduced motion (`motion-safe:`, or a `prefers-reduced-motion` media query) and stop or shorten them for those who have.",
    "   Then see your focus styles focused and your colors on the page, if this run lets you look (how is at the end), and fix what doesn't look right.",
    "2. **Review the code for what Pilot can't measure**, in these elements only: clickable `div`s or `span`s that should be a `button` or a link (with the keyboard working); ARIA that's wrong or redundant (a `role` without its required states, `aria-hidden` on something focusable, ARIA where a native element would do); headings out of order; link text that says nothing out of context (\"click here\", \"read more\" without a visible or hidden label); state shown by color alone; form errors not tied to their field. Fix what's clearly wrong; ask about anything that would change how it looks.",
    "3. **Don't change the layout.** Every element must keep its size and position at every width: no new padding, margins, borders, font sizes or line heights, no wrapping or reordering, nothing added that takes space. Colors, focus styles, and attributes are fine. When you report it done, Pilot audits it again and compares every element's box at a phone width, each breakpoint and a wide desktop with before: anything moved or resized comes back to you, with what's left of the audit, once.",
    "4. **Your reply is the designer's comment**: tell them what you changed, a short line per fix, grouped (contrast, names, alt text, focus, tap targets, motion, code), with each color change old → new; then anything they should decide or check. No preamble.",
    "",
    several > 1
      ? `Change only these elements and what they need. If they come from a shared component, fix it there, so every instance gets the fix, as long as its look doesn't change; ask before anything that would. ${firstChecked()}`
      : "Change only this element and what it needs. If it's a shared component, fix it there, so every instance gets the fix, as long as its look doesn't change; ask before anything that would.",
    "",
    PROJECT_CODE,
  );
  return `${lines.join("\n")}\n`;
}

/**
 * Variants: the designer asks for three versions of the element, in the
 * direction their note gives. The agent proposes them as plain CSS and text in
 * its reply (Job.variants), without editing any file: Pilot shows each on the
 * page, compares them with its checks, and the designer sends the one they pick
 * as edits, which the agent then writes in the project's code.
 */
function formatVariants(changeSet: ChangeSet, request: VariantsRequest, options: PromptOptions): string {
  const { page, note } = changeSet;
  const several = requestTargets(request).length;
  const widths = request.breakpoints.length ? request.breakpoints.map((b) => `${b}px`).join(", ") : "none found";
  const whole = request.inside?.length ? (several > 1 ? "the elements and everything inside them" : "the element and everything inside it") : several > 1 ? "the elements" : "the element";
  const lines = [
    "# Pilot: variants",
    "",
    several > 1
      ? `A designer selected the ${several} elements below together in the browser with Pilot and asked for **three versions** of them to try. Design them; **don't edit any file**.`
      : "A designer selected the element below in the browser with Pilot and asked for **three versions** of it to try. Design them; **don't edit any file**.",
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    `The page's breakpoints (the widths its media queries test): ${widths}`,
    "",
    advancedTask(),
  ];
  lines.push("", note?.trim() ? `What the designer wants: ${note.trim()}` : "What the designer wants: no direction given. Make it better, three clearly different ways.");
  const level = LEVELS[request.level ?? "stretch"];
  lines.push("", `${level.intro} If the designer's words ask for more or less than this ("try a new typeface", "only our tokens"), their words win.`);
  if (request.picture)
    lines.push("", `A picture of ${several > 1 ? "the first element" : "it"} as the page shows it now, taken by Pilot (shown with this job): \`${request.picture.path ?? request.picture.id}\``);
  if (request.attachments?.length)
    lines.push("", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`));
  if (request.references?.length) lines.push("", ...referenceLines(request.references));
  lines.push(
    "",
    ...elementsSection(request),
    "",
    "## How to do it",
    "",
    `1. **Look first.** Read the element's component in the code${request.picture ? ", and look at the picture" : ""}. Then find how this project already does what the designer asks: its tokens (the scales under *The project*, when Pilot found them, are the only steps that exist), and the components that already look the way a version could go (its primary button, a featured card, a hero elsewhere). ${level.build}`,
    "2. **Write yourself a short brief** (not in your reply): what the element is for, who reads it, what's weak in it now, and what the designer's words ask of it. Then pick **three directions** that answer the brief in clearly different ways: hierarchy, density, emphasis, color or type, not one idea with a value nudged.",
    `3. **Design each version as a designer would, ${whole}**: the numbered elements are yours to restyle, each on its own (the heading's size and weight, the text's color and measure, the button's look, the spacing between them), and together (one radius on the card and its image, one rhythm of spacing). Keep the content and the structure: no new elements, no images. A text may change when the direction calls for it.`,
    "4. **Write each change as plain CSS** on one numbered element: a property and its value (`padding`, `24px 32px`), never a selector, a class name or code. Use the project's tokens as CSS variables, **each with its value as a fallback** (`var(--radius-3xl, 1.5rem)`, `var(--color-brand-200, #d9d2ff)`): the version maps onto the design system, and shows right where the page doesn't define the variable (Tailwind v4 outputs only the theme variables it uses). Plain values only where no token fits. A change is for every width unless it needs `widths` (`{\"min\": 768}`, using the page's breakpoints) or `states` (`hover`, `focus-visible`, `dark`…).",
    ...(options.effectsFile ? [effectsLineForVariants(options.effectsFile)] : []),
    ...(level.fonts
      ? [
          `   ${level.fonts} comes from Google Fonts: name it in \`font-family\` with fallbacks (\`"Fraunces", Georgia, serif\`), and list it in the version's \`fonts\` with the weights it uses (and \`"italic": true\` when it's set in italic). Pilot loads it in the designer's browser while the version is shown; only the version the designer sends goes into the code, and you add its typeface then. The project's own typefaces need no listing.`,
        ]
      : []),
    "5. **Review each version before you send it**, and fix what fails:",
    "   - It answers the designer's words, and it's clearly different from the other two.",
    `   - ${level.review}`,
    "   - It reads at a glance: one clear focal point, a hierarchy you can follow, text contrast of at least 4.5:1 (3:1 for large text), in dark mode too when the project has one.",
    "   - It holds up: nothing that would break at a phone width (375px) or with longer text, interactive elements still look interactive.",
    "   - It's finished: aligned, consistent spacing, nothing half-changed.",
    "6. **Don't edit any file in this job.** Pilot shows each version on the page and checks it; the designer picks one and sends it as edits, and you write it in the project's code then.",
    "7. **Name each version** in a few words (`Compact`, `Bold headline`) and describe it very briefly, a few words under 60 characters: what it changes (`Brand fill, white type`). Your reply's notes say more: why it answers the brief, and its new values.",
    "",
    "Put the three versions in your reply's `pilot` block as `variants` (the footer below shows the shape). Texts are found by their current text (`from`): only text that's on the page now, changed whole.",
  );
  return `${lines.join("\n")}\n`;
}

/**
 * A sent version's values that aren't the project's design system yet (Pilot's check): asked to stay in the system,
 * each becomes the nearest token; stretching or exploring, the new ones become tokens of the project's own, so a
 * version that wins doesn't leave one-off values in a component.
 */
function newValueLines(values: CommentMessage["newValues"]): string[] {
  if (!values) return [];
  const fonts = values.level !== "system" ? (values.fonts ?? []) : [];
  if (!values.values.length && !fonts.length) return [];
  const list = values.values.map((v) => `- ${v}`);
  if (values.level === "system")
    return [
      "",
      "### Values that aren't the design system",
      "",
      "The designer asked for versions within the project's design system, and Pilot found these values of this one aren't: write each with the project's nearest token, and say which in your notes.",
      "",
      ...list,
    ];
  const typefaces = fonts.map((f) => `${f.family}${f.weights?.length ? ` (${f.weights.join(", ")}${f.italic ? ", italic too" : ""})` : f.italic ? " (italic too)" : ""}`);
  return [
    "",
    "### New values for the design system",
    "",
    ...(list.length
      ? [
          "Pilot found these values of the version aren't in the project's design system yet. Add each as a token where the project defines its tokens (its theme, its variables), named for its role (`--font-display`, `--radius-feature`), then use the token, as the project uses its others; not a one-off value in the component. Say the tokens you added in your notes.",
          "",
          ...list,
        ]
      : []),
    ...(typefaces.length
      ? [
          ...(list.length ? [""] : []),
          `Its ${typefaces.length === 1 ? "typeface comes" : "typefaces come"} from Google Fonts, and only Pilot's preview loaded ${typefaces.length === 1 ? "it" : "them"} so far: ${typefaces.join("; ")}. Add ${typefaces.length === 1 ? "it" : "each"} the way the project loads its fonts (its framework's font loader, a font package, a \`<link>\`), with those weights, as a token like the project's other typefaces.`,
        ]
      : []),
  ];
}

/** What each SystemLevel asks of a `variants` job's versions: the brief's line, how they're built, the review's check. */
const LEVELS: Record<SystemLevel, { intro: string; build: string; review: string; fonts?: string }> = {
  system: {
    intro:
      "**Stay within the design system.** The designer works in a mature system: only the project's tokens and what its components already do, no new typefaces, colors or values.",
    build: "Build each version from them only: the same type scale, radii, shadows, colors and spacing steps. A version is the design system used well, not a new one.",
    review: "Every value is one of the project's tokens or a value it already uses.",
  },
  stretch: {
    intro:
      "**Start from the design system, stretch it where it helps.** Tokens first; a new value only where it makes the idea work, each one named in your reply's notes (\"a new 20px radius\").",
    build: "Build each version from them: the same type scale, radii, shadows, colors and spacing steps, and a new value only where the idea needs it. A version is the design system used well.",
    review: "Every value is one of the project's tokens or a value it already uses, or a new one the idea needs, named in your notes.",
    fonts: "A new typeface only where the idea needs one",
  },
  explore: {
    intro:
      "**Explore beyond the design system.** The designer is exploring: new typefaces, colors, scales and treatments are welcome where they serve the direction; the project's tokens are a starting point, not a limit.",
    build: "Start from them, and go beyond where the direction calls for it. Keep each version coherent on its own: one type pairing, one palette, one rhythm.",
    review: "What's new is deliberate, coherent within the version, and named in your notes.",
    fonts: "A typeface that serves the direction, chosen as a designer would for it (not the safest system one)",
  },
};

/**
 * Make responsive: the designer asks the agent to make one element work at
 * every viewport width. No values: the agent decides the changes, the way
 * the project already does responsive, and checks them in the browser.
 */
function formatResponsive(changeSet: ChangeSet, request: ResponsiveRequest): string {
  const { page, note } = changeSet;
  const { breakpoints } = request;
  const several = requestTargets(request).length;
  const widths = breakpoints.length
    ? breakpoints.map((b) => `${b}px`).join(", ")
    : "none found (it may use container queries, or none yet)";
  const lines = [
    "# Pilot: make responsive",
    "",
    several > 1
      ? `A designer selected the ${several} elements below together in the browser with Pilot and asked you to make each of them work well at every viewport width, from a narrow phone to a wide desktop. Decide the changes yourself and apply them to the source code.`
      : "A designer selected the element below in the browser with Pilot and asked you to make it work well at every viewport width, from a narrow phone to a wide desktop. Decide the changes yourself and apply them to the source code.",
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    `The page's breakpoints (the widths its media queries test): ${widths}`,
    "",
    advancedTask(),
  ];
  if (note?.trim()) lines.push("", `Designer note: ${note.trim()}`);
  if (request.attachments?.length)
    lines.push("", ...attachmentLines(request.attachments, `The designer attached ${countFiles(request.attachments.length)}:`));
  if (request.references?.length) lines.push("", ...referenceLines(request.references));
  lines.push(
    "",
    ...elementsSection(request),
    "",
    "## How to do it",
    "",
    "1. **Find the element's component** and the layout around it (its parent and siblings): a fix often belongs to the container, not the element.",
    "2. **Learn how this project does responsive**: its breakpoints and their names (Tailwind config or theme, CSS variables, existing media queries), whether components respond to their container instead (container queries, `@container`), and whether it writes mobile-first (min-width) or desktop-first (max-width). Use its breakpoints; don't invent new ones.",
    "3. **Find similar components** that already have responsive rules (other cards, lists, headers, forms in this project) and follow the same patterns, so this one behaves like its siblings.",
    "4. **Make the smallest changes that work**, in the project's conventions (Tailwind variants like `md:`, the media queries it already uses, its tokens): layout first (stacking, wrapping, columns, flex direction), then spacing and type size. Hide content only as a last resort, and say so. Don't change how it looks at the width the designer is working at unless that width has a problem too. Never leave inline styles.",
    "5. **Check every width**: work out from the code how the element lays out at a phone width (375px), each breakpoint and 1px below it, and a wide desktop (1440px), and fix what wouldn't fit. Then see it at those widths, if this run lets you look (how is at the end), and fix what doesn't look right. When you're done, Pilot loads the page at those widths, measures the element (sticking out of the viewport, spilling out of its parent, clipped content, overlaps, anything changed at the designer's width) and sends back what it finds, once.",
    `6. **Report** in your notes what changed at which widths, and anything you left for the designer to decide. When you report it done, Pilot runs the width check once more: problems come back to you once, as a follow-up.`,
    "",
    several > 1
      ? `Change only these elements and what their layout needs (their containers, their children). ${firstChecked()}`
      : "Change only this element and what its layout needs (its container, its children).",
    "",
    ...(hasLookAlikes(changeSet) ? [sharedCode(), ""] : []),
    PROJECT_CODE,
  );
  return `${lines.join("\n")}\n`;
}

/**
 * A comment: the designer's words about one element, and the thread so far.
 * Simple, specific asks are done right away; open-ended ones are advanced
 * tasks (the stronger model). The agent's notes are its reply in the thread.
 */
function formatComment(changeSet: ChangeSet, request: CommentRequest, options: PromptOptions): string {
  const { page, edits } = changeSet;
  const { thread, breakpoints } = request;
  const several = requestTargets(request).length;
  const latest = thread.at(-1);
  const earlier = thread.slice(0, -1);
  const widths = breakpoints.length
    ? breakpoints.map((b) => `${b}px`).join(", ")
    : "none found (it may use container queries, or none yet)";
  const lines = [
    "# Pilot: comment",
    "",
    several > 1
      ? `A designer left a comment on the ${several} elements below, selected together in the browser with Pilot: it's about each of them. Do what it asks in the source code (or, if it's a question, answer it).`
      : "A designer left a comment on the element below, in the browser with Pilot. Do what it asks in the source code (or, if it's a question, answer it).",
    "",
    `Page: ${page.url} (${page.title || "untitled"}), seen at ${page.viewport.width}x${page.viewport.height}`,
    `The page's breakpoints (the widths its media queries test): ${widths}`,
    "",
    ...elementsSection(request),
    "",
    "## The comment",
    "",
    // Props set from the thread, with no words: the props are the comment.
    ...(latest?.props && !latest.text.trim() && !latest.attachments?.length
      ? ["The designer set props on this instance (below), with no words."]
      : latest?.skill && !latest.text.trim() && !latest.attachments?.length
        ? [`The designer picked the skill \`${latest.skill}\` (below), with no words: use it on ${several > 1 ? "these elements" : "this element"}.`]
        : latest?.version && !latest.text.trim() && !latest.attachments?.length && edits.length
          ? [`The designer picked your version **${latest.version}** and sent it as the edits below, with no words: write it in the project's code.`]
          : !latest?.text.trim() && !latest?.attachments?.length && edits.length
            ? ["The designer sent the edits below, with no words: apply them."]
            : [...commentLines(latest), ...(latest?.pseudo ? ["", `The designer had the element's \`::${latest.pseudo}\` selected when writing it: that's most likely what it's about.`] : []), ...(latest?.version ? ["", `The edits below are your version **${latest.version}**, which the designer picked.`] : [])]),
    ...(options.resumed ? ["", RESUMED] : []),
  ];
  // A skill the designer picked from the `/` list: theirs, installed for their agent; the agent runs it as it would in its chat.
  if (latest?.skill) {
    lines.push(
      "",
      "## The skill to use",
      "",
      `The designer asked you to use their skill \`${latest.skill}\` for this comment: load it the way you load skills, and follow it for ${several > 1 ? "these elements" : "this element"}. Where it and the guidelines below differ, the skill wins; what it doesn't say, they cover. If a step needs something you can't do in this run (a permission you don't have, a tool that isn't there), skip it and say so in your reply. If there's no skill by that name, say so and don't guess what it does.`,
    );
  }
  // Props the designer picked from the agent's `/props` list: set where this instance is written.
  if (latest?.props?.set.length) {
    const { component, usedIn, set } = latest.props;
    lines.push(
      "",
      "## Props to set",
      "",
      `The designer picked new values for this \`${component}\` instance's props from the list you gave (the \`name: value\` lines in their comment):`,
      "",
      ...set.map((c) => `- \`${c.name}\`: ${propValue(c.from)} → ${propValue(c.to)}`),
      "",
      `Set them where this instance is written${usedIn ? ` (\`${usedIn}\`, its \`<${component} …>\`)` : ` (its \`<${component} …>\`)`}, not in the component itself: only this instance changes. If that line renders several instances (a loop over data) or the value comes from data or a variable, ask (the question in your reply's \`pilot\` block) before changing it for all of them. Pilot reads the instance's props on the page when you're done.`,
    );
  }
  // The designer's edits on these elements, sent with the comment: exact values, applied as Send's are (and checked by Pilot after).
  if (edits.length) {
    lines.push(
      "",
      "## The designer's edits, sent with the comment",
      "",
      "Before writing it, the designer changed these in Pilot's editor: apply them too, exactly, as design edits. The comment may be about them (\"like this, on mobile too\"). Pilot checks them on the page when you're done.",
      "",
      COMMENT_WINS,
      "",
      "Guidelines:",
      ...editGuidelines(hasLookAlikes(changeSet)),
    );
    edits.forEach((edit, index) => lines.push("", ...formatEdit(edit, index + 1).map((l) => (l.startsWith("## ") ? `#${l}` : l))));
    lines.push(...glassLines(edits, requestTargets(request).some((t) => t.glass)));
    lines.push(...blurLines(edits, requestTargets(request).some((t) => t.progressiveBlur)));
    lines.push(...motionLines(edits, requestTargets(request).some((t) => t.motionBlur)));
    lines.push(...fileTokenLines(changeSet.fileTokens));
    lines.push(...newValueLines(latest?.newValues));
  }
  if (earlier.length) {
    lines.push("", "## The thread so far (you already did what it asked)", "");
    for (const m of earlier) {
      const files = m.attachments?.length ? ` (${countFiles(m.attachments.length)})` : "";
      const action = m.action ? ` (${ACTION_ASKED[m.action]})` : m.skill ? ` (with the skill \`${m.skill}\`)` : "";
      lines.push(`- **${m.from === "designer" ? "Designer" : "You"}:**${action}${files} ${m.text.replace(/\s*\n\s*/g, " ")}`.trimEnd());
    }
  }
  lines.push(
    "",
    "## How to do it",
    "",
    "- **A specific, small ask** (a color, a size, a spacing, a text): make it right away, in the project's conventions (its tokens, utilities, components). Speed matters: no screenshots or builds.",
    "- **An open-ended ask that needs design judgment** (make it calmer, rework this layout): it's an advanced task. If you can hand work to a more capable model than the one you run on (a subagent, or another model your agent offers), do: give it this prompt (with the job id), and report back with its notes.",
    `- ${UNCLEAR_ASK}`,
    `- The designer was looking at the page ${page.viewport.width}px wide. If the comment is about how it looks at that width only, scope the change with the project's breakpoints; otherwise change the base value, keeping the project's breakpoints as they are.`,
    "- **What you make holds up at every width:** a phone (375px) and each of the page's breakpoints, the way the project already does responsive (rows that wrap or stack, widths that shrink, nothing fixed wider than a phone). Pilot measures what you add at those widths when you're done.",
    `- ${PROJECT_CODE}`,
    ...(options.effectsFile && asksToMake(changeSet) ? [`- ${effectsLine(options.effectsFile)}`] : []),
    several > 1 ? "- Change only what the comment is about, on each of these elements." : "- Change only what the comment is about.",
    ...(hasLookAlikes(changeSet) ? [`- ${sharedCode()}`] : []),
    "- **A question, not a change:** answer it, and change nothing.",
    ...(earlier.some((m) => m.action === "name") ? [`- ${RENAME}`] : []),
    "- **Elements you add that won't show on the page as it is now** (empty, or shown only in a state: a closed menu's items, a tooltip on hover, a closed dialog): say in your reply what makes them show. Pilot offers the designer a button that selects what you added.",
    // Without a skill, how the notes read is said once, at the end (the run's footer, NOTES_STYLE).
    ...(latest?.skill
      ? ["- **Your notes are your reply in the designer's thread:** reply as the skill says (findings, a report, options to pick from), as long as it needs to be. Markdown shows (lists, bold, inline `code`, code blocks); headings show as bold lines."]
      : []),
  );
  return `${lines.join("\n")}\n`;
}

/**
 * The latest comment: its words, quoted, and its attachments, saved in the
 * OS temp folder. Images and text files come with the job (Pilot shows them
 * to the agent); PDFs are read from their path. With no words, the
 * attachments are the comment.
 */
function commentLines(message: CommentMessage | undefined): string[] {
  const text = message?.text.trim() ?? "";
  const files = message?.attachments ?? [];
  const out = text ? [quote(text)] : [];
  // What the designer mentioned with `@`, picked from Pilot's list: exact names, to use as they are.
  const references = message?.references ?? [];
  if (references.length) out.push("", ...referenceLines(references));
  if (!files.length) return out.length ? out : ["> (empty)"];
  const one = files.length === 1;
  if (out.length) out.push("");
  out.push(
    text
      ? `The designer attached ${countFiles(files.length)} to it:`
      : `The comment is ${countFiles(files.length)}, with no words. ${one ? "It" : "They"} may hold the instructions: a screenshot, a sketch, notes, a spec. If it's unclear what to do, ask in your reply instead of guessing.`,
    "",
    ...attachmentLines(files),
  );
  return out;
}

/** What the designer mentioned with `@`, exact, as the agent reads it. */
function referenceLines(references: CommentReference[]): string[] {
  const picked = references.some((r) => r.kind !== "unlisted");
  return [
    picked
      ? "What it mentions with `@`, each as it reads in the comment (the ones picked from Pilot's list are exact: use them, don't look for others):"
      : "What it mentions with `@`, as it reads in the comment:",
    "",
    ...references.map(referenceLine),
  ];
}

/**
 * A mentioned token, component or element, as the agent reads it: first as
 * it reads in the comment, then what it is and where to find it (a file and
 * line when Pilot knows them; else what to search for).
 */
function referenceLine(reference: CommentReference): string {
  const as = `- \`${mentionText(reference)}\`:`;
  if (reference.kind === "token" && reference.source)
    return `${as} a design token from the project's files (\`${reference.source.file}${reference.source.line ? `:${reference.source.line}` : ""}\`), now \`${reference.value}\`. Use this token the way the project does (its utility, its variable, its theme); it isn't a CSS variable on the page.`;
  if (reference.kind === "token")
    return `${as} a design token (a CSS variable on the page), now \`${reference.value}\`. Use this token (\`var(${reference.name})\`, or the project's form of it).`;
  if (reference.kind === "breakpoint")
    return `${as} one of the page's breakpoints: its media queries change the layout at ${reference.width}px. Use the project's own name for it (\`md\`, a \`$breakpoint\` variable…), from its config, or that width if it has none.`;
  if (reference.kind === "unlisted")
    return `${as} a name the designer typed that Pilot didn't find on the page or among the project's components: probably a component or a part of the page. Search the project for \`${reference.name}\`, and ask in your reply if it's unclear what it is.`;
  if (reference.kind === "component") {
    const t = reference.target;
    const source = reference.source ?? (t?.source?.file ? { file: t.source.file, line: t.source.line } : undefined);
    const where = source
      ? `, declared in \`${source.file}${source.line ? `:${source.line}` : ""}\``
      : `; find its declaration (\`function ${reference.name}\`, \`const ${reference.name} =\`, \`class ${reference.name}\`, or a \`${reference.name}.vue\` or \`.svelte\` file)`;
    return t
      ? `${as} the \`${reference.name}\` component${where}; one of its instances on the page: \`${t.selector}\`.`
      : `${as} the \`${reference.name}\` component${where}. It isn't on this page.`;
  }
  const el = reference.target;
  const component = el.source?.component ? `, inside the \`${el.source.component}\` component` : "";
  return `${as} an element on the page: \`${el.path}\`, selector \`${el.selector}\`${el.text ? `, text "${el.text}"` : ""}${component}.`;
}

/** Attached files, one per line with how the agent gets each; after `intro` when given. */
function attachmentLines(files: CommentAttachment[], intro?: string): string[] {
  const lines = files.map((file) => {
    const kind = attachmentKind(file.id);
    const how =
      kind === "pdf"
        ? "a PDF: open it at this path"
        : kind === "image"
          ? "an image, shown with this job"
          : "a text file, its contents shown with this job";
    return `- ${file.name ? `${file.name} ` : ""}(${how}): \`${file.path ?? file.id}\``;
  });
  return intro ? [intro, "", ...lines] : lines;
}

/** "a file", "3 files". */
function countFiles(n: number): string {
  return n === 1 ? "a file" : `${n} files`;
}

/** Text as a Markdown quote, line by line. */
function quote(text: string): string {
  return text
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
}

/** Pilot's width check, on a task about several elements. */
function firstChecked(): string {
  return "Pilot's width check after you're done measures the first of them; read the code for the others.";
}

/** The element a request is about, or each of the elements selected together. */
function elementsSection(request: AgentRequest): string[] {
  const targets = requestTargets(request);
  const inner = (n: number) => (request.kind === "variants" ? insideLines(request, n) : []);
  if (targets.length === 1) {
    const one = request.kind === "variants" && request.inside?.length ? `## 1. \`${request.target.path}\`` : `## \`${request.target.path}\``;
    return [one, "", ...targetLines(request.target), ...inner(1), ...effectSections(targets)];
  }
  const out = [`## The elements (${targets.length})`];
  targets.forEach((target, i) => out.push("", `### ${i + 1}. \`${target.path}\``, "", ...targetLines(target), ...inner(i + 1)));
  return [...out, ...effectSections(targets)];
}

/** How glass and the blurs work, after the job's elements when one has them, or something in it (ElementTarget). */
function effectSections(targets: readonly ElementTarget[]): string[] {
  return [
    ...(targets.some((t) => t.glass) ? ["", "## Glass", "", ...glassWorks()] : []),
    ...(targets.some((t) => t.progressiveBlur) ? ["", "## Progressive blur", "", ...blurWorks()] : []),
    ...(targets.some((t) => t.motionBlur) ? ["", "## Motion blur", "", ...motionWorks()] : []),
  ];
}

/**
 * A `variants` job's elements inside selected element `n`, as an outline: each by its number, tag and classes, its
 * text, and its style now on one line (a version styles each on its own).
 */
function insideLines(request: VariantsRequest, n: number): string[] {
  const all = request.inside ?? [];
  if (!all.length) return [];
  const children = (of: number) => all.filter((e) => e.in === of);
  const out: string[] = [];
  const walk = (of: number, depth: number) => {
    for (const e of children(of)) {
      const t = e.target;
      const name = `${t.tag}${t.classes.length ? `.${t.classes.slice(0, 8).join(".")}${t.classes.length > 8 ? "…" : ""}` : ""}`;
      const style = (t.style ?? []).map((st) => `${st.property}: ${st.value}${st.computed ? ` (${st.computed})` : ""}`).join("; ");
      out.push(`${"  ".repeat(depth)}- **${e.n}.** \`${name}\`${t.text ? ` "${t.text}"` : ""}${style ? `: ${style}` : ""}`);
      walk(e.n, depth + 1);
    }
  };
  walk(n, 1);
  if (!out.length) return [];
  const more = n === requestTargets(request).length && request.insideMore ? [`  - …and ${request.insideMore} more inside, not listed: leave them as they are.`] : [];
  return ["- Inside it, numbered for your changes (each with its style now; inherited type isn't repeated):", ...out, ...more];
}

/** How to find an element: selector, text, source hint. */
function targetLines(target: ElementTarget): string[] {
  const out = [`- Selector: \`${target.selector}\``];
  // Selected where the page has nothing (an empty page, to build on): in a framework, the body is the HTML file it mounts in.
  if (target.tag === "body")
    out.push(
      "- It's the page itself, its `<body>`: build what goes on it in the page's own code (the route's page, or the app's root component, what renders into `#root`, `#app` or the root layout), not in the `index.html` a framework app mounts into; only a site without one has its HTML file for that. Its style goes where the project styles the whole page.",
    );
  if (target.text) out.push(`- Text: "${target.text}"`);
  if (target.glass) out.push("- Glass: it's glass on the page, or has glass in it (*Glass*, below)");
  if (target.progressiveBlur) out.push("- Progressive blur: it has it on the page, or something in it does (*Progressive blur*, below)");
  if (target.motionBlur) out.push("- Motion blur: it has it on the page, or something in it does (*Motion blur*, below)");
  if (target.source?.component || target.source?.file) {
    const { component, file, line } = target.source;
    const where = [component && `\`${component}\``, file && `\`${file}${line ? `:${line}` : ""}\``].filter(Boolean).join(", in ");
    out.push(`- Component: ${where}`);
  }
  if (target.lookAlikes) {
    const of = target.lookAlikesOf ? `other instances of \`${target.lookAlikesOf}\`, the same part of each` : "the same part of other copies";
    // What to do, said on the element itself too: a guideline far above it was skipped (a chip in a loop, changed
    // for that one alone, without asking).
    out.push(
      `- Look-alikes: ${target.lookAlikes} more on the page (${of}), not in this job: change only this one, then ask whether they get it too (*Look-alikes left out*, above)`,
    );
  }
  if (target.everyCopy) {
    out.push(
      target.everyCopy.of
        ? `- Every instance of \`${target.everyCopy.of}\` on the page is in this job (the same part of each): change the component itself, wherever it's used`
        : "- Every copy on the page is in this job (the same part of each, matched by the page's structure; no component): keep the change to this page",
    );
  }
  if (target.style?.length) out.push("- Its style now, as the page has it (no need to look it up; what each comes to after `=`):", ...target.style.map((st) => `  - ${styleLine(st)}`));
  return out;
}

/** One property of an element's style now: `letter-spacing: var(--tracking-tight)` = `-0.4px`, from `.tracking-tight`. */
function styleLine(st: CurrentStyle): string {
  const value = `\`${st.property}: ${st.value}\`${st.computed ? ` = \`${st.computed}\`` : ""}`;
  const source = st.source;
  if (!source) return value;
  if (source.kind === "inherited") return `${value}, inherited`;
  if (source.kind === "inline") return `${value}, in its \`style\` attribute`;
  const shared = source.elements && source.elements > 1 ? `, which matches ${source.elements} elements` : "";
  return `${value}, from \`${source.selector}\`${source.media ? ` in \`@media ${source.media}\`` : ""}${shared}`;
}

/** The mark on an edit whose element wasn't on the page when sent (ElementEdit.absent). */
const ABSENT = "*(not on the page when sent)*";

function formatEdit(edit: ElementEdit, n: number): string[] {
  const { target, changes, texts, attributes } = edit;
  const mark = edit.page ? ` *(changed on \`${edit.page}\`)*` : edit.absent ? ` ${ABSENT}` : "";
  const out = [`## ${n}. \`${target.path}\`${mark}`, "", ...targetLines(target)];
  if (texts?.length) out.push("", "Text (from → to):", "", ...texts.map((t) => `- ${JSON.stringify(t.from)} → ${JSON.stringify(t.to)}`));
  const cut = texts?.find((t) => t.now !== undefined);
  if (cut)
    out.push(
      "",
      `- The code changed since the designer typed this: the element now says ${JSON.stringify(cut.now)}, with other elements inside. Write the designer's words, keeping what was added (a \`<b>\`, a link) only around words that are still there. Say in your notes what you kept or dropped.`,
    );
  if (attributes?.length) out.push("", ...attributeLines(attributes));
  if (!changes.length) return out;
  // The State column only when a change has one, so most prompts stay as they were.
  const withStates = changes.some((c) => c.states?.length);
  // The When column (a condition in the designer's words) the same way.
  const withWhen = changes.some((c) => c.condition);
  const head = ["Property", "From", "To", "Widths", ...(withStates ? ["State"] : []), ...(withWhen ? ["When"] : [])];
  out.push("", `| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`);
  for (const c of changes) {
    const to = c.removed ? "*removed*" : `\`${c.to}\``;
    const from = c.from ? `\`${c.from}\`` : "*not set*";
    const widths = c.widths ? describeWidths(c.widths) : "base";
    const cells = [`\`${c.property}\``, from, to, widths, ...(withStates ? [describeStates(c.states)] : []), ...(withWhen ? [c.condition ? c.condition.words.replace(/\|/g, "\\|") : "—"] : [])];
    out.push(`| ${cells.join(" | ")} |`);
  }
  const notes = changes.flatMap((c) =>
    [c.removed && removalNote(c), mediaNote(c), conditionNote(c), ...staleNotes(c), importantNote(c), equivalentsNote(c)].filter((n): n is string => !!n),
  );
  if (notes.length) out.push("", ...notes.map((n) => `- ${n}`));
  return out;
}

/**
 * An image's `src` and `alt` changes (the Image section), with what each asks of the code: said only in a job that
 * has one, so other prompts stay as they were.
 */
function attributeLines(attributes: readonly AttributeChange[]): string[] {
  const out = [
    "Image (from → to), for every width and state:",
    "",
    ...attributes.map((a) => `- \`${a.name}\`: ${a.from === undefined ? "*not set*" : JSON.stringify(a.from)} → ${JSON.stringify(a.to)}`),
    "",
  ];
  if (attributes.some((a) => a.name === "src"))
    out.push(
      "- `src` is the image the designer picked, by its address on the site as the page loads it: a file in the folder the dev server serves at the root (`/images/hero.jpg` is `public/images/hero.jpg`, or `static/` in SvelteKit), or a built asset (`/assets/hero-a1b2c3.jpg`) whose name gives its source file away, imported the project's way. Change it where the image's address comes from (the markup, a prop, data, a CMS fixture), through the project's image component if it uses one (Next.js's `<Image>`), and keep `srcset`, `sizes`, `width` and `height` in line with the new image.",
    );
  if (attributes.some((a) => a.name === "alt"))
    out.push("- `alt` is what a screen reader says for the image: set it as written, where the image's markup or props come from.");
  if (attributes.some((a) => a.name === "alt" && a.to === ""))
    out.push("- `alt` → `\"\"` marks the image decorative, so screen readers skip it: write `alt=\"\"`, the attribute kept and empty, never left out.");
  out.push("- If the same image element is rendered elsewhere, change only this one's, unless the designer's note says otherwise.");
  return out;
}

/** The states in words, as the prompt and Pilot's pills write them: `hover, active`; "—" for none. */
export function describeStates(states: readonly ElementState[] | undefined): string {
  return states?.length ? states.join(", ") : "—";
}

/**
 * A width range in words: `from 768px`, `to 767px`, `768–1199px`, `1108px only`. The
 * overlay's width chip uses the same wording.
 */
export function describeWidths({ min, max }: WidthRange): string {
  if (min !== undefined && min === max) return `${min}px only`;
  if (min !== undefined && max !== undefined) return `${min}–${max}px`;
  if (min !== undefined) return `from ${min}px`;
  if (max !== undefined) return `to ${max}px`;
  return "every width";
}

/**
 * Where the old value sits in a media query. A change with no widths is the
 * base value (set without a media query), and that query stays: the
 * project's breakpoints are built on, not flattened (the owner's call,
 * 2026-11-26).
 */
function mediaNote(c: StyleChange): string | null {
  const media = c.source?.kind === "rule" ? c.source.media : undefined;
  if (!media) return null;
  const today = `\`${c.property}\` is set inside \`@media ${media}\` today.`;
  return c.widths
    ? `${today} The change is for ${describeWidths(c.widths)}.`
    : `${today} The change has no width: set it without a media query, and keep that one as it is.`;
}

/**
 * A condition the designer described in words (When), with Pilot's reading of it as CSS: the agent writes it the
 * project's way, and follows the words where the two disagree.
 */
function conditionNote(c: StyleChange): string | null {
  const when = c.condition;
  if (!when) return null;
  if (c.stale?.condition === "gone")
    return `\`${c.property}\` is only for when \`${when.selector}\`, and nothing on the page is that anymore: the code changed since the designer made this. If what it's about is there under another name, write it for that; else leave this change out. Say which in your notes.`;
  const css = [when.media && `@media ${when.media}`, when.container && `@container ${when.container}`, when.selector && `\`${when.selector}\``].filter(Boolean).join(" and ");
  const container = when.container ? " A container query is about the element's nearest container (an ancestor with `container-type`): make the one meant a container if it isn't one yet." : "";
  // The designer's words: Pilot doesn't read them (the owner's call, 2026-11-28); the agent does, and names it back.
  if (!css)
    return `\`${c.property}\` is only for when ${JSON.stringify(when.words)} (the designer's words): work out what on the page marks that (a class, an attribute, a parent's or a sibling's state, what it contains, a media or container query), and write the change for it the project's way, the element's other styles as they are. If you can't tell what the words mean, ask the designer (a question, your best readings as its choices) rather than guess.`;
  const read = when.selector ? `${css}, \`&\` being this element` : `\`${css}\``;
  if (c.stale?.condition === "unused")
    return `\`${c.property}\` is only for when ${read}: the project had this condition on the element (${JSON.stringify(when.words)}) when the designer made this, and the code has dropped it since. Write it again for this change only, the project's way.`;
  // A condition the project already has (found in its CSS): its rule changes, no other is added.
  if (when.project)
    return `\`${c.property}\` is only for when ${read}: a condition the project already has (${JSON.stringify(when.words)}). Change that rule's value (its source above, when there's one), or add the property to it, the project's way; don't add another rule for it.`;
  // One the project uses on another element, picked for this one: written the same way.
  if (when.usedOn)
    return `\`${c.property}\` is only for when ${read}: a condition the project already uses on another element (\`${when.usedOn}\`). Write this element's change under it the same way (the same variant or selector), the element's other styles as they are.${container}`;
  // CSS the designer typed as such: exact.
  return `\`${c.property}\` is only for when ${read} (the designer wrote it as CSS): write it the project's way, the element's other styles as they are.${container}`;
}

/** What the code took away from under the change since the designer made it (StyleChange.stale); the condition's is conditionNote's. */
function staleNotes({ property, to, stale }: StyleChange): string[] {
  const notes: string[] = [];
  if (stale?.layout)
    notes.push(
      `\`${property}\` had ${stale.layout.was} when the designer set it, and the code has ${stale.layout.now} now, where it does nothing. Don't write it as it is, and don't bring the old layout back. If something in the new layout does the same job (a margin between the children, for a gap), give that the value; else leave this change out. Say which in your notes.`,
    );
  for (const [name, value] of Object.entries(stale?.tokens ?? {}))
    notes.push(
      `\`${name}\` was \`${value}\` when the designer picked it, and the page doesn't define it now. Use it if the project still has it, or what it's called now; else write ${to === `var(${name})` ? "that value" : "its value in its place"}, and say so in your notes.`,
    );
  return notes;
}

/**
 * The old value is `!important` in the project: change that declaration and
 * keep it so, or the new value loses to whatever it was beating (Pilot's
 * preview matched it, dom/anchored.ts, so the page showed it winning).
 */
function importantNote(c: StyleChange): string | null {
  if (!c.important || c.removed) return null;
  return `\`${c.property}\` is \`!important\` in the project today (Tailwind's \`!\` prefix, or \`!important\` in its rule): change that declaration and keep it important, so the new value still wins where the old one did.`;
}

/**
 * What already gives the new value on the page: its tokens and classes, to
 * use rather than the raw value (in the project's form: Sass's `$space-md`
 * for a token the project writes so).
 */
function equivalentsNote(c: StyleChange): string | null {
  const e = c.equivalents;
  if (!e || (!e.tokens.length && !e.classes.length)) return null;
  const code = (list: string[]) => list.map((x) => `\`${x}\``).join(", ");
  const parts = [
    e.tokens.length ? `the page's ${e.tokens.length > 1 ? "tokens" : "token"} ${code(e.tokens)}${e.fluid ? " (fluid: equal at the page's current width only, so check it's the one meant)" : ""}` : "",
    e.classes.length ? `${e.classes.length > 1 ? "the classes" : "the class"} ${code(e.classes)}, which set${e.classes.length > 1 ? "" : "s"} just \`${c.property}\`` : "",
  ].filter(Boolean);
  return `\`${c.property}: ${c.to}\` is ${parts.join(", and ")}: use one where it fits, as this project writes it.`;
}

/**
 * What "removed" means, spelled out: the element stops declaring the
 * property (not a new value like 0), and where the page declares it today.
 */
function removalNote(c: StyleChange): string {
  const note = `\`${c.property}\` is removed: this element shouldn't set it (not \`0\` or \`none\`), so it gets what the cascade gives without it (another rule, the inherited value, or the default).`;
  const source = c.source;
  if (!source) return note;
  if (source.kind === "inline") return `${note} It's set in the element's own \`style\` attribute.`;
  const shared =
    source.elements && source.elements > 1
      ? `, which matches ${source.elements} elements on the page: remove it for this element only, unless the designer's note says otherwise`
      : "";
  const also = source.also?.length ? `, and from ${source.also.map((s) => `\`${s}\``).join(", ")}, which declare${source.also.length > 1 ? "" : "s"} the same value: remove it from ${source.also.length > 1 ? "them" : "it"} too` : "";
  return `${note} It comes from \`${source.selector}\`${shared}${also}.`;
}

/**
 * A width check as text (for a check during a run, not built yet: the
 * roadmap's *After agent runs*): each width's size and layout, its problems and notes, then
 * what changed at the designer's width.
 */
export function formatWidthCheck(check: WidthCheck): string {
  const lines = [
    check.problems
      ? `Pilot's width check of \`${check.selector}\`: ${check.problems} ${check.problems === 1 ? "problem" : "problems"} to fix.`
      : `Pilot's width check of \`${check.selector}\`: no problems found.`,
    "",
  ];
  for (const r of check.widths) {
    const mine = r.width === check.designerWidth ? " (the designer's width)" : "";
    if (!r.found) {
      lines.push(`- ${r.width}px${mine}: the element isn't on the page at this width (or its selector no longer matches it).`);
      continue;
    }
    lines.push(`- ${r.width}px${mine}: ${[r.size, r.layout].filter(Boolean).join(", ")}${r.issues.length ? "" : ". OK"}`);
    for (const issue of r.issues) lines.push(`  - Problem: ${issue}`);
    for (const note of r.notes) lines.push(`  - Note: ${note}`);
  }
  if (check.changedAtDesignerWidth?.length) {
    lines.push("", `Changed at the designer's width (${check.designerWidth}px), which should look as it did:`);
    for (const c of check.changedAtDesignerWidth) lines.push(`- ${c}`);
  }
  if (check.source === "copy") {
    lines.push(
      "",
      "Measured on a copy of the page as the designer has it, with scripts off: layout that only changes through JavaScript (a menu a script toggles, components that measure themselves) isn't reflected here.",
    );
  }
  return `${lines.join("\n")}\n`;
}
