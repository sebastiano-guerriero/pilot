import type { Job, LookContent, LookRequest, LookResult, TaskRequest, Variant } from "@pilot/protocol";
import { canEndQuietly, canLook, formatPrompt, LOOK_AWAY, LOOK_CONTENTS, LOOK_STATES, LOOK_WIDTHS, MAX_LOOK_ROUNDS, MAX_LOOKS, NOTES_STYLE, type PromptOptions, requestTargets, sharedChoiceMeaning, SKILL_NAME } from "@pilot/protocol";

/** One of Pilot's tasks (Make responsive, Make accessible, Break and fix). */
type TaskKind = TaskRequest["kind"];

/**
 * What the agent reads for a job Pilot runs it for (run.ts): the change
 * set's prompt (`formatPrompt()`: the
 * guidelines in full, since a fresh session hasn't read them), or the
 * follow-up, where its elements' code probably is (`where`, found by Pilot
 * in the project), then the footer: the reply is the notes, with a question
 * or a props list in a `pilot` block at its end (see replyOf in run.ts).
 */
export function jobPrompt(job: Job, where = "", options: PromptOptions = {}): string {
  const body =
    job.attempt === 2 && (job.issues?.length || job.picture)
      ? taskFollowUp(job)
      : job.attempt === 2 && (job.differences?.length || job.unnamed?.length)
        ? followUp(job)
        : job.answer && job.question
          ? answered(job)
          : formatPrompt(job.changeSet, options);
  return `${body}${where ? `\n${where}\n` : ""}
---
${runFooter(job)}
`;
}

/** How a question's choices read: they're its buttons. */
const QUESTION_CHOICES = 'A question\'s choices are its buttons: a few words each, like a button\'s label ("Yes, apply to all", "Only this one"), your suggestion first.';

/**
 * The end of a run's prompt: the reply is the notes; a question or a props
 * list goes in a `pilot` block. And the speed rule, since nothing else in a
 * run says it: Pilot checks the page itself.
 */
