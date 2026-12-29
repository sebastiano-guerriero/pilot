/**
 * The bridge: how the page (Pilot's overlay) and coding agents meet.
 *
 * One hub per machine and bridge version listens on 127.0.0.1 (DEFAULT_BRIDGE_PORT). It lives
 * in the first `npx usepilot` process; later ones talk to it over HTTP and
 * take over if it goes away. The page sends jobs and listens to Server-Sent
 * Events; each project's process takes its site's jobs, runs the agent for
 * each, and reports them done. Jobs are routed by the page's origin: a
 * process gets jobs only from the site it runs for.
 */
import type { AgentSession, ChangeSet, CommentAttachment, ElementState, PropSpec, PropValue, WidthRange } from "./types.ts";
import { STATES } from "./types.ts";

/** Bumped when the hub's HTTP API changes incompatibly. 2: width checks (`/agents/check`, `/checks/:id`). 3: comment images (`/attachments`). 4: the agent's questions (`question` on `/agents/done`, `/jobs/:id/answer`). 5: the project's components (`/components`, the agent's `folder`) and `/props` (`props` on `/agents/done`). 6: the project's token files (`/tokens`, and what they stand for in the prompt: `fileTokens`). 7: Pilot runs the agent (`npx usepilot`): a job's agent `session` and `error`, `/agents/job`, and quit closes pages only. 8: pages say their project (`/events?project=`), `/agents/pages` lists them with it. 9: Pilot runs before its agent is ready (an agent's `setup`), and signing in from the page (`/setup/sign-in`, `/agents/setup`). 10: conditions the agent names (`conditions` on `/agents/done`), and a job's follow-up asking only for their names (`unnamed`). 11: versions the agent proposes (`variants` on `/agents/done`, a `variants` job), with the project's theme for Pilot's check of their values (`theme`). 12: looks, the agent seeing what it made during its run (`/agents/look`, the `look` event, `/looks/:requestId`). 13: a comment done as asked (`done` on `/agents/done`): its thread closes quietly. 14: what a run was refused, allowed from the terminal (`/agents/allowed`). 15: the element a `find` job found (`located` on `/agents/done`, a job's `located`). */
export const BRIDGE_VERSION = 15;

/**
 * The hub's port: one per bridge version (4747 + the version, so 4750 for
 * version 3). Projects on the same Pilot version share one hub, as they
 * should; a project on another version runs its own, instead of the two
 * blocking each other on one port. A project's page and its agent run the
 * same installed Pilot, so they always agree on the port. Pilots before
 * 0.7.0 all used 4747, which no version uses now.
 */
export const DEFAULT_BRIDGE_PORT = 4747 + BRIDGE_VERSION;

/**
 * - queued: sent by the designer, waiting for an agent;
 * - working: an agent took it;
 * - done: the agent reported it applied (`pilot_done`);
 * - cancelled: the designer took it back before it was done.
 */
export type JobStatus = "queued" | "working" | "done" | "cancelled";

/** An agent connected to the hub, as the page shows it. */
/**
 * A component declared in the agent's project (`POST /components`, for the
 * comment box's `@` list): its name and where it is, relative to the
 * project's folder (see ComponentFile).
 */
export interface ProjectComponent {
  name: string;
  file: string;
  line?: number;
}

/**
 * A design token from a file in the agent's project (`POST /tokens`): one
 * that never reaches the page as a CSS variable (a `tokens.json`, a Sass
 * variable). `name` as the file has it (`color.brand.primary`, `$brand`),
 * `value` resolved (aliases followed), `file` relative to the workspace's
 * root (see ProjectComponent).
 */
export interface FileToken {
  name: string;
  value: string;
  file: string;
  line?: number;
}

/**
 * An image the project's dev server serves (`POST /images`, for the url
 * fields' images list): its address on the site (`/images/hero.jpg`) and its
 * file, relative to the workspace's root (see ProjectComponent).
 */
export interface ProjectImage {
  url: string;
  file: string;
}

export interface AgentInfo {
  id: string;
  /** "Claude Code · pilot": the agent's client name and its project folder. */
  label: string;
  /**
   * The agent's project folder (absolute), for the hub to read the
   * project's components from (`POST /components`). The hub keeps it to
   * itself: what it sends pages never has it.
   */
  folder?: string;
  /**
   * Which agent's command-line tool runs the jobs (`claude`, `codex`,
   * `cursor`), for the hub to list that agent's skills from its folders
   * (`POST /skills`). Kept to the hub, like `folder`; a hub that doesn't
   * know it passes it on, harmless (no path in it).
   */
  kind?: string;
  /**
   * Pilot runs for the site, but its agent can't take jobs yet (see
   * AgentSetup): jobs wait, and the page says what to do. Absent once the
   * agent is ready.
   */
  setup?: AgentSetup;
}

/**
 * Why the agent Pilot runs for a site can't take jobs yet: started with
 * the dev server (or `npx usepilot`) before the agent's command-line tool
 * was installed or signed in. Pilot keeps looking, and takes the jobs that
 * waited once it's ready, with no restart. What the page shows is all here,
 * in words: no path, nothing secret.
 */
