import type { CommentAction } from "@pilot/protocol";

/**
 * What the comment box's `/` menu offers: the designer's skills (see
 * matchSkills), after Pilot's own, all named as skills (no author in the
 * row's corner): pilot-props, on a component's instance, then
 * pilot-variants, pilot-make-responsive, pilot-break-and-fix and
 * pilot-make-accessible: Pilot's own tasks, each checked by Pilot on the
 * page. The rest of Pilot's tasks
 * (Break and fix) and the previews of what was planned left the menu (the
 * owner's call, 2026-11-24): the designer's skills, their team's own
 * workflows, are what `/` is for. `/` at the start of any word opens it
 * (not in a word: "and/or", URLs), as `@` does. Picked, it becomes a chip
 * at the start of the message, its `/word` leaves the text; the words, and
 * any files, go with it. Pilot's are sent as a job of their own (see
 * PilotSession.comment), shown in the thread as the designer's message,
 * with the agent's reply after it.
 */
export interface Action {
  id: CommentAction;
  /** What's typed after `/` to find it (a word of the name works too); not shown. */
  command: string;
  name: string;
  description: string;
  /** Offered only when the selection is a component's instance (its top-level element). */
  forComponent?: boolean;
  /** Not offered on the page itself (`<body>`, `<html>`): it would mean the whole app. */
  notOnPage?: boolean;
  /** Who made it, in the row's corner (a skill's author goes there): none for one named as a skill. */
  author?: string;
  /** Other words that find it, besides its name's (`versions` for pilot-variants). */
  also?: string[];
  /** It needs the designer's words (Send waits for them): the field's placeholder, saying what to write, with an example. */
  asks?: string;
}

export const ACTIONS: Action[] = [
  {
    // Named as a skill, as the tasks below (the owner's call, 2026-12-04; it was "Props", with Pilot in the corner).
    // First on a component's instance, pilot-variants right after it (the owner's call, 2026-12-10).
    id: "props",
    command: "pilot-props",
    name: "pilot-props",
    description: "Change the component's props from a list",
    forComponent: true,
  },
  {
    // First of Pilot's tasks (the owner's call, 2026-12-04). The agent proposes versions as plain CSS (no code); Pilot
    // shows them on the page and checks each.
    id: "variants",
    command: "pilot-variants",
    name: "pilot-variants",
    description: "Three versions to try on the page, compared by Pilot's checks",
    also: ["versions"],
  },
  {
    // Named as a skill is, Pilot's in the name (the owner's call, 2026-11-30): it reads as one of the designer's
    // skills, which is what the list is. Still Pilot's own task (its width check after done), not a SKILL.md.
    id: "responsive",
    command: "pilot-make-responsive",
    name: "pilot-make-responsive",
    description: "Make it work at every screen width",
  },
  {
    // Pilot stress-tests it before and after (checks/stress.ts): its findings are the agent's list.
    id: "break-and-fix",
    command: "pilot-break-and-fix",
    name: "pilot-break-and-fix",
    description: "Make it hold up with long text, many items and broken images",
  },
  {
    // Pilot audits it before and after (checks/a11y.ts), and checks the layout didn't change.
    id: "accessible",
    command: "pilot-make-accessible",
    name: "pilot-make-accessible",
    description: "Fix contrast, names, focus and tap targets, without changing the layout",
  },
  {
    // Names the agent adds in the code (data-name, or the project's own attribute), for the hover label and the
    // DOM tree (the owner's ask, 2026-12-21). Not on the page: it would name the whole app.
    id: "name",
    command: "pilot-name-elements",
    name: "pilot-name-elements",
    description: "Name it and what's inside, to tell them apart in the DOM tree",
    notOnPage: true,
    also: ["layers"],
  },
  {
    // The designer says what they're looking for, the agent says which element it is (the owner's ask, 2026-12-21:
    // the one with the shadow is hard to tell, and often not the one selected); Edit manually selects it. On the page
    // too: anything on it.
    id: "find",
    command: "pilot-find-element",
    name: "pilot-find-element",
    description: "Say what you're looking for: the agent finds the element, to edit it here",
    also: ["where", "locate", "search", "select"],
    asks: "What are you looking for? E.g. the card's shadow",
  },
];

/** The `/` being typed right before the caret (at the start, or after a space), and what follows it; null otherwise. */
export function actionAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|\s)\/([^\s/]*)$/.exec(before);
  if (!m) return null;
  return { start: before.length - (m[2] as string).length - 1, query: m[2] as string };
}

/** `text` without the `/query` at `at` (it became the chip), one space kept where it was; and where the caret goes. */
export function withoutQuery(text: string, at: { start: number; query: string }): { text: string; caret: number } {
  let before = text.slice(0, at.start);
  let after = text.slice(at.start + 1 + at.query.length);
  if (!before.trim()) before = "";
  if (before.endsWith(" ") && after.startsWith(" ")) after = after.slice(1);
  if (!before) after = after.trimStart();
  return { text: before + after, caret: before.length };
}

/** The actions for what's typed after `/`: by command or name, those that start with it first. */
export function matchActions(typed: string, context: { component?: boolean; page?: boolean } = {}): Action[] {
  const query = typed.toLowerCase();
  // A component's (pilot-props) only on a component's instance, and first there, pilot-variants right after: it's what that selection is most likely for.
  const offered = ACTIONS.filter((a) => (!a.forComponent || context.component) && !(a.notOnPage && context.page));
  if (!query) return offered;
  // A word of its name or command finds it, as a skill's (`responsive`, `make`, `pilot`).
  const words = (a: Action) => [a.command, ...a.name.toLowerCase().split(/[-_:.\s]+/), ...a.command.split(/[-_:.\s]+/), ...(a.also ?? [])];
  const starts = offered.filter((a) => words(a).some((w) => w.startsWith(query)));
  const contains = offered.filter((a) => !starts.includes(a) && (a.command.includes(query) || a.name.toLowerCase().includes(query)));
  return [...starts, ...contains];
}

/** What's typed for an action (`pilot-props`; a task asked before they left the menu, by its kind): a sent message shows it as `/pilot-props`. */
export function actionCommand(id: CommentAction): string {
  return ACTIONS.find((a) => a.id === id)?.command ?? id;
}

/** An action's name, for its chip ("pilot-props"). */
export function actionName(id: CommentAction): string {
  return ACTIONS.find((a) => a.id === id)?.name ?? id;
}

/**
 * The agent's skills for what's typed after `/`, listed after Pilot's own, in the same rows: by name, those whose name (or a word of it: `ui` finds
 * `better-ui`) starts with it first. Names only: a description says what a
 * skill is for, not what it's called.
 */
export function matchSkills<T extends { name: string }>(skills: readonly T[], typed: string): T[] {
  const query = typed.toLowerCase();
  if (!query) return [...skills];
  const words = (name: string) => [name.toLowerCase(), ...name.toLowerCase().split(/[-_:.\s]+/)];
  const starts = skills.filter((s) => words(s.name).some((w) => w.startsWith(query)));
  const contains = skills.filter((s) => !starts.includes(s) && s.name.toLowerCase().includes(query));
  return [...starts, ...contains];
}

/** What an action asks the designer to write, when it can't go without words (pilot-find-element). */
export function actionAsks(id: CommentAction | null | undefined): string | undefined {
  return id ? ACTIONS.find((a) => a.id === id)?.asks : undefined;
}