function runFooter(job: Job): string {
  const props = job.changeSet.request?.kind === "props";
  const variants = job.changeSet.request?.kind === "variants";
  const find = job.changeSet.request?.kind === "find";
  const { request, edits } = job.changeSet;
  // Typefaces from Google Fonts, when the level allows new ones.
  const newFonts = request?.kind === "variants" && request.level !== "system";
  // Several elements: the question says which one it's about, so it's asked on that one.
  const several = (request ? requestTargets(request) : edits).length > 1;
  return [
    skillOf(job)
      ? `When you're done, reply with your notes for the designer: ${notesFor(job)}. Pilot shows them to the designer in the element's thread.`
      : `When you're done, reply with your notes for the designer: ${notesFor(job)}. No headings ("Done." when there's nothing to add). Pilot shows them in a small box beside the element, and checks the page itself, so don't open a browser, start a dev server, or run builds or tests, and don't check your edit afterwards (no git diff, script or second read of the file): Pilot does.`,
    "",
    props
      ? "Put the props in a block at the very end of your reply, after your notes, as JSON:"
      : find
        ? "Put the element you found in a block at the very end of your reply, after your notes, as JSON (`property` and `state` only when they apply):"
      : variants
        ? "Put the versions in a block at the very end of your reply, after your notes, as JSON:"
        : "If you ask the designer a question (only where this job says to), put it in a block at the very end of your reply, after your notes, as JSON:",
    "",
    "```pilot",
    props
      ? '{"props": [{"name": "tone", "type": "options", "options": ["light", "dark"], "default": "light", "description": "a few words, when the name doesn\'t say"}]}'
      : find
        ? '{"found": {"element": 3, "property": "box-shadow", "state": "hover"}}'
      : variants
        ? `{"variants": [{"name": "Compact", "description": "A few words: what it changes", "changes": [{"element": 1, "property": "padding", "value": "var(--spacing-4, 16px) var(--spacing-6, 24px)"}, {"element": 2, "property": "font-size", "value": "var(--text-2xl, 1.5rem)", "widths": {"min": 768}}], "texts": [{"element": 2, "from": "the text on the page now", "to": "the new text"}]${newFonts ? ', "fonts": [{"family": "Fraunces", "weights": [400, 600]}]' : ""}}, {"name": "…"}, {"name": "…"}]}`
        : several
        ? '{"question": {"text": "One short sentence?", "choices": ["Your suggestion", "Another"], "element": 2}}'
        : '{"question": {"text": "One short sentence?", "choices": ["Your suggestion", "Another"]}}',
    "```",
    ...(props ? ["", "`type` is one of `options`, `boolean`, `text`, `number`; `options` only for `options`."] : []),
    ...(variants
      ? [
          "",
          "`element`: the number of the element the change styles (the selected ones' and the ones inside them, as numbered above). `widths` and `states` only when a change needs them; `texts` only when a version changes words" + (newFonts ? "; `fonts` only when it uses a typeface from Google Fonts" : "") + ". Three versions, each with its changes. If you ask the designer a question instead (only where this job says to), put `question` in that block: `{\"question\": {\"text\": \"One short sentence?\", \"choices\": [\"Your suggestion\"]}}`.",
        ]
      : []),
    ...(!props && !variants && !find && several ? ["", "`element`: the number of the element it's about (its heading's), so the designer sees it there; leave it out when it's about all of them."] : []),
    // The choices are buttons, side by side in a narrow box: an agent's own long ones wrapped to a line each (the owner, 2026-12-10).
    ...(!props ? ["", QUESTION_CHOICES] : []),
    // A plain comment done as asked ends like a Send, its thread closed (the owner's call, 2026-12-18): most replies
    // were only "done", and each one waited to be read and marked solved.
    ...(canEndQuietly(job.changeSet)
      ? ["", 'If you did just what was asked and there\'s nothing for the designer to read or decide (no answer, nothing done differently), add `"done": true` to that block: Pilot closes the thread once it sees the change.']
      : []),
    "",
    ...lookAsk(job, several),
    ...conditionsAsk(job),
    // What runs were refused most, for nothing (a skill's checks): reading with `cat`, fetching the page with `curl`;
    // and editing with `sed` (2026-12-07, a run emptying a card).
    "Read, search and edit files with your own file tools, not shell commands (`cat`, `cd`, `grep`, `sed`), and don't fetch or open the page (`curl`, a browser): Pilot checks it itself.",
    "",
    // Refused stays refused however it's put: a run tried `git show` five ways, a model round each.
    "If you were refused something you needed (a tool, a command, a website: it would have asked the designer, and no one can answer in this run), list it in that block as `refused`, and do without it: it stays refused however you put it, so don't retry it another way. About it, your reply says only what you couldn't do and what you needed, in one sentence: Pilot adds how to allow it:",
    "",
    "```pilot",
    '{"refused": [{"mcp": "the MCP server\'s name"}, {"command": "the command, as you ran it"}, {"web": "the site\'s domain"}, {"tool": "any other tool\'s name"}]}',
    "```",
  ].join("\n");
}

/**
 * A comment that asks the agent to make something (`canLook`): it can see what it made, as the designer's page shows
 * it, before it finishes, as it would checking in a browser (`look` in the block; LookRequest). Pilot draws it in the
 * designer's tab and resumes the run with the pictures (lookPrompt), up to MAX_LOOK_ROUNDS.
 */
