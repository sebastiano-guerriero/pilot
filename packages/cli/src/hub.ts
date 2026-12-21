import { randomUUID } from "node:crypto";
import type { AgentInfo, AgentQuestion, AgentSession, ChangeResult, ChangeSet, CommentAttachment, ConditionResult, Found, Job, JobError, LookRequest, LookResult, OpenPage, PageEvent, PropSpec, ProjectTheme, Variant, WidthCheck } from "@pilot/protocol";
import { canEndQuietly, originKey, setupOf } from "@pilot/protocol";
import { AGENTS, type AgentKind, isAgentKind } from "./agents.ts";
import { skillFolders } from "./skills.ts";

/**
 * The hub's state: agents, the pages connected to it, and the jobs between
 * them, filed by page origin (see originKey). In memory only: the page keeps
 * its own jobs and posts its unfinished ones again whenever it connects, so a
 * new hub (after the old one's process ended) picks up where it left off.
 *
 * The HTTP server around it is in server.ts; agents in the same process call
 * it directly (agent.ts).
 */

/** An agent not heard from for this long is gone (a remote one pings every few seconds). */
export const AGENT_TTL = 30_000;

/** How the hub talks to one connected page. */
export interface PageConnection {
  origin: string;
  /** The project its loader names (`mountPilot({ project })`); none from a loader before 0.15. */
  project?: string;
  send(event: PageEvent): void;
}

/** What a page posts for a job: its id and change set, and where it stands as the page knows it. */
export interface JobPost {
  id: string;
  changeSet: ChangeSet;
  status?: Job["status"];
  agent?: AgentInfo;
  /** A follow-up the page posts again (see Hub.retry). */
  attempt?: number;
  differences?: ChangeResult[];
  issues?: string[];
  /** A review's follow-up: Pilot's picture of the result (Job.picture). */
  picture?: CommentAttachment;
  /** An answered question (see Hub.answer), posted again. */
  question?: AgentQuestion;
  answer?: string;
  /** The job's agent session (a follow-up posted again resumes it). */
  session?: AgentSession;
}

/** What `wait` returns: the job taken, or none (timed out). */
export interface WaitResult {
  job: Job | null;
  /** Never set since Pilot runs the agent (bridge 7); an MCP chat read it as "stop the loop". */
  quit?: boolean;
}

/** What a run adds when it reports a job done: the agent's session, or why it couldn't run. */
export interface DoneExtra {
  session?: AgentSession;
  error?: JobError;
  /** What the designer can ask their agent to allow (Job.allow). */
  allow?: string;
  /** The conditions the agent wrote, labelled, with their CSS (Job.conditions). */
  conditions?: ConditionResult[];
  /** A `variants` job's versions (Job.variants). */
  variants?: Variant[];
  /** With them, the project's theme (Job.theme). */
  theme?: ProjectTheme;
  /** The agent did just what the comment asked (Job.done). */
  done?: boolean;
  /** A `find` job's answer (Job.located). */
  located?: Found;
}

interface Agent {
  /** As pages may see it: without its folder. */
  info: AgentInfo;
  origin: string;
  seen: number;
  folder?: string;
  /** The agent's tool, for its skills' folders (see skillFolders). */
  kind?: AgentKind;
  /** The designer asked, from the page, to sign the agent in (see requestSignIn): its runner starts it once it asks. */
  signIn?: boolean;
}

interface Waiter {
  agentId: string;
  origin: string;
  resolve(job: Job | null): void;
}

/** A width check an agent asked for, waiting for the page's answer. */
interface PendingCheck {
  origin: string;
  resolve(check: WidthCheck | null): void;
}

/** A look a run asked for, waiting for the page's pictures: sent again to a page of its origin that connects meanwhile (a reload). */
interface PendingLook {
  origin: string;
  event: PageEvent;
  resolve(results: LookResult[] | null): void;
}

export class Hub {
  private agents = new Map<string, Agent>();
  private pages = new Set<PageConnection>();
  private jobs = new Map<string, Job>();
  private waiters: Waiter[] = [];
  private checks = new Map<string, PendingCheck>();
  private looks = new Map<string, PendingLook>();

  constructor(private now: () => number = Date.now) {}

  // Agents