export interface AgentSetup {
  /**
   * - not-installed: the agent's command-line tool isn't on this computer
   *   (`agent` absent: none of them is);
   * - not-signed-in: it is, and isn't signed in;
   * - signing-in: a sign-in started from the page is under way (the agent's
   *   page opened in the browser).
   */
  state: "not-installed" | "not-signed-in" | "signing-in";
  /** The agent's name ("Claude Code"), when Pilot knows which one it waits for. */
  agent?: string;
  /** What to run in a terminal to get it ready (install, then sign in). */
  command: string;
  /** Pilot can start the sign-in itself (`POST /setup/sign-in`): it opens the agent's sign-in page in the browser. */
  canSignIn?: boolean;
  /** The sign-in page's address, when the agent printed one (in case the browser didn't open). */
  url?: string;
  /** A sign-in started from the page that didn't finish: what to do instead. */
  error?: string;
}

/**
 * A skill of the agent Pilot runs for the page (`POST /skills`, for the
 * comment box's `/` list): its name and description, from its `SKILL.md`.
 * Where it is stays with the hub.
 */
export interface ProjectSkill {
  name: string;
  description?: string;
  /** Who made it, as its `SKILL.md` says (`author`, or `metadata.author`): shown in the `/` list. */
  author?: string;
}

/** A skill's name, as agents name them (`better-ui`, `ui:polish`): what may go into a prompt's first line. */
export const SKILL_NAME = /^[A-Za-z0-9][\w.:-]{0,63}$/;

/** One Send: a change set for an agent to apply. */
export interface Job {
  /** Made by the page, unique: also the change set's id. */
  id: string;
  /** The page it came from (`http://localhost:5173`). */
  origin: string;
  changeSet: ChangeSet;
  status: JobStatus;
  /** The agent working on it (or that did it). */
  agent?: AgentInfo;
  /** What the agent said when done: values it approximated, what it did differently. */
  notes?: string;
  /**
   * 1 for the job as sent; 2 for its one follow-up, when some changes didn't
   * come out as the designer set them (`differences`). After the follow-up,
   * Pilot takes what the code gives.
   */
  attempt?: number;
  /** For the follow-up: what the page gave instead of what the designer set. */
  differences?: ChangeResult[];
  /** For a task's follow-up: what Pilot's width check found (see WidthCheck). */
  issues?: string[];
  /**
   * For the follow-up of Pilot's review of a comment: a picture of what the agent made, as the designer's page shows
   * it (their edits in), taken by Pilot: an image attachment, for the agent to judge as a designer would.
   */
  picture?: CommentAttachment;
  /**
   * For the follow-up: conditions the agent wrote but didn't give back named (no CSS in `conditions`), by the
   * element's number and the words: asked for once, since a condition Pilot keeps must translate to CSS.
   */
  unnamed?: Array<{ element: number; words: string }>;
  /**
   * How many times the agent looked at what it made during its run (`look` in its reply, LookRequest): Pilot's review
   * then doesn't send a picture alone for it to judge, it has judged it already.
   */
  looked?: number;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  /** When an agent took it, and when it reported it done (the latest attempt's): to see where a job's time goes. */
  takenAt?: string;
  doneAt?: string;
  /**
   * When the agent last showed it's working on it (its output), while it
   * runs: Pilot's runner says so as the agent's output comes. A run that has
   * gone quiet is stuck, and the page says so (PilotSession.stuck). Absent
   * from a runner that doesn't report it: such a run is never said quiet.
   */
  activeAt?: string;
  /**
   * The agent asked the designer something instead of guessing (pilot_done's
   * `question`): the job is done but waits for the answer, which Pilot asks
   * in a comment thread on the job's first element. Pilot doesn't check it
   * meanwhile: what the agent left for the answer isn't in the code yet.
   */
  question?: AgentQuestion;
  /** The designer's answer to `question`: the job went back to the agent with it (once). */
  answer?: string;
  /** A `/props` job's answer: the component's props, as the agent read them (see PropSpec). */
  props?: PropSpec[];
  /** A `find` job's answer: which of the elements it was sent it is, and the property asked about (see Found). */
  located?: Found;
  /**
   * The conditions the agent wrote (the job's changes under a When): for each, a short label for Pilot's pill and
   * menu and the CSS it wrote, so the page previews and finds it again (see ConditionResult).
   */
  conditions?: ConditionResult[];
  /** A `variants` job's answer: the versions the agent proposes, as plain CSS and text (see Variant). */
  variants?: Variant[];
  /** With a `variants` job's versions: the project's design tokens that Pilot found in its files (ProjectTheme), for its check of their values. */
  theme?: ProjectTheme;
  /** The agent's session for this job, when Pilot ran the agent: its follow-up resumes it, and a comment thread keeps it for its next message. */
  session?: AgentSession;
  /** Pilot couldn't run the agent for it (not installed, not signed in, the run failed): what's wrong and what to do. The job is done, unapplied. */
  error?: JobError;
  /**
   * The run was refused an MCP server or a site the designer can allow: the
   * request for their agent's chat, which the thread copies with a button
   * (never shown, never done by Pilot: see refusedNote in the runner).
   */
  allow?: string;
  /**
   * The agent did just what the comment asked, with nothing for the designer to read or decide (`"done": true` in its
   * block): once Pilot sees the change on the page, the thread closes quietly, as a Send ends. Only where
   * `canEndQuietly`, without a question or something to allow (Hub.done).
   */
  done?: boolean;
}