function lookAsk(job: Job, several: boolean): string[] {
  if (!canLook(job.changeSet)) return [];
  const states = LOOK_STATES.map((s) => `\`${s}\``).join(" or ");
  if (job.changeSet.request?.kind === "variants")
    return [
      `**See your versions before you finish.** Your versions aren't on the page yet: to see them as the designer would, end your turn with your \`variants\` as they stand and \`look\` in that block, instead of your notes. Pilot shows each version you name on the designer's page (their data and edits in), with the window at the width you ask, in the state you ask, and sends you the pictures. Look at them as a designer would, change the versions where they fall short (too alike, not what the brief asked, careless), and look again or finish with your notes and the versions. Look at each version at the designer's width first, then at a phone's (375) when its layout changes. Up to ${MAX_LOOK_ROUNDS} looks, ${MAX_LOOKS} pictures each:`,
      "",
      "```pilot",
      '{"variants": [{"name": "…", "changes": []}, {"name": "…", "changes": []}, {"name": "…", "changes": []}], "look": [{"variant": 1}, {"variant": 2}, {"variant": 3}, {"variant": 1, "width": 375}]}',
      "```",
      "",
      `\`variant\`: the version's number, in the order of your \`variants\` (the original as the page shows it now when you leave it out). \`element\`: the number of the element to draw, as numbered above (1 when you leave it out). \`width\`: the window's, in px; the designer's when you leave it out. \`state\`: ${states}, of the element or of \`inside\` (a CSS selector for an element inside it).`,
      "",
    ];
  const request = job.changeSet.request;
  if (request?.kind === "responsive") {
    const widths = lookWidths(request.breakpoints);
    const element = several ? '"element": 1, ' : "";
    return [
      `**See it at each width before you finish.** After your edits, end your turn with \`look\` in that block instead of your notes: Pilot shows you pictures of ${several ? "the elements" : "the element"} as the designer's page shows it (their data and edits in), with the window at each width you ask, and what its width check measures there. Look at them as a designer would, fix what's wrong, and look again or finish with your notes. Look at a phone's width (375), the widths around the breakpoints you changed (each, and 1px below it), and a wide desktop (1440). Up to ${MAX_LOOK_ROUNDS} looks, ${MAX_LOOKS} pictures each:`,
      "",
      "```pilot",
      `{"look": [${widths.map((w) => `{${element}"width": ${w}}`).join(", ")}]}`,
      "```",
      "",
      `${several ? "`element`: the number of the element, as numbered above; or" : "Or"} \`selector\` instead, a CSS selector for its container when that's what changed (its first match on the page). \`width\`: the window's, in px; the designer's when you leave it out. \`state\`: ${states}, of the element or of \`inside\` (a CSS selector for an element inside it), when a width changes how it reacts.`,
      "",
    ];
  }
  if (request?.kind === "accessible") {
    const element = several ? '"element": 1, ' : "";
    return [
      `**See what you changed before you finish.** After your edits, end your turn with \`look\` in that block instead of your notes: Pilot shows you pictures of ${several ? "the elements" : "the element"} as the designer's page shows it (their data and edits in), focused when you ask, at the window width you ask. Look at them as a designer would, fix what's wrong, and look again or finish with your notes. Look at each control whose focus style you changed, focused, and at the designer's width when you changed colors. Up to ${MAX_LOOK_ROUNDS} looks, ${MAX_LOOKS} pictures each:`,
      "",
      "```pilot",
      `{"look": [{${element.replace(/, $/, "")}}, {${element}"state": "focus", "inside": ".the-button"}, {${element}"state": "focus", "inside": "a.the-link"}]}`,
      "```",
      "",
      `${several ? "`element`: the number of the element, as numbered above. " : ""}\`state\`: \`focus\` (as the keyboard focuses it, \`:focus-visible\` included), or \`hover\`, of the element or of \`inside\` (a CSS selector for the control inside it). \`width\`: the window's, in px; the designer's when you leave it out.`,
      "",
    ];
  }
  if (request?.kind === "break-and-fix") {
    const element = several ? '"element": 1, ' : "";
    const tried = contentsTried(request.tested);
    return [
      `**See it with odd content before you finish.** After your fixes, end your turn with \`look\` in that block instead of your notes: Pilot puts the odd content you name into its copy of the page, as its stress test does (the page itself never changes), and shows you pictures of ${several ? "the elements" : "the element"} with it, at the window width you ask, and what its width check measures there. Look at them as a designer would, fix what's wrong, and look again or finish with your notes. Look with each content that broke it, at the widths it broke at, and once with its usual content, to see its look is unchanged. Up to ${MAX_LOOK_ROUNDS} looks, ${MAX_LOOKS} pictures each:`,
      "",
      "```pilot",
      `{"look": [{${element.replace(/, $/, "")}}, ${tried.map((c) => `{${element}"content": "${c}", "width": 375}`).join(", ")}]}`,
      "```",
      "",
      `\`content\`: ${(Object.keys(LOOK_CONTENTS) as LookContent[]).map((c) => `\`${c}\` (${LOOK_CONTENTS[c]})`).join(", ")}; its usual content when you leave it out. ${several ? "`element`: the number of the element, as numbered above. " : ""}\`width\`: the window's, in px; the designer's when you leave it out.`,
      "",
    ];
  }
  return [
    `**See what you made before you finish.** When you made or restyled something visible, end your turn after your edits with \`look\` in that block instead of your notes: Pilot shows you pictures of what you made as the designer's page shows it (their data and edits in), with the window at the width you ask, in the state you ask. Look at them as a designer would, fix what's wrong, and look again or finish with your notes. Look at the designer's width first, then a phone's (375) when it's laid out in rows or columns, then hovered or focused when it reacts. Up to ${MAX_LOOK_ROUNDS} looks, ${MAX_LOOKS} pictures each:`,
    "",
    "```pilot",
    '{"look": [{"element": 1}, {"element": 1, "width": 375}, {"selector": ".what-you-added"}, {"element": 1, "state": "hover", "inside": ".the-button"}]}',
    "```",
    "",
    `\`element\`: ${several ? "the number of the element, as numbered above" : "1, the element above"}; or \`selector\` instead, a CSS selector for what you made when it isn't inside ${several ? "them" : "it"} (a row you added after it: its first match on the page), so the picture shows what you made. \`width\`: the window's, in px; the designer's when you leave it out. \`state\`: ${states}, of the element or of \`inside\` (a CSS selector for an element inside it).`,
    "",
  ];
}