  /** An agent works on pages of `origin` (again: also how a remote one says it's alive). */
  register(info: AgentInfo, origin: string): void {
    const key = originKey(origin);
    const known = this.agents.get(info.id);
    const { folder, kind, setup: rawSetup, ...rest } = info;
    // What pages see, checked: it comes from another process (setupOf).
    const setup = setupOf(rawSetup);
    const shown: AgentInfo = { ...rest, ...(setup ? { setup } : {}) };
    this.agents.set(info.id, {
      info: shown,
      origin: key,
      seen: this.now(),
      folder: folder ?? known?.folder,
      kind: isAgentKind(kind) ? kind : known?.kind,
      // A sign-in asked for stays asked until the runner takes it, or the agent no longer needs one.
      ...(known?.signIn && setup?.canSignIn ? { signIn: true } : {}),
    });
    if (!known || known.origin !== key) {
      if (known) this.notifyAgents(known.origin);
      this.notifyAgents(key);
    } else if (JSON.stringify(known.info) !== JSON.stringify(shown)) {
      // Its label or setup changed (the agent got ready, a sign-in started): the pages show it.
      this.notifyAgents(key);
    }
  }

  /**
   * The designer asked to sign in from the page of `origin`: each agent there
   * that can start its sign-in (AgentSetup.canSignIn) gets the request, which
   * its runner takes (takeSignIn). How many got it: 0 when none can.
   */
  requestSignIn(origin: string): number {
    const key = originKey(origin);
    let n = 0;
    for (const agent of this.agents.values()) {
      if (agent.origin !== key || !agent.info.setup?.canSignIn) continue;
      agent.signIn = true;
      n++;
    }
    return n;
  }

  /** Whether the designer asked agent `agentId` to sign in (requestSignIn) since it last asked: the request is taken. */
  takeSignIn(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    if (!agent?.signIn) return false;
    agent.signIn = false;
    return true;
  }

  /**
   * The agent is gone (its process ended or it stopped pinging): its waits
   * end, and the jobs it was working on go back to the queue, for another
   * chat (or this one, back), instead of staying "working" for nobody.
   */
  unregister(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    this.agents.delete(agentId);
    for (const w of this.waiters.filter((w) => w.agentId === agentId)) this.endWait(w, null);
    for (const job of this.jobs.values()) {
      if (job.status === "working" && job.agent?.id === agentId) this.update(job, { status: "queued", takenAt: undefined, activeAt: undefined });
    }
    this.notifyAgents(agent.origin);
    this.dispatch(agent.origin);
  }

  /** An agent's info as pages see it (no folder). */
  private shown(info: AgentInfo): AgentInfo {
    return this.agents.get(info.id)?.info ?? { id: info.id, label: info.label };
  }

  /** The project folders of the agents working on pages of `origin`: where its components are read from. */
  folders(origin: string): string[] {
    const key = originKey(origin);
    return [...new Set([...this.agents.values()].filter((a) => a.origin === key && a.folder).map((a) => a.folder as string))];
  }

  /** Where the agents working on pages of `origin` read their skills from (each agent's own folders, skills.ts): for the `/` list. */
  skillFolders(origin: string): string[] {
    const key = originKey(origin);
    const agents = [...this.agents.values()].filter((a) => a.origin === key && a.folder && a.kind);
    return [...new Set(agents.flatMap((a) => skillFolders(AGENTS[a.kind as AgentKind], a.folder as string)))];
  }

  /** Drops agents not heard from in AGENT_TTL (`keep`: the ones in this process, always alive). */
  sweep(keep: Set<string> = new Set()): void {
    const cutoff = this.now() - AGENT_TTL;
    for (const [id, agent] of this.agents) {
      if (!keep.has(id) && agent.seen < cutoff && !this.waiters.some((w) => w.agentId === id)) this.unregister(id);
    }
  }

  /**
   * The designer closed Pilot on `origin` (the whole site): its open pages
   * close it too. Nothing else: jobs aren't touched (a run on one finishes),
   * and Pilot keeps running for the site, so the shortcut opens it again.
   */
  quit(origin: string): void {
    this.sendTo(originKey(origin), { type: "quit" });
  }