/** Why a job couldn't run, for the designer: a title ("Claude Code isn't signed in") and what to do ("Run claude auth login in a terminal"). */
export interface JobError {
  title: string;
  detail: string;
}

/**
 * A question from the agent to the designer, about a job (see Job.question).
 * Non-blocking: the agent goes on with its next jobs; the answer comes back
 * as this job again. Mostly "all of them, or only this one?", when the
 * designer changed only some copies of shared code (ElementTarget.lookAlikes).
 */
export interface AgentQuestion {
  /** One short sentence. */
  text: string;
  /** One-click answers (at most MAX_CHOICES, a few words each); the designer can also write one. */
  choices?: string[];
  /**
   * On a job about several elements, the one it's about: its number in the
   * prompt (its heading's, from 1). Pilot asks it in that element's thread.
   */
  element?: number;
}

/** One-click answers to a question, at most. */
export const MAX_CHOICES = 4;

/** An agent's question (see AgentQuestion), its text and choices trimmed and capped; undefined when it isn't one. */
/**
 * A condition as the agent wrote it, given back with the job (its `pilot` block's `conditions`): the element's number
 * (its heading's in the prompt), the designer's words, a short label (`group-hover`, a label only), and the CSS:
 * `selector` with `&` for the element (`.card:hover &`), and/or a `media` or `container` query.
 */
export interface ConditionResult {
  element: number;
  words: string;
  label?: string;
  selector?: string;
  media?: string;
  container?: string;
}

/** The agent's `conditions`, checked: plain strings, a selector with `&`, no braces (they become CSS on the page). */
export function conditionResultsOf(value: unknown): ConditionResult[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() && !/[{}<>]/.test(v) ? v.trim().slice(0, max) : undefined);
  const out: ConditionResult[] = [];
  for (const item of value.slice(0, 50)) {
    const c = item as Record<string, unknown> | null;
    const element = Number.isInteger(c?.element) && (c?.element as number) >= 1 && (c?.element as number) <= 1000 ? (c?.element as number) : undefined;
    const words = text(c?.words, 300);
    if (!element || !words) continue;
    const selector = text(c?.selector, 300);
    const result: ConditionResult = {
      element,
      words,
      ...(text(c?.label, 40) ? { label: text(c?.label, 40) as string } : {}),
      ...(selector?.includes("&") ? { selector } : {}),
      ...(text(c?.media, 200) ? { media: text(c?.media, 200) as string } : {}),
      ...(text(c?.container, 200) ? { container: text(c?.container, 200) as string } : {}),
    };
    if (result.label || result.selector || result.media || result.container) out.push(result);
  }
  return out.length ? out : undefined;
}

export function questionOf(value: unknown): AgentQuestion | undefined {
  const q = value as { text?: unknown; choices?: unknown; element?: unknown } | undefined;
  if (typeof q?.text !== "string" || !q.text.trim()) return undefined;
  const choices = (Array.isArray(q.choices) ? q.choices : [])
    .filter((c): c is string => typeof c === "string")
    .map((c) => c.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, MAX_CHOICES);
  const element = Number.isInteger(q.element) && (q.element as number) >= 1 && (q.element as number) <= 1000 ? (q.element as number) : undefined;
  return { text: q.text.trim().slice(0, 500), ...(choices.length ? { choices } : {}), ...(element ? { element } : {}) };
}

/**
 * An agent session from a page or a run (see AgentSession), checked: its id
 * becomes an argument of the agent's command, so only plain ids (letters,
 * digits, dashes, like the UUIDs agents use) pass.
 */
export function sessionOf(value: unknown): AgentSession | undefined {
  const s = value as { agent?: unknown; id?: unknown } | undefined;
  if (typeof s?.agent !== "string" || !/^[a-z]{1,20}$/.test(s.agent)) return undefined;
  if (typeof s.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9-]{7,99}$/.test(s.id)) return undefined;
  return { agent: s.agent, id: s.id };
}

/**
 * The npm packages that draw Pilot's effects (glass, progressive blur, motion blur): the only ones `npx usepilot allow` offers to
 * install, on the designer's yes, when a run couldn't.
 */
export const EFFECT_PACKAGES = ["usepilot-glass", "usepilot-progressive-blur", "usepilot-motion-blur"] as const;

/** A run's request to allow what it was refused (Job.allow): plain text, one line, cut; undefined when it isn't one. */
/**
 * What the thread copies when Pilot can allow what a run was refused itself (`npx usepilot allow`, answered in the
 * terminal): the same whatever was refused, so nothing the page shows goes into the terminal.
 */