/** Break and fix's example contents: the ones Pilot's stress test tried (BreakFixRequest.tested, by their words), long text first. */
function contentsTried(tested?: string): LookContent[] {
  const all = Object.keys(LOOK_CONTENTS) as LookContent[];
  const tried = tested ? all.filter((c) => tested.includes(LOOK_CONTENTS[c])) : [];
  return (tried.length ? tried : ["long-text" as const]).slice(0, MAX_LOOKS - 1);
}

/** A Make responsive look's example widths: a phone, the page's first breakpoints and 1px below each, a wide desktop. */
function lookWidths(breakpoints: number[]): number[] {
  const around = breakpoints.filter((b) => b > LOOK_WIDTHS.min && b < 1440).flatMap((b) => [b - 1, b]);
  return [...new Set([375, ...around.slice(0, MAX_LOOKS - 2), 1440])];
}

/**
 * The run goes on after a look (`look` in the agent's reply): what Pilot drew on the designer's page, each picture
 * shown to the agent (its path; Codex gets them as images too), and what Pilot measured there. `left`: the looks it may
 * still ask for. `results` null: the designer's page didn't answer (closed, reloading), said so it finishes without.
 * `variants`: a `variants` job's versions as they stand (their names label the pictures, and the reply gives them again).
 * `task`: one of Pilot's tasks, judged its way (Make responsive width by width, Make accessible focused, Break and fix
 * with odd content). `quiet`: a comment whose reply may say it's done as asked (canEndQuietly): said again here, where a
 * run (Codex's, 2026-12-18) replied about the pictures instead, and the thread didn't close.
 */
