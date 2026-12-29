import type { AgentInfo, AgentQuestion, AgentRequest, AgentSetup, AgentSession, ChangeResult, ChangeSet, CommentAction, ConditionResult, CommentAttachment, CommentMessage, CommentReference, ElementEdit, ElementTarget, FileToken, FindRequest, Found, Job, JobError, JobStatus, LookRequest, LookResult, ProjectComponent, ProjectImage, ProjectSkill, PropChange, PropSpec, ProjectTheme, SystemLevel, Variant, WebFont, WidthCheck } from "@pilot/protocol";
import { asksToMake, attachmentType, canEndQuietly, LOOK_AWAY, requestTargets, SHARED_CHOICES, sharedChoiceMeaning } from "@pilot/protocol";
import { hasCss, subjectLast, validSelector, wordsKey } from "../edits/condition.ts";
import { checkWidths, inFrame, pageCopy, problemLines, snapshotAt, type StyleSnapshot, widthsToCheck } from "../checks/widths.ts";
import { auditAccessibility, type Boxes, imageFile, layoutChanges } from "../checks/a11y.ts";
import { loadWrittenSources } from "../dom/written.ts";
import { attributeOf, attributeProperty } from "../dom/attributes.ts";
import { longhandsOf } from "../css/longhands.ts";
import { stressTest } from "../checks/stress.ts";
import { craftProblems } from "../checks/craft.ts";
import { addedSince, type Around, aroundOf, inSight } from "../dom/added.ts";
import { componentProps } from "../dom/component.ts";
import { similarOf } from "../dom/similar.ts";
import { type ChangeCounts, countChanges } from "../ui/changesLabel.ts";
import { describeElement, type EditableElement, findTarget, follow, goneFrom, kept, onItsPage, placeOf, stillIs, structuralSelector, uniqueSelector } from "../dom/target.ts";
import { buildChangeSet, buildRequest } from "../edits/changeSet.ts";
import { EditHistory, type RecordedChange } from "../edits/history.ts";
import { offSystem } from "../dom/designSystem.ts";
import { elementPicture } from "../dom/picture.ts";
import { isZoomNode, withoutZoom } from "../dom/pageZoom.ts";
import { SCRIPT_OWN } from "../dom/scriptOwn.ts";
import { drawLook } from "../dom/look.ts";
import { type FontProblem, fontKey, versionFonts, WebFonts } from "../dom/webFonts.ts";
import { type CheckProblem, compareProblems, problemKey, showVariant as showVersion, variantLetter } from "../edits/variants.ts";
import { TEXT_PROPERTY, domTextPreview, textRunOf } from "../dom/text.ts";
import { isEditable } from "../dom/target.ts";
import { declaredValue, isFromReset } from "../dom/declared.ts";
import { changedLook, type Look, looksOf } from "../edits/look.ts";
import { isAway, settleLanded, watchJob } from "../edits/verify.ts";
import { driftOf, driftStamp } from "../edits/drift.ts";
import { resolveTarget } from "../edits/persist.ts";
import { samePage } from "../dom/pages.ts";
import { isShown } from "../dom/shown.ts";
import { onSite, readSite, type SiteKey, writeSite } from "../site.ts";
import { BridgeClient, type BridgeState } from "./client.ts";

/**
 * The handoff to agents, for one page load (owned by mountPilot, like the
 * history). Send turns the changes not sent yet into a job; the hub gives it
 * to Pilot running for this site (`npx usepilot`, which runs the agent); the page keeps previewing
 * the job's changes until the agent says it's done, then checks them against
 * the page's real CSS (edits/verify.ts): what landed stops being previewed.
 * What didn't goes back to the agent once, as a follow-up with what the page
 * gives instead; after that, Pilot takes what the code gives and stops
 * previewing the job. Meanwhile the designer keeps editing: new changes go in
 * the next job.
 *
 * The jobs are saved in the site's storage (site.ts) next to the history, so a
 * reload (the agent's edits trigger plenty) loses nothing. The page is the
 * source of truth for them: on every connect it posts its unfinished jobs
 * again (the hub may be a new one, after its old process ended).
 */
export interface JobRecord {
  id: string;
  changeSet: ChangeSet;
  status: JobStatus;
  agent?: AgentInfo;
  /** The agent asked the designer something when done (Job.question): asked in a thread, the job held until the answer. */
  question?: AgentQuestion;
  /** The designer's answer: the job went back to the agent with it. */
  answer?: string;
  /** Its question's thread marked solved unanswered: the copies it asked about stay as they are, and it's asked no more (see resolve). */
  unanswered?: boolean;
  /** Answered while another job was on its elements: the answer goes once that one is finished (see answer). */
  answerWaits?: boolean;
  /**
   * Once answered, the elements the job is on (see answerElements): what the
   * answer is about, not every element it was sent with. Plain data, found
   * again by selector after a reload.
   */
  on?: ElementTarget[];
  /** The agent's notes, when done. */
  notes?: string;
  createdAt: string;
  /** 2 once it went back to the agent as a follow-up (see Job.attempt). */
  attempt?: number;
  /** For the follow-up: what the page gave instead of the designer's values. */
  differences?: ChangeResult[];
  /** Checked and accepted: what shows is the code. */
  checked?: boolean;
  /**
   * Done, with changes made on another page of the site: they're checked once the designer is back on it (see
   * arrived). Meanwhile it's over for everything else: no loader, nothing waits for it.
   */
  later?: boolean;
  /** When an agent took it, reported it done, and Pilot finished checking it (the latest attempt's): see timings. */
  takenAt?: string;
  doneAt?: string;
  checkedAt?: string;
  /** When the agent last showed it's at work on it, while it runs (Job.activeAt): a run quiet too long is stuck. */
  activeAt?: string;
  /** For a task's follow-up: what Pilot's width check found (see Job.issues); a comment's, what its review found. */
  issues?: string[];
  /** A review's follow-up: Pilot's picture of the result, for the agent (Job.picture). */
  picture?: CommentAttachment;
  /** The agent looked at what it made during its run (Job.looked): the review sends no picture alone. */
  looked?: number;
  /**
   * A comment that asks for something (words, not only edits): the craft problems in its elements as the designer
   * left them when it went (their edits shown), so Pilot's review sends back only what the agent added (reviewOf).
   */
  craft?: CheckProblem[];
  /** With it, what its elements hold then (shapeOf): something made inside them changes it, not their own look. */
  shape?: string;
  /**
   * With it, the width check's problems in its (first) element then, at a phone width and the page's breakpoints
   * (widthProblems, measured in the background): what the agent makes is measured again, and only what's new goes back.
   */
  spills?: CheckProblem[];
  /** A task: its element's styles at the designer's width before the job, to tell what the agent changed there. */
  baseline?: StyleSnapshot;
  /** A task: Pilot's last width check of it (the agent's, or the one after done). */
  check?: WidthCheck;
  /** A `/props` job's answer: the component's props (Job.props). */
  props?: PropSpec[];
  /** The agent's session for it, when Pilot ran the agent (Job.session): its follow-up resumes it, and its thread keeps it. */
  session?: AgentSession;
  /** Pilot couldn't run the agent for it (Job.error): said where stuck jobs are, until the designer sends again. */
  error?: JobError;
  /** A thread's job: how its elements looked when it was sent (edits/look.ts), to tell whether the agent changed it. */
  look?: Array<Look | null>;
  /** A thread's job: what was around its elements when it was sent (dom/added.ts), to tell what the agent added. */
  around?: Around;
  /** What the designer can ask their agent to allow (Job.allow): copied from its reply. */
  allow?: string;
  /** The agent did just what the comment asked (Job.done): its reply waits for Pilot to see the change, then the thread closes quietly (quiet). */
  done?: boolean;
  /**
   * pilot-break-and-fix and pilot-make-accessible: Pilot is testing the element before the job goes (its stress
   * test, its audit), the job held here until its findings are in the prompt (see precheck).
   */
  precheck?: boolean;
  /** How many problems Pilot's own test found before the job: for its line in the reply ("7 before, 0 now"). */
  found?: number;
  /** pilot-make-accessible: every element's box at each width before the job, per target's selector (the layout mustn't change). */
  boxes?: Record<string, Boxes>;
  /** pilot-variants: the versions the agent proposes (Job.variants). */
  variants?: Variant[];
  /** With them, the project's theme, for the check of their values (Job.theme). */
  theme?: ProjectTheme;
  /** pilot-find-element: the element the agent found, by its number in the job's list (Job.located). */
  located?: Found;
}

/**
 * A `variants` job's reply in its thread (pilot-variants): the versions, what they're for, and Pilot's checks of
 * each, as they come. Plain data, saved with the thread: the versions are shown from here, after a reload too.
 */
export interface VariantsReply {
  list: Variant[];
  /** The elements the versions number (1: the first): the job's, then the ones inside them (VariantsRequest.inside). */
  targets: ElementTarget[];
  /** The page's breakpoints, and its address, for the checks. */
  breakpoints: number[];
  url: string;
  /**
   * Pilot's checks, by `original` and each version's index: what its width check, audit and stress test find in a
   * copy of the page with it (CheckProblem). Missing: not checked yet; null: Pilot couldn't check it.
   */
  checks?: Record<string, CheckProblem[] | null>;
  /** How close to the design system the versions were asked (VariantsRequest.level): what their values off it mean. */
  level?: SystemLevel;
  /** By version: its values that aren't the project's design system (dom/designSystem.ts), as lines; none, not listed. */
  offSystem?: Record<string, string[]>;
  /** By version: how many of its changes couldn't be shown (an element not on the page, a value the browser rejects). */
  skipped?: Record<string, number>;
  /** By version: its typefaces from Google Fonts that don't show (not there, or Pilot couldn't load them). */
  fonts?: Record<string, FontProblem[]>;
  /** The version whose changes the designer sent (from the reply box, or Send): the versions are done. */
  used?: number;
}

/**
 * A comment thread on one element (the toolbar's Comment tool): the
 * designer's messages, each sent to the agent as a job carrying the thread
 * so far, and the agent's replies (its notes). It stays (with
 * its pin) until the designer resolves it.
 */
export interface CommentThread {
  id: string;
  /** How to find the element again (after a reload, by its selector). */
  target: ElementTarget;
  /**
   * The other elements the thread is about, selected with it when the
   * designer last wrote in it (see PilotSession.comment). The thread, its
   * icon and the comment box are on `target`; its jobs are on all of them.
   */
  others?: ElementTarget[];
  messages: ThreadMessage[];
  /** The agent's session that answered it last (Job.session): its next message resumes it, so the agent remembers the thread. */
  session?: AgentSession;
  /** Its element wasn't on its page, or didn't show there, the last time that page was open (PilotSession.follow): not counted from the site's other pages. */
  gone?: boolean;
}

/**
 * A message as the thread keeps it: the designer's with the job it went in
 * (or `waiting`, written while a job was on the element: it goes once that's
 * finished, see PilotSession.comment), the agent's with the job it answers.
 */
export type ThreadMessage = Omit<CommentMessage, "attachments"> & {
  jobId?: string;
  replyTo?: string;
  /** 2 for the agent's reply to its job's follow-up (Pilot sent it back once: what it fixed, or kept and why); a reply of its own. */
  attempt?: number;
  waiting?: boolean;
  /** The agent's question about this job (see PilotSession.ask): the designer's next message in the thread is the answer. */
  asks?: string;
  /** The question's one-click answers. */
  choices?: string[];
  attachments?: ThreadAttachment[];
  /** The designer's edits on the comment's elements, not sent yet, go with it (see PilotSession.comment): when it's posted. */
  takesEdits?: boolean;
  /** How many of them went with it, for the thread (a number: saved before style and text were told apart). */
  edits?: ChangeCounts | number;
  /** The job they went in, when they went ahead of the message's action or skill (see postComment): its question shows them here already. */
  editsJob?: string;
  /**
   * Pilot's note in the agent's place: the designer stopped the job (see
   * cancel). Not a reply to read (needsYou), and the agent reads it as
   * "stopped, maybe not done" in the thread's history.
   */
  stopped?: boolean;
  /** A `/props` list shown before the agent's reply, from the last time (see postComment): its reply replaces it. */
  early?: boolean;
  /** The agent's reply to `/props`: the component's props, for the designer to set (see PilotSession.setProps). */
  propList?: PropSpec[];
  /**
   * The agent's reply, once its job changed how the thread's elements look
   * (see watchLook): Edit manually shows under it, so the dialog can tweak
   * what it chose. Not for a reply that changed nothing the dialog edits.
   */
  restyled?: boolean;
  /**
   * The reply to a job answered **All of them** (the shared-code question):
   * its element and their look-alikes on the page, the ones the agent changed
   * with the component (answerElements). Edit manually selects them all, so
   * a tweak goes to every one, as the designer chose, and Send's job then has
   * every instance (the prompt's *Every copy in the job*: the component
   * itself, no question). Found again by their targets after a reload.
   */
  allCopies?: ElementTarget[];
  /**
   * The agent's reply, once its job added elements to the page (see
   * watchAdded), the outermost of them: Show in DOM shows under it, and
   * selects them, shown or not (empty, or only in a state). Found again by
   * their targets after a reload.
   */
  added?: ElementTarget[];
  /**
   * A pilot-name-elements reply: the elements it was run on. Show in DOM shows under it, as under `added`, and opens
   * the DOM tree on them, where the names the agent added show (the owner's ask, 2026-12-21).
   */
  named?: ElementTarget[];
  /**
   * A pilot-find-element reply: the element the agent found, checked on the page, and the property asked about when
   * the element declares it (and where: `hover`, `before`, `after`). Edit manually shows under it: it selects the
   * element, in Design, its search set to the property (the owner's ask, 2026-12-21).
   */
  found?: FoundElement;
  /**
   * The run was refused an MCP server or a site the designer can allow: the
   * request for their agent's chat (Job.allow), copied by the reply's Copy
   * instructions button, never shown or done by Pilot.
   */
  allow?: string;
  /** A `variants` job's reply: its versions (see VariantsReply). */
  variants?: VariantsReply;
  /** pilot-variants, asked here: Pilot's picture of the element, for the job (VariantsRequest.picture). Not shown. */
  picture?: CommentAttachment;
  /** pilot-variants, asked here: how close to the design system, as set in the reply box (VariantsRequest.level). */
  level?: SystemLevel;
};

/** A file on a designer's message: the hub's id for it, and for an image a small preview (a data URL) for the thread. */
export type ThreadAttachment = CommentAttachment & { thumb?: string };

/** How long after a thread's reply Pilot looks for its job's change on the page (see watchLook), and how often. */
const LOOK_WAIT = 10_000;
const LOOK_EVERY = 500;

/** How many closed threads' sessions are kept, the latest. */
const MAX_RESUMES = 20;
/** How long a job whose changes all landed stays in the list. */
const APPLIED_LINGER = 8_000;
/** How long after a task is done Pilot checks it: hot reload's time. */
const TASK_SETTLE = 800;
/**
 * How long Pilot's review of a comment waits for its code to show on the page (hot reload) before deciding the agent
 * changed nothing there. Short: hot reload nearly always comes before the reply, and an answer with no code
 * shouldn't keep the job open (the reply shows at once either way; the designer writing again ends the wait).
 */
const REVIEW_WAIT = 3_000;
/** What the thread says when the designer stopped its job, in the agent's place; and how the agent reads it later. */
const STOPPED_NOTE = "Stopped. Write again to pick it up.";
/** Pilot's reply to **Only this**, the agent having done just that before it asked (see onlyThis). */
const ONLY_THIS_NOTE = "OK: only this one has it, nothing else changed.";
const STOPPED_FOR_AGENT = "(The designer stopped this job before you reported it done: it may not be done.)";
/**
 * The reply Pilot writes in a thread once the designer allowed what its job's run was refused (`npx usepilot
 * allow`): read by the designer and the agent alike, so the job goes on without their writing it.
 */
export const ALLOWED_NOTE = "Allowed in the terminal, and any package you needed is installed: go on with what you couldn't do before.";
/** How long Pilot waits for set props to show on the page before it takes them back to the agent, and how often it looks meanwhile. */
const PROPS_WAIT = 6000;
const PROPS_RECHECK = 400;
/**
 * How long a stuck state lasts before the page says so: past a reconnect
 * (the hub's process restarting). A run that failed is said at once.
 */
const STUCK_OFFLINE_MS = 5_000;
/**
 * How long an agent's run may go without a sign of work (Job.activeAt)
 * before it's said stuck: its service stalled. Agents print as they work
 * (each tool call; Claude Code as it thinks), every few seconds; a long
 * think stays well under this.
 */
export const QUIET_MS = 2 * 60_000;

/**
 * Jobs nothing will move by themselves, and why: the page says so (the
 * toolbar's pills, the elements' corners, the thread) instead of a loader
 * spinning for ever. `title` and `detail` are what to show; `jobs`, the ids
 * of the jobs it's about.
 */
export interface Stuck {
  kind: "offline" | "older-agent" | "no-agent" | "setup" | "quiet" | "agent-error";
  title: string;
  detail: string;
  jobs: string[];
}

export interface SessionOptions {
  /** The hub's URL, or false for no bridge (nothing can be sent). */
  bridge: string | false;
  /** The page's project (`mountPilot({ project })`): how `npx usepilot` finds its own pages, and what the stuck messages name. */
  project?: string;
  /** The project's own naming attributes (`mountPilot({ nameAttributes })`): what pilot-name-elements writes. */
  nameAttributes?: readonly string[];
  /** Pilot started running for this site (`npx usepilot`): launch it. */
  onLaunch(agent: AgentInfo): void;
  /**
   * The page found an agent working on it (opened, or reloaded, after the
   * `npx usepilot` started for the site): launch Pilot, unless the designer closed it in this tab.
   */
  onAgentsArrived?(): void;
  /** The designer closed Pilot on this site, in another tab (or this one): close it here. */
  onQuit?(): void;
  /** Whether this tab is the one that acts, of the site's open ones (site.ts, followLead); always, without. */
  leads?(): boolean;
  /** Where versions' typefaces load (tests pass their own). */
  webFonts?: WebFonts;
}

/** What a pilot-find-element reply points at (ThreadMessage.found): plain data, found again by its target after a reload. */
export interface FoundElement {
  target: ElementTarget;
  /** The property asked about, declared on it (there, when `state`): what the property search starts with. */
  property?: string;
  state?: "hover" | "before" | "after";
}

/**
 * The agent's answer to a `find` job, checked on the page: one of the elements it was sent, there now; the property
 * only when that element declares it (in that state), so the search it fills shows a value, not an empty field. An
 * answer that names no listed element, or one gone from the page, is none: no button, the agent's words alone. One
 * that wasn't sent, by a selector: the page's only match, never Pilot's own UI.
 */
export function foundOnPage(request: FindRequest, found: Found | undefined): FoundElement | null {
  if (!found) return null;
  const entry = found.element ? request.around[found.element - 1] : undefined;
  const element = entry ? findTarget(entry.target) : found.selector ? onlyMatch(found.selector) : null;
  if (!isEditable(element)) return null;
  const property = found.property;
  const states = found.state ? [found.state] : undefined;
  const declared = property ? declaredValue(element, property, states) : null;
  const kept = property && declared && !isFromReset(declared, property) ? { property, ...(found.state ? { state: found.state } : {}) } : {};
  return { target: describeElement(element), ...kept };
}