export const ALLOW_COMMAND = "npx usepilot allow";

export function allowOf(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 500) : undefined;
}

/** A job's error from a run (see JobError), trimmed; undefined when it isn't one. */
export function jobErrorOf(value: unknown): JobError | undefined {
  const e = value as { title?: unknown; detail?: unknown } | undefined;
  if (typeof e?.title !== "string" || !e.title.trim()) return undefined;
  return { title: e.title.trim().slice(0, 200), detail: typeof e.detail === "string" ? e.detail.trim().slice(0, 1000) : "" };
}

const SETUP_STATES: readonly AgentSetup["state"][] = ["not-installed", "not-signed-in", "signing-in"];

/**
 * An agent's setup (see AgentSetup) as another process sent it, checked:
 * the known states, plain strings, capped; a `url` only when it's https (the
 * page shows it as a link). Undefined for anything else.
 */
export function setupOf(value: unknown): AgentSetup | undefined {
  const s = value as Record<string, unknown> | null | undefined;
  if (!s || !SETUP_STATES.includes(s.state as AgentSetup["state"]) || typeof s.command !== "string") return undefined;
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const agent = text(s.agent, 60);
  const url = text(s.url, 2000);
  const error = text(s.error, 500);
  return {
    state: s.state as AgentSetup["state"],
    command: s.command.trim().slice(0, 500),
    ...(agent ? { agent } : {}),
    ...(s.canSignIn === true ? { canSignIn: true } : {}),
    ...(url && /^https:\/\/[^\s"'<>]+$/.test(url) ? { url } : {}),
    ...(error ? { error } : {}),
  };
}

/**
 * One version of the elements a `variants` job is about, as the agent proposes it: plain CSS values (the project's
 * tokens as `var(--…)`) and texts, never code. `element` is the element's number in the prompt (its heading's, from
 * 1); a text is found by the run's current text (`from`).
 */
export interface Variant {
  /** A few words (`Compact`, `Bold headline`). */
  name: string;
  /** A few words: what it changes (the prompt asks under 60 characters; kept up to 160). */
  description?: string;
  changes: VariantChange[];
  texts?: Array<{ element: number; from: string; to: string }>;
  /** Typefaces from Google Fonts its changes use, which Pilot loads while it's shown (see WebFont). */
  fonts?: WebFont[];
}

/**
 * A typeface from Google Fonts a version uses (pilot-variants, when the designer's level allows new ones): Pilot
 * loads it in the designer's browser while the version is on the page, never in the project's code; the version
 * that's sent, the agent adds the project's way. `weights`: the ones the version uses (none: the regular one).
 */
export interface WebFont {
  family: string;
  weights?: number[];
  italic?: boolean;
}

/** Typefaces at most, per version. */
export const MAX_FONTS = 3;

export interface VariantChange {
  element: number;
  property: string;
  value: string;
  /** Only at these viewport widths (none: every width). */
  widths?: WidthRange;
  /** Only in these states (hover, dark…: see ElementState). */
  states?: ElementState[];
}

/**
 * The project's design tokens from its files, as the runner reads them (a Tailwind 4 project's `@theme`, with
 * Tailwind's defaults): the system a version's values should come from, though the page defines only the variables
 * it uses. `tailwind`: Tailwind's default names (its palette, shadows) are the system too.
 */
export interface ProjectTheme {
  tokens: Array<{ name: string; value: string }>;
  tailwind?: boolean;
}

/** Theme tokens at most. */
export const MAX_THEME = 1500;

/** A ProjectTheme from the runner, checked: a variable name and a plain value each, capped. */
export function themeOf(value: unknown): ProjectTheme | undefined {
  const v = value as { tokens?: unknown; tailwind?: unknown } | null;
  if (!v || !Array.isArray(v.tokens)) return undefined;
  const tokens = (v.tokens as unknown[]).slice(0, MAX_THEME).flatMap((raw) => {
    const t = raw as Record<string, unknown> | null;
    const name = typeof t?.name === "string" ? t.name.trim() : "";
    const val = typeof t?.value === "string" ? t.value.trim() : "";
    return /^--[\w-]{1,100}$/.test(name) && val && val.length <= 300 && !/[{}<>;]|url\(|expression\(/i.test(val) ? [{ name, value: val }] : [];
  });
  if (!tokens.length && v.tailwind !== true) return undefined;
  return { tokens, ...(v.tailwind === true ? { tailwind: true } : {}) };
}

/** Versions at most, from one `variants` answer. */
export const MAX_VARIANTS = 3;

/**
 * The agent's `variants`, checked: they become CSS on the page, so a property is a plain name, a value has no braces,
 * angle brackets, semicolons or `url(`/`expression(` (nothing that ends the declaration or loads anything), and the
 * rest is capped. A change or text that isn't one is dropped; a version with nothing left is too.
 */
/** The longest value a version's change may have: an eased gradient is written as its stops, about 900 characters. */
const MAX_VALUE = 2000;

export function variantsOf(value: unknown): Variant[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const element = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 1000 ? (v as number) : undefined);
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const width = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10000 ? v : undefined);
  const out: Variant[] = [];
  for (const item of value) {
    const v = item as Record<string, unknown> | null;
    const name = text(v?.name, 40);
    if (!name) continue;
    const changes: VariantChange[] = [];
    for (const raw of Array.isArray(v?.changes) ? (v.changes as unknown[]).slice(0, 60) : []) {
      const c = raw as Record<string, unknown> | null;
      const at = element(c?.element);
      const property = typeof c?.property === "string" ? c.property.trim().toLowerCase() : "";
      const val = typeof c?.value === "string" ? c.value.trim() : "";
      if (!at || !/^-{0,2}[a-z][a-z0-9-]{0,59}$/.test(property) || !val || val.length > MAX_VALUE || /[{}<>;]|url\(|expression\(/i.test(val)) continue;
      const change: VariantChange = { element: at, property, value: val };
      const w = c?.widths as Record<string, unknown> | undefined;
      const min = width(w?.min);
      const max = width(w?.max);
      if (min !== undefined || max !== undefined) change.widths = { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
      const states = Array.isArray(c?.states) ? [...new Set((c.states as unknown[]).filter((s): s is ElementState => STATES.includes(s as ElementState)))] : [];
      if (states.length) change.states = states;
      changes.push(change);
    }
    const texts = (Array.isArray(v?.texts) ? (v.texts as unknown[]).slice(0, 20) : []).flatMap((raw) => {
      const t = raw as Record<string, unknown> | null;
      const at = element(t?.element);
      const from = typeof t?.from === "string" ? t.from.trim().slice(0, 500) : "";
      const to = typeof t?.to === "string" ? t.to.trim().slice(0, 500) : "";
      return at && from && to && from !== to ? [{ element: at, from, to }] : [];
    });
    if (!changes.length && !texts.length) continue;
    const description = clip(typeof v?.description === "string" ? v.description.trim() : "", 160);
    const fonts = fontsOf(v?.fonts);
    out.push({ name, ...(description ? { description } : {}), changes, ...(texts.length ? { texts } : {}), ...(fonts ? { fonts } : {}) });
    if (out.length === MAX_VARIANTS) break;
  }
  return out.length ? out : undefined;
}

/**
 * What the agent asks to see of what it made, during its run (`look` in its reply's `pilot` block): an element of the
 * job as the designer's page shows it, at a window width, in a state. Pilot draws it in the page (never a browser of
 * the agent's own: the designer's data, edits and sign-in are there) and resumes the run with the pictures, so the
 * agent sees its result and fixes it, as it would checking in a browser. No permission to ask: the agent only writes
 * its reply. For a comment that asks it to make something (`canLook`).
 */
export interface LookRequest {
  /** The element's number, as the job numbers them (1: the first); with no `selector`, 1 when absent. */
  element?: number;
  /**
   * Instead of a numbered element, a CSS selector for what to draw (its first match on the page): what the agent made
   * outside the job's elements (a row added after the one the comment is on), or one around them.
   */
  selector?: string;
  /** The window's width, in px, as on a phone (375) or a breakpoint; the designer's when absent. */
  width?: number;
  /** A state to show it in. */
  state?: LookState;
  /** A CSS selector for the element inside it that takes the state (a button in a card); the element itself when absent. */
  inside?: string;
  /**
   * Odd content put into it first, as Pilot's stress test does (Break and fix): its texts made long, a long word added,
   * its lists given many more items, its images broken or of odd shapes. In Pilot's copy only; the usual content when absent.
   */
  content?: LookContent;
  /** A `variants` job: the version to show (1: the first of the versions it's proposing); the original when absent. */
  variant?: number;
}

export const LOOK_STATES = ["hover", "focus"] as const;
export type LookState = (typeof LOOK_STATES)[number];
/** The stress test's odd content a look can show (`content`), in words for the agent's labels. */
export const LOOK_CONTENTS = {
  "long-text": "long text",
  "long-word": "a long word with no spaces (a URL)",
  "many-items": "many more items",
  "broken-images": "images that fail to load",
  "wide-images": "very wide images",
  "tall-images": "very tall images",
} as const;
export type LookContent = keyof typeof LOOK_CONTENTS;
/** Pictures at most, per look (each version at two widths). */
export const MAX_LOOKS = 6;
/** Looks at most, per run: then the agent finishes with what it has. */
export const MAX_LOOK_ROUNDS = 3;
/** The narrowest and widest window a look takes. */
export const LOOK_WIDTHS = { min: 280, max: 2560 } as const;

/**
 * The agent's `look`, checked: an element's number, a width in range, a known state and content, a selector with nothing that
 * isn't one (no braces, angle brackets or semicolons), up to MAX_LOOKS; the same look once.
 */
export function looksOf(value: unknown): LookRequest[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: LookRequest[] = [];
  for (const raw of value) {
    const l = raw as Record<string, unknown> | null;
    const selector = plainSelector(l?.selector);
    // A selector that isn't one: not a look at the first element instead.
    if (l?.selector !== undefined && !selector) continue;
    const element = l?.element === undefined ? 1 : l.element;
    if (!selector && (!Number.isInteger(element) || (element as number) < 1 || (element as number) > 1000)) continue;
    const look: LookRequest = selector ? { selector } : { element: element as number };
    const width = l?.width;
    if (typeof width === "number" && Number.isFinite(width)) look.width = Math.round(Math.min(LOOK_WIDTHS.max, Math.max(LOOK_WIDTHS.min, width)));
    if (LOOK_STATES.includes(l?.state as LookState)) look.state = l?.state as LookState;
    if (typeof l?.content === "string" && Object.hasOwn(LOOK_CONTENTS, l.content)) look.content = l.content as LookContent;
    if (Number.isInteger(l?.variant) && (l?.variant as number) >= 1 && (l?.variant as number) <= MAX_VARIANTS) look.variant = l?.variant as number;
    const inside = plainSelector(l?.inside);
    if (look.state && inside) look.inside = inside;
    if (out.some((o) => JSON.stringify(o) === JSON.stringify(look))) continue;
    out.push(look);
    if (out.length === MAX_LOOKS) break;
  }
  return out.length ? out : undefined;
}

/** A selector as the agent gives one: a string of at most 200 characters with nothing that ends a rule or a tag. */
function plainSelector(value: unknown): string | undefined {
  const s = typeof value === "string" ? value.trim() : "";
  return s && s.length <= 200 && !/[{}<>;]/.test(s) ? s : undefined;
}

/** One look, as the page answers it: the picture (an attachment it uploaded), what Pilot measured there, or why it couldn't. */
export interface LookResult {
  look: LookRequest;
  picture?: CommentAttachment;
  /** What Pilot measured at that width (what spills from its box or the window). */
  notes?: string[];
  /** Why there's no picture ("No element 3", "Nothing matches `.cta` inside it"). */
  error?: string;
}

/** A look's error when the designer went to another page of the site: what they have open isn't what the agent changed. */
export const LOOK_AWAY = "The designer is on another page now.";

/** A page's looks, checked (the pictures' paths are the hub's to add: attachmentAt). */
export function lookResultsOf(value: unknown): LookResult[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out = value.slice(0, MAX_LOOKS).flatMap((raw): LookResult[] => {
    const r = raw as Record<string, unknown> | null;
    const look = looksOf([r?.look])?.[0];
    if (!look) return [];
    const picture = r?.picture as CommentAttachment | undefined;
    const notes = Array.isArray(r?.notes) ? (r.notes as unknown[]).filter((n): n is string => typeof n === "string").slice(0, 20).map((n) => n.slice(0, 500)) : [];
    const error = typeof r?.error === "string" ? r.error.slice(0, 300) : undefined;
    return [{ look, ...(typeof picture?.id === "string" ? { picture: { id: picture.id } } : {}), ...(notes.length ? { notes } : {}), ...(error ? { error } : {}) }];
  });
  return out;
}

/**
 * Whether a comment asks the agent to make something (its latest message has words, not a skill alone or props set
 * from the thread): Pilot reviews what it made, and the agent may look at it during its run. Edits sent alone and a
 * picked version are the designer's decisions, checked by Pilot as they are.
 */
export function asksToMake(changeSet: ChangeSet): boolean {
  const request = changeSet.request;
  if (request?.kind !== "comment") return false;
  const latest = [...request.thread].reverse().find((m) => m.from === "designer");
  return !!latest?.text.trim() && !latest.props;
}

/**
 * Whether the agent's reply may end the job quietly, its thread closed (`done`, docs/handoff.md, *Quiet replies*): a
 * plain comment asking for something (asksToMake), not one with a skill, whose report is the point. Tasks, versions
 * and props always reply.
 */
export function canEndQuietly(changeSet: ChangeSet): boolean {
  const request = changeSet.request;
  if (request?.kind !== "comment" || !asksToMake(changeSet)) return false;
  const latest = [...request.thread].reverse().find((m) => m.from === "designer");
  return !latest?.skill;
}

/**
 * Whether the agent may look at what it made during its run (LookRequest): a comment that asks it to make something
 * (asksToMake), a `variants` job, whose versions it sees on the page before it proposes them (`variant`, the draft
 * versions sent with the look), or one of Pilot's tasks: Make responsive at each width, Make accessible focused, Break and
 * fix with odd content (`content`).
 */
export function canLook(changeSet: ChangeSet): boolean {
  return asksToMake(changeSet) || ["variants", "responsive", "accessible", "break-and-fix"].includes(changeSet.request?.kind ?? "");
}

/**
 * A version's `fonts`, checked: a family is a Google Fonts name (letters, digits, spaces), weights are 100–900 (a
 * variable font's in-between ones too), each family once, up to MAX_FONTS.
 */
export function fontsOf(value: unknown): WebFont[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: WebFont[] = [];
  for (const raw of value) {
    const f = raw as Record<string, unknown> | null;
    const family = typeof f?.family === "string" ? f.family.trim().replace(/\s+/g, " ") : "";
    if (!/^[A-Za-z0-9][A-Za-z0-9 ]{0,59}$/.test(family) || out.some((o) => o.family.toLowerCase() === family.toLowerCase())) continue;
    const weights = Array.isArray(f?.weights)
      ? [...new Set((f.weights as unknown[]).filter((w): w is number => Number.isInteger(w) && (w as number) >= 100 && (w as number) <= 900))].sort((a, b) => a - b).slice(0, 9)
      : [];
    out.push({ family, ...(weights.length ? { weights } : {}), ...(f?.italic === true ? { italic: true } : {}) });
    if (out.length === MAX_FONTS) break;
  }
  return out.length ? out : undefined;
}

/** `text` up to `max` characters, cut at a word with an ellipsis when it's longer; undefined when empty. */
function clip(text: string, max: number): string | undefined {
  if (!text) return undefined;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const word = cut.lastIndexOf(" ");
  return `${(word > max / 2 ? cut.slice(0, word) : cut).replace(/[\s,;:.(–-]+$/, "")}…`;
}

/** Props at most, from one `/props` answer. */
export const MAX_PROPS = 20;

/**
 * What a `find` job found (its `pilot` block's `found`): the number of one of the elements it was sent
 * (FindRequest.around, from 1), or a selector for one on the page it wasn't sent (it was looked for from too far), the
 * property the designer asked about when they asked about one (`box-shadow`), and
 * where it's declared when not on the element itself as it is now (`hover`, `before`, `after`). The page checks it.
 */
export interface Found {
  /** One of the elements sent, by number (from 1); or, when it isn't one, `selector`. */
  element?: number;
  /** A CSS selector that matches it alone on the page, for an element that wasn't sent: the page checks it. */
  selector?: string;
  property?: string;
  state?: "hover" | "before" | "after";
}

/** The agent's `found`, checked: a whole number, a CSS property's name, a known state. */
export function foundOf(value: unknown): Found | undefined {
  const f = value as Record<string, unknown> | null;
  if (!f || typeof f !== "object") return undefined;
  const element = Number.isInteger(f.element) && (f.element as number) >= 1 && (f.element as number) <= 1000 ? (f.element as number) : undefined;
  // A selector, plain text: no braces or `<` (never a rule or markup; `>` is the child combinator).
  const selector = !element && typeof f.selector === "string" && f.selector.trim() && f.selector.length <= 300 && !/[{}<]/.test(f.selector) ? f.selector.trim() : undefined;
  if (!element && !selector) return undefined;
  const property = typeof f.property === "string" && /^-?[a-z][a-z-]*$/.test(f.property.trim()) ? f.property.trim() : undefined;
  const state = f.state === "hover" || f.state === "before" || f.state === "after" ? f.state : undefined;
  return { ...(element ? { element } : { selector }), ...(property ? { property } : {}), ...(state ? { state } : {}) };
}

/** The props an agent returned (see PropSpec), checked and capped; undefined when there are none. */
export function propsOf(value: unknown): PropSpec[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const scalar = (v: unknown): v is PropValue => typeof v === "string" || typeof v === "number" || typeof v === "boolean";
  const props = value.flatMap((p): PropSpec[] => {
    const name = typeof p?.name === "string" ? p.name.trim().slice(0, 60) : "";
    const type = ["options", "boolean", "text", "number"].includes(p?.type) ? (p.type as PropSpec["type"]) : null;
    if (!name || !type) return [];
    const options: string[] = Array.isArray(p.options)
      ? [...new Set<string>((p.options as unknown[]).filter(scalar).map(String))].slice(0, 30)
      : [];
    if (type === "options" && !options.length) return [];
    return [
      {
        name,
        type,
        ...(type === "options" ? { options } : {}),
        ...(scalar(p.default) ? { default: p.default } : {}),
        ...(typeof p.description === "string" && p.description.trim() ? { description: p.description.trim().slice(0, 120) } : {}),
      },
    ];
  });
  return props.length ? props.slice(0, MAX_PROPS) : undefined;
}

/**
 * How a change of a done job came out, checked by the page against its real
 * CSS once the agent is done (see the overlay's edits/verify.ts):
 * - landed: the page's own CSS now gives the designer's value;
 * - differs: it gives another (`actual`, computed);
 * - unchecked: can't be checked at this window width (a change for other widths).
 */
export interface ChangeResult {
  selector: string;
  /** The page it's on, when that isn't the one the job was sent from: its edit's `page`. */
  page?: string;
  property: string;
  expected: string;
  outcome: "landed" | "differs" | "unchecked";
  actual?: string;
  /**
   * A difference: where the page's value comes from now, as Pilot reads the page's CSS ("set by `.content-end`
   * (`flex-end`)", in its media query; its style attribute; or no rule): for the follow-up, so the agent sees which
   * of its classes or rules gives the wrong value.
   */
  source?: string;
  /** A difference: the element's `class` attribute now. */
  classes?: string;
  /**
   * A difference: classes the job added to the element that no CSS rule on the page matches (a typo, two classes run
   * together, a class the project's CSS doesn't generate): the likeliest cause, said first in the follow-up.
   */
  unmatched?: string[];
}

/**
 * Pilot's width check for a task about one element (Make responsive): the
 * page loads itself in hidden frames at each width and measures the element
 * there, so the agent gets numbers instead of screenshots. Problems the
 * element already has at the designer's width are left out: that width is
 * the designer's, as they see it.
 */
export interface WidthCheck {
  /** The element's selector. */
  selector: string;
  /** The designer's window width when they asked. */
  designerWidth: number;
  widths: WidthReport[];
  /**
   * What changed at the designer's width since they asked (computed styles
   * of the element and what's inside it), when Pilot took a baseline. The
   * task should leave that width as it was.
   */
  changedAtDesignerWidth?: string[];
  /**
   * How Pilot got the page: `copy`, a copy of it as the designer has it,
   * with scripts off (layout that only changes through JavaScript doesn't
   * respond in it); `load`, loaded from its URL (the copy didn't have the element).
   */
  source?: "copy" | "load";
  /** Problems to fix: the issues of every width, and anything changed at the designer's width. */
  problems: number;
}

/** The element at one viewport width. */
export interface WidthReport {
  width: number;
  /** Whether the selector found the element in the page loaded at that width. */
  found: boolean;
  /** `1216×420`, and its layout: `grid, 3 columns`, `flex row, wraps`, `block`. */
  size?: string;
  layout?: string;
  /** Problems with the element or what's inside it: sticking out of the viewport, clipped, overlapping… */
  issues: string[];
  /** Worth knowing, not problems: tap targets under 24px, the page scrolling sideways because of other elements. */
  notes: string[];
}

/** Events the hub sends a page (Server-Sent Events on GET /events). */
export type PageEvent =
  /** On connect and whenever agents come or go for this page's origin. */
  | { type: "agents"; agents: AgentInfo[]; waiting: number }
  /** Pilot started for this page's site (`npx usepilot`): launch it. */
  | { type: "launch"; agent: AgentInfo }
  /** A job changed (taken, done…). */
  | { type: "job"; job: Job }
  /** An agent asks for a width check of a job's element: the page that has the job posts it to `/checks/:requestId`. */
  | { type: "check"; requestId: string; jobId: string }
  /** A run's agent asks to see what it made (LookRequest): the page that has the job draws it and posts to `/looks/:requestId`. */
  | { type: "look"; requestId: string; jobId: string; looks: LookRequest[]; variants?: Variant[] }
  /** The designer closed Pilot on this site (in this tab or another): close it here too. */
  | { type: "quit" }
  /** What this job's run was refused is allowed now (`npx usepilot allow`): the page that has it goes on with it. */
  | { type: "allowed"; jobId: string };

/**
 * A page with Pilot open, as the hub lists it for `npx usepilot`: its site,
 * and the project its loader names (`mountPilot({ project })`), so Pilot runs
 * for its own project's pages only. No `project`: a loader from before 0.15.
 */
export interface OpenPage {
  origin: string;
  project?: string;
}

/** A project's name as a page or a folder gives it (its package.json name): checked, at most 120 plain characters. */
export function projectNameOf(value: unknown): string | undefined {
  return typeof value === "string" && /^[\w@./-]{1,120}$/.test(value.trim()) ? value.trim() : undefined;
}

/** `{ origin }` an agent works on, from a URL: `http://localhost:5173/about` → `http://localhost:5173`. */
export function originOf(url: string): string | null {
  try {
    const u = new URL(url.includes("://") ? url : `http://${url}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * Whether `hostname` is a development address, never a server's: this
 * machine (localhost, *.localhost, 127.x, ::1, 0.0.0.0), a local name
 * (*.local, *.test, *.internal, *.lan, *.home.arpa, or one with no dot,
 * like MAMP's `nucleo`), or a private network (10.x, 172.16–31.x, 192.168.x,
 * 169.254.x, IPv6 fc00::/7 and fe80::/10, a phone on the Wi-Fi). Pilot only
 * runs on these (mountPilot), and `npx usepilot` only takes a site from these
 * without being told (`--url`): it must never run in production.
 */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return false;
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "::") return true;
  if (/\.(localhost|local|test|internal|lan|home\.arpa)$/.test(h)) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (h.includes(":")) return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h);
  // A name with no dot (`nucleo`, `myapp`): only a local resolver answers it.
  return !h.includes(".");
}

/**
 * The same origin for `localhost`, `127.0.0.1` and `[::1]`: an agent that
 * says `localhost:5173` gets the page opened at `127.0.0.1:5173`.
 */
export function sameOrigin(a: string, b: string): boolean {
  return originKey(a) === originKey(b);
}

/** An origin with `127.0.0.1` and `[::1]` written as `localhost`: how the hub files pages and agents. */
export function originKey(origin: string): string {
  return origin.replace(/^(https?:\/\/)(?:127\.0\.0\.1|\[::1\])(?=[:/]|$)/, "$1localhost").replace(/\/$/, "");
}