export function lookPrompt(
  looks: LookRequest[],
  results: LookResult[] | null,
  left: number,
  { variants, task, quiet }: { variants?: Variant[]; task?: TaskKind; quiet?: boolean } = {},
): string {
  const finish = variants
    ? "reply as asked before: your notes for the designer and, in that block, your `variants` in full (changed or not)."
    : quiet
      ? 'reply as asked before: your notes for the designer on what you changed (not on the pictures), with the rest of that block if any, `"done": true` if you did just what was asked.'
      : "reply as asked before: your notes for the designer, with the rest of that block if any.";
  if (!results?.length)
    return [
      "# Pilot: what you asked to see",
      "",
      "Pilot couldn't draw it: the designer's page didn't answer (it's closed, or still reloading). Don't ask again: finish as you would without it, and " + finish,
    ].join("\n");
  if (results.every((r) => r.error === LOOK_AWAY))
    return [
      "# Pilot: what you asked to see",
      "",
      "Pilot couldn't draw it: the designer is on another page of the site now. That says nothing about your change. Don't ask again: finish as you would without it, and " + finish,
    ].join("\n");
  const lines = ["# Pilot: what you asked to see", "", "Pilot drew it on the designer's page, as they see it (their data and edits in):", ""];
  for (const look of looks) {
    const r = results.find((x) => JSON.stringify(x.look) === JSON.stringify(look));
    const what = lookLabel(look, variants);
    if (r?.picture?.path) lines.push(`- ${what}: \`${r.picture.path}\``);
    else lines.push(`- ${what}: no picture. ${r?.error ?? "Pilot couldn't draw it."}`);
    for (const note of r?.notes ?? []) lines.push(`  - ${note}`);
  }
  lines.push(
    "",
    task === "accessible"
      ? "Open each picture and look at it as a designer would: is each focus style clearly visible against what's around it (not lost on its background, not clipped by its container), in the project's style, and does it fit the design? Do the colors you changed still look like the design, and read well? Is the look otherwise unchanged? Fix what's wrong in the code, the project's way."
      : task === "break-and-fix"
      ? "Open each picture and look at it as a designer would, with each odd content: does the layout hold (nothing sticking out, overlapping, squeezed or stretched, rows still aligned), is cut text cut cleanly (an ellipsis, a few clamped lines), do odd images keep their frame (cropped or contained, no broken-image box, no jump), and with its usual content does it look as it did? Fix what's wrong in the code, the project's way."
      : task === "responsive"
      ? "Open each picture and look at it as a designer would, width by width: does the layout fit the width (nothing cramped, squeezed into a column too narrow to read, stretched too wide, cut off or overflowing), do text and images keep a size that reads well there, does the order still make sense when it stacks, are buttons and links easy to tap on a phone, and is it unchanged at the designer's width? Fix what's wrong in the code, the project's way."
      : variants
      ? "Open each picture and look at it as a designer would: does each version do what the brief asked, at its best, and differ from the others in a way worth choosing between? Does it belong to the page around it, and is it finished (nothing cramped, cut off, overflowing, stray or nearly aligned, the hierarchy clear)? Change the versions where they fall short."
      : "Open each picture and look at it as a designer would: does it belong to the page around it (type, spacing, colors, alignment), is it finished (nothing cramped, cut off, overflowing, stray or nearly aligned, the hierarchy clear), does it do what the comment asked, at its best? Fix what's wrong in the code, the project's way.",
    "",
    left > 0
      ? `Then look again the same way (\`look\` in the block${variants ? ", with your `variants` as they stand" : ""}, ${left} more at most) if you changed something you want to see, or ${finish}`
      : `No looks left: ${finish}`,
  );
  return lines.join("\n");
}

/** A look in words: `Element 1, at 375px, \`.cta\` inside it hovered`; a version's by its name. */
function lookLabel(look: LookRequest, variants?: Variant[]): string {
  const state = look.state ? `${look.inside ? `\`${look.inside}\` inside it ` : ""}${look.state === "hover" ? "hovered" : "focused"}` : "";
  const content = look.content ? `with ${LOOK_CONTENTS[look.content]}` : "";
  const name = look.variant ? variants?.[look.variant - 1]?.name : undefined;
  const version = variants ? (look.variant ? `Version ${look.variant}${name ? ` (${name})` : ""}` : "The original") : "";
  const what = look.selector ? `\`${look.selector}\`` : version ? (look.element && look.element > 1 ? `element ${look.element}` : "") : `Element ${look.element ?? 1}`;
  return [[version, what].filter(Boolean).join(", "), content, look.width ? `at ${look.width}px` : "at the designer's width", state].filter(Boolean).join(", ");
}

/**
 * The job has changes under a condition (When): the agent gives each back, in the same block, with a short label for
 * Pilot's pill and menu and the CSS it wrote, so the page can preview it and find it again (the owner's design,
 * 2026-11-28). The label is said to be a label only, so a project without Tailwind isn't steered toward it.
 */