/** The one element on the page a selector matches (not in Pilot's UI); null for none, several or a selector that isn't one. */
function onlyMatch(selector: string): Element | null {
  try {
    const all = [...document.querySelectorAll(selector)].filter((e) => !e.closest("pilot-root"));
    return all.length === 1 ? (all[0] as Element) : null;
  } catch {
    return null;
  }
}

export class PilotSession {
  jobs: JobRecord[] = [];
  threads: CommentThread[] = loadThreads();
  readonly bridge: BridgeClient | null;
  /** The page's project (`mountPilot({ project })`), if its loader names it. */
  private project?: string;
  private listeners = new Set<() => void>();
  private watching = new Map<string, () => void>();
  /**
   * The elements each job of this page load is on: a task's or a comment's
   * element, the elements an edits job changes (after a reload, found again
   * by their selectors).
   */
  private jobElements = new Map<string, Element[]>();
  /**
   * Elements whose changes the designer sent while a job was still on them:
   * they wait, and go as a job of their own once it's finished (see send).
   * Saved by selector, like the jobs.
   */
  private held = new Set<Element>();
  /** What each held element is, to find it again on its page (findHeld). */
  private heldTargets = new WeakMap<Element, ElementTarget>();
  /** The element each comment thread is on, the same way. */
  private threadElements = new Map<string, Element>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  /** The typefaces of the versions on the page (pilot-variants), loaded in the browser only. */
  private readonly webFonts: WebFonts;
  /** Which typefaces the page shows now, as keys: synced only when that changes. */
  private fontsShown = "";
  /** A thread's job: the elements around its ones when it was sent, while the page isn't reloaded (see aroundOf). */
  private present = new Map<string, WeakSet<Element>>();

  /** See SessionOptions.nameAttributes. */
  private readonly nameAttributes: readonly string[];

  constructor(
    private readonly history: EditHistory,
    options: SessionOptions,
  ) {
    this.leads = options.leads ?? (() => true);
    this.jobs = load();
    this.findHeld(loadHeld());
    this.nameAttributes = options.nameAttributes ?? [];
    this.bridge = options.bridge
      ? new BridgeClient(options.bridge, {
          onLaunch: options.onLaunch,
          onJob: (job) => this.update(job),
          onConnect: () => this.leads() && this.repost(),
          onAgentsArrived: options.onAgentsArrived,
          onCheck: (requestId, jobId) => void (this.leads() && this.answerCheck(requestId, jobId)),
          onLook: (requestId, jobId, looks, variants) => void (this.leads() && this.answerLook(requestId, jobId, looks, variants)),
          onQuit: options.onQuit,
          onAllowed: (jobId) => this.leads() && this.goOn(jobId),
        }, undefined, options.project)
      : null;
    this.project = options.project;
    this.webFonts = options.webFonts ?? new WebFonts();
    // A version shown, or undone: its typefaces with it.
    history.subscribe(() => this.syncFonts());
    // An agent arrived: changes held for want of one can go.
    this.bridge?.subscribe(() => {
      this.release();
      this.notify();
    });
    // What another tab does shows here too.
    for (const key of ["jobs", "comments", "resumes", "held"] as const) this.stops.push(onSite(key, () => this.sync(key)));
    if (this.leads()) this.resume();
  }

  /** Whether this tab acts for the site's (SessionOptions.leads). */
  private readonly leads: () => boolean;
  private stops: Array<() => void> = [];
  /** What the runner said while another tab was acting: that one kept it, unless it was closed first. */
  private missed = new Map<string, Job>();

  /** What another tab wrote of `key` is this one's now. */
  private sync(key: SiteKey): void {
    if (key === "jobs") this.jobs = load();
    else if (key === "comments") this.threads = loadThreads();
    else if (key === "resumes") this.resumes = loadResumes();
    else if (key === "held") {
      this.held.clear();
      this.findHeld(loadHeld());
    }
    this.notify();
  }

  /** This tab acts now, for the ones the designer left (site.ts, followLead): from where they stopped, as after a reload. */
  take(): void {
    for (const key of ["jobs", "comments", "resumes", "held"] as const) this.sync(key);
    const missed = [...this.missed.values()];
    this.missed.clear();
    for (const job of missed) this.update(job);
    this.resume();
    if (this.canSendToAgent) this.repost();
    this.resumeVariants();
    this.arrived();
  }

  /** Another tab acts now: what this one was checking stops here, and is checked there. */
  yield(): void {
    for (const stop of this.watching.values()) stop();
    this.watching.clear();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.reviewing.clear();
  }

  /** The jobs as they were left, by a reload or another tab: gone on with. */
  private resume(): void {
    for (const job of [...this.jobs]) {
      if (this.watching.has(job.id)) continue;
      // Finished before the reload: nothing left to show.
      if (job.checked || job.status === "cancelled") this.dismiss(job.id);
      // Its question still waits for the designer: still asked, not checked (see ask).
      else if (awaitsAnswer(job)) this.ask(job);
      // Done before the reload, checking interrupted: check again (a run that failed has nothing to check).
      // One kept for another page: checked if this is it, once it's drawn (arrived).
      else if (job.status === "done" && !job.error && !job.later) this.verify(job, { arriving: true });
    }
  }

  /**
   * The designer is on another page (or this one just loaded), and it's drawn: the jobs kept for it are checked now,
   * the changes held for its elements are found again, and the page's marks are drawn afresh.
   */
  arrived(): void {
    for (const job of this.leads() ? this.jobs.filter((j) => j.later) : []) {
      const changes = this.history.changes({ job: job.id });
      // Undone since: nothing left to check.
      if (!changes.length) {
        this.patch(job.id, { later: undefined });
        this.accept(job.id);
      } else if (changes.some((c) => samePage(c.path))) {
        this.patch(job.id, { later: undefined });
        this.verify(this.jobs.find((j) => j.id === job.id) as JobRecord, { arriving: true, back: true });
      }
    }
    this.findHeld();
    this.release();
    this.notify();
  }

  /** The page's threads that show, as last told (follow). */
  private followed = "";
  /** Since when a thread's element doesn't show on its page, ms (follow). */
  private missingSince = new Map<string, number>();

  /**
   * Keeps the comments' count and icons in step with the page, on a timer (followPages): an element the page removes,
   * hides or brings back says nothing to Pilot, and the pill went on counting it until something else changed. Once
   * the page is `drawn`, a thread whose element doesn't show for a moment (a re-render takes it off and puts it back)
   * is noted `gone`, for the site's other pages; back, it isn't. Only the tab that acts notes it: two on the same
   * page (a dialog open in one) would take turns forever.
   */
  follow(drawn: boolean): void {
    const now = Date.now();
    // A question that had nowhere to be asked (its element wasn't shown): asked once it is.
    if (drawn && this.leads()) for (const job of this.jobs) if (awaitsAnswer(job) && !this.asked(job)) this.ask(job);
    if (this.leads()) this.keepUp(now, drawn);
    this.keepOnTheirs();
    // Each comment on its own element too, when the page reuses it for another (its job's agent aside: the change is its).
    for (const thread of this.threads) {
      const known = this.threadElements.get(thread.id);
      if (!known?.isConnected || !stillIs(thread.target, known) || !onItsPage(thread.target)) continue;
      const element = follow(thread.target, known, this.jobs.some((j) => holds(j) && thread.messages.some((m) => m.jobId === j.id)));
      if (element) this.threadElements.set(thread.id, element);
      else this.threadElements.delete(thread.id);
      const target = element && this.leads() ? kept(thread.target, element) : null;
      if (target) this.patchThread(thread.id, { target });
    }
    const shows = new Map<string, boolean>();
    for (const thread of this.threads) {
      if (thread.target.page !== undefined && !samePage(thread.target.page)) continue;
      const element = this.threadElement(thread);
      shows.set(thread.id, !!element && isShown(element));
    }
    for (const id of [...this.missingSince.keys()]) if (shows.get(id) !== false) this.missingSince.delete(id);
    for (const [id, shown] of shows) if (!shown && !this.missingSince.has(id)) this.missingSince.set(id, now);
    const gone = (id: string) => now - (this.missingSince.get(id) ?? now) >= GONE_AFTER;
    const noted = this.threads.filter((t) => shows.has(t.id) && (t.gone ? shows.get(t.id) : drawn && gone(t.id)));
    if (noted.length && this.leads()) {
      this.threads = this.threads.map((t) => (noted.includes(t) ? { ...t, gone: t.gone ? undefined : true } : t));
      this.saveThreads();
    }
    const followed = [location.pathname, ...[...shows].flatMap(([id, shown]) => (shown ? [id] : []))].join("|");
    if (followed === this.followed) return;
    this.followed = followed;
    this.notify();
  }

  /** When keepUp last looked at the page's values, and what it looked at then and last judged. */
  private lookedAt = 0;
  private stamp = "";
  private judged = "";
  /**
   * The properties the jobs under way may change in the code, on any element (a shared component): those sent. `any`:
   * a comment or a task, whose agent decides. Another one changing meanwhile is someone else's doing (a sync), and
   * was taken for the agent's: a clash went unsaid (2026-12-23).
   */
  private touched: string[] | "any" | null = null;

  private noteTouched({ changeSet: { request, note, edits } }: JobRecord): void {
    if (this.touched === "any" || request || note) return void (this.touched = "any");
    const own = edits.flatMap((e) => [...e.changes.map((c) => c.property), ...(e.texts ? [TEXT_PROPERTY] : []), ...(e.attributes ?? []).map((a) => attributeProperty(a.name))]);
    this.touched = [...new Set([...(this.touched ?? []), ...own])];
  }

  /** What each element a job is on was when it was first seen there (keepOnTheirs). */
  private jobSeen = new WeakMap<Element, ElementTarget>();
  /** The jobs with an element removed since: looked for by its words only. */
  private jobGone = new Set<string>();

  /** Each job's elements, with its loader, on their own as the code changes under it: none for one that was removed. */
  private keepOnTheirs(): void {
    for (const job of this.jobs) {
      const elements = holds(job) ? this.jobElements.get(job.id) : undefined;
      if (!elements?.some((e) => e.isConnected)) continue;
      const now = elements.flatMap((e) => {
        if (!e.isConnected) return [e];
        const target = this.jobSeen.get(e) ?? describeElement(e);
        this.jobSeen.set(e, target);
        if (!stillIs(target, e) || !onItsPage(target)) return [e];
        const found = follow(target, e, true);
        if (found && found !== e) this.jobSeen.set(found, target);
        return found ?? [];
      });
      if (now.length === elements.length && now.every((e, i) => e === elements[i])) continue;
      this.jobElements.set(job.id, now);
      if (now.length < elements.length) this.jobGone.add(job.id);
      this.notify();
    }
  }

  /**
   * Keeps the unsent changes in step with the page's code as it changes: on their own elements, and measured against
   * the value the code has now (edits/drift.ts). Not while a job is under way: the code changing is its agent's doing.
   */
  private keepUp(now: number, drawn: boolean): void {
    const jobOn = new Set(this.jobs.filter(holds).flatMap((job) => this.elementsOf(job)));
    const moved = this.history.track((target, element) => follow(target, element, jobOn.has(element)));
    if ([...moved.keys()].some((e) => this.held.has(e))) {
      for (const [from, to] of moved) {
        const target = this.heldTargets.get(from);
        if (this.held.delete(from) && target) this.hold(to, target);
      }
      this.saveHeld();
    }
    if (now - this.lookedAt < KEEP_UP_EVERY) return;
    this.lookedAt = now;
    // One that was gone may be back.
    if (drawn && this.history.missing) this.history.reattach(resolveTarget);
    const working = this.jobs.filter(holds);
    const busy = working.length > 0;
    for (const job of working) this.noteTouched(job);
    if (!busy && this.touched) {
      const { touched } = this;
      this.touched = null;
      this.history.rebase((property) => touched === "any" || touched.some((p) => sameOrPart(p, property)));
    }
    if (busy || !drawn) return;
    const changes = this.history.reviewable;
    if (!changes.length) return;
    const stamp = driftStamp(this.history, changes);
    // Judged once the page holds still: hot reload takes a stylesheet out before the new one is in.
    if (stamp === this.stamp && stamp !== this.judged) {
      this.judged = stamp;
      this.history.review((change) => driftOf(this.history, change));
    }
    this.stamp = stamp;
  }

  start(): void {
    this.bridge?.start();
    // Versions shown before a reload: their typefaces again.
    this.syncFonts();
    if (this.leads()) this.resumeVariants();
    // Jobs from before a reload, and no hub to reach: that counts from now.
    this.watchStuck();
  }

  /** Versions whose checks a reload stopped: checked again. */
  private resumeVariants(): void {
    for (const thread of this.threads)
      for (const m of thread.messages) if (m.variants && m.variants.used === undefined && m.replyTo) void this.checkVariants(m.replyTo);
  }