  /**
   * The pages with Pilot open in a browser now, each site and project once,
   * leaving out the sites Pilot already runs for: where `npx usepilot` looks
   * for its own project's pages (by their project's name), without a URL.
   */
  openPages(): OpenPage[] {
    const seen = new Map<string, OpenPage>();
    for (const page of this.pages) {
      if (this.hasAgents(page.origin)) continue;
      seen.set(`${page.origin} ${page.project ?? ""}`, { origin: page.origin, ...(page.project ? { project: page.project } : {}) });
    }
    return [...seen.values()];
  }

  /**
   * The designer allowed in the terminal what these jobs' runs were refused (`npx usepilot allow`, allow.ts): the
   * open pages of each one's origin go on with it (the page that has the job; a job id alone, its text is the
   * page's own). Returns how many pages got it: none, the command says to reply in the thread.
   */
  allowed(jobs: readonly { jobId: string; origin: string }[]): number {
    let pages = 0;
    for (const { jobId, origin } of jobs) pages += this.sendTo(originKey(origin), { type: "allowed", jobId });
    return pages;
  }

  /** Pilot started for a site (`npx usepilot`): registers it and tells the open pages of `origin` to launch Pilot. Returns how many pages got it. */
  launch(info: AgentInfo, origin: string): number {
    this.register(info, origin);
    return this.sendTo(originKey(origin), { type: "launch", agent: this.shown(info) });
  }