function conditionsAsk(job: Job): string[] {
  // Only the ones in words: CSS the designer typed, and the project's own, have their CSS already.
  const conditions = job.changeSet.edits.some((e) => e.changes.some((c) => c.condition && !c.condition.selector && !c.condition.media && !c.condition.container));
  if (!conditions) return [];
  return [
    "",
    "For each When condition you wrote, add `conditions` to that block (one block at the very end: every key in it), after you wrote them:",
    "",
    "```pilot",
    '{"conditions": [{"element": 1, "words": "the When, as given", "label": "group-hover", "selector": ".card:hover &"}]}',
    "```",
    "",
    "`element`: its heading's number. `label`: a short name for it in Pilot's menu, like a variant name (`group-hover`, `data-open`, `peer-invalid`): a label only, not a hint about the code, which follows the project's own way. `selector`: the CSS selector your code makes it, `&` for this element (`.card:hover &`, `&[data-open]`, `&:has(> :checked)`); `media` or `container` (the query) for a media or container query, with or without it.",
  ];
}

/**
 * A job back with the designer's answer to the agent's question: what was
 * asked and answered, then the job for reference.
 */
export function answered(job: Job): string {
  // A one-click answer to "all of them, or only this one?": what it asks of the code, spelled out.
  const meaning = job.answer ? sharedChoiceMeaning(job.answer) : null;
  return [
    "# Pilot: the designer answered your question",
    "",
    `You did this job and asked the designer: ${job.question?.text}`,
    "",
    "Their answer:",
    "",
    job.answer
      ?.trim()
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n"),
    "",
    ...(meaning ? [`What that means for the code: ${meaning}`, ""] : []),
    "Do what's left of the job the way they answered, then reply with your notes. Pilot then checks it like any job. (Don't ask again: say anything still open in your notes.)",
    "",
    "The job, for reference:",
    "",
    formatPrompt(job.changeSet),
  ].join("\n");
}

/**
 * The follow-up of a job: the changes that didn't come out as the designer
 * set them, with what the page gives instead, found by their elements.
 * Pilot takes what the code gives after it, so it says to keep a deliberate
 * approximation and explain it.
 */
export function followUp(job: Job): string {
  const lines = ["# Pilot design edits: follow-up", ""];
  // Only conditions to name: the code is done, the names aren't.
  if (!job.differences?.length) {
    lines.push(
      "You applied this job, but didn't give back these conditions (When) in your `conditions`. Pilot keeps a condition only with the CSS your code makes it, so add each to that block, as asked below; don't change the code again:",
      "",
      ...(job.unnamed ?? []).map((u) => `- Element ${u.element}: ${JSON.stringify(u.words)}`),
    );
    return lines.join("\n");
  }
  lines.push(
    "You applied this job, but Pilot checked the page and these changes don't give the designer's value yet (the values are what the browser computes for the element):",
    "",
  );
  // By element: each difference with where the page's value comes from now, then the element's classes, and the
  // classes it got that no CSS matches (Pilot reads them on the page): the second try starts from what's wrong.
  const bySelector = new Map<string, NonNullable<Job["differences"]>>();
  for (const d of job.differences ?? []) bySelector.set(d.selector, [...(bySelector.get(d.selector) ?? []), d]);
  for (const [selector, differences] of bySelector) {
    // Another page of the site can have an element with the same selector: the edit made on the page it was checked on.
    const page = differences[0]?.page;
    const edit = job.changeSet.edits.find((e) => e.page === page && e.target.selector === selector);
    const on = page ? ` on \`${page}\`` : "";
    const where = edit ? `\`${edit.target.path}\` (selector \`${selector}\`${edit.target.text ? `, text "${edit.target.text}"` : ""})` : `\`${selector}\``;
    lines.push(`- ${where}${on}:`);
    for (const d of differences)
      lines.push(`  - \`${d.property}\` should be \`${d.expected}\`, the page gives \`${d.actual ?? "?"}\`${d.source ? ` (${d.source})` : ""}.`);
    const unmatched = [...new Set(differences.flatMap((d) => d.unmatched ?? []))];
    if (unmatched.length)
      lines.push(
        `  - **Classes you added that no CSS rule on the page matches:** ${unmatched.map((c) => `\`${c}\``).join(", ")}. Most likely a typo, two classes run together (a missing space), or a class the project's CSS doesn't generate. Fix these first.`,
      );
    const classes = differences.find((d) => d.classes)?.classes;
    if (classes) lines.push(`  - Its \`class\` now: \`${classes}\``);
  }
  if (job.unnamed?.length)
    lines.push(
      "",
      "And give back these conditions (When) in your `conditions`, as asked below: Pilot keeps a condition only with the CSS your code makes it.",
      ...job.unnamed.map((u) => `- Element ${u.element}: ${JSON.stringify(u.words)}`),
    );
  lines.push(
    "",
    "Fix them: the usual causes are a class or rule that doesn't give the value you meant (a utility can stand for another value than its name says: Tailwind's `content-end` is `align-content: flex-end`, not `end`; use the exact value the project's way, an arbitrary value if it has no utility for it), a class that doesn't exist, a rule that overrides yours (more specific, later, or in a media query), an edit in the wrong file or component, or a missed change. Where the page's value comes from is given for each: start there. In a `class` list, one space between classes. A media query, state or condition the project already had for a base change is meant to win where it applies (Pilot checks a base change only where it doesn't): keep it, don't flatten it. If you chose a different value on purpose (a token or the nearest step in the project's scale), keep it and say so in a line of your notes. Pilot takes what the code gives after this.",
  );
  // A comment's edits: where the agent followed the comment instead of an edit, the comment stands (COMMENT_WINS).
  if (job.changeSet.request?.kind === "comment")
    lines.push(
      "",
      "These edits came with the designer's comment, which was written after them. Where you did what the comment asked instead of an edit's value, that's right: keep it, don't switch to the edit's value, and say so in a line of your notes.",
    );
  return lines.join("\n");
}