  destroy(): void {
    for (const stop of this.stops) stop();
    this.bridge?.stop();
    void this.webFonts.show([]);
    for (const stop of this.watching.values()) stop();
    for (const t of this.timers) clearTimeout(t);
    clearTimeout(this.stuckTimer);
    clearTimeout(this.quietTimer);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get state(): BridgeState {
    return this.bridge?.state ?? { connected: false, agents: [], waiting: 0 };
  }

  /** Pilot runs for this page's site (`npx usepilot`): Send and comments go to the agent. */
  get canSendToAgent(): boolean {
    return this.state.connected && this.state.agents.length > 0;
  }

  /** Changes not sent yet. */
  get unsent(): number {
    return this.history.changes({ unsent: true }).length;
  }

  /** Of the changes Send would send, the ones made on the site's other pages. */
  get sendableElsewhere(): number {
    return this.history.changes({ unsent: true }).filter((c) => isAway(c) && !this.held.has(c.element)).length;
  }

  /** Of the changes Send would send, the ones whose property changed in the code too since (edits/drift.ts). */
  get clashing(): number {
    return this.history.changes({ unsent: true }).filter((c) => c.drift === "clash" && !this.held.has(c.element)).length;
  }

  /** Unsent changes on elements that wait for a job to finish (sent while it was on them, see send). */
  get heldCount(): number {
    return this.history.changes({ unsent: true }).filter((c) => this.held.has(c.element)).length;
  }

  /**
   * Discard: the changes not sent yet leave the page (EditHistory.discard,
   * one undo step), and nothing waits to go after a job anymore: brought
   * back by undo, they wait for the next Send. This page's only, or all. Returns how many went.
   */
  discard(scope: "page" | "all" = "all"): number {
    const count = this.history.discard(scope);
    const unsent = new Set<Element>(this.history.changes({ unsent: true }).map((c) => c.element));
    const free = [...this.held].filter((element) => !unsent.has(element));
    for (const element of free) this.held.delete(element);
    if (free.length) this.saveHeld();
    return count;
  }

  /** Changes not sent yet made on the site's other pages, those waiting for a job too: what Discard on this page leaves. */
  get unsentElsewhere(): number {
    return this.history.changes({ unsent: true }).filter(isAway).length;
  }

  /**
   * Send: the changes not sent yet become a job for the agent. Changes on
   * an element a job is still on (see jobOn) wait instead: they go as a job
   * of their own once it's finished, so two jobs never work on one element
   * at once (two agents, or the agent's edit and the designer's next one
   * crossing). Null when nothing went now (nothing to send, all of it
   * waits, or no agent works on this page). A job the hub can't take right
   * now (it just went away) is kept, and posted again on the next connect.
   */
  send(): JobRecord | null {
    if (!this.canSendToAgent) return null;
    // Sending while Pilot reviews a comment's answer on these elements: the designer has moved on.
    this.endReviewsOn(this.history.changes({ unsent: true }).map((c) => c.element));
    // Read again: accepting a reviewed job sent the edits held for it (release), which mustn't be held again.
    const unsent = this.history.changes({ unsent: true });
    for (const change of unsent) if (this.jobOn(change.element)) this.hold(change.element, change.target);
    this.saveHeld();
    this.closeTakenOver(unsent.map((c) => c.element));
    const job = this.sendChanges((change) => !this.held.has(change.element));
    if (job) this.history.dropInCode();
    // Nothing new went (what was sent before waits for the agent to be signed in): Send still signs it in.
    if (!job) this.signIn();
    return job;
  }

  /**
   * Whether the unsent changes on `elements` (and inside them) hold a version of the agent's (pilot-variants): the
   * comment box then sends them as the thread's reply, with the version's name, its new values and typefaces, never as
   * a Send of their own (sendOn).
   */
  holdsVersion(elements: Element[]): boolean {
    return !!this.versionOf(this.history.changes({ unsent: true }).filter(inside(elements))).version;
  }

  /**
   * Send for `elements` only: their unsent changes and their children's
   * (`inside`), as a job of their own, the rest left for Send. The comment
   * box's Send with no words, just its edits chip (the toolbar's count goes
   * down by them). Held, as Send's, where a job is on the element.
   */
  sendOn(elements: Element[]): JobRecord | null {
    if (!this.canSendToAgent) return null;
    const only = inside(elements);
    const unsent = this.history.changes({ unsent: true }).filter(only);
    for (const change of unsent) if (this.jobOn(change.element)) this.hold(change.element, change.target);
    this.saveHeld();
    this.closeTakenOver(unsent.map((c) => c.element));
    return this.sendChanges((change) => only(change) && !this.held.has(change.element));
  }

  /**
   * The designer sends their own edits (Send, or the comment box's Send with
   * just its edits chip) on elements a thread is about: the threads the agent
   * answered there close, as Mark as solved does, quietly (Sent's sound
   * plays). Edit manually leads there, but any edit of the element counts:
   * the designer's change comes after the agent's, so its reply is out of
   * date. Not a thread with a question waiting (its answer is still needed),
   * nor one still at work (the designer's message last). Its elements: the
   * thread's own, and the look-alikes its reply selects (All of them).
   */
  private closeTakenOver(elements: Element[]): void {
    const sent = new Set(elements);
    if (!sent.size) return;
    for (const thread of [...this.threads]) {
      const last = thread.messages.at(-1);
      if (last?.from !== "agent" || last.early || this.openQuestion(thread)) continue;
      const copies = (last.allCopies ?? []).map((t) => findTarget(t));
      const about = [this.threadElement(thread), ...this.threadOthers(thread), ...copies];
      if (about.some((e) => e && sent.has(e))) this.resolve(thread.id);
    }
  }

  /** The unsent changes `only` picks, as a job. Null when it picks none. */
  private sendChanges(only: (change: RecordedChange) => boolean): JobRecord | null {
    const changes = this.history.changes({ unsent: true }).filter(only);
    if (!changes.length) return null;
    const id = newJobId();
    const changeSet = buildChangeSet(this.history, { unsent: true, id, only });
    this.versionsSent(changes);
    this.history.send(id, only);
    this.jobElements.set(id, [...new Set(changes.map((c) => c.element))]);
    return this.post(id, changeSet);
  }

  /**
   * What waited for an element that's free now goes (with an agent to take
   * it): its held changes as a job of their own, its waiting comments as
   * their thread's next job.
   */
  private release(): void {
    if (!this.canSendToAgent || !this.leads()) return;
    // Answers first: the job they send back holds its elements again, so what else waited there waits for it.
    for (const job of this.jobs) {
      if (!job.answerWaits || this.heldByOther(job)) continue;
      this.patch(job.id, { answerWaits: undefined });
      this.sendAnswer(job, job.answer ?? "");
    }
    for (const thread of this.threads) {
      if (!thread.messages.some((m) => m.waiting)) continue;
      const element = this.threadElement(thread);
      // Its edits went ahead (editsJob) and their job isn't finished, the designer's answer to its question
      // included: the action follows that answer, so it's asked once (see postComment).
      const ahead = thread.messages.flatMap((m) => (m.waiting && m.editsJob ? [m.editsJob] : []));
      if (this.jobs.some((j) => ahead.includes(j.id) && unfinished(j))) continue;
      if (element && !this.anyBusy([element, ...this.threadOthers(thread)])) this.postComment(thread.id, element);
    }
    if (!this.held.size) return;
    const free = [...this.held].filter((element) => !this.jobOn(element) && !this.jobOnAway(element));
    if (!free.length) return;
    for (const element of free) this.held.delete(element);
    this.saveHeld();
    this.sendChanges((change) => free.includes(change.element));
  }

  /**
   * A job taken back: what waited for it on its elements doesn't go by
   * itself (it would take the job's own changes along, unsent again); it's
   * all for the designer's next Send.
   */
  private unhold(job: JobRecord): void {
    for (const element of this.elementsOf(job)) this.held.delete(element);
    this.saveHeld();
  }

  /**
   * The job that isn't finished yet (waiting, an agent on it, being
   * checked, or its follow-up) on `element`, if any: a task about it, a
   * comment on it, or an edits job that changes it; not one waiting for the
   * designer's answer (see holds). While there's one, the
   * selection's actions give way to its status, and changes sent for the
   * element wait for it (see send).
   */
  jobOn(element: Element): JobRecord | null {
    return this.jobs.find((job) => holds(job) && this.elementsOf(job).includes(element)) ?? null;
  }

  /** The elements unfinished jobs are on, each with the job (the earliest, when several are). */
  get busy(): Array<{ element: Element; job: JobRecord }> {
    const found = new Map<Element, JobRecord>();
    for (const job of this.jobs) {
      if (!holds(job)) continue;
      for (const element of this.elementsOf(job)) if (!found.has(element)) found.set(element, job);
    }
    return [...found].map(([element, job]) => ({ element, job }));
  }

  /** Whether a job can still be taken back: before the agent says it's done (see cancel). */
  canCancel(job: JobRecord): boolean {
    return job.status === "queued" || job.status === "working";
  }

  /** The elements a job is on (see jobElements), on the page. */
  elementsOf(job: JobRecord): Element[] {
    const targets = jobTargets(job);
    const known = this.jobElements.get(job.id)?.filter((e) => e.isConnected && targets.some((t) => stillIs(t, e)));
    if (known?.length) return known;
    const gone = this.jobGone.has(job.id);
    const found = targets.map((t) => findTarget(gone ? goneFrom(t) : t)).filter((e): e is Element => !!e);
    if (found.length) this.jobElements.set(job.id, found);
    return found;
  }

  /**
   * A task for the agent about one element (Make responsive), or several
   * selected together (`others`), as one job of its own, apart from the
   * changes: nothing of the history goes with it.
   * Null when no agent works on this page. When done there's nothing to
   * check (no designer values): it's accepted on the agent's word.
   */
  request(
    element: Element,
    kind: AgentRequest["kind"],
    extras: { id?: string; note?: string; attachments?: CommentAttachment[]; references?: CommentReference[]; others?: Element[]; picture?: CommentAttachment; level?: SystemLevel } = {},
  ): JobRecord | null {
    const others = extras.others ?? [];
    if (!this.canSendToAgent || this.anyBusy([element, ...others])) return null;
    const id = extras.id ?? newJobId();
    this.jobElements.set(id, [element, ...others]);
    // Pilot's own test first (the stress test, the audit), its findings in the prompt: the job waits for it.
    const tested = kind === "break-and-fix" || kind === "accessible";
    const job = this.post(id, buildRequest(element, kind, { id, note: extras.note, attachments: extras.attachments, references: extras.references, others, picture: extras.picture, level: extras.level, nameAttributes: this.nameAttributes }), tested);
    if (tested) void this.precheck(id);
    // The element at the designer's width as the code has it now (no
    // previews), while the agent starts: to tell what it changed there.
    const { page, request } = job.changeSet;
    if (request && request.kind !== "variants") {
      void snapshotAt(page.url, request.target.selector, page.viewport.width).then((baseline) => {
        if (baseline && this.jobs.some((j) => j.id === id)) this.patch(id, { baseline });
      });
    }
    return job;
  }

  // Comments

  /**
   * The thread on `element`, if any (the element itself; after a reload, by its selector): the one its comment icon
   * opens. Two can end up on one element (targets found again on the same one after a reload); the first that needs
   * the designer then, so what the toolbar's pill counts can be opened (see attention), else the first.
   */
  threadFor(element: Element): CommentThread | null {
    const on = this.threads.filter((t) => this.threadElement(t) === element);
    return on.find(needsYou) ?? on[0] ?? null;
  }

  /** Whether a job is on any of `elements` (see jobOn). */
  private anyBusy(elements: Element[]): boolean {
    return elements.some((e) => this.jobOn(e));
  }

  /** The other elements a thread is about (see CommentThread.others), the ones on the page. */
  threadOthers(thread: CommentThread): Element[] {
    return (thread.others ?? []).map((t) => findTarget(t)).filter((e): e is Element => !!e);
  }

  /** The element a thread is on, when it's on the page. */
  threadElement(thread: CommentThread): Element | null {
    const known = this.threadElements.get(thread.id);
    if (known?.isConnected && stillIs(thread.target, known)) return known;
    const found = findTarget(thread.target);
    if (!found) return null;
    this.threadElements.set(thread.id, found);
    // Found another way (its classes changed, or its selector now finds another element first): its selector as it is now, so the next look is direct.
    if (find(thread.target.selector) !== found) this.patchThread(thread.id, { target: { ...thread.target, selector: uniqueSelector(found), at: structuralSelector(found), place: placeOf(found) } });
    return found;
  }

  /**
   * A comment on `element`: added to its thread (a new one for the first),
   * and sent to the agent at once, as a job carrying the thread so far.
   * While a job is on the element (see jobOn), it waits instead (`waiting`,
   * on the message) and goes once that's finished, as edits do (see send):
   * the agent couldn't read it mid-job anyway, and a second agent can't
   * take it and edit the same code meanwhile. `job` is null when it waits,
   * or when no agent works on this page: the comment is kept, and
   * `changeSet` is its prompt's, to copy.
   *
   * With `others` (several elements selected), the comment is about all of
   * them: one job, the thread on `element`. The thread keeps what was
   * selected when the designer last wrote in it, for its next jobs.
   */
  comment(
    element: Element,
    text: string,
    attachments: ThreadAttachment[] = [],
    action?: CommentAction,
    others: Element[] = [],
    references: CommentReference[] = [],
    takesEdits = false,
    props?: CommentMessage["props"],
    skill?: string,
    /** pilot-variants: Pilot's picture of the element, for the job. */
    picture?: CommentAttachment,
    /** pilot-variants: how close to the design system. */
    level?: SystemLevel,
    /** The element's pseudo-element selected while writing (CommentMessage.pseudo). */
    pseudo?: "before" | "after",
  ): { thread: CommentThread; job: JobRecord | null; changeSet: ChangeSet; waiting: boolean } {
    let thread = this.threadFor(element);
    // The agent asked something here: this message is the answer, and goes with its job.
    const asked = thread && this.canSendToAgent ? this.openQuestion(thread) : null;
    if (thread && asked) {
      const text_ = text.trim();
      if (!text_) return { thread, job: null, changeSet: asked.changeSet, waiting: false };
      const message: ThreadMessage = { from: "designer", text: text_, at: new Date().toISOString(), jobId: asked.id };
      this.patchThread(thread.id, { messages: [...thread.messages, message] });
      this.answer(asked, text_);
      const answered = this.jobs.find((j) => j.id === asked.id) as JobRecord;
      return { thread: this.threads.find((t) => t.id === thread?.id) as CommentThread, job: answered, changeSet: answered.changeSet, waiting: false };
    }
    if (!thread) {
      // The element's last thread closed quietly: this one resumes its session ("a bit more").
      const session = this.takeSession(element);
      thread = { id: `thread_${newJobId().slice(4)}`, target: describeElement(element), messages: [], ...(session ? { session } : {}) };
      this.threads = [...this.threads, thread];
      this.threadElements.set(thread.id, element);
    }
    const otherTargets = others.filter((e) => e !== element).map(describeElement);
    thread = { ...thread, others: otherTargets.length ? otherTargets : undefined };
    this.patchThread(thread.id, { others: thread.others });
    const message: ThreadMessage = { from: "designer", text: text.trim(), at: new Date().toISOString() };
    if (attachments.length) message.attachments = attachments;
    if (action) message.action = action;
    // A skill goes with a comment (an action is a task of its own instead).
    else if (skill) message.skill = skill;
    if (references.length) message.references = references;
    // An action is about the whole element; several selected, about them.
    if (pseudo && !action && !thread.others) message.pseudo = pseudo;
    if (picture && action === "variants") message.picture = picture;
    if (level && action === "variants") message.level = level;
    // With an action or a skill, they go first, as a job of their own (see postComment).
    if (takesEdits) message.takesEdits = true;
    // Not with an action either: props go with a comment.
    if (props?.set.length && !action) message.props = props;
    // Writing here before a quiet reply ended: it shows, before this message (the thread goes on).
    for (const m of thread.messages) {
      const pending = m.jobId ? this.jobs.find((j) => j.id === m.jobId && !j.checked) : undefined;
      if (pending && this.quiet(pending)) this.loud.add(pending.id);
    }
    // The designer wrote again while Pilot reviews the agent's last answer here: they've moved on.
    this.endReviewsOn([element, ...others]);
    // As it is now: a reply that showed just then comes before this message.
    thread = this.threads.find((t) => t.id === thread?.id) ?? thread;
    const waiting = this.canSendToAgent && this.anyBusy([element, ...others]);
    if (waiting) message.waiting = true;
    const messages = [...thread.messages, message];
    this.patchThread(thread.id, { messages });
    const { job, changeSet } = waiting ? { job: null, changeSet: this.commentSet(element, messages, others) } : this.postComment(thread.id, element);
    // A comment that waits for the job on its element posts nothing: it still signs the agent in.
    if (waiting) this.signIn();
    return { thread: this.threads.find((t) => t.id === thread.id) as CommentThread, job, changeSet, waiting };
  }

  /** Jobs that went on after `npx usepilot allow` (goOn): once each. */
  private wentOn = new Set<string>();

  /**
   * The designer allowed in the terminal what this job's run was refused (`npx usepilot allow`): the job goes on,
   * as a reply in its thread would make it (ALLOWED_NOTE, Pilot's own words, nothing from the event). Only for a
   * job of this page whose run was refused something, once: found by its reply in the thread (its `allow`), which
   * stays after the job has left the list (settled once Pilot saw it done).
   */
  goOn(jobId: string): void {
    if (this.wentOn.has(jobId)) return;
    const refused = (m: ThreadMessage) => m.from === "agent" && m.replyTo === jobId && !!m.allow;
    const thread = this.threads.find((t) => t.messages.some(refused));
    const element = thread ? this.threadElement(thread) : null;
    if (!thread || !element) return;
    this.wentOn.add(jobId);
    this.comment(element, ALLOWED_NOTE);
  }

  /** A comment job's change set: the thread so far, as the agent reads it. */
  private commentSet(element: Element, messages: ThreadMessage[], others: Element[], id?: string, session?: AgentSession): ChangeSet {
    // Attachments go by id (the hub adds where it saved them); their previews stay here. A message that only says
    // which edits went (before an agent's question about them, see ask) isn't said: the agent had those edits.
    const thread = messages.filter((m) => !onlyEdits(m)).map(({ from, text, at, attachments, action, skill, references, pseudo, props, stopped, version, newValues }) => ({
      from,
      // Pilot's note, not the agent's words: what it means for the work.
      text: stopped ? STOPPED_FOR_AGENT : text,
      at,
      ...(attachments?.length ? { attachments: attachments.map(({ id, name }) => ({ id, name })) } : {}),
      ...(action ? { action } : {}),
      ...(skill ? { skill } : {}),
      ...(references?.length ? { references } : {}),
      ...(pseudo ? { pseudo } : {}),
      ...(props ? { props } : {}),
      ...(version ? { version } : {}),
      ...(newValues ? { newValues } : {}),
    }));
    const set = buildRequest(element, "comment", { id, thread, others });
    // The thread's agent session: resumed, so the agent remembers the thread.
    if (session && set.request?.kind === "comment") set.request.session = session;
    return set;
  }

  /**
   * Uploads a comment's files (images, text files, PDFs) to the hub, which
   * saves them in the OS temp folder for the agent; each with its id, and
   * an image with a small preview for the thread. Null when any fails, or
   * isn't a type Pilot takes (nothing is sent then).
   */
  /** The project's components, for the `@` list (see BridgeClient.components); none without an agent on the page. */
  projectComponents(): Promise<ProjectComponent[]> {
    return this.bridge && this.canSendToAgent ? this.bridge.components() : Promise.resolve([]);
  }

  /** The agent's skills, for the `/` list (see BridgeClient.skills); none without an agent on the page. */
  projectSkills(): Promise<ProjectSkill[]> {
    return this.bridge && this.canSendToAgent ? this.bridge.skills() : Promise.resolve([]);
  }

  /** The project's file tokens (see BridgeClient.tokens); none without an agent on the page. */
  projectTokens(): Promise<FileToken[]> {
    return this.bridge && this.canSendToAgent ? this.bridge.tokens() : Promise.resolve([]);
  }

  /** The images the project's dev server serves (see BridgeClient.images); none without an agent on the page. */
  projectImages(): Promise<ProjectImage[]> {
    return this.bridge && this.canSendToAgent ? this.bridge.images() : Promise.resolve([]);
  }

  async uploadFiles(files: File[], preview: (file: File) => Promise<string | undefined>): Promise<ThreadAttachment[] | null> {
    if (!this.bridge) return null;
    const bridge = this.bridge;
    const uploaded = await Promise.all(
      files.map(async (file) => {
        const type = attachmentType(file.name, file.type);
        if (!type) return null;
        const [id, thumb] = await Promise.all([bridge.upload(file, type), type.startsWith("image/") ? preview(file) : undefined]);
        return id ? { id, name: file.name, thumb } : null;
      }),
    );
    return uploaded.every((f) => f) ? (uploaded as ThreadAttachment[]) : null;
  }

  /**
   * pilot-variants: a picture of `element` as the page shows it now (dom/picture.ts), uploaded as an attachment is,
   * for the agent to see what it designs from. Null when it can't be drawn or sent: the job goes without.
   */
  async pictureOf(element: Element): Promise<CommentAttachment | null> {
    if (!this.bridge || !this.canSendToAgent) return null;
    const png = await elementPicture(element);
    const id = png ? await this.bridge.upload(png, "image/png") : null;
    return id ? { id, name: "pilot-picture.png" } : null;
  }

  /**
   * The thread's comments not sent yet (the latest, and any that waited)
   * go to the agent as one job carrying the whole thread. With no agent,
   * nothing is posted: `changeSet` is the prompt to copy.
   */
  private postComment(threadId: string, element: Element): { job: JobRecord | null; changeSet: ChangeSet } {
    const thread = this.threads.find((t) => t.id === threadId) as CommentThread;
    const others = this.threadOthers(thread);
    const id = newJobId();
    // An action among what's unsent (`/responsive`): it goes as that task,
    // with the unsent messages' words as its note and their files.
    const unsent = thread.messages.filter((m) => m.from === "designer" && (m.waiting || !m.jobId));
    const action = unsent.find((m) => m.action)?.action;
    // An action or a skill with the designer's edits not sent yet: the edits first, as a job of their own (Send's,
    // checked as Send's), and the comment queued after it (it goes once that's done: release). The action or skill
    // then works on the code with the edits in: Make responsive keeps the designer's width as edited, and a skill
    // isn't handed exact values to apply along with its own work (the owner's call, 2026-11-30; before, an action
    // left them for Send and a skill took them in its own job).
    if ((action || unsent.some((m) => m.skill)) && unsent.some((m) => m.takesEdits) && this.canSendToAgent) {
      const elements = [element, ...others];
      const only = inside(elements);
      const taken = this.history.changes({ unsent: true }).filter(only);
      for (const c of taken) this.held.delete(c.element);
      this.saveHeld();
      const version = this.versionOf(taken);
      const sent = taken.length ? this.sendChanges(only) : null;
      if (sent) {
        const last = unsent.at(-1);
        // Read again: sending marked the versions sent (versionsSent).
        const now = this.threads.find((t) => t.id === threadId) ?? thread;
        const messages = now.messages.map((m) =>
          unsent.includes(m) ? { ...m, takesEdits: undefined, waiting: true, ...(m === last ? { edits: countChanges(taken), editsJob: sent.id, ...version } : {}) } : m,
        );
        this.patchThread(threadId, { messages });
        return { job: null, changeSet: this.commentSet(element, messages, others) };
      }
    }
    let job: JobRecord | null;
    let changeSet: ChangeSet;
    let sentEdits: ChangeCounts | null = null;
    let sentTaken: RecordedChange[] = [];
    let version: Pick<ThreadMessage, "version" | "newValues"> = {};
    if (action) {
      const note = [...unsent.map((m) => m.text), this.answeredAhead(unsent)].filter(Boolean).join("\n\n");
      const attachments = unsent.flatMap((m) => m.attachments ?? []).map(({ id, name }) => ({ id, name }));
      const references = unsent.flatMap((m) => m.references ?? []);
      const picture = unsent.find((m) => m.picture)?.picture;
      const level = unsent.find((m) => m.level)?.level;
      job = this.request(element, action, { id, note, attachments, references, others, picture, level });
      changeSet = job?.changeSet ?? buildRequest(element, action, { id, note, attachments, references, others, picture, level, nameAttributes: this.nameAttributes });
      if (!job) return { job: null, changeSet };
    } else {
      // The designer's edits on these elements, not sent yet, go with the
      // comment when it asks (its chip, kept): one job, checked like Send's
      // once the agent is done (see verify), the comment's reply in the thread.
      const elements = [element, ...others];
      const only = inside(elements);
      const taken = this.canSendToAgent && unsent.some((m) => m.takesEdits) ? this.history.changes({ unsent: true }).filter(only) : [];
      // A version of the agent's among them (pilot-variants): said, to the agent and in the thread.
      version = this.versionOf(taken);
      const messages = version.version ? thread.messages.map((m) => (m === unsent.at(-1) ? { ...m, ...version } : m)) : thread.messages;
      changeSet = this.commentSet(element, messages, others, id, thread.session);
      if (!this.canSendToAgent) return { job: null, changeSet };
      const edits = taken.length;
      if (edits) {
        const set = buildChangeSet(this.history, { unsent: true, id, only });
        changeSet = { ...changeSet, edits: set.edits, ...(set.fileTokens ? { fileTokens: set.fileTokens } : {}) };
        this.history.send(id, only);
        for (const c of taken) this.held.delete(c.element);
        this.saveHeld();
      }
      if (edits) {
        sentEdits = countChanges(taken);
        sentTaken = taken;
      }
      this.jobElements.set(id, elements);
      job = this.post(id, changeSet);
    }
    const messages = thread.messages.map((m) =>
      m.from === "designer" && (m.waiting || !m.jobId)
        ? { ...m, jobId: id, waiting: undefined, takesEdits: undefined, ...(sentEdits && m === unsent.at(-1) ? { edits: sentEdits, ...version } : {}) }
        : m,
    );
    this.patchThread(threadId, { messages });
    // After the thread's patch, which would undo it: the versions sent are done.
    this.versionsSent(sentTaken);
    // `/props` for a component listed before: its list at once, in the reply's
    // place, while the agent reads the code again; its reply updates it (new
    // props show, gone ones go).
    const props = job?.changeSet.request?.kind === "props" ? job.changeSet.request : null;
    const known = props && knownProps(props.component, props.target.source?.file);
    if (job && props && known) {
      const thread = this.threads.find((t) => t.id === threadId) as CommentThread;
      const early: ThreadMessage = {
        from: "agent",
        text: `${props.component}'s props, from the last list. Checking the code for changes…`,
        at: new Date().toISOString(),
        replyTo: job.id,
        propList: known,
        early: true,
      };
      this.patchThread(threadId, { messages: [...thread.messages, early] });
    }
    return { job, changeSet };
  }

  /**
   * Threads that need the designer: the agent spoke last (its reply came).
   * Replying (back to the agent) or resolving (gone) takes one off; opening
   * it doesn't. In the order the threads started, oldest first. Only the
   * ones whose element is on the page: the others have no icon to open them
   * by, so the Comment button's pill counts what it can take the designer to
   * (an element removed, or not rendered now, isn't; it's counted again when it's back). One per element, as its
   * icon is one: the thread threadFor opens (two on one element counted 6 for 5 icons, the owner's report, 2026-12-17).
   */
  get attention(): CommentThread[] {
    const elements = new Set<Element>();
    return this.solvable.filter((thread) => {
      const element = this.threadElement(thread) as Element;
      if (elements.has(element)) return false;
      elements.add(element);
      return true;
    });
  }

  /**
   * Every thread that needs the designer on an element on the page, the ones behind a counted one on the same
   * element too (attention counts one per element): what Mark all as solved takes, so none is left behind its icon
   * (the owner's report, 2026-12-18: solved all, one comment left).
   */
  get solvable(): CommentThread[] {
    return this.threads.filter((thread) => {
      const element = needsYou(thread) && this.threadElement(thread);
      return !!element && isShown(element);
    });
  }

  /**
   * The site's other pages with threads that need the designer, the one with the most first: counted as this page's
   * are (attention), one per element, as each will show there. Not one whose element was gone the last time its page
   * was open (follow): the pill said 1 for a page with nothing to see.
   */
  get elsewhere(): Array<{ page: string; threads: CommentThread[] }> {
    const pages: Array<{ page: string; threads: CommentThread[] }> = [];
    for (const thread of this.threads) {
      const { page } = thread.target;
      if (page === undefined || samePage(page) || thread.gone || !needsYou(thread)) continue;
      const at = pages.find((p) => samePage(p.page, page));
      if (at) at.threads.push(thread);
      else pages.push({ page, threads: [thread] });
    }
    return pages.sort((a, b) => elementsOn(b.threads) - elementsOn(a.threads));
  }

  /**
   * The threads the comments button's "!" is about: their job is stuck, or its run failed (the site's, any page). Its
   * click opens them, as the others: with only one of them it did nothing (2026-12-23).
   */
  get stuckThreads(): CommentThread[] {
    const { stuck } = this;
    if (!stuck) return [];
    return this.threads.filter((thread) => {
      const job = this.threadJob(thread);
      return !!job && (!!job.error || stuck.jobs.includes(job.id));
    });
  }

  /**
   * Mark all as solved: after it, the comments button has nothing left to say of this page (or of any, `all`). So it
   * takes, besides what the pill counts (solvable):
   * - one whose element is hidden or gone now (a closed dialog): it was counted once it showed again, after the
   *   designer had solved them all (the owner's call, 2026-12-23);
   * - a comment whose run failed, wherever its element is: it kept the "!" there, and nothing took it off;
   * - one behind another job's loader (`waiting`), its reply there before that job: seen, and back in the pill once
   *   the loader goes. A reply that came behind it hasn't been seen: it stays, and is counted when it shows.
   * Returns the ones it took.
   */
  solveAll(scope: "page" | "all", waiting: ReadonlySet<string> = new Set()): string[] {
    const unseen = (thread: CommentThread) => {
      if (!waiting.has(thread.id)) return false;
      const element = this.threadElement(thread);
      const loader = element && this.jobOn(element);
      return !loader || Date.parse(thread.messages.at(-1)?.at ?? "") >= Date.parse(loader.createdAt);
    };
    const away = ({ target: { page } }: CommentThread) => page !== undefined && !samePage(page);
    const taken = this.threads.filter((t) => (scope === "all" || !away(t)) && (this.threadJob(t)?.error || (needsYou(t) && !unseen(t))));
    for (const { id } of taken) this.resolve(id);
    return taken.map((t) => t.id);
  }

  /** Where a thread's latest comment stands: its job, while Pilot still lists it. */
  threadJob(thread: CommentThread): JobRecord | null {
    const latest = [...thread.messages].reverse().find((m) => m.from === "designer");
    return (latest?.jobId && this.jobs.find((j) => j.id === latest.jobId)) || null;
  }

  /**
   * The designer is done with a thread: it goes, with its pin. **It never starts an agent run** (the owner's call,
   * 2026-12-17: solving a make-responsive thread whose question was still open had its job checked, and the check's
   * follow-up ran the agent for problems the designer's own edits made). The thread's jobs the agent has finished and
   * Pilot hasn't checked yet (a question still waiting, a check or a review under way) end here, unchecked: what of
   * their changes is in the code already settles, the rest is unsent again, still on the page, for the designer's
   * next Send (dismiss). A question still waiting goes unanswered: the copies it asked about stay as they are. A job
   * the agent is still on goes on as it is. Before (2026-12-03) the job was checked as any other; before that, it
   * kept waiting, and each reload asked it again in a new thread.
   */
  resolve(threadId: string, quietly?: JobRecord): void {
    const thread = this.threads.find((t) => t.id === threadId);
    this.threads = this.threads.filter((t) => t.id !== threadId);
    this.threadElements.delete(threadId);
    // Closed quietly (endQuietly): its session stays for the element's next comment, and its job goes on to be checked.
    const session = quietly && (quietly.session ?? thread?.session);
    if (thread && session) this.keepSession(thread.target, session);
    this.saveThreads();
    if (!thread) return;
    const ids = new Set(thread.messages.flatMap((m) => [m.jobId, m.editsJob, m.asks].filter((id): id is string => !!id)));
    for (const job of this.jobs.filter((j) => ids.has(j.id) && j.status === "done" && !j.checked && !j.later && j.id !== quietly?.id)) {
      settleLanded(this.history, job.id);
      this.dismiss(job.id);
    }
  }

  /**
   * A Send's edits made an element glass or gave it a progressive or motion blur, and the run couldn't install the package that
   * draws it: the edits are in the code, and nothing shows. A Send's notes aren't shown, so this one gets a thread on
   * that element, for the designer to install it from (`npx usepilot allow`), after which the job goes on there (goOn).
   */
  private sayNotInstalled(job: JobRecord): void {
    if (!job.allow || job.changeSet.request) return;
    const draws = (e: ElementEdit) => e.changes.some((c) => ["--glass", "--progressive-blur", "--motion-blur"].includes(c.property) && !c.removed);
    const targets = job.changeSet.edits.filter(draws).map((e) => e.target);
    const anchor = this.askAnchor(targets) ?? awayAnchor(targets);
    if (!anchor) return;
    const own = anchor.element ? this.threadFor(anchor.element) : this.threads.find((t) => sameTarget(t.target, anchor.target));
    if (own?.messages.some((m) => m.replyTo === job.id)) return;
    const thread: CommentThread = own ?? { id: `thread_${newJobId().slice(4)}`, target: anchor.target, messages: [] };
    if (!own) {
      this.threads = [...this.threads, thread];
      if (anchor.element) this.threadElements.set(thread.id, anchor.element);
    }
    const said: ThreadMessage = { from: "agent", text: job.notes?.trim() || "Done.", at: new Date().toISOString(), replyTo: job.id, allow: job.allow };
    this.patchThread(thread.id, { messages: [...thread.messages, said] });
  }

  /**
   * A comment's (or a task asked from the comment box) job is done: the agent's notes are its reply in the thread (once
   * per attempt: after a follow-up, what the agent did with it is a second reply, or the designer never sees it).
   */
  private reply(job: JobRecord): void {
    const thread = this.threads.find((t) => t.messages.some((m) => m.jobId === job.id));
    if (!thread) return;
    const attempt = job.attempt ?? 1;
    // The session that answered: the thread's next message resumes it.
    if (job.session && job.session.id !== thread.session?.id) this.patchThread(thread.id, { session: job.session });
    const request = job.changeSet.request;
    // A `/props` list: remembered for this component, for the next `/props`.
    if (request?.kind === "props" && job.props?.length) rememberProps(request.component, request.target.source?.file, job.props);
    const reply: ThreadMessage = {
      from: "agent",
      text: job.notes?.trim() || "Done.",
      at: new Date().toISOString(),
      replyTo: job.id,
      ...(attempt > 1 ? { attempt } : {}),
      ...(job.allow ? { allow: job.allow } : {}),
    };
    // Answered All of them: its elements and their look-alikes, for Edit manually (the designer chose them all).
    const copies = job.answer?.trim().toLowerCase() === SHARED_CHOICES.all.label.toLowerCase() ? this.answerElements(job, job.answer) : [];
    if (copies.length > 1) reply.allCopies = copies.map((e) => describeElement(e));
    if (job.props?.length) reply.propList = job.props;
    if (request?.kind === "name") reply.named = requestTargets(request);
    if (request?.kind === "find") {
      const found = foundOnPage(request, job.located);
      if (found) reply.found = found;
    }
    if (request?.kind === "variants") {
      if (job.variants?.length) {
        // Numbered as the prompt numbers them: the selected ones, then the ones inside.
        const targets = variantTargets(request);
        reply.variants = { list: job.variants, targets, breakpoints: request.breakpoints, url: job.changeSet.page.url, level: request.level ?? "stretch" };
        // Their values against the project's design system: at once, it's quick (the checks come after).
        let off: Record<string, string[]> = {};
        try {
          off = offSystem(job.variants, targets, job.theme);
        } catch {
          // Not judged: said nowhere, as nothing to say.
        }
        if (Object.keys(off).length) reply.variants.offSystem = off;
      }
      // Nothing to show: said, never an empty list.
      else reply.text = `${reply.text}\n\n**Pilot:** the agent didn't send versions Pilot can show. Ask again, or say more about what you want.`;
    }
    // The list shown early (see postComment): the agent's reply takes its place.
    const early = thread.messages.find((m) => m.replyTo === job.id && m.early);
    if (early) {
      const { early: _, ...updated } = { ...early, ...reply, propList: reply.propList ?? early.propList };
      return this.patchThread(thread.id, { messages: thread.messages.map((m) => (m === early ? updated : m)) });
    }
    if (thread.messages.some((m) => m.replyTo === job.id && (m.attempt ?? 1) === attempt)) return;
    this.patchThread(thread.id, { messages: [...thread.messages, reply] });
    this.watchLook(thread.id, job);
    this.watchAdded(thread.id, job);
  }

  // Variants

  /** The reply carrying `variants` job `jobId`'s versions, and its thread. */
  private variantsReply(jobId: string): { thread: CommentThread; message: ThreadMessage & { variants: VariantsReply } } | null {
    for (const thread of this.threads) {
      const message = thread.messages.find((m) => m.replyTo === jobId && m.variants);
      if (message?.variants) return { thread, message: message as ThreadMessage & { variants: VariantsReply } };
    }
    return null;
  }

  private patchVariants(jobId: string, patch: Partial<VariantsReply>): void {
    const found = this.variantsReply(jobId);
    if (!found) return;
    const messages = found.thread.messages.map((m) => (m === found.message ? { ...m, variants: { ...found.message.variants, ...patch } } : m));
    this.patchThread(found.thread.id, { messages });
  }

  /** The element numbered `n` in a `variants` job's versions (1: its first), when it's on the page. */
  private variantElement(reply: VariantsReply, n: number): EditableElement | null {
    const target = reply.targets[n - 1];
    const element = target ? findTarget(target) : null;
    return element && isEditable(element) ? element : null;
  }

  /** `variants` job `jobId`'s versions, from its reply (null: none, or its thread is gone). */
  variantsOf(jobId: string): VariantsReply | null {
    return this.variantsReply(jobId)?.message.variants ?? null;
  }

  /** The version of `variants` job `jobId` the page shows (null: none, the original). */
  variantOn(jobId: string): number | null {
    return this.history.variantOn(jobId);
  }

  /**
   * The versions of the thread replies whose elements include `element`, not sent yet: for the property dialog's
   * switch. Latest first.
   */
  variantsFor(element: Element): Array<{ jobId: string; reply: VariantsReply }> {
    const out: Array<{ jobId: string; reply: VariantsReply }> = [];
    for (const thread of this.threads)
      for (const m of thread.messages)
        if (m.variants && m.replyTo && m.variants.used === undefined && m.variants.targets.some((t) => findTarget(t) === element))
          out.push({ jobId: m.replyTo, reply: m.variants });
    return out.reverse();
  }

  /**
   * Show version `index` of `variants` job `jobId` on the page (null: the original), as Pilot's own changes, one
   * undo step (edits/variants.ts). What can't be shown is counted on the reply.
   */
  showVariant(jobId: string, index: number | null): void {
    const found = this.variantsReply(jobId);
    if (!found) return;
    const reply = found.message.variants;
    const { skipped } = showVersion(this.history, {
      jobId,
      variants: reply.list,
      index,
      width: innerWidth,
      elementAt: (n) => this.variantElement(reply, n),
    });
    if (index !== null && (reply.skipped?.[index] ?? 0) !== skipped) this.patchVariants(jobId, { skipped: { ...reply.skipped, [index]: skipped } });
  }

  /**
   * Load the typefaces of the versions the page shows now (Variant.fonts), in the browser only, and take out the ones
   * no version shown uses (an undo, the original shown, the changes settled once the code has them). What doesn't
   * show is said on the version's row.
   */
  private syncFonts(): void {
    const shown: Array<{ jobId: string; index: number; fonts: WebFont[] }> = [];
    for (const thread of this.threads)
      for (const m of thread.messages) {
        if (!m.variants || !m.replyTo) continue;
        const index = this.history.variantOn(m.replyTo);
        const variant = index === null ? undefined : m.variants.list[index];
        const fonts = variant ? versionFonts(variant) : [];
        if (index !== null && fonts.length) shown.push({ jobId: m.replyTo, index, fonts });
      }
    const key = shown.map((s) => s.fonts.map(fontKey).join("+")).join("/");
    if (key === this.fontsShown) return;
    this.fontsShown = key;
    void this.webFonts.show(shown.flatMap((s) => s.fonts)).then((problems) => {
      for (const { jobId, index, fonts } of shown) {
        const reply = this.variantsOf(jobId);
        if (!reply) continue;
        const mine = problems.filter((p) => fonts.some((f) => f.family === p.family));
        const before = reply.fonts?.[index] ?? [];
        if (JSON.stringify(before) === JSON.stringify(mine)) continue;
        const next = { ...reply.fonts };
        if (mine.length) next[index] = mine;
        else delete next[index];
        this.patchVariants(jobId, { fonts: next });
      }
    });
  }

  /**
   * The version of the agent's that `changes` hold (pilot-variants), as the thread names it (`B · Brand halo`), with
   * its values Pilot found aren't the design system yet and the level it was asked at (CommentMessage.newValues).
   */
  private versionOf(changes: readonly RecordedChange[]): Pick<ThreadMessage, "version" | "newValues"> {
    for (const change of changes) {
      const [jobId, index] = change.variant?.split(":") ?? [];
      const reply = jobId ? this.variantsOf(jobId) : null;
      const variant = reply?.list[Number(index)];
      if (!reply || !variant) continue;
      const values = (reply.offSystem?.[String(index)] ?? []).map((l) => l.replace(/ on the `[^`]+`(, the `[^`]+`)*$/, ""));
      // Its typefaces that loaded: the agent adds them to the project.
      const failed = new Set((reply.fonts?.[String(index)] ?? []).map((p) => p.family));
      const fonts = versionFonts(variant).filter((f) => !failed.has(f.family));
      const level = reply.level ?? "stretch";
      return {
        version: `${variantLetter(Number(index))} · ${variant.name}`,
        ...(values.length || fonts.length ? { newValues: { values, level, ...(fonts.length ? { fonts } : {}) } } : {}),
      };
    }
    return {};
  }