  /**
   * The agent's next job for its origin: the oldest queued one right away, or
   * the next one posted within `timeoutMs` (null after that, or when `signal`
   * aborts). Taking a job marks it working, by this agent.
   */
  wait(info: AgentInfo, origin: string, timeoutMs: number, signal?: AbortSignal): Promise<WaitResult> {
    this.register(info, origin);
    const key = originKey(origin);
    const queued = this.oldestQueued(key);
    if (queued) return Promise.resolve({ job: this.take(queued, this.shown(info)) });
    return new Promise((resolve) => {
      const waiter: Waiter = {
        agentId: info.id,
        origin: key,
        resolve: (job) => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          resolve({ job });
        },
      };
      const timer = setTimeout(() => this.endWait(waiter, null), timeoutMs);
      const onAbort = () => this.endWait(waiter, null);
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiters.push(waiter);
      this.notifyAgents(key);
    });
  }

  /**
   * The agent applied a job: done, with its notes, and its `question` for
   * the designer if it asked one (the page shows it and holds the job until
   * the answer, see answer). A job asks once: a question on an answered job
   * is dropped. Null for a job the hub doesn't know.
   */
  done(agentId: string, jobId: string, notes?: string, question?: AgentQuestion, props?: PropSpec[], extra: DoneExtra = {}): Job | null {
    const job = this.jobs.get(jobId);
    if (!job || job.status === "cancelled") return null;
    const agent = this.agents.get(agentId)?.info ?? job.agent;
    const asks = question && !job.answer ? { question } : {};
    // A `/props` job's answer: the component's props, for the page to show.
    const listed = props?.length && job.changeSet.request?.kind === "props" ? { props } : {};
    this.update(job, {
      status: "done",
      agent,
      notes: notes?.trim() || undefined,
      doneAt: new Date(this.now()).toISOString(),
      ...asks,
      ...listed,
      // The session to resume for its follow-up (kept from the first run when a later one has none), and the run's error or none.
      session: extra.session ?? job.session,
      error: extra.error,
      allow: extra.allow,
      // The conditions it wrote (an edit's, not a question's: what it left for the answer isn't written yet).
      ...(extra.conditions?.length && !asks.question ? { conditions: extra.conditions } : {}),
      // A `variants` job's versions, for the page to show (not with a question: they come with its answer).
      ...(extra.variants?.length && !asks.question && job.changeSet.request?.kind === "variants" ? { variants: extra.variants, ...(extra.theme ? { theme: extra.theme } : {}) } : {}),
      // A `find` job's element, for the page to check and select (set on every run: a follow-up's says it again or not).
      located: extra.located && !asks.question && job.changeSet.request?.kind === "find" ? extra.located : undefined,
      // Done as asked: only a plain comment's, with nothing else for the designer (a question, something to allow).
      // Set on every run, so a follow-up's says it again or not.
      done: extra.done === true && !asks.question && !extra.allow && canEndQuietly(job.changeSet) ? true : undefined,
    });
    return job;
  }

  /**
   * The designer answered a done job's question: the job goes back to the
   * queue with the answer, preferably to the agent that asked. Null when it
   * can't (not done, no question, or answered already).
   */
  answer(origin: string, jobId: string, answer: string): Job | null {
    const job = this.jobs.get(jobId);
    if (!job || job.origin !== originKey(origin) || job.status !== "done" || !job.question || job.answer) return null;
    this.update(job, { status: "queued", answer, notes: undefined });
    this.dispatch(job.origin);
    return job;
  }

  /**
   * An agent asks for Pilot's width check of a task's element: the open
   * pages of the job's origin get a `check` event, and the one that has the
   * job measures it and posts the answer (checkResult). Null when no page
   * is open, the hub doesn't know the job, or no answer comes in `timeoutMs`.
   */
  check(jobId: string, timeoutMs: number): Promise<WidthCheck | null> {
    const job = this.jobs.get(jobId);
    if (!job) return Promise.resolve(null);
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(null), timeoutMs);
      const finish = (check: WidthCheck | null) => {
        clearTimeout(timer);
        this.checks.delete(requestId);
        resolve(check);
      };
      this.checks.set(requestId, { origin: job.origin, resolve: finish });
      if (!this.sendTo(job.origin, { type: "check", requestId, jobId })) finish(null);
    });
  }

  /** A page's answer to a width check: false when nothing waits for it from that origin. */
  checkResult(origin: string, requestId: string, check: WidthCheck): boolean {
    const pending = this.checks.get(requestId);
    if (!pending || pending.origin !== originKey(origin)) return false;
    pending.resolve(check);
    return true;
  }

  /**
   * A run's agent asks to see what it made (LookRequest): the open pages of the job's origin get a `look` event, and
   * the one that has the job draws it and posts the pictures (lookResult). A page that connects while it waits (the
   * dev server reloaded it after the agent's edit) gets it too. Null when the hub doesn't know the job, or no answer
   * comes in `timeoutMs`: the run goes on without, and says so to the agent.
   */
  look(jobId: string, looks: LookRequest[], timeoutMs: number, variants?: Variant[]): Promise<LookResult[] | null> {
    const job = this.jobs.get(jobId);
    if (!job) return Promise.resolve(null);
    const requestId = randomUUID();
    this.update(job, { looked: (job.looked ?? 0) + 1 });
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(null), timeoutMs);
      const finish = (results: LookResult[] | null) => {
        clearTimeout(timer);
        this.looks.delete(requestId);
        resolve(results);
      };
      // A `variants` job's draft versions: the page shows the ones the looks name (LookRequest.variant).
      const event: PageEvent = { type: "look", requestId, jobId, looks, ...(variants?.length ? { variants } : {}) };
      this.looks.set(requestId, { origin: job.origin, event, resolve: finish });
      this.sendTo(job.origin, event);
    });
  }

  /** A page's pictures for a look: false when nothing waits for it from that origin. */
  lookResult(origin: string, requestId: string, results: LookResult[]): boolean {
    const pending = this.looks.get(requestId);
    if (!pending || pending.origin !== originKey(origin)) return false;
    pending.resolve(results);
    return true;
  }

  // Pages

  addPage(page: PageConnection): () => void {
    const conn = { ...page, origin: originKey(page.origin) };
    this.pages.add(conn);
    conn.send(this.agentsEvent(conn.origin));
    for (const job of this.jobs.values()) {
      if (job.origin === conn.origin) conn.send({ type: "job", job: structuredClone(job) });
    }
    for (const look of this.looks.values()) if (look.origin === conn.origin) conn.send(look.event);
    return () => this.pages.delete(conn);
  }

  /** Whether any agent works on pages of `origin`: only then does the hub take jobs from it. */
  hasAgents(origin: string): boolean {
    const key = originKey(origin);
    return [...this.agents.values()].some((a) => a.origin === key);
  }

  /**
   * A job from a page: new ones are queued (and go to a waiting agent);
   * posting one the hub already has changes nothing, so a page can post its
   * unfinished jobs again whenever it connects. One the page knows as working,
   * by an agent still here, stays that agent's.
   */
  postJob(origin: string, post: JobPost): Job {
    const key = originKey(origin);
    const known = this.jobs.get(post.id);
    if (known) return known;
    const at = new Date(this.now()).toISOString();
    const stillWorking = post.status === "working" && post.agent && this.agents.has(post.agent.id);
    const job: Job = {
      id: post.id,
      origin: key,
      changeSet: post.changeSet,
      status: stillWorking ? "working" : "queued",
      // A follow-up (or an answered question) keeps its agent as the one to prefer (see dispatch).
      agent: stillWorking || post.attempt === 2 || post.answer ? post.agent : undefined,
      attempt: post.attempt ?? 1,
      differences: post.differences,
      issues: post.issues,
      ...(post.picture ? { picture: post.picture } : {}),
      question: post.question,
      answer: post.answer,
      session: post.session,
      createdAt: at,
      updatedAt: at,
    };
    this.jobs.set(job.id, job);
    this.sendTo(key, { type: "job", job });
    if (job.status === "queued") this.dispatch(key);
    return job;
  }

  /** The designer took a job back before it was done. */
  cancel(origin: string, jobId: string): Job | null {
    const job = this.jobs.get(jobId);
    if (!job || job.origin !== originKey(origin) || job.status === "done") return null;
    this.update(job, { status: "cancelled" });
    return job;
  }

  /**
   * Some changes of a done job didn't come out as the designer set them (or
   * a task's width check found problems, `issues`): the job goes back to
   * the queue once, as a follow-up with the `differences`,
   * preferably to the agent that did it. Null when it can't (not done, or
   * already a follow-up: then the page takes what the code gives).
   */
  retry(origin: string, jobId: string, differences: ChangeResult[], issues?: string[], unnamed?: Job["unnamed"], picture?: CommentAttachment): Job | null {
    const job = this.jobs.get(jobId);
    if (!job || job.origin !== originKey(origin) || job.status !== "done" || (job.attempt ?? 1) >= 2) return null;
    this.update(job, { status: "queued", attempt: 2, differences, issues, notes: undefined, ...(unnamed?.length ? { unnamed } : {}), ...(picture ? { picture } : {}) });
    this.dispatch(job.origin);
    return job;
  }

  job(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  // Internals

  private oldestQueued(origin: string): Job | undefined {
    return [...this.jobs.values()]
      .filter((j) => j.origin === origin && j.status === "queued")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  }

  private take(job: Job, agent: AgentInfo): Job {
    this.update(job, { status: "working", agent, takenAt: new Date(this.now()).toISOString(), activeAt: undefined });
    return job;
  }

  /** The agent running `jobId` is at work (its output came): the page sees the run isn't quiet. Ignored for another agent's job, or one not running. */
  activity(agentId: string, jobId: string): void {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "working" || job.agent?.id !== agentId) return;
    this.update(job, { activeAt: new Date(this.now()).toISOString() });
  }

  /**
   * Gives the oldest queued job of `origin` to the agent waiting longest
   * there; a follow-up to the agent that did the job, if it's waiting.
   */
  private dispatch(origin: string): void {
    const job = this.oldestQueued(origin);
    const waiters = this.waiters.filter((w) => w.origin === origin);
    const waiter = waiters.find((w) => w.agentId === job?.agent?.id) ?? waiters[0];
    const agent = waiter && this.agents.get(waiter.agentId);
    if (!waiter || !job || !agent) return;
    this.endWait(waiter, this.take(job, agent.info));
  }

  private endWait(waiter: Waiter, job: Job | null): void {
    const i = this.waiters.indexOf(waiter);
    if (i < 0) return;
    this.waiters.splice(i, 1);
    waiter.resolve(job);
    this.notifyAgents(waiter.origin);
  }

  private update(job: Job, patch: Partial<Job>): void {
    Object.assign(job, patch, { updatedAt: new Date(this.now()).toISOString() });
    this.sendTo(job.origin, { type: "job", job });
  }

  private agentsEvent(origin: string): PageEvent {
    const agents = [...this.agents.values()].filter((a) => a.origin === origin).map((a) => a.info);
    const waiting = new Set(this.waiters.filter((w) => w.origin === origin).map((w) => w.agentId)).size;
    return { type: "agents", agents, waiting };
  }

  private notifyAgents(origin: string): void {
    this.sendTo(origin, this.agentsEvent(origin));
  }

  private sendTo(origin: string, event: PageEvent): number {
    let n = 0;
    for (const page of this.pages) {
      if (page.origin !== origin) continue;
      // A copy: the hub keeps changing its jobs, an event says how one was then.
      page.send(structuredClone(event));
      n++;
    }
    return n;
  }
}