/** What the notes should say, per kind of job. */
export function notesFor(job: Job): string {
  switch (job.changeSet.request?.kind) {
    case "comment":
      return skillOf(job)
        ? "your reply in the designer's comment thread, as the skill you used says to report (as long as it needs to be; Markdown shows)"
        : `your reply in the designer's comment thread, ${NOTES_STYLE}`;
    case "responsive":
      return `what changed at which widths, then anything left for the designer: ${NOTES_STYLE}`;
    case "break-and-fix":
      return `what broke and how you fixed it, then anything for the designer to decide: ${NOTES_STYLE}`;
    case "accessible":
      return "your reply in the designer's comment thread: what you changed, a short line per fix, grouped, each color change old → new; then anything for the designer to decide";
    case "props":
      return "one short sentence for the designer, like a chat message; the props go in `props`";
    case "find":
      return "one short line for the designer's comment thread saying which element it is, as they'd see it on the page (`The shadow is on the card's wrapper, not the image.`), or that it isn't there and where it is; no intro";
    case "name":
      return "your reply in the designer's comment thread: the names you added, a line per component (`- Card: card-media, card-title`), then anything left unnamed and why, then names to change, one per line (`- \\`hero-image\\` → \\`hero-video\\``); no intro or recap";
    case "variants":
      return "your reply in the designer's comment thread: one short line per version, by its name, saying how it differs; the versions go in `variants`";
    default:
      return `values you approximated, anything you did differently: ${NOTES_STYLE}`;
  }
}

/**
 * A task's follow-up (Make responsive, Break and fix, Make accessible): the
 * problems Pilot's checks found once the agent was done, then the task again
 * for reference.
 */