  /**
   * `changes` are going to the agent: the versions they hold are the designer's pick, so their replies' versions are
   * done (VariantsReply.used), whether sent from the reply box or with Send.
   */
  private versionsSent(changes: readonly RecordedChange[]): void {
    const sent = new Map<string, number>();
    for (const change of changes) {
      const [jobId, index] = change.variant?.split(":") ?? [];
      if (jobId && index !== undefined) sent.set(jobId, Number(index));
    }
    for (const [jobId, index] of sent) if (this.variantsOf(jobId)?.used === undefined) this.patchVariants(jobId, { used: index });
  }

  /** `variants` jobs whose versions Pilot is checking now. */
  private checkingVariants = new Set<string>();

  /**
   * Pilot's checks of a `variants` job's versions, after its reply: the original first, then each version, one at a
   * time, each in a copy of the page as it would be (versionCopy), with the width check, the audit and the stress
   * test. Each result goes on the reply as it comes; the thread compares each version with the original. Stops when
   * the versions are done or the thread's gone.
   */
  private async checkVariants(jobId: string): Promise<void> {
    if (this.checkingVariants.has(jobId)) return;
    this.checkingVariants.add(jobId);
    try {
      const first = this.variantsReply(jobId)?.message.variants;
      if (!first) return;
      for (const key of ["original", ...first.list.map((_, i) => String(i))]) {
        const reply = this.variantsReply(jobId)?.message.variants;
        if (!reply || reply.used !== undefined) return;
        if (reply.checks && key in reply.checks) continue;
        const fonts = key === "original" ? "" : await this.webFonts.css(fontsAt(reply, Number(key)));
        await loadWrittenSources();
        const html = this.versionCopy(jobId, reply, key === "original" ? null : Number(key), fonts);
        const problems = html === null ? null : await this.checkCopy(reply, html);
        const now = this.variantsReply(jobId)?.message.variants;
        if (!now) return;
        this.patchVariants(jobId, { checks: { ...now.checks, [key]: problems } });
      }
    } finally {
      this.checkingVariants.delete(jobId);
    }
  }

  /**
   * The page as it would be with version `index` of the job (null: the original), as HTML for a hidden frame: every
   * change in effect but the job's versions, plus this version's (worked out apart, as showing it would: a scratch
   * history), drawn for the moment the copy is made (EditHistory.probe), the texts written into the copy, and `fonts` (its typefaces, as `@font-face`: WebFonts) added.
   */
  private versionCopy(jobId: string, reply: VariantsReply, index: number | null, fonts = ""): string | null {
    const ofJob = (c: RecordedChange) => !!c.variant?.startsWith(`${jobId}:`);
    const now = this.history.changes();
    const version: RecordedChange[] = [];
    if (index !== null) {
      const scratch = new EditHistory({ render: () => {} }, { render: () => {}, pageText: (el, run) => domTextPreview.pageText(el, run) });
      showVersion(scratch, { jobId, variants: reply.list, index, width: innerWidth, elementAt: (n) => this.variantElement(reply, n) });
      version.push(...scratch.changes());
    }
    const all = [...now.filter((c) => !ofJob(c)), ...version];
    const texts = new Map<string, { element: Element; run: number; text: string }>();
    const ids = new Map<Element, number>();
    const key = (el: Element, run: number) => {
      if (!ids.has(el)) ids.set(el, ids.size);
      return `${ids.get(el)}|${run}`;
    };
    // What the shown version wrote back to the page's text; then the texts this copy has.
    for (const c of now.filter(ofJob)) {
      const run = textRunOf(c.property);
      if (run !== null) texts.set(key(c.element, run), { element: c.element, run, text: this.history.pageText(c.element, run) });
    }
    for (const c of all) {
      const run = textRunOf(c.property);
      if (run !== null) texts.set(key(c.element, run), { element: c.element, run, text: c.value });
    }
    try {
      return this.history.probe(
        all.filter((c) => textRunOf(c.property) === null),
        () => pageCopy(document, { live: true, texts: [...texts.values()], ...(fonts ? { css: fonts } : {}) }),
      );
    } catch {
      return null;
    }
  }

  /** What Pilot's checks find in a copy of the page (versionCopy) at the reply's element: null when it couldn't check. */
  private async checkCopy(reply: VariantsReply, html: string): Promise<CheckProblem[] | null> {
    const selector = reply.targets[0]?.selector;
    if (!selector) return null;
    const width = innerWidth;
    const widths = testWidths(reply.breakpoints, width);
    const check = await checkWidths(reply.url, selector, widths, width, undefined, html);
    if (!check.source) return null;
    const out: CheckProblem[] = problemLines(check).map((text) => ({ key: problemKey("widths", text), text }));
    const audit = await auditAccessibility(reply.url, selector, widths, width, [], html);
    if (audit) out.push(...audit.problems.map((p) => ({ key: `audit:${p.key}`, text: p.text })));
    const stress = await stressTest(reply.url, selector, widths, html);
    if (stress) out.push(...stress.lines.filter((l) => !l.startsWith("…and")).map((text) => ({ key: problemKey("stress", text), text })));
    // The review's craft checks, at the designer's width: a version is the agent's making.
    const craft = await inFrame(
      reply.url,
      selector,
      async (doc, at) => {
        await at(width);
        const root = doc.querySelector(selector);
        return root ? craftProblems(root) : [];
      },
      html,
    );
    if (craft) out.push(...craft);
    return out;
  }

  /**
   * After a thread's reply: whether its job changed how the thread's
   * elements look, once the code is on the page. Hot reload can come after
   * the reply, so Pilot looks again every LOOK_EVERY, up to LOOK_WAIT; the
   * first change marks the reply `restyled` (Edit manually shows), and
   * nothing changed by then, it stays without. The elements are found again
   * by their targets: a swapped icon is the new one.
   */
  private watchLook(threadId: string, job: JobRecord): void {
    const before = job.look;
    const request = job.changeSet.request;
    if (!before || !request) return;
    const targets = requestTargets(request);
    const until = Date.now() + LOOK_WAIT;
    const look = () => {
      const after = looksOf(this.history, targets.map((t) => findTarget(t)));
      if (changedLook(before, after)) {
        const thread = this.threads.find((t) => t.id === threadId);
        if (!thread) return;
        const latest = latestReply(thread, job.id);
        return this.patchThread(threadId, { messages: thread.messages.map((m) => (m === latest ? { ...m, restyled: true } : m)) });
      }
      if (Date.now() >= until) return;
      const t = setTimeout(() => {
        this.timers.delete(t);
        look();
      }, LOOK_EVERY);
      this.timers.add(t);
    };
    look();
  }

  /**
   * After a thread's reply: whether its job added elements to the page,
   * once the code is on it (as watchLook, every LOOK_EVERY up to
   * LOOK_WAIT). The first time something was added, the reply notes it
   * (`added`, the outermost elements): Show in DOM shows under it.
   */
  private watchAdded(threadId: string, job: JobRecord): void {
    const around = job.around;
    if (!around) return;
    const present = this.present.get(job.id);
    const until = Date.now() + LOOK_WAIT;
    const look = () => {
      const added = addedSince(around, present);
      if (added.length) {
        const thread = this.threads.find((t) => t.id === threadId);
        if (!thread) return;
        const targets = added.map(describeElement);
        return this.patchThread(threadId, { messages: thread.messages.map((m) => (m.from === "agent" && m.replyTo === job.id ? { ...m, added: targets } : m)) });
      }
      if (Date.now() >= until) return;
      const t = setTimeout(() => {
        this.timers.delete(t);
        look();
      }, LOOK_EVERY);
      this.timers.add(t);
    };
    look();
  }

  private patchThread(threadId: string, patch: Partial<CommentThread>): void {
    this.threads = this.threads.map((t) => (t.id === threadId ? { ...t, ...patch } : t));
    this.saveThreads();
  }

  private saveThreads(): void {
    try {
      writeSite("comments", JSON.stringify(this.threads));
    } catch {
      // Not saved; the threads still work for this page load.
    }
    this.notify();
  }

  /**
   * The task of `kind` about `element` that isn't finished yet (waiting, an
   * agent working, being checked, or its follow-up), if any: asking again
   * then would only make the agent do it twice (and two agents could edit
   * the same component at once). The element itself, not its selector, so
   * two cards that look alike each get their own. Once it's finished, a
   * new one is fine: another pass after the designer changed things.
   */
  openTask(element: Element, kind: AgentRequest["kind"]): JobRecord | null {
    for (const job of this.jobs) {
      const request = job.changeSet.request;
      if (request?.kind !== kind || !unfinished(job)) continue;
      if (this.elementsOf(job).includes(element)) return job;
    }
    return null;
  }

  private post(id: string, changeSet: ChangeSet, hold = false): JobRecord {
    // Sending again: the runs that failed are said no more (their changes are unsent again already).
    for (const failed of this.jobs.filter((j) => j.error)) this.dismiss(failed.id);
    // A job waiting for the designer's answer on these elements: what it landed settles now (see settleLanded).
    const elements = this.jobElements.get(id) ?? [];
    for (const asking of this.jobs.filter(awaitsAnswer)) {
      if (this.elementsOf(asking).some((e) => elements.includes(e))) settleLanded(this.history, asking.id);
    }
    const job: JobRecord = { id, changeSet, status: "queued", createdAt: new Date().toISOString(), ...(hold ? { precheck: true } : {}) };
    // A thread's job (a comment, a task): how its elements look now, for its reply (see watchLook).
    if (changeSet.request) {
      const elements = requestTargets(changeSet.request).map((t) => findTarget(t));
      job.look = looksOf(this.history, elements);
      // And what's around them, for what it adds (see watchAdded).
      const { around, present } = aroundOf(elements);
      job.around = around;
      this.present.set(id, present);
    }
    // A comment that asks the agent to make something: Pilot reviews what it made (the designer's choices aren't sent back).
    if (asksToMake(changeSet)) {
      job.craft = this.craftOf(changeSet) ?? undefined;
      job.shape = shapeOf(changeSet);
      // At other widths too, in a copy of the page: in the background, while the agent works.
      const before = this.widthProblems(changeSet).catch(() => null);
      this.spillsBefore.set(id, before);
      void before.then((spills) => {
        if (spills) this.patch(id, { spills });
      });
    }
    this.jobs = [...this.jobs, job];
    this.save();
    // Held: it goes once Pilot's own test is in its prompt (see precheck).
    if (!hold) void this.bridge?.postJob({ id, changeSet, status: "queued" });
    this.signIn();
    return job;
  }

  /**
   * The agent Pilot runs for this site, while it isn't ready yet (Pilot started with the dev server before the agent
   * was installed or signed in: AgentInfo.setup). Null once one is ready: jobs then run.
   */
  get setup(): AgentSetup | null {
    const { connected, agents } = this.state;
    if (!connected || !agents.length || agents.some((a) => !a.setup)) return null;
    return (agents[0] as AgentInfo).setup ?? null;
  }

  /**
   * The designer sent something (Send, a comment, a task) while the agent isn't signed in: Pilot starts its sign-in,
   * which opens the agent's page in the browser (they asked by sending). What they sent waits in the queue meanwhile,
   * and runs once they've signed in. Send signs in even with nothing new to send: what waits was sent before, while
   * the agent wasn't installed. True when it asked; while a sign-in is under way, or when there's none to start (not
   * installed, or ready), nothing happens.
   */
  signIn(): boolean {
    if (!this.setup?.canSignIn || !this.bridge) return false;
    void this.bridge.signIn();
    return true;
  }

  /** Take a job back before the agent is done: its changes are unsent again (they stay on the page). */
  cancel(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (job?.error) return this.dismiss(jobId);
    if (!job || job.status === "done" || job.status === "cancelled") return;
    void this.bridge?.cancel(jobId);
    this.unhold(job);
    this.history.unsend(jobId);
    this.patch(jobId, { status: "cancelled" });
    this.dismiss(jobId);
    // A thread's job: a note where the reply would be, so the thread says what happened.
    const thread = this.threads.find((t) => t.messages.some((m) => m.from === "designer" && m.jobId === jobId));
    if (thread && !thread.messages.some((m) => m.replyTo === jobId && !m.early)) {
      // A props list shown early stays, as the last list (no agent is checking it now).
      const messages = thread.messages.map((m) =>
        m.replyTo === jobId && m.early ? { ...m, early: undefined, replyTo: undefined, text: m.text.replace(/ Checking the code for changes…$/, "") } : m,
      );
      const note: ThreadMessage = { from: "agent", text: STOPPED_NOTE, at: new Date().toISOString(), replyTo: jobId, stopped: true };
      this.patchThread(thread.id, { messages: [...messages, note] });
    }
  }

  /**
   * The designer closed Pilot (the toolbar's last button), for the whole
   * site: its other pages close it too (Hub.quit). Jobs go on: Pilot keeps
   * running the agent for them, and checks them when it's open again.
   */
  quit(): void {
    void this.bridge?.quit();
  }

  /** Removes a job from the list; any of its changes still previewed are unsent again. */
  dismiss(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    this.watching.get(jobId)?.();
    this.watching.delete(jobId);
    this.history.unsend(jobId);
    this.jobElements.delete(jobId);
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
    this.save();
    this.release();
  }

  /** A job update from the hub. Jobs of other tabs on the same page are ignored. */
  private update(job: Job): void {
    if (!this.leads()) return void this.missed.set(job.id, job);
    const mine = this.jobs.find((j) => j.id === job.id);
    // An answer that waits: the hub still has the job as asking, which the page is past.
    if (!mine || mine.status === "cancelled" || mine.answerWaits) return;
    // A stale update (after a takeover, or from before the follow-up).
    if ((job.attempt ?? 1) < (mine.attempt ?? 1)) return;
    // (Back from done is the follow-up, a new attempt, or an answer to the agent's question.)
    if (mine.status === "done" && job.status !== "done" && (job.attempt ?? 1) === (mine.attempt ?? 1) && !(job.answer && !mine.answer)) return;
    const becameDone = job.status === "done" && mine.status !== "done";
    this.patch(job.id, {
      status: job.status,
      agent: job.agent,
      notes: job.notes,
      takenAt: job.takenAt,
      doneAt: job.doneAt,
      activeAt: job.activeAt,
      question: job.question ?? mine.question,
      answer: job.answer ?? mine.answer,
      ...(job.props ? { props: job.props } : {}),
      ...(job.variants ? { variants: job.variants } : {}),
      ...(job.theme ? { theme: job.theme } : {}),
      ...(job.located ? { located: job.located } : {}),
      session: job.session ?? mine.session,
      error: job.error,
      ...(job.allow ? { allow: job.allow } : {}),
      ...(job.looked ? { looked: job.looked } : {}),
      // Each run says it again or not: a follow-up's reply decides for itself.
      done: job.done,
    });
    if (job.status === "cancelled") {
      this.unhold(mine);
      this.history.unsend(job.id);
    }
    if (!becameDone) return;
    const done = this.jobs.find((j) => j.id === job.id) as JobRecord;
    // Pilot couldn't run the agent: its changes are unsent again (still previewed, for the next Send), and it's said until then.
    if (done.error) {
      this.unhold(done);
      this.history.unsend(done.id);
      return;
    }
    // The conditions it wrote, named (Job.conditions): their label and CSS onto its changes, before they're checked.
    if (job.conditions?.length) this.nameConditions(done.id, job.conditions);
    if (awaitsAnswer(done)) this.ask(done);
    else this.verify(done);
  }

  /**
   * The agent's names for the conditions it wrote: each onto the job's changes under those words, on the element its
   * number is (the change set's order: its elements as the job's changes first come). Its CSS is checked first.
   */
  private nameConditions(jobId: string, results: ConditionResult[]): void {
    const elements = [...new Set(this.history.changes({ job: jobId }).map((c) => c.element))];
    for (const r of results) {
      const selector = r.selector && validSelector(subjectLast(r.selector)) ? subjectLast(r.selector) : undefined;
      const named = {
        ...(r.label ? { label: r.label } : {}),
        ...(selector ? { selector } : {}),
        ...(r.media ? { media: r.media } : {}),
        ...(r.container ? { container: r.container } : {}),
      };
      this.history.nameCondition(jobId, elements[r.element - 1] ?? null, r.words, named);
    }
  }

  /**
   * The agent asked the designer something (pilot_done's question, mostly
   * "all of them, or only this one?"): Pilot asks it in a comment thread,
   * the job's own (a comment's), else the thread on the element it's about
   * (the question's `element`, its number in the prompt), else a new one
   * there. Naming none on a job about several elements, it's about all of
   * them: a thread of its own about them all, on the first that has no
   * thread yet (`askAnchor`). An element of another page is asked about
   * there, where the comments' pill leads (2026-12-23: a question about the
   * home page's card was on the header of the page Send was pressed on, and
   * with nothing of the job on that page it was never asked, the job waiting
   * with no word). The job isn't checked
   * meanwhile, and stays on its elements; the designer's next message in
   * the thread is the answer (see comment), and the job goes back to the
   * agent with it.
   */
  private ask(job: JobRecord): void {
    const question = job.question;
    if (!question) return;
    const { request, edits } = job.changeSet;
    const targets = request ? requestTargets(request) : edits.map((e) => e.target);
    // The element it's about, when it names one of them (the prompt numbers them from 1).
    const about = question.element ? targets[question.element - 1] : undefined;
    const aboutElement = about ? findTarget(about) : null;
    let thread = this.threads.find((t) => t.messages.some((m) => m.jobId === job.id || m.editsJob === job.id || m.asks === job.id)) ?? null;
    if (thread?.messages.some((m) => m.asks === job.id)) return;
    if (!thread) {
      const anchor =
        aboutElement && about ? { target: about, element: aboutElement } : about && elsewhere(about) ? { target: about } : (this.askAnchor(targets) ?? awayAnchor(targets));
      // None of it shows now (a dialog closed): asked once it does (follow).
      if (!anchor) return;
      // About one element, or all of them on an element whose thread is taken: that thread.
      if (about || targets.length < 2 || anchor.taken)
        thread = (anchor.element ? this.threadFor(anchor.element) : this.threads.find((t) => sameTarget(t.target, anchor.target))) ?? null;
      if (!thread) {
        const others = about ? [] : targets.filter((t) => t !== anchor.target);
        thread = { id: `thread_${newJobId().slice(4)}`, target: anchor.target, ...(others.length ? { others } : {}), messages: [] };
        this.threads = [...this.threads, thread];
        if (anchor.element) this.threadElements.set(thread.id, anchor.element);
      }
    }
    const message: ThreadMessage = {
      from: "agent",
      text: question.text,
      at: new Date().toISOString(),
      asks: job.id,
      ...(question.choices?.length ? { choices: question.choices } : {}),
    };
    // Edits sent with no words (Send, or the comment box with only its edits chip) have no message of the designer's
    // here: the edits that went, in the designer's place before the question, as a comment's chip reads once sent
    // (the owner's ask, 2026-12-17: the question alone, it wasn't clear what the designer had sent).
    const sent: ThreadMessage[] =
      // Not when they went ahead of a message's action (editsJob): that message shows them already.
      !request && edits.length && !thread.messages.some((m) => m.from === "designer" && (m.jobId === job.id || m.editsJob === job.id))
        ? [{ from: "designer", text: "", at: job.changeSet.createdAt, jobId: job.id, edits: editCounts(edits) }]
        : [];
    this.patchThread(thread.id, { messages: [...thread.messages, ...sent, message] });
  }

  private asked(job: JobRecord): boolean {
    return this.threads.some((t) => t.messages.some((m) => m.asks === job.id));
  }

  /**
   * Where a question about all of a job's elements goes: the first of them
   * without a thread, so it starts one of its own about them all. Before, it
   * went into the first element's thread, which is about that element only,
   * and may hold another job's question still waiting (the modes lab,
   * 2026-11-26: a card's, a heading's and an icon's edits asked about on the
   * card, under its earlier thread). Each has a thread: the first's that
   * waits for no answer, else the first's (`taken`: it goes in that thread).
   */
  private askAnchor(targets: ElementTarget[]): { target: ElementTarget; element: Element; taken?: boolean } | null {
    const found = targets.flatMap((target) => {
      const element = findTarget(target);
      return element ? [{ target, element }] : [];
    });
    const free = found.find((f) => !this.threadFor(f.element));
    if (free) return free;
    const quiet = found.find((f) => {
      const thread = this.threadFor(f.element);
      return thread && !this.openQuestion(thread);
    });
    const taken = quiet ?? found[0];
    return taken ? { ...taken, taken: true } : null;
  }

  /** The job whose question is waiting for the designer's answer in `thread`, if any. */
  openQuestion(thread: CommentThread): JobRecord | null {
    const asked = [...thread.messages].reverse().find((m) => m.asks);
    const job = asked && this.jobs.find((j) => j.id === asked.asks);
    return job && awaitsAnswer(job) ? job : null;
  }

  /** The designer answered a job's question: back to the agent with it (posted again when the hub doesn't have it, a new hub). */
  private answer(job: JobRecord, answer: string): void {
    if (onlyThis(job, answer)) return this.keepAsIs(job, answer);
    // The job is on what the answer is about from now (its loaders, what waits for it): what it landed
    // elsewhere settles, so those elements are free.
    const about = this.answerElements(job, answer);
    if (about.length) {
      settleLanded(this.history, job.id);
      // Elements whose changes didn't land are still the job's too.
      const left = this.history.changes({ job: job.id }).map((c) => c.element);
      const on = [...new Set([...about, ...left])].filter((e) => e.isConnected);
      this.jobElements.set(job.id, on);
      this.patch(job.id, { on: on.map((e) => describeElement(e)) });
    }
    // Another job went on its elements while it waited for the answer (see holds): the answer waits for it, as comments do.
    const waits = this.heldByOther(job);
    this.patch(job.id, { status: "queued", answer, notes: undefined, ...(waits ? { answerWaits: true } : {}) });
    if (!waits) this.sendAnswer(job, answer);
  }