export function taskFollowUp(job: Job): string {
  const request = job.changeSet.request;
  const target = `\`${request?.target.path ?? "the element"}\``;
  // A comment that asked for something: Pilot's review of what the agent made (with edits that didn't land, if any).
  if (request?.kind === "comment" && !propsComment(job)) return reviewFollowUp(job);
  // Props set from the thread: Pilot read the instance again, and these aren't what the designer picked.
  if (request?.kind === "comment")
    return [
      "# Pilot: props, follow-up",
      "",
      `You set the props the designer picked on ${target}, but Pilot read the instance on the page after hot reload, and these aren't what they picked yet:`,
      "",
      ...(job.issues ?? []).map((i) => `- ${i}`),
      "",
      "Fix them where this instance is written: the usual causes are another instance's line, a value the parent passes from a variable or data, or a default the prop falls back to. If one can't be set there, say why in your notes. Pilot takes what the code gives after this.",
      "",
      "The comment, for reference:",
      "",
      formatPrompt(job.changeSet),
    ].join("\n");
  const breakFix = request?.kind === "break-and-fix";
  const accessible = request?.kind === "accessible";
  const lines = [
    breakFix ? "# Pilot: break and fix, follow-up" : accessible ? "# Pilot: make accessible, follow-up" : "# Pilot: make responsive, follow-up",
    "",
    breakFix
      ? `You made ${target} hold up with odd content and reported it done, but Pilot's checks find these problems: its stress test (odd content put into a copy of the page) and its width check (the usual content, measured at each width, its look at the designer's width unchanged). If one comes from test content still in the code, remove it:`
      : accessible
        ? `You made ${target} accessible and reported it done, but Pilot's audit (and its comparison of every element's box at every width with before: the layout mustn't change) finds these problems:`
        : `You made ${target} responsive, but Pilot's width check (the page measured at each width) still finds these problems:`,
    "",
    ...(job.issues ?? []).map((i) => `- ${i}`),
    "",
    "Fix them from the code (no browser). If one is deliberate, keep it and say why in a line of your notes. Pilot takes what the code gives after this.",
    "",
    "The task, for reference:",
    "",
    formatPrompt(job.changeSet),
  ];
  return lines.join("\n");
}

/** Whether a comment job's latest message set props (its follow-up is about them). */
function propsComment(job: Job): boolean {
  const request = job.changeSet.request;
  if (request?.kind !== "comment") return false;
  return !![...request.thread].reverse().find((m) => m.from === "designer")?.props;
}

/**
 * Pilot's review of what a comment asked the agent to make: the craft problems it measured on the page that the page
 * as the designer left it didn't have (checks/craft.ts in the overlay), and a picture of the result for the agent to
 * judge as a designer (with the problems, or alone when it made something new), then the edits that didn't land, if any.
 */
export function reviewFollowUp(job: Job): string {
  const issues = job.issues ?? [];
  const picture = job.picture ? `\`${job.picture.path ?? job.picture.id}\`` : "";
  const lines = ["# Pilot: review, follow-up", ""];
  if (issues.length)
    lines.push(
      "You did what the designer's comment asked, and Pilot looked at the result on the page. It found these problems, which the page as the designer left it didn't have:",
      "",
      ...issues.map((i) => `- ${i}`),
      "",
      picture
        ? `Pilot's picture of the result, as the designer's page shows it now: ${picture}. Look at it first, as a designer would. Fix the problems in the code, the project's way, and anything else in the picture that looks wrong to you, nothing more. If one is deliberate, keep it and say why in your notes.`
        : "Fix them in the code, the project's way, and change nothing else. If one is deliberate, keep it and say why in a line of your notes.",
    );
  else
    lines.push(
      `You did what the designer's comment asked and made something new. Pilot took a picture of it as the designer's page shows it now: ${picture}. Look at it as a designer would, before the designer does:`,
      "",
      "- Does it belong to the page around it: the type, spacing, colors and alignment of what's beside it?",
      "- Is it finished: nothing cramped, cut off, stray or nearly aligned, and the hierarchy clear?",
      "- Does it do what the comment asked, at its best?",
      "",
      "If you'd change something, change it in the code, the project's way, and say what in your notes. If it's right as it is, change nothing and say so in a few words.",
    );
  const body = lines.filter((l, i) => l !== "" || lines[i - 1] !== "");
  if (job.differences?.length || job.unnamed?.length) body.push("", followUp(job).replace(/^# .*\n\n/, "").replace(/^You applied this job, but /, "And the edits that came with the comment: you applied them, but "));
  body.push("", "Pilot takes what the code gives after this.", "", "The comment, for reference:", "", formatPrompt(job.changeSet));
  return body.join("\n");
}

/**
 * The skill a job's run starts with: the one the designer picked for the
 * comment it carries (its latest message). Not for its follow-up or an
 * answer: the session that used it is resumed. Only a skill's name (it's
 * the prompt's first line).
 */
export function skillOf(job: Job): string | undefined {
  const request = job.changeSet.request;
  if (request?.kind !== "comment" || job.attempt === 2 || job.answer) return undefined;
  const skill = request.thread.at(-1)?.skill;
  return skill && SKILL_NAME.test(skill) ? skill : undefined;
}