  /**
   * **Only this** to the look-alike question: the agent already did just that before asking (its prompt has it change
   * only the copies the designer changed, then ask), so nothing goes back to it (the owner's call, 2026-12-17: the
   * answer ran the agent only for it to say there was nothing more to change). Pilot replies in the thread itself, and
   * checks the job as any other: what didn't land gets its follow-up as usual.
   */
  private keepAsIs(job: JobRecord, answer: string): void {
    const thread = this.threads.find((t) => t.messages.some((m) => m.asks === job.id || m.jobId === job.id));
    // Said once: the check's reply (the agent's notes) finds it there and adds nothing (reply()).
    if (thread) {
      const note: ThreadMessage = { from: "agent", text: ONLY_THIS_NOTE, at: new Date().toISOString(), replyTo: job.id, ...(job.attempt && job.attempt > 1 ? { attempt: job.attempt } : {}) };
      this.patchThread(thread.id, { messages: [...thread.messages, note] });
    }
    this.patch(job.id, { answer, notes: ONLY_THIS_NOTE });
    this.verify(this.jobs.find((j) => j.id === job.id) as JobRecord);
  }

  /**
   * The elements an answered job is on: the one its question is about (all
   * of its elements when it names none), and for **All of them** their
   * look-alikes too, the instances the agent now changes with the component.
   * Before, it stayed on every element it was sent with: the loaders spun on
   * two the agent had finished, and not on the instances it was changing.
   * Any other answer (Only this, New variant, the designer's own words) is
   * about the question's element.
   */
  private answerElements(job: JobRecord, answer: string): Element[] {
    const { request, edits } = job.changeSet;
    const targets = request ? requestTargets(request) : edits.map((e) => e.target);
    const number = job.question?.element;
    const about = (number ? [targets[number - 1]] : targets).flatMap((t) => {
      const element = t && findTarget(t);
      return element ? [{ target: t, element }] : [];
    });
    const elements = about.map((a) => a.element);
    if (answer.trim().toLowerCase() !== SHARED_CHOICES.all.label.toLowerCase()) return elements;
    const copies = about.flatMap((a) => (a.target.lookAlikes ? similarOf(a.element as EditableElement).elements : []));
    return [...new Set([...elements, ...copies])];
  }

  /**
   * The designer's answer to the question of the edits that went ahead of an action (editsJob), for the action's
   * note: the look-alikes were asked about once, so the action follows that answer and doesn't ask again (the
   * owner's find, 2026-12-17: both runs ended asking whether every card gets it too). Empty when there's none.
   */
  private answeredAhead(unsent: ThreadMessage[]): string {
    const ahead = unsent.find((m) => m.editsJob)?.editsJob;
    const answer = this.jobs.find((j) => j.id === ahead)?.answer?.trim();
    if (!answer) return "";
    const meaning = sharedChoiceMeaning(answer);
    return `(Pilot's note: asked whether the look-alikes get their edits too, which went just before this job, the designer answered "${answer}". The same goes for this job's changes, so don't ask again.${meaning ? ` ${meaning}` : ""})`;
  }

  /** Whether a job other than `job` holds any of its elements (see holds). */
  private heldByOther(job: JobRecord): boolean {
    const elements = this.elementsOf(job);
    return this.jobs.some((j) => j.id !== job.id && holds(j) && this.elementsOf(j).some((e) => elements.includes(e)));
  }

  private sendAnswer(job: JobRecord, answer: string): void {
    void this.bridge?.answer(job.id, answer).then((ok) => {
      if (!ok) {
        const { changeSet, agent, attempt, question, session } = job;
        void this.bridge?.postJob({ id: job.id, changeSet, status: "queued", agent, attempt, question, answer, session });
      }
    });
  }

  /** Jobs whose Pilot test is running now (see precheck). */
  private prechecking = new Set<string>();

  /**
   * pilot-break-and-fix and pilot-make-accessible, before the job goes: Pilot's
   * own test of its elements (the stress test, the audit) in its copy of the
   * page, the findings put in the prompt (`found`, `tested`), so the agent
   * starts from what's measured, not from guessing; then it's posted. Taken
   * back meanwhile: nothing goes. When the copy can't be tested, `found` is
   * left out and the prompt says nothing of it.
   */
  private async precheck(id: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === id);
    const request = job?.changeSet.request;
    if (!job || (request?.kind !== "break-and-fix" && request?.kind !== "accessible")) return;
    this.prechecking.add(id);
    try {
      const width = job.changeSet.page.viewport.width;
      const targets = requestTargets(request);
      const found: string[] = [];
      const boxes: Record<string, Boxes> = {};
      let tested = "";
      let ran = false;
      let count = 0;
      for (const [i, target] of targets.entries()) {
        const prefix = targets.length > 1 ? `Element ${i + 1}: ` : "";
        if (request.kind === "break-and-fix") {
          const result = await stressTest(job.changeSet.page.url, target.selector, testWidths(request.breakpoints, width));
          if (!result) continue;
          ran = true;
          tested ||= result.tested;
          count += result.count;
          found.push(...result.lines.map((l) => prefix + l));
        } else {
          const given = this.altsGiven(target);
          const result = await auditAccessibility(job.changeSet.page.url, target.selector, testWidths(request.breakpoints, width), width, given.map((c) => c.target.selector));
          if (!result) continue;
          ran = true;
          tested ||= result.tested;
          boxes[target.selector] = result.boxes;
          count += result.problems.length;
          found.push(...result.problems.map((p) => prefix + p.text));
          // Not in this job: the designer's, still to send. The agent leaves them be (this job's are in its Image section).
          for (const c of given.filter((c) => c.job !== id)) {
            const file = imageFile(c.element.getAttribute("src") ?? "");
            found.push(`${prefix}Leave the \`alt\` of \`${file || c.target.selector}\` as it is: the designer is giving it one in Pilot.`);
          }
        }
      }
      const current = this.jobs.find((j) => j.id === id);
      if (!current?.precheck || current.status !== "queued") return;
      const changeSet = ran ? ({ ...current.changeSet, request: { ...request, found, tested } } as ChangeSet) : current.changeSet;
      this.patch(id, { changeSet, precheck: undefined, ...(ran ? { found: count } : {}), ...(Object.keys(boxes).length ? { boxes } : {}) });
      void this.bridge?.postJob({ id, changeSet, status: "queued" });
    } finally {
      this.prechecking.delete(id);
    }
  }

  /**
   * The images in `target` whose `alt` the designer gave in Pilot and the
   * code doesn't have yet (sent or not): the audit leaves them out, since
   * their `alt` is the designer's, `alt=""` (decorative) included.
   */
  private altsGiven(target: ElementTarget): RecordedChange[] {
    const root = findTarget(target);
    if (!root) return [];
    return this.history
      .changes()
      .filter((c) => attributeOf(c.property) === "alt" && c.element.isConnected && root.contains(c.element) && !c.element.hasAttribute("alt"));
  }

  /**
   * A done task, checked: Make responsive's width check; Break and fix's
   * width check (the usual content, its look at the designer's width) and its
   * stress test again; Make accessible's audit again and every element's box
   * against before. `problems` go back once; `summary` is Pilot's line in the
   * reply once it's accepted.
   */
  private async taskCheck(job: JobRecord): Promise<{ check?: WidthCheck; problems: string[]; summary: string } | null> {
    const { page, request } = job.changeSet;
    if (!request || (request.kind !== "responsive" && request.kind !== "break-and-fix" && request.kind !== "accessible")) return null;
    const width = page.viewport.width;
    const targets = requestTargets(request);
    const prefix = (i: number) => (targets.length > 1 ? `Element ${i + 1}: ` : "");
    if (request.kind === "accessible") {
      const problems: string[] = [];
      let issues = 0;
      let moved = 0;
      let measuredAt = "";
      for (const [i, target] of targets.entries()) {
        const given = this.altsGiven(target).map((c) => c.target.selector);
        const result = await auditAccessibility(page.url, target.selector, testWidths(request.breakpoints, width), width, given);
        if (!result) continue;
        measuredAt ||= Object.keys(result.boxes).join(", ");
        issues += result.problems.length;
        problems.push(...result.problems.map((p) => prefix(i) + p.text));
        const before = job.boxes?.[target.selector];
        const changes = before ? layoutChanges(before, result.boxes, result.labels) : [];
        moved += changes.length;
        problems.push(...changes.map((c) => `${prefix(i)}The layout changed: ${c}`));
      }
      const layout = !measuredAt ? "" : moved ? ` ${moved === 1 ? "One element" : `${moved} elements`} moved or changed size.` : ` The layout is unchanged at ${measuredAt}px.`;
      const counts = job.found === undefined ? `${plural(issues, "accessibility issue")} found.` : `${plural(job.found, "accessibility issue")} before, ${issues} now.`;
      return { problems, summary: `**Pilot checked it:** ${counts}${layout}` };
    }
    const running = this.runCheck(job);
    const check = running ? await running : undefined;
    const problems = check?.problems ? problemLines(check) : [];
    const atWidths = check ? `${check.widths[0]?.width}–${check.widths.at(-1)?.width}px` : "";
    const look = check?.changedAtDesignerWidth?.length ? " Its look at your width changed." : check ? " Its look at your width is unchanged." : "";
    if (request.kind === "responsive") {
      return { check, problems, summary: `**Pilot checked it** at ${atWidths}: ${problems.length ? plural(problems.length, "problem") : "nothing sticks out, spills, is clipped or overlaps"}.${look}` };
    }
    let remaining = 0;
    const kinds: string[] = [];
    const widths = testWidths(request.breakpoints, width);
    for (const [i, target] of targets.entries()) {
      const result = await stressTest(page.url, target.selector, widths);
      if (!result) continue;
      for (const kind of result.kinds) if (!kinds.includes(kind)) kinds.push(kind);
      remaining += result.count;
      problems.push(...result.lines.map((l) => prefix(i) + l));
    }
    if (!kinds.length) return { check, problems, summary: `**Pilot couldn't check it:** it couldn't test a copy of the page.${look}` };
    const counts = job.found === undefined ? `${plural(remaining, "problem")} found.` : `${plural(job.found, "problem")} before, ${remaining} now.`;
    // What it really tried, short (images only where there are some), and the widths' range.
    const what = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}` : kinds[0];
    return { check, problems, summary: `**Pilot checked it** with ${what} at ${Math.min(...widths)}–${Math.max(...widths)}px: ${counts}${look}` };
  }

  /** Pilot's line at the end of a task's (latest) reply in its thread (see taskCheck). */
  private summarize(job: JobRecord, summary: string): void {
    const thread = this.threads.find((t) => t.messages.some((m) => m.replyTo === job.id));
    const latest = thread && latestReply(thread, job.id);
    if (!thread || !latest || latest.text.includes(summary)) return;
    this.patchThread(thread.id, { messages: thread.messages.map((m) => (m === latest ? { ...m, text: `${m.text}\n\n${summary}` } : m)) });
  }

  /** A task's width check, now (`pilot_check_widths`, and after done). */
  private runCheck(job: JobRecord): Promise<WidthCheck> | null {
    const { page, request } = job.changeSet;
    if (!request) return null;
    const width = page.viewport.width;
    return checkWidths(page.url, request.target.selector, widthsToCheck(request.breakpoints, width), width, job.baseline);
  }

  /** The agent asked for a width check of one of this page's jobs (other tabs' jobs are theirs to answer). */
  private async answerCheck(requestId: string, jobId: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    const running = job && this.runCheck(job);
    if (!running) return;
    const check = await running;
    this.patch(jobId, { check });
    void this.bridge?.postCheck(requestId, check);
  }

  /** Looks being drawn (a reload has the hub send one again: drawn once). */
  private drawing = new Set<string>();

  /**
   * The agent of one of this page's jobs asks to see what it made (LookRequest; other tabs' jobs are theirs): once the
   * page has taken the agent's edit (hot reload: pageSettled), each look is drawn (dom/look.ts), uploaded as an
   * attachment is, and sent back with what Pilot measured there. A look that can't be drawn says why. A `variants`
   * job's look at a version (LookRequest.variant) is drawn in a copy of the page with that version of `variants` (the
   * agent's draft, versionCopy, as Pilot checks them), its elements numbered as the prompt numbers them.
   */
  private async answerLook(requestId: string, jobId: string, looks: LookRequest[], variants?: Variant[]): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    const request = job?.changeSet.request;
    if (!job || !request || !this.bridge || this.drawing.has(requestId)) return;
    this.drawing.add(requestId);
    try {
      await pageSettled();
      // On another page of the site: the copy would be of this one, where a selector can match something else.
      const page = request.target.page;
      if (page !== undefined && !samePage(page)) {
        await this.bridge.postLook(requestId, looks.map((look) => ({ look, error: LOOK_AWAY })));
        return;
      }
      const targets = request.kind === "variants" ? variantTargets(request) : requestTargets(request);
      const draft: VariantsReply | null =
        request.kind === "variants" && variants?.length
          ? { list: variants, targets, breakpoints: request.breakpoints, url: job.changeSet.page.url, level: request.level ?? "stretch" }
          : null;
      const results: LookResult[] = [];
      for (const look of looks) {
        // A numbered element is found where it is now (findTarget); a selector, as the agent gave it, outside Pilot.
        const target = look.selector ? undefined : targets[(look.element ?? 1) - 1];
        const selector = look.selector ?? target?.selector;
        const element = target ? findTarget(target) : look.selector ? pageQuery(look.selector) : null;
        if (!selector || !element?.isConnected) {
          results.push({
            look,
            error: look.selector
              ? `Nothing on the page matches \`${look.selector}\`.`
              : target
                ? "It isn't on the page now."
                : `There's no element ${look.element}: the job has ${targets.length}.`,
          });
          continue;
        }
        let html: string | undefined;
        if (look.variant) {
          const index = look.variant - 1;
          const fonts = draft && index < draft.list.length ? await this.webFonts.css(fontsAt(draft, index)) : "";
          await loadWrittenSources();
          const copy = draft && index < draft.list.length ? this.versionCopy(jobId, draft, index, fonts) : null;
          if (!copy) {
            results.push({
              look,
              error: !draft || index >= draft.list.length ? `There's no version ${look.variant}: ${draft ? `you proposed ${draft.list.length}` : "no versions came with the look"}.` : "Pilot couldn't make a copy of the page with it.",
            });
            continue;
          }
          html = copy;
        }
        const drawn = await drawLook(selector, look, job.changeSet.page.url, html).catch(() => null);
        const id = drawn?.png ? await this.bridge.upload(drawn.png, "image/png") : null;
        results.push({
          look,
          ...(id ? { picture: { id, name: "pilot-look.png" } } : {}),
          ...(drawn?.notes?.length ? { notes: drawn.notes } : {}),
          ...(id ? {} : { error: drawn?.error ?? "Pilot couldn't draw it." }),
        });
      }
      await this.bridge.postLook(requestId, results);
    } finally {
      this.drawing.delete(requestId);
    }
  }

  /** Connected (again): post the jobs the hub may not know (a new hub after a takeover). */
  private repost(): void {
    for (const job of this.jobs) {
      // An answer that waits isn't the hub's yet (see answer): it goes once the other job is finished.
      if (job.answerWaits) continue;
      // Held for Pilot's own test (a reload stopped it): tested again, then posted.
      if (job.precheck) {
        if (!this.prechecking.has(job.id)) void this.precheck(job.id);
        continue;
      }
      if (job.status === "queued" || job.status === "working") {
        void this.bridge?.postJob({
          id: job.id,
          changeSet: job.changeSet,
          status: job.status,
          agent: job.agent,
          attempt: job.attempt,
          differences: job.differences,
          issues: job.issues,
          picture: job.picture,
          question: job.question,
          answer: job.answer,
          session: job.session,
        });
      }
    }
  }

  /**
   * Checks a done job against the page. Changes that landed stop being
   * previewed as they land. The ones that didn't go back to the agent once,
   * as a follow-up; after the follow-up, Pilot accepts what the code gives:
   * the job's previews go, whatever they show.
   */
  private verify(job: JobRecord, how: { arriving?: boolean; back?: boolean } = {}): void {
    if (this.watching.has(job.id)) return;
    // A comment: its notes are the agent's reply. The words are free text,
    // nothing to check; edits that went with it are checked as Send's are.
    const comment = job.changeSet.request?.kind === "comment";
    // `/props`: the agent's list is its reply, with nothing to check (it changed no code). pilot-name-elements: the
    // names it added are its reply, taken on its word (the hover label and the DOM tree show them after hot reload).
    if (job.changeSet.request?.kind === "props" || job.changeSet.request?.kind === "name" || job.changeSet.request?.kind === "find") {
      this.reply(job);
      return this.accept(job.id);
    }
    // pilot-variants: its versions are its reply, no code was to change; Pilot checks each version in the background.
    if (job.changeSet.request?.kind === "variants") {
      this.reply(job);
      this.accept(job.id);
      void this.checkVariants(job.id);
      return;
    }
    // Props the designer set from the thread: Pilot reads the instance again.
    if (comment && !job.changeSet.edits.length && this.propsSet(job)) return this.verifyProps(job);
    if (comment && !job.changeSet.edits.length) {
      // Done as asked: its reply waits for the change on the page (accept decides, endQuietly).
      if (!this.quietable(job)) this.reply(job);
      // Words that asked for something: Pilot reviews it once the code is on the page.
      if (job.craft && (job.attempt ?? 1) < 2) return this.review(job);
      if (this.quiet(job)) return this.watchQuiet(job);
      return this.accept(job.id);
    }
    if (job.changeSet.request && !comment) return this.verifyTask(job);
    // A comment with edits, or an edits job the designer answered a question about: the agent's notes are its reply in that thread.
    if ((comment || job.answer) && !this.quietable(job)) this.reply(job);
    // A Send whose effect can't show yet: said in a thread of its own.
    else if (!comment) this.sayNotInstalled(job);
    const stop = watchJob(this.history, job.id, (results) => {
      this.watching.delete(job.id);
      const away = this.history.changes({ job: job.id }).some(isAway);
      // Nothing of it is on this page: all of it waits for its own.
      if (away && !results.length) return this.keepForPage(job.id);
      const differences = this.onPage(job, results.filter((r) => r.outcome === "differs"));
      // Conditions the agent wrote but didn't name: asked for once (a condition Pilot keeps must translate to CSS).
      const unnamed = this.unnamedConditions(job.id);
      // What the comment asked for, reviewed now the edits are in: only what the agent added (reviewOf), and
      // something new it made looked at once (madeSomething), with Pilot's picture.
      const first = (job.attempt ?? 1) < 2;
      const added = first ? this.reviewOf(job) : [];
      if (first && (added.length || madeSomething(job))) return void this.sendReview(job, added, differences, unnamed);
      if ((differences.length || unnamed.length) && first) return this.followUp(job.id, differences, undefined, unnamed);
      // Still not named: not kept (never remembered, it leaves with its job), and said.
      if (unnamed.length) {
        const current = this.jobs.find((j) => j.id === job.id);
        const said = unnamed.map((u) => `Pilot didn't keep the modifier “${u.words}”: the agent didn't say how it wrote it.`).join(" ");
        this.patch(job.id, { notes: [current?.notes, said].filter(Boolean).join("\n\n") });
      }
      // Its one follow-up went for another page's changes: these never had a try, so they're the designer's again.
      const tried = new Set(job.differences?.map((d) => `${d.page ?? ""}|${d.selector}|${d.property}`));
      if (how.back && differences.some((d) => !tried.has(`${d.page ?? ""}|${d.selector}|${d.property}`))) return this.giveBack(job.id);
      if (away) return this.keepForPage(job.id);
      this.accept(job.id);
    }, { arriving: how.arriving });
    // A check that ended at once (nothing to wait for) isn't being watched.
    if (this.jobs.some((j) => j.id === job.id && j.status === "done" && !j.checked && !j.later)) this.watching.set(job.id, stop);
  }

  /** `results` naming their page when it isn't the one the job was sent from, as its edits do (ElementEdit.page). */
  private onPage(job: JobRecord, results: ChangeResult[]): ChangeResult[] {
    const pageOf = (r: ChangeResult) => job.changeSet.edits.find((e) => e.page && samePage(e.page) && e.target.selector === r.selector)?.page;
    return results.map((r) => {
      const page = pageOf(r);
      return page ? { ...r, page } : r;
    });
  }

  /**
   * What's left of a done job is on another page of the site: its changes stay the job's, previewed there, and are
   * checked when the designer is back on it (arrived). Before, they were settled on the agent's word: one that never
   * reached the code was gone, with nothing said (the owner's call, 2026-12-22).
   */
  private keepForPage(jobId: string): void {
    this.history.settle(jobId, isAway);
    this.patch(jobId, { later: true });
    this.release();
  }

  /** What a job didn't get into the code is unsent again, still on the page: Send counts it, and takes it with the next. */
  private giveBack(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (job && this.quietable(job)) this.reply(job);
    this.patch(jobId, { checked: true, checkedAt: new Date().toISOString() });
    this.dismiss(jobId);
  }

  /**
   * Pilot's review of a comment that asked for something, with no edits to watch: once the code is on the page (the
   * thread's elements look different, or hold something new: hot reload can come after the reply, so Pilot looks every
   * LOOK_EVERY, up to REVIEW_WAIT), the craft checks, and what the agent added goes back once (reviewOf). Nothing changed by then:
   * nothing to review. Precise work (edits, a picked version) is never reviewed: the designer decided it.
   */
  private review(job: JobRecord): void {
    const request = job.changeSet.request;
    if (!request || !job.look) return this.accept(job.id);
    const until = Date.now() + REVIEW_WAIT;
    let stopped = false;
    this.reviewing.add(job.id);
    this.watching.set(job.id, () => {
      stopped = true;
      this.reviewing.delete(job.id);
    });
    const look = () => {
      if (stopped) return;
      // Restyled, or something made inside them (a paragraph added leaves the section's own look as it was).
      const changed = this.lookChanged(job);
      if (!changed && Date.now() < until) {
        const t = setTimeout(() => {
          this.timers.delete(t);
          look();
        }, LOOK_EVERY);
        this.timers.add(t);
        return;
      }
      this.watching.delete(job.id);
      this.reviewing.delete(job.id);
      const added = changed ? this.reviewOf(job) : [];
      if (added.length || (changed && madeSomething(job))) return void this.sendReview(job, added, [], []);
      this.accept(job.id);
    };
    look();
  }

  /**
   * The review's follow-up: Pilot's picture of the result as the designer's page shows it (their edits in), for the
   * agent to judge as a designer, with the problems measured (`issues`, and what something new made spills at other
   * widths: spillsAdded) and the comment's edits that didn't land.
   * Without a picture (it can't be drawn or sent), only what was measured goes, and a look alone doesn't.
   * Still the review while the picture is taken: the designer acting again ends it (endReviewsOn).
   */
  private async sendReview(job: JobRecord, issues: string[], differences: ChangeResult[], unnamed: Array<{ element: number; words: string }>): Promise<void> {
    let stopped = false;
    this.reviewing.add(job.id);
    this.watching.set(job.id, () => {
      stopped = true;
      this.reviewing.delete(job.id);
    });
    const request = job.changeSet.request;
    const root = request ? findTarget(requestTargets(request)[0] as ElementTarget) : null;
    // Something new made: measured at a phone width and the page's breakpoints too, what it adds there going back.
    const [picture, spills] = await Promise.all([
      // The agent looked at what it made during its run (Job.looked): it asks for its own pictures, in the follow-up too.
      root?.isConnected && !job.looked ? this.pictureOf(root).catch(() => null) : null,
      madeSomething(job) ? this.spillsAdded(job).catch(() => []) : [],
    ]);
    issues = [...issues, ...spills];
    if (stopped) return;
    this.watching.delete(job.id);
    this.reviewing.delete(job.id);
    if (!picture && !issues.length && !differences.length && !unnamed.length) return this.accept(job.id);
    this.followUp(job.id, differences, issues.length ? issues : undefined, unnamed, picture ?? undefined);
  }

  /** Comment jobs Pilot is reviewing now (review). */
  private reviewing = new Set<string>();

  /**
   * Stop reviewing the jobs on `elements` and accept them as they are: the designer acted on them again (a message, a
   * Send), so their next step goes at once instead of waiting for the review. Speed comes first when they're designing.
   */
  private endReviewsOn(elements: readonly Element[]): void {
    for (const id of [...this.reviewing]) {
      const job = this.jobs.find((j) => j.id === id);
      if (!job || !this.elementsOf(job).some((e) => elements.includes(e))) continue;
      this.watching.get(id)?.();
      this.watching.delete(id);
      this.accept(id);
    }
  }

  /**
   * Whether `job`'s reply waits to end quietly (docs/handoff.md, *Quiet replies*; the owner's call, 2026-12-18): the
   * agent did just what a plain comment asked (`done`, or a reply of only "Done."), with no question, nothing to allow,
   * and the designer hasn't written in its thread since (loud).
   */
  private quiet(job: JobRecord): boolean {
    return this.quietable(job) && !this.loud.has(job.id);
  }

  /** Whether `job`'s reply was held back to end quietly (quiet), the designer's writing since aside. */
  private quietable(job: JobRecord): boolean {
    if (job.status !== "done" || job.error || job.question || job.allow) return false;
    if (!canEndQuietly(job.changeSet)) return false;
    return !!job.done || /^(done\.?)?$/i.test(job.notes?.trim() ?? "");
  }

  /** Quiet jobs whose reply shows after all: the designer wrote in their thread before it ended. */
  private loud = new Set<string>();

  /** The thread's elements look different, or hold something new, since `job` was sent (what the review waits for). */
  private lookChanged(job: JobRecord): boolean {
    const request = job.changeSet.request;
    if (!request || !job.look) return false;
    const restyled = changedLook(job.look, looksOf(this.history, requestTargets(request).map((t) => findTarget(t))));
    return restyled || (job.shape !== undefined && shapeOf(job.changeSet) !== job.shape);
  }

  /**
   * A quiet job with no review to wait for (a follow-up's): it waits for its change on the page as the review does
   * (hot reload can come after the reply), then accept decides. The designer acting again ends it (endReviewsOn).
   */
  private watchQuiet(job: JobRecord): void {
    const until = Date.now() + REVIEW_WAIT;
    let stopped = false;
    this.reviewing.add(job.id);
    this.watching.set(job.id, () => {
      stopped = true;
      this.reviewing.delete(job.id);
    });
    const look = () => {
      if (stopped) return;
      if (!this.lookChanged(job) && Date.now() < until) {
        const t = setTimeout(() => {
          this.timers.delete(t);
          look();
        }, LOOK_EVERY);
        this.timers.add(t);
        return;
      }
      this.watching.delete(job.id);
      this.reviewing.delete(job.id);
      this.accept(job.id);
    };
    look();
  }

  /**
   * A quiet job, checked: its thread closes as a Send ends (no reply, no icon; the "done" cue plays as the job is
   * checked, sounds/cues.ts), its agent session kept for the element's next comment (resumes). Only when the change is
   * on the page (Pilot's guard: the agent can be wrong), the designer's message for it is still the thread's last, and
   * what it added can be seen (the owner's call, 2026-12-19: an element added out of sight, empty or hidden, needs its
   * reply's Show in DOM, or the designer is left searching for it). False when it can't: the reply shows instead.
   */
  private endQuietly(job: JobRecord): boolean {
    const thread = this.threads.find((t) => t.messages.some((m) => m.jobId === job.id));
    if (!thread) return true;
    const last = thread.messages.at(-1);
    if (last?.from !== "designer" || last.jobId !== job.id || !this.lookChanged(job)) return false;
    if (job.around && addedSince(job.around, this.present.get(job.id)).some((e) => !inSight(e))) return false;
    this.resolve(thread.id, job);
    return true;
  }

  /**
   * The agent sessions of threads closed quietly (endQuietly), by their element: the next comment there resumes it, so
   * "a bit more" works with no thread left to read. Saved for the site, as the threads; Mark as solved keeps none (the
   * designer closed the topic).
   */
  private resumes: Array<{ target: ElementTarget; session: AgentSession }> = loadResumes();

  private keepSession(target: ElementTarget, session: AgentSession): void {
    const element = findTarget(target);
    const others = this.resumes.filter((r) => !(r.target.selector === target.selector && r.target.page === target.page) && (!element || findTarget(r.target) !== element));
    this.resumes = [...others, { target, session }].slice(-MAX_RESUMES);
    this.saveResumes();
  }

  /** The session kept for `element`'s next thread (keepSession), taken: once. */
  private takeSession(element: Element): AgentSession | undefined {
    const kept = this.resumes.find((r) => findTarget(r.target) === element);
    if (!kept) return undefined;
    this.resumes = this.resumes.filter((r) => r !== kept);
    this.saveResumes();
    return kept.session;
  }

  private saveResumes(): void {
    try {
      if (this.resumes.length) writeSite("resumes", JSON.stringify(this.resumes));
      else writeSite("resumes", null);
    } catch {
      // Not saved; kept for this page load.
    }
  }

  /** The width check's problems when a comment went (JobRecord.spills), while they're being measured. */
  private spillsBefore = new Map<string, Promise<CheckProblem[] | null>>();

  /**
   * The width check's problems the agent added to a comment's (first) element: at a phone width and the page's
   * breakpoints, now against when the comment went. None when the before wasn't measured (it couldn't be, or a reload
   * came in between): nothing to compare with, and the page's own problems are never the agent's to fix here.
   */
  private async spillsAdded(job: JobRecord): Promise<string[]> {
    const before = job.spills ?? (await this.spillsBefore.get(job.id)) ?? null;
    this.spillsBefore.delete(job.id);
    if (!before) return [];
    const now = await this.widthProblems(job.changeSet);
    return now ? compareProblems(before, now).adds.map((p) => p.text) : [];
  }

  /**
   * The width check (Make responsive's: what spills from its box or the viewport) on a comment's first element, in a
   * copy of the page as it shows now (the designer's edits in), at a phone width, the page's breakpoints and the
   * designer's: null when it couldn't run.
   */
  private async widthProblems(changeSet: ChangeSet): Promise<CheckProblem[] | null> {
    const request = changeSet.request;
    const selector = request ? requestTargets(request)[0]?.selector : undefined;
    if (!request || !selector) return null;
    const width = innerWidth;
    await loadWrittenSources();
    const check = await checkWidths(changeSet.page.url, selector, testWidths(request.breakpoints, width), width, undefined, pageCopy(document, { live: true }));
    if (!check.source) return null;
    return problemLines(check).map((text) => ({ key: problemKey("widths", text), text }));
  }

  /** The craft problems the agent added to a comment's elements: in the page now, not when the comment went. */
  private reviewOf(job: JobRecord): string[] {
    if (!job.craft) return [];
    const now = this.craftOf(job.changeSet);
    return now ? compareProblems(job.craft, now).adds.map((p) => p.text) : [];
  }

  /** The craft problems in a job's elements, on the page as it shows now (checks/craft.ts); null when none is on it. */
  private craftOf(changeSet: ChangeSet): CheckProblem[] | null {
    const request = changeSet.request;
    if (!request) return null;
    const roots = requestTargets(request)
      .map((t) => findTarget(t))
      .filter((e): e is EditableElement => !!e?.isConnected);
    if (!roots.length) return null;
    const seen = new Set<string>();
    // At 100%: Pilot's zoom scales the page's lengths on screen, and moves what's fixed (dom/pageZoom.ts).
    return withoutZoom(() => roots.flatMap((root) => craftProblems(root))).filter((p) => !seen.has(p.key) && !!seen.add(p.key));
  }

  /**
   * A done task (pilot-make-responsive, -break-and-fix, -make-accessible): Pilot
   * runs its checks once hot reload had a moment (see taskCheck). Problems go
   * back to the agent once, as a follow-up; after it, Pilot takes what the code
   * gives, and says in the reply what it measured.
   */
  private verifyTask(job: JobRecord): void {
    // Asked from the comment box: the agent's notes are its reply in the thread.
    this.reply(job);
    let stopped = false;
    this.watching.set(job.id, () => {
      stopped = true;
    });
    const t = setTimeout(async () => {
      this.timers.delete(t);
      const current = this.jobs.find((j) => j.id === job.id);
      const result = current && (await this.taskCheck(current));
      if (stopped || !current || !result) return;
      this.watching.delete(job.id);
      if (result.check) this.patch(job.id, { check: result.check });
      if (result.problems.length && (current.attempt ?? 1) < 2) return this.followUp(job.id, [], result.problems);
      // Accepted: Pilot's own line in the reply, what it measured, before and now.
      this.summarize(current, result.summary);
      this.accept(job.id);
    }, TASK_SETTLE);
    this.timers.add(t);
  }

  /** The props a comment job set (the thread's message it went with), if it set any. */
  private propsSet(job: JobRecord): PropChange[] | null {
    const request = job.changeSet.request;
    if (request?.kind !== "comment") return null;
    return [...request.thread].reverse().find((m) => m.from === "designer" && m.props)?.props?.set ?? null;
  }

  /**
   * Props set from the thread: Pilot reads the instance's props on the page
   * again (compared as text: `3` is `"3"`) until they're what the designer
   * picked, or PROPS_WAIT passed (hot reload takes a moment, longer in some
   * frameworks). What isn't goes back to the agent once; after that Pilot
   * takes what the code gives.
   */
  private verifyProps(job: JobRecord): void {
    this.reply(job);
    let stopped = false;
    this.watching.set(job.id, () => {
      stopped = true;
    });
    const until = Date.now() + PROPS_WAIT;
    const check = () => {
      if (stopped) return;
      const current = this.jobs.find((j) => j.id === job.id);
      const [element] = this.elementsOf(job);
      const now = element ? componentProps(element)?.props : undefined;
      const set = this.propsSet(job) ?? [];
      const issues = now
        ? set.filter((c) => String(now[c.name]) !== String(c.to)).map((c) => `\`${c.name}\` is ${now[c.name] === undefined ? "not set" : `\`${JSON.stringify(now[c.name])}\``}, the designer picked \`${JSON.stringify(c.to)}\``)
        : [];
      if (issues.length && Date.now() < until) return later(PROPS_RECHECK);
      this.watching.delete(job.id);
      if (current && issues.length && (current.attempt ?? 1) < 2) return this.followUp(job.id, [], issues);
      this.accept(job.id);
    };
    const later = (ms: number) => {
      const t = setTimeout(() => {
        this.timers.delete(t);
        check();
      }, ms);
      this.timers.add(t);
    };
    later(TASK_SETTLE);
  }

  /** Checked and accepted: it settles, and leaves the list after a moment. */
  private accept(jobId: string): void {
    // A reply held back as done (quiet): the thread closes quietly if the change is on the page, else the reply shows.
    const held = this.jobs.find((j) => j.id === jobId);
    if (held && !held.checked && this.quietable(held) && !(this.quiet(held) && this.endQuietly(held))) this.reply(held);
    this.spillsBefore.delete(jobId);
    this.history.settle(jobId);
    this.patch(jobId, { checked: true, checkedAt: new Date().toISOString() });
    const done = this.jobs.find((j) => j.id === jobId);
    if (done) logTimings(done);
    // The element is free: what waited for it goes.
    this.release();
    const t = setTimeout(() => {
      this.timers.delete(t);
      this.dismiss(jobId);
    }, APPLIED_LINGER);
    this.timers.add(t);
  }

  /** The job's changes under conditions still words only (the agent didn't name them): by element number and words. */
  private unnamedConditions(jobId: string): Array<{ element: number; words: string }> {
    const changes = this.history.changes({ job: jobId });
    const elements = [...new Set(changes.map((c) => c.element))];
    const out = new Map<string, { element: number; words: string }>();
    for (const c of changes) {
      if (!c.condition || hasCss(c.condition)) continue;
      const element = elements.indexOf(c.element) + 1;
      out.set(`${element}|${wordsKey(c.condition.words)}`, { element, words: c.condition.words });
    }
    return [...out.values()];
  }

  /**
   * Back to the agent, once, with what the page gives instead (or a task's problems, or conditions to name, or the
   * review's picture of the result). Its changes stay previewed meanwhile.
   */
  private followUp(jobId: string, differences: ChangeResult[], issues?: string[], unnamed?: Array<{ element: number; words: string }>, picture?: CommentAttachment): void {
    const naming = unnamed?.length ? { unnamed } : {};
    const seen = picture ? { picture } : {};
    this.patch(jobId, { status: "queued", attempt: 2, differences, issues, notes: undefined, ...naming, ...seen });
    const job = this.jobs.find((j) => j.id === jobId) as JobRecord;
    void this.bridge?.retry(jobId, differences, issues, unnamed, picture).then((ok) => {
      // The hub doesn't have it as done (a new hub, after a takeover): post the follow-up as a job.
      if (!ok) {
        void this.bridge?.postJob({ id: jobId, changeSet: job.changeSet, status: "queued", agent: job.agent, attempt: 2, differences, issues, ...naming, ...seen, session: job.session });
      }
    });
  }

  private patch(jobId: string, patch: Partial<JobRecord>): void {
    this.jobs = this.jobs.map((j) => (j.id === jobId ? { ...j, ...patch } : j));
    this.save();
  }

  private hold(element: Element, target: ElementTarget): void {
    this.held.add(element);
    this.heldTargets.set(element, target);
  }

  /**
   * The elements held whose page isn't this one, or was left and come back to: each as it is now, on the page, else
   * the stand-in its changes have in the history (it still waits, from any page).
   */
  private findHeld(targets: ElementTarget[] = [...this.held].filter((e) => !e.isConnected).flatMap((e) => this.heldTargets.get(e) ?? [])): void {
    if (!targets.length) return;
    for (const e of [...this.held]) if (!e.isConnected) this.held.delete(e);
    const changes = this.history.changes({ unsent: true });
    for (const target of targets) {
      const element = findTarget(target) ?? changes.find((c) => sameTarget(c.target, target))?.element;
      if (element) this.hold(element, target);
    }
  }

  /** Whether a job is on an element held on another page, which jobOn can't see from here. */
  private jobOnAway(element: Element): boolean {
    const target = element.isConnected ? undefined : this.heldTargets.get(element);
    return !!target && this.jobs.some((job) => holds(job) && jobTargets(job).some((t) => sameTarget(t, target)));
  }

  private saveHeld(): void {
    try {
      const targets = [...this.held].map((element) => this.heldTargets.get(element) ?? describeElement(element));
      if (targets.length) writeSite("held", JSON.stringify(targets));
      else writeSite("held", null);
    } catch {
      // Not saved: they still wait, for this page load.
    }
  }

  private save(): void {
    try {
      writeSite("jobs", JSON.stringify(this.jobs));
    } catch {
      // Not saved; the jobs still work for this page load.
    }
    this.notify();
  }

  // Stuck jobs

  /** What's stuck now, once it has lasted (see Stuck), or null. */
  get stuck(): Stuck | null {
    const now = this.stuckNow();
    if (!now || this.stuckSince?.kind !== now.kind) return null;
    // Once said, it stays until it's solved (cancelling the stuck jobs doesn't make the agent listen).
    return this.stuckSince.shown || Date.now() - this.stuckSince.at >= stuckAfter(now) ? now : null;
  }

  /** Whether `job` is one of the stuck ones (see stuck). */
  isStuck(job: JobRecord): boolean {
    return !!this.stuck?.jobs.includes(job.id);
  }

  private stuckSince: { kind: Stuck["kind"]; at: number; shown?: boolean } | null = null;
  private stuckTimer: ReturnType<typeof setTimeout> | undefined;
  private quietTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * What would be stuck right now, before it has lasted. Only jobs waiting
   * for a run or in one count (not one being checked, nor one whose
   * question waits for the designer: that's the designer's turn):
   * - agent-error: Pilot couldn't run the agent for a job (not installed,
   *   not signed in, the run failed): said at once, with what to do, until
   *   the designer sends again or takes it back;
   * - older-agent: the page can't reach the hub, and an older Pilot's hub
   *   answers on its port (an agent's chat on the MCP loop, or an older
   *   `npx usepilot`): it can't reach this page, said with jobs or without
   *   (BridgeClient's olderHub);
   * - offline: the page can't reach the hub (`npx usepilot` isn't running);
   * - no-agent: it can, but Pilot doesn't run for this site (it's running
   *   for another project).
   * Pilot not running is said with jobs or without: there's no other way to
   * hand changes over (Copy prompt is gone), so whatever goes next can't go.
   */
  private stuckNow(): Stuck | null {
    if (!this.bridge) return null;
    const open = this.jobs.filter((j) => j.status === "queued" || j.status === "working");
    const { connected, agents, older } = this.state;
    const notRunning = `Pilot isn't running for ${this.project ?? "this site"}`;
    const ids = (jobs: JobRecord[]) => jobs.map((j) => j.id);
    if (!connected && older) {
      return { kind: "older-agent", title: notRunning, detail: NOT_RUNNING_OLDER, jobs: ids(open) };
    }
    // A page whose loader doesn't name its project: `npx usepilot` can't tell it's this project's (see mountPilot's `project`).
    const detail = this.project ? NOT_RUNNING : NOT_NAMED;
    if (!connected) return { kind: "offline", title: notRunning, detail, jobs: ids(open) };
    if (!agents.length) return { kind: "no-agent", title: notRunning, detail, jobs: ids(open) };
    // Pilot runs for the site, before its agent is ready: what's sent waits, and the page says what to do.
    const setup = this.setup;
    if (setup) return { kind: "setup", ...setupText(setup), jobs: ids(open) };
    // A run that has gone quiet (its agent's service stalled): said instead of a loader spinning for ever.
    const quiet = this.quietJobs();
    if (quiet.length) {
      const name = quiet[0]?.agent?.label?.split(" · ")[0] || "The agent";
      return { kind: "quiet", title: `${name} has gone quiet`, detail: QUIET_DETAIL, jobs: ids(quiet) };
    }
    // A run that failed: said after Pilot not running, which stops every job (an earlier failure
    // mustn't hide it: the jobs still open would spin with nothing said). Its thread says it either way.
    const failed = this.jobs.filter((j) => j.error && j.status === "done");
    const last = failed.at(-1)?.error;
    if (last) return { kind: "agent-error", title: last.title, detail: last.detail, jobs: failed.map((j) => j.id) };
    return null;
  }

  /** The runs whose agent hasn't shown any work for QUIET_MS (only those that report it: Job.activeAt). */
  private quietJobs(now = Date.now()): JobRecord[] {
    return this.jobs.filter((j) => j.status === "working" && j.activeAt && now - Date.parse(j.activeAt) >= QUIET_MS);
  }

  /** Keeps `stuckSince` in step, and tells the listeners when a stuck state has lasted long enough to show. */
  private watchStuck(): void {
    // A run going quiet is a matter of time: look again when the next one would be.
    clearTimeout(this.quietTimer);
    const next = Math.min(...this.jobs.filter((j) => j.status === "working" && j.activeAt).map((j) => Date.parse(j.activeAt as string) + QUIET_MS));
    if (Number.isFinite(next) && next > Date.now()) this.quietTimer = setTimeout(() => this.notify(), next - Date.now());
    const now = this.stuckNow();
    if (!now) {
      this.stuckSince = null;
      clearTimeout(this.stuckTimer);
      return;
    }
    if (this.stuckSince?.kind !== now.kind) this.stuckSince = { kind: now.kind, at: Date.now() };
    // Tell the listeners when it's due (again, as how long it takes can change: the last stuck job cancelled).
    clearTimeout(this.stuckTimer);
    const due = stuckAfter(now) - (Date.now() - this.stuckSince.at);
    if (due > 0 && !this.stuckSince.shown) this.stuckTimer = setTimeout(() => this.notify(), due);
    else this.stuckSince.shown = true;
  }

  private notify(): void {
    this.watchStuck();
    for (const listener of this.listeners) listener();
  }
}

/** The agent spoke last in the thread: it's the designer's turn (reply or resolve). */
export function needsYou(thread: CommentThread): boolean {
  const last = thread.messages.at(-1);
  return last?.from === "agent" && !last.stopped && !last.early;
}

/** How long an element doesn't show before its comment is noted as gone (follow), in ms. */
const GONE_AFTER = 1_000;

/** How long a stuck state lasts before the page says so (see STUCK_OFFLINE_MS). */
function stuckAfter(stuck: Stuck): number {
  // A failed run is said at once; a quiet one has lasted already (QUIET_MS).
  return stuck.kind === "agent-error" || stuck.kind === "quiet" ? 0 : STUCK_OFFLINE_MS;
}

/**
 * What the page says while the agent isn't ready (see PilotSession.setup): the title, then what to do. Neither ends
 * with a period (the thread adds them). Sending signs in, when Pilot can start the agent's sign-in.
 */
export function setupText(setup: AgentSetup): { title: string; detail: string } {
  const name = setup.agent ?? "your coding agent";
  const waits = "What you send waits until then";
  const command = setup.command.replace(/\.$/, "");
  if (setup.state === "signing-in")
    return { title: `Signing in to ${name}`, detail: `Finish in the browser${setup.url ? ` (${setup.url})` : ""}. ${waits}` };
  if (setup.state === "not-signed-in")
    return {
      title: `Sign in to ${name}`,
      detail: setup.error
        ? setup.error.replace(/\.$/, "")
        : `${setup.canSignIn ? "Click Send to open its sign-in page, or run" : "Run"} ${command} in a terminal. ${waits}`,
    };
  // Not installed: the designer has their agent's chat open (it set Pilot up), which is easier than a terminal.
  if (!setup.agent) return { title: "No coding agent installed", detail: `Ask your agent to install its command-line tool, or: ${command}. ${waits}` };
  return { title: `${name} isn't installed`, detail: `Ask your agent to install ${name}'s command-line tool, or run ${command} in a terminal. ${waits}` };
}

/** What to do about a run that has gone quiet. */
const QUIET_DETAIL = "No sign of work for 2 minutes. Click to stop it, then send again.";

/** What to do when Pilot isn't running for the site. */
const NOT_RUNNING = "Restart your dev server if Pilot starts with it, or run npx usepilot in your project's folder";
const NOT_RUNNING_OLDER = "Run npx usepilot in your project's folder (an older Pilot is running, and can't reach this page)";
const NOT_NAMED = "Its loader doesn't say which project this is: ask your agent to run npx usepilot@latest update, then run npx usepilot";

/**
 * The changes on `elements` or inside them: what a comment's edits chip
 * counts and sends (the selection and its children: a card's title edited,
 * then a comment on the card).
 */
export function inside(elements: Element[]): (change: RecordedChange) => boolean {
  return (change) => elements.some((e) => e === change.element || e.contains(change.element));
}

/** Done, with a question for the designer not answered yet (see PilotSession.ask). */
/** Whether `answer` is **Only this** to the look-alike question (its three shared choices), which needs no agent (keepAsIs). */
function onlyThis(job: JobRecord, answer: string): boolean {
  const said = (label: string) => label.toLowerCase();
  const choices = (job.question?.choices ?? []).map(said);
  return answer.trim().toLowerCase() === said(SHARED_CHOICES.one.label) && choices.includes(said(SHARED_CHOICES.all.label));
}

export function awaitsAnswer(job: Pick<JobRecord, "status" | "question" | "answer" | "checked" | "unanswered">): boolean {
  return job.status === "done" && !!job.question && !job.answer && !job.unanswered && !job.checked;
}

/**
 * Not finished yet: waiting, an agent on it, being checked, or its follow-up (a run that failed is over: its changes are
 * unsent again; so is one kept for another page's check: JobRecord.later).
 */
function unfinished(job: JobRecord): boolean {
  return job.status !== "cancelled" && !job.checked && !job.error && !job.later;
}

/**
 * Whether a job holds its elements: what's sent for them waits for it (see
 * jobOn). Every unfinished job, but one waiting for the designer's answer:
 * no agent is on it, and the designer may answer much later, so their next
 * comment or Send on those elements goes at once (the answer then waits for
 * it instead, see answer). Before, it waited, said only as "Queued".
 */
function holds(job: JobRecord): boolean {
  return unfinished(job) && !awaitsAnswer(job);
}

/** What a job is on: its answer's elements, a request's, or the ones its edits change. */
function jobTargets(job: JobRecord): ElementTarget[] {
  const { request, edits } = job.changeSet;
  return job.on ?? (request ? requestTargets(request) : edits.map((e) => e.target));
}

/** How many elements the threads are on: what a page's comment icons will be. */
export function elementsOn(threads: readonly CommentThread[]): number {
  return new Set(threads.map((t) => t.target.selector)).size;
}

/** Whether an element is on another page than this one. */
function elsewhere(target: ElementTarget): boolean {
  return target.page !== undefined && !samePage(target.page);
}

/** Whether changing one property in the code may change the other: the same, one part of the other (`padding`, `padding-top`), or both texts. */
function sameOrPart(a: string, b: string): boolean {
  if (a === b || (textRunOf(a) !== null && textRunOf(b) !== null)) return true;
  const [ofA, ofB] = [longhandsOf(a), longhandsOf(b)];
  return ofA.includes(b) || ofB.includes(a) || ofA.some((p) => ofB.includes(p));
}

/** How often the unsent changes are measured against the page's code, ms. */
const KEEP_UP_EVERY = 500;

/** Where a question goes when none of the job's elements is on this page: the first that's on another. */
function awayAnchor(targets: ElementTarget[]): { target: ElementTarget; element?: undefined; taken?: undefined } | null {
  const target = targets.find(elsewhere);
  return target ? { target } : null;
}

/** The same element of the same page, as described. */
function sameTarget(a: ElementTarget, b: ElementTarget): boolean {
  return a.selector === b.selector && samePage(a.page ?? "", b.page ?? "");
}

/** The elements held before a reload (see PilotSession.held), as described. */
function loadHeld(): ElementTarget[] {
  try {
    const saved = JSON.parse(readSite("held") ?? "[]") as unknown;
    return Array.isArray(saved) ? (saved as ElementTarget[]).filter((t) => t?.selector && t.tag) : [];
  } catch {
    return [];
  }
}

/** The element a selector matches, or null (none, or not a valid selector). */
function find(selector: string): Element | null {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

function newJobId(): string {
  return `job_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function loadResumes(): Array<{ target: ElementTarget; session: AgentSession }> {
  try {
    const saved = JSON.parse(readSite("resumes") ?? "[]") as Array<{ target: ElementTarget; session: AgentSession }>;
    return Array.isArray(saved) ? saved.filter((r) => r?.target?.selector && typeof r.session?.id === "string") : [];
  } catch {
    return [];
  }
}

function loadThreads(): CommentThread[] {
  try {
    const saved = JSON.parse(readSite("comments") ?? "[]") as CommentThread[];
    return Array.isArray(saved) ? saved.filter((t) => t?.id && t.target?.selector && Array.isArray(t.messages)) : [];
  } catch {
    return [];
  }
}

function load(): JobRecord[] {
  try {
    const saved = readSite("jobs");
    const jobs = saved ? (JSON.parse(saved) as JobRecord[]) : [];
    return Array.isArray(jobs) ? jobs.filter((j) => j?.id && j.changeSet) : [];
  } catch {
    return [];
  }
}

/**
 * Where a job's time went, in seconds: waiting for an agent (sent → taken),
 * the agent's work (taken → done), and Pilot's check (done → checked). Null
 * for a step that hasn't happened (yet). For a job with a follow-up, the
 * last attempt's steps, and the total from the first send.
 */
export function timings(job: Pick<JobRecord, "createdAt" | "takenAt" | "doneAt" | "checkedAt">): {
  waiting: number | null;
  agent: number | null;
  check: number | null;
  total: number | null;
} {
  const at = (iso?: string) => (iso ? Date.parse(iso) : Number.NaN);
  const span = (from?: string, to?: string) => {
    const s = (at(to) - at(from)) / 1000;
    return Number.isFinite(s) && s >= 0 ? Math.round(s * 10) / 10 : null;
  };
  return {
    waiting: span(job.createdAt, job.takenAt),
    agent: span(job.takenAt, job.doneAt),
    check: span(job.doneAt, job.checkedAt),
    total: span(job.createdAt, job.checkedAt),
  };
}

/** A finished job's timings, in the browser console: where the time went, to make jobs faster. */
function logTimings(job: JobRecord): void {
  const t = timings(job);
  if (t.total === null) return;
  const part = (label: string, s: number | null) => (s === null ? [] : [`${label} ${s}s`]);
  const parts = [...part("waiting for an agent", t.waiting), ...part("agent", t.agent), ...part("Pilot's check", t.check)];
  const attempt = (job.attempt ?? 1) > 1 ? " (with a follow-up)" : "";
  console.info(`[Pilot] Job done in ${t.total}s${attempt}: ${parts.join(", ")}.`);
}

/**
 * Each component's props, as the agent last listed them (`/props`), for the
 * tab: the next `/props` on it shows them at once, while the agent reads the
 * code again (see postComment). By name and file, so two components that
 * share a name stay apart.
 */

function propsKey(component: string, file: string | undefined): string {
  return `${component} ${file ?? ""}`;
}

function knownProps(component: string, file: string | undefined): PropSpec[] | null {
  try {
    const all = JSON.parse(readSite("props") ?? "{}") as Record<string, PropSpec[]>;
    return all[propsKey(component, file)] ?? null;
  } catch {
    return null;
  }
}

function rememberProps(component: string, file: string | undefined, props: PropSpec[]): void {
  try {
    const all = JSON.parse(readSite("props") ?? "{}") as Record<string, PropSpec[]>;
    all[propsKey(component, file)] = props;
    writeSite("props", JSON.stringify(all));
  } catch {
    // Not remembered: the next `/props` waits for the agent's list.
  }
}



/** The widths Pilot's stress test and audit measure: a phone, each breakpoint, the designer's, a wide desktop (8 at most). */
function testWidths(breakpoints: readonly number[], designerWidth: number): number[] {
  const all = [...new Set([375, ...breakpoints, designerWidth, 1440])].filter((w) => w >= 320 && w <= 2560).sort((a, b) => a - b);
  return all.length <= 8 ? all : [...new Set([375, designerWidth, 1440, ...breakpoints])].slice(0, 8).sort((a, b) => a - b);
}

/** `1 problem`, `7 problems`. */
function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** The typefaces version `index` of a reply loads (versionFonts). */
function fontsAt(reply: VariantsReply, index: number): WebFont[] {
  const variant = reply.list[index];
  return variant ? versionFonts(variant) : [];
}

/**
 * Whether the agent made something new in a comment's elements: more elements in one than when the comment went
 * (JobRecord.shape). A restyle or new words aren't: the measured checks cover those.
 */
/** A `variants` job's elements, numbered as its prompt numbers them: the selected ones, then the ones inside. */
function variantTargets(request: Extract<AgentRequest, { kind: "variants" }>): ElementTarget[] {
  return [...requestTargets(request), ...[...(request.inside ?? [])].sort((a, b) => a.n - b.n).map((e) => e.target)];
}

/** The first of the page's own elements `selector` matches (Pilot's left out), or null (none, or not a selector). */
function pageQuery(selector: string): Element | null {
  try {
    // Not Pilot's, nor in a glass's copy of what's behind it (an element after the glass is copied into it first).
    return [...document.querySelectorAll(selector)].find((el) => !el.closest(`pilot-root, ${SCRIPT_OWN}`)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Once the page has taken the agent's latest edit: no change to the page (its styles, its elements, its text) for a
 * moment, as after a hot reload, at most PAGE_SETTLE_MAX. Pilot's own elements don't count.
 */
function pageSettled(quiet = 500): Promise<void> {
  return new Promise((resolve) => {
    let timer = setTimeout(done, quiet);
    const cap = setTimeout(done, PAGE_SETTLE_MAX);
    const observer = new MutationObserver((records) => {
      // Pilot's own: its layer, and its zoom's sheet (added and removed as the designer zooms).
      const ours = (r: MutationRecord) =>
        (r.target as Element).closest?.("pilot-root") ||
        r.target.nodeName === "PILOT-ROOT" ||
        isZoomNode(r.target) ||
        (r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every(isZoomNode));
      if (records.every(ours)) return;
      clearTimeout(timer);
      timer = setTimeout(done, quiet);
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() {
      clearTimeout(timer);
      clearTimeout(cap);
      observer.disconnect();
      resolve();
    }
  });
}

/** The longest Pilot waits for the page to take the agent's edit before drawing a look. */
const PAGE_SETTLE_MAX = 5_000;

function madeSomething(job: JobRecord): boolean {
  if (!job.shape) return false;
  const before = job.shape.split("|");
  return shapeOf(job.changeSet)
    .split("|")
    .some((now, i) => {
      const was = before[i]?.split(":")[0];
      const is = now.split(":")[0];
      return !!was && was !== "-" && is !== "-" && Number(is) > Number(was);
    });
}

/** The agent's latest reply to a job in its thread (the follow-up's, once there is one). */
function latestReply(thread: CommentThread, jobId: string): ThreadMessage | undefined {
  return [...thread.messages].reverse().find((m) => m.from === "agent" && m.replyTo === jobId);
}

/** What a job's elements hold, in short: how many elements and how much text inside each (null: not on the page). */
function shapeOf(changeSet: ChangeSet): string {
  const request = changeSet.request;
  if (!request) return "";
  return requestTargets(request)
    .map((t) => {
      const root = findTarget(t);
      return root?.isConnected ? `${root.querySelectorAll("*").length}:${(root.textContent ?? "").length}` : "-";
    })
    .join("|");
}

/** How many changes a change set's edits carry, for the thread (see ask). */
function editCounts(edits: ChangeSet["edits"]): ChangeCounts {
  const images = edits.reduce((n, e) => n + (e.attributes?.length ?? 0), 0);
  return {
    styles: edits.reduce((n, e) => n + e.changes.length, 0),
    texts: edits.reduce((n, e) => n + (e.texts?.length ?? 0), 0),
    ...(images ? { images } : {}),
  };
}

/** A designer's message that only says which edits went: no words, files, action, skill, props or version. */
function onlyEdits(m: ThreadMessage): boolean {
  return m.from === "designer" && !!m.edits && !m.text && !m.attachments?.length && !m.action && !m.skill && !m.props && !m.version;
}
