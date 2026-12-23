import { spawn, spawnSync } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { ALLOW_COMMAND, EFFECT_PACKAGES } from "@pilot/protocol";

/**
 * The coding agents Pilot runs for a job: each one's command-line tool, run
 * once per job in the project's folder, the prompt on stdin. A comment thread
 * resumes its session, so the agent remembers the thread. A run has the
 * permissions the designer gave that agent, as in its chat, with no one there
 * to answer: what they allowed runs, the project's files can be edited (the
 * job), and what the chat would ask about is refused. Never a flag that skips
 * permissions. Checked on macOS, Linux and Windows by
 * scripts/agent-runs-check.mjs (docs/handoff.md, *Agent runs*).
 */

export type AgentKind = "claude" | "codex" | "cursor";

export const AGENT_KINDS: readonly AgentKind[] = ["claude", "codex", "cursor"];

/** What a run printed, read: the session to resume, the agent's last message, or what went wrong. */
export interface RunOutput {
  session?: string;
  reply?: string;
  error?: string;
  /**
   * What the run was refused (what the agent's chat would have asked about:
   * no one is there to answer), when the agent reports it in its output.
   * Pilot tells the designer how to allow it (refusedNote).
   */
  refused?: Refused[];
}

/**
 * Something a run was refused, the same for every agent: an MCP server's
 * tool (`mcp`: the server's name), a shell command (`command`: as run), a
 * website (`web`: its domain), or another tool (`tool`: its name). The
 * agent says it in its reply's `pilot` block (the prompt asks every agent);
 * Claude Code also lists it in its output.
 */
export type Refused = { mcp: string } | { command: string } | { web: string } | { tool: string };

export interface RunOptions {
  /** The session to resume (a comment thread's, or the job's own for its follow-up). */
  resume?: string;
  /** Folders outside the project the agent may read (the comment's attachments). */
  readDirs?: string[];
  /** Images to show the agent, for the agents that take them as files. */
  images?: string[];
  platform?: NodeJS.Platform;
}

/** A run's error when the agent printed nothing to read (the runner adds the exit code). */
export const NOTHING_PRINTED = "The agent printed nothing.";

export interface AgentCli {
  kind: AgentKind;
  label: string;
  /** Executable names, first found wins. */
  bins: string[];
  /** How to install it, for the designer: one command, for macOS and Linux (see installCommand). */
  install: string;
  /** How to install it on Windows, in PowerShell, when it isn't the same command (see installCommand). */
  installWindows?: string;
  /** How to sign in, for the designer: a terminal line. */
  signIn: string;
  /**
   * The arguments of that sign-in, for Pilot to start it (from the page,
   * AgentSetup.canSignIn): it opens the agent's sign-in page in the browser,
   * and needs nothing typed in the terminal.
   */
  login: string[];
  /** How to update it, for the designer: a tool older than Pilot's flags fails every run (see missingFlags, updateCommand). */
  update: string;
  /**
   * How to update the tool found at `bin` (its real path, links followed),
   * when that depends on how it was installed: Codex updates with whatever
   * installed it, as its own updater does. Else `update`.
   */
  updateFor?(bin: string, platform: NodeJS.Platform): string;
  /** The arguments that print the help of the command Pilot runs, which lists its flags (see missingFlags). */
  help: string[];
  /** The sign-in check: its arguments, and whether its output says signed in. */
  status: { args: string[]; ok(output: string, code: number | null): boolean };
  /** An API key in this environment variable signs it in too (its sign-in check may not know: Cursor's says "Not logged in"). */
  keyEnv?: string;
  /** The arguments of a run (the prompt goes on stdin). */
  args(options: RunOptions): string[];
  /** Reads what a run printed. */
  parse(stdout: string): RunOutput;
  /**
   * Where it reads skills from (each a folder of `<name>/SKILL.md`): in the
   * project (its folder and each above it, up to the repository's root) and
   * in the user's home folder. Pilot lists what's there (skills.ts).
   */
  skills: { project: string[]; home: string[] };
  /**
   * How a run starts with a skill the designer picked: the first line of its
   * prompt, as the designer would type it in the agent's chat. Explicit, so
   * a skill only its user may start (`disable-model-invocation`) starts too.
   */
  invokeSkill(name: string): string;
  /**
   * Its settings for this project only, kept out of the repository where it
   * has such a file: where the request the designer can copy (see
   * refusedNote) asks their agent to allow an MCP server or a site.
   */
  projectSettings: string;
  /**
   * How `npx usepilot allow` (allow.ts) allows what a run was refused, where Pilot can write it for the
   * designer: a JSON file in the folder the agent runs in, its `permissions.allow` list, and the rule for an MCP
   * server (all its tools) and for a site. None: the designer asks their agent's chat (refusedNote's `allow`).
   */
  allowRules?: { file: string; server(name: string): string; site(host: string): string };
}



/**
 * Claude Code and Cursor print the same shape of stream: JSON lines,
 * `assistant` messages, then a `result` with the session. The reply is the
 * last assistant message (Cursor's `result` joins all of them).
 */
/** What an agent said it was refused, in its reply's `pilot` block (`refused`), checked: the known kinds, plain strings. */
export function refusedOf(value: unknown): Refused[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v): Refused[] => {
    const r = v as Record<string, unknown> | null;
    const text = (k: string) => (typeof r?.[k] === "string" && (r[k] as string).trim() ? (r[k] as string).trim().slice(0, 200) : null);
    const mcp = text("mcp");
    const command = text("command");
    const web = text("web");
    const tool = text("tool");
    return mcp ? [{ mcp }] : command ? [{ command }] : web ? [{ web }] : tool ? [{ tool }] : [];
  });
}

/** One of Claude Code's `permission_denials`, as a Refused: an MCP tool's server, a command, a fetched site, or the tool. */
function denialOf(d: { tool_name?: unknown; tool_input?: unknown }): Refused[] {
  if (typeof d?.tool_name !== "string") return [];
  const input = (d.tool_input && typeof d.tool_input === "object" ? d.tool_input : {}) as Record<string, unknown>;
  const mcp = /^mcp__(.+?)__/.exec(d.tool_name);
  if (mcp?.[1]) return [{ mcp: mcp[1] }];
  if (d.tool_name === "Bash" && typeof input.command === "string" && input.command.trim()) return [{ command: input.command.trim() }];
  const host = typeof input.url === "string" ? /^https?:\/\/([^/:]+)/.exec(input.url)?.[1] : undefined;
  if (d.tool_name === "WebFetch" && host) return [{ web: host }];
  return [{ tool: d.tool_name }];
}

function parseStream(stdout: string): RunOutput {
  let session: string | undefined;
  let reply: string | undefined;
  let error: string | undefined;
  let refused: Refused[] | undefined;
  for (const line of stdout.split("\n")) {
    const event = jsonLine(line);
    if (!event) continue;
    if (typeof event.session_id === "string") session = event.session_id;
    if (event.type === "assistant") {
      const text = textOf(event.message);
      // An error dressed as a message (Claude Code's expired sign-in: `error` set, its model `<synthetic>`): the
      // run's error, never the agent's reply.
      const model = (event.message as { model?: unknown } | undefined)?.model;
      if (event.error || model === "<synthetic>") {
        if (text.trim()) error = text.trim();
      } else if (text.trim()) reply = text.trim();
    }
    if (event.type === "result") {
      if (event.is_error) error = String(event.result ?? event.error ?? "The agent stopped with an error.");
      else if (!reply && typeof event.result === "string" && event.result.trim()) reply = event.result.trim();
      // Claude Code lists what it was refused (`permission_denials`: each tool's name and input).
      if (Array.isArray(event.permission_denials)) refused = event.permission_denials.flatMap(denialOf);
    }
  }
  if (!session && !reply && !error) error = lastLines(stdout) || NOTHING_PRINTED;
  return { session, reply, error, ...(refused?.length ? { refused } : {}) };
}

/** Codex prints JSON lines: `thread.started` (the session), `agent_message` items, errors. */
function parseCodex(stdout: string): RunOutput {
  let session: string | undefined;
  let reply: string | undefined;
  let error: string | undefined;
  for (const line of stdout.split("\n")) {
    const event = jsonLine(line);
    if (!event) continue;
    if (event.type === "thread.started" && typeof event.thread_id === "string") session = event.thread_id;
    const item = event.item as { type?: string; text?: string } | undefined;
    if (event.type === "item.completed" && item?.type === "agent_message" && item.text?.trim()) reply = item.text.trim();
    if (event.type === "error" || event.type === "turn.failed") {
      const e = event.error as { message?: string } | undefined;
      error = String(event.message ?? e?.message ?? "The agent stopped with an error.");
    }
  }
  if (!session && !reply && !error) error = lastLines(stdout) || NOTHING_PRINTED;
  return { session, reply, error };
}

/**
 * What the designer reads when a run was refused something they can allow,
 * as briefly as it can be said, after the agent's reply (`note`), with what
 * Pilot's thread copies with a button (`allow`): `npx usepilot allow` where
 * Pilot can write the permission (allowRules: the designer says yes in the
 * terminal, allow.ts), else a request for their agent's chat. Refused commands and files outside the project aren't said in
 * the thread (the owner's call, 2026-12-14: "running `cat` and `ls`" means
 * nothing to a designer, and there's nothing for them to do: commands are
 * never allowed, below); the terminal lists them (`refusedLog`), and the
 * agent says in its reply when one kept it from something.
 *
 * Safely means narrow, and the designer's own: an MCP server they installed
 * (a skill's tools: Nucleo's), a website to look at; in the project's own
 * settings, not every project's. Never a command: a run's commands can do
 * anything (`curl` sends files anywhere or fetches a script, `node` and
 * `python3` run any code), and allowing one allows every future run whatever
 * a skill, the page's text or an attachment tells it, so the note only names
 * them (most need no allowing: the prompt has the agent read with its own
 * file tools, and leave the page to Pilot). Files outside the project: named,
 * nothing to allow. Never allowed from the page (security first: a button
 * on the page could be clicked by the page's own scripts): only on the
 * designer's yes in the terminal, the command copied the same whatever the
 * page shows (it takes no arguments). Before (2026-12-18), the designer
 * pasted a request into their agent's chat, and it failed when the agent
 * declined to change its own permissions, or wrote them in another folder. An MCP server's request allows all its tools: the
 * note names the server, the designer decides. Null when nothing was refused.
 */
export function refusedNote(cli: AgentCli, refused: Refused[] | undefined, packages: readonly string[] = []): { note: string; allow: string } | null {
  const access = accessNote(cli, refused);
  if (!packages.length) return access;
  const them = packages.length > 1 ? "them" : "it";
  const missing = `**${list(packages.map((p) => `\`${p}\``))} ${packages.length > 1 ? "aren't" : "isn't"} installed yet**, so the effect doesn't show (${cli.label} couldn't install ${them} in this run). Run \`${ALLOW_COMMAND}\` in a terminal to install ${them}: the job then goes on.`;
  return { note: [access?.note, missing].filter(Boolean).join("\n\n"), allow: ALLOW_COMMAND };
}

/** Pilot's effect packages (EFFECT_PACKAGES) among the installs a run was refused: `npx usepilot allow` installs them. */
export function refusedPackages(refused: Refused[] | undefined): string[] {
  const installs = (refused ?? []).flatMap((r) => ("command" in r && /\b(npm|pnpm|yarn|bun)\b.*\b(i|install|add)\b/s.test(r.command) ? [r.command] : []));
  return EFFECT_PACKAGES.filter((name) => installs.some((c) => new RegExp(`(^|[\\s"'])${name}(?![\\w-])`).test(c)));
}

/** What a run was refused in the agent's settings: an MCP server, a site. */
function accessNote(cli: AgentCli, refused: Refused[] | undefined): { note: string; allow: string } | null {
  const { servers, sites } = refusedKinds(refused);
  const allowable = [
    ...[...servers].map((m) => ({ ask: `the ${m} MCP server`, said: `the \`${m}\` MCP server` })),
    ...[...sites].map((w) => ({ ask: `fetching ${w}`, said: `fetching \`${w}\`` })),
  ];
  if (!allowable.length) return null;
  const head = `**Not allowed in this run** (${cli.label} can't ask you here, as in its chat): ${list(allowable.map((a) => a.said))}.`;
  const them = allowable.length > 1 ? "them" : "it";
  // Pilot writes it for the designer, on their yes in the terminal (allow.ts): the same command whatever was refused.
  if (cli.allowRules) return { note: `${head} To allow ${them}, run \`${ALLOW_COMMAND}\` in a terminal.`, allow: ALLOW_COMMAND };
  return {
    note: `${head} To allow ${allowable.length > 1 ? "the MCP servers and sites" : servers.size ? "the MCP server" : "the site"}, copy the instructions for ${cli.label}.`,
    allow: `Allow ${list(allowable.map((a) => a.ask))} in this project's ${cli.label} settings (${cli.projectSettings}), so Pilot's runs here can use ${them}.`,
  };
}

/** What of a run's refusals the designer can allow: MCP servers and sites, never commands or files. */
export function allowableOf(refused: Refused[] | undefined): { servers: string[]; sites: string[] } {
  const { servers, sites } = refusedKinds(refused);
  return { servers: [...servers], sites: [...sites] };
}

/** Everything a run was refused, for the terminal (the developer's view): MCP servers, sites, programs once each, files. Null when nothing. */
export function refusedLog(refused: Refused[] | undefined): string | null {
  const { servers, sites, programs, files } = refusedKinds(refused);
  const said = [
    ...[...servers].map((m) => `the ${m} MCP server`),
    ...[...sites].map((w) => `fetching ${w}`),
    ...(programs.size ? [`running ${list([...programs])}`] : []),
    ...files,
  ];
  return said.length ? `Not allowed in this run: ${list(said)}.` : null;
}

function refusedKinds(refused: Refused[] | undefined) {
  const servers = new Set<string>();
  const sites = new Set<string>();
  const programs = new Set<string>();
  const files = new Set<string>();
  for (const r of refused ?? []) {
    if ("mcp" in r) servers.add(r.mcp);
    else if ("web" in r) sites.add(r.web);
    else if ("command" in r) programs.add(program(r.command));
    else files.add(FILE_TOOLS[r.tool] ?? `using ${r.tool}`);
  }
  return { servers, sites, programs, files };
}

/** The file tools a run is refused outside the project, said in words. */
const FILE_TOOLS: Record<string, string> = {
  Write: "writing files outside the project",
  Edit: "editing files outside the project",
  MultiEdit: "editing files outside the project",
  NotebookEdit: "editing files outside the project",
  Read: "reading files outside the project",
};

/** `a`, `a and b`, `a, b and c`. */
function list(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** A command's program: its first word (after any `VAR=value`), the file's name for a path. */
function program(command: string): string {
  const words = command.trim().split(/\s+/);
  const first = words.find((w) => !/^[A-Za-z_]\w*=/.test(w)) ?? words[0] ?? command;
  return (first.split("/").pop() || first).replace(/^["']|["']$/g, "").slice(0, 40);
}

/**
 * Codex's own installer: into `~/.local/bin`, no sudo. Not npm, which fails
 * without sudo where npm's global folder belongs to root (Node from
 * nodejs.org's macOS installer, Linux packages).
 */
const CODEX_INSTALL = "curl -fsSL https://chatgpt.com/codex/install.sh | sh";

export const AGENTS: Record<AgentKind, AgentCli> = {
  claude: {
    kind: "claude",
    label: "Claude Code",
    bins: ["claude"],
    install: "curl -fsSL https://claude.ai/install.sh | bash",
    installWindows: "irm https://claude.ai/install.ps1 | iex",
    signIn: "claude auth login",
    login: ["auth", "login"],
    update: "claude update",
    help: ["--help"],
    status: { args: ["auth", "status"], ok: (out) => /"loggedIn"\s*:\s*true/.test(out) },
    // The designer's own settings (allow rules, MCP servers, skills), edits in the project accepted.
    // A run can't prompt: `-p` refuses what would ask (checked; `--permission-prompts none` says the
    // same, but older versions don't know it). Reading the user's skills is allowed, read-only: its
    // chat would ask before a skill reads its other files there, and a run can't answer.
    // Partial messages: its output comes while it thinks too, so Pilot sees a long think isn't a stalled run (Job.activeAt).
    args: ({ resume, readDirs = [] }) => [
      "-p",
      "--output-format", "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--permission-mode", "acceptEdits",
      "--allowedTools", "Read(~/.claude/skills/**)",
      ...readDirs.flatMap((d) => ["--add-dir", d]),
      ...(resume ? ["--resume", resume] : []),
    ],
    parse: parseStream,
    skills: { project: [".claude/skills"], home: [".claude/skills"] },
    invokeSkill: (name) => `/${name}`,
    projectSettings: ".claude/settings.local.json",
    // The start folder's local settings: read by every version, on every platform (newer ones also read the git
    // root's and combine them; on Windows only the start folder's). `__*`: the bare `mcp__<server>` fails for a
    // name with `__` in it.
    allowRules: { file: ".claude/settings.local.json", server: (name) => `mcp__${name}__*`, site: (host) => `WebFetch(domain:${host})` },
  },
  codex: {
    kind: "codex",
    label: "Codex",
    bins: ["codex"],
    install: CODEX_INSTALL,
    // npm on Windows: its global folder is the user's own there. Codex's PowerShell installer puts it in a folder
    // only added to PATH for new terminals, where a Pilot already running wouldn't find it.
    installWindows: "npm install -g @openai/codex",
    signIn: "codex login",
    login: ["login"],
    update: CODEX_INSTALL,
    // With whatever installed it (Codex's own updater does the same): another way would install a second copy.
    updateFor: (bin, platform) => {
      const path = bin.replace(/\\/g, "/");
      if (path.includes("/.bun/")) return "bun install -g @openai/codex@latest";
      if (/\/pnpm\/[^/]+$|\/\.pnpm\//i.test(path)) return "pnpm add -g @openai/codex@latest";
      if (/\/node_modules\/|\/npm\/[^/]+$/i.test(path)) return "npm install -g @openai/codex@latest";
      if (path.includes("/Caskroom/")) return "brew upgrade --cask codex";
      if (path.includes("/Cellar/")) return "brew upgrade codex";
      return platform === "win32" ? "irm https://chatgpt.com/codex/install.ps1 | iex" : CODEX_INSTALL;
    },
    help: ["exec", "--help"],
    status: { args: ["login", "status"], ok: (_out, code) => code === 0 },
    // Its sandbox in the mode its chat uses for a project (writes in the project), with the designer's
    // own settings for the rest (network, web search, rules). `exec` never asks: what would is refused.
    // On Windows the sandbox needs a mode, or a run is read-only; "unelevated" needs no admin rights.
    args: ({ resume, images = [], platform = process.platform }) => [
      "exec",
      "--json",
      "-s", "workspace-write",
      ...(platform === "win32" ? ["-c", 'windows.sandbox="unelevated"'] : []),
      "--skip-git-repo-check",
      // Pictures after `resume <id>`, which takes its own `-i`: before it, Codex started a new session, the job
      // forgotten (2026-12-18: after a look, "the original comment is missing").
      ...(resume ? ["resume", resume] : []),
      ...images.flatMap((i) => ["-i", i]),
      "-",
    ],
    parse: parseCodex,
    skills: { project: [".agents/skills"], home: [".agents/skills", ".codex/skills"] },
    invokeSkill: (name) => "$" + name,
    projectSettings: ".codex/config.toml",
  },
  cursor: {
    kind: "cursor",
    label: "Cursor",
    bins: ["cursor-agent", "agent"],
    install: "curl https://cursor.com/install -fsS | bash",
    installWindows: "irm 'https://cursor.com/install?win32=true' | iex",
    signIn: "cursor-agent login",
    login: ["login"],
    update: "cursor-agent update",
    help: ["--help"],
    status: { args: ["status"], ok: (out) => /logged in/i.test(out) && !/not logged in/i.test(out) },
    keyEnv: "CURSOR_API_KEY",
    // Its allowlist mode, not its sandbox: the sandbox doesn't exist on Windows and fails on Ubuntu's
    // default AppArmor settings. Without `--force`, a run is refused what the user's allowlist doesn't
    // allow (it can't ask): writes outside the project, web fetches, shell commands. Checked on all three.
    args: ({ resume }) => ["-p", "--output-format", "stream-json", "--trust", "--sandbox", "disabled", ...(resume ? ["--resume", resume] : [])],
    parse: parseStream,
    skills: { project: [".agents/skills", ".cursor/skills"], home: [".cursor/skills"] },
    invokeSkill: (name) => `/${name}`,
    projectSettings: ".cursor/cli.json",
  },
};

/**
 * How to install `cli` on `platform`: its PowerShell command on Windows
 * (`curl … | bash` doesn't run there), else its macOS and Linux one.
 */
export function installCommand(cli: AgentCli, platform: NodeJS.Platform = process.platform): string {
  return platform === "win32" && cli.installWindows ? cli.installWindows : cli.install;
}

/**
 * How to update the tool found at `bin` on `platform`: the agent's own
 * command, or the one for how that tool was installed (`updateFor`).
 */
export function updateCommand(cli: AgentCli, bin?: string, platform: NodeJS.Platform = process.platform): string {
  if (!bin || !cli.updateFor) return cli.update;
  let real = bin;
  try {
    real = realpathSync(bin);
  } catch {
    // Gone since: its own path says enough.
  }
  return cli.updateFor(real, platform);
}

export function isAgentKind(value: unknown): value is AgentKind {
  return typeof value === "string" && (AGENT_KINDS as readonly string[]).includes(value);
}

/**
 * An agent's executable: on PATH (with PATHEXT on Windows), or in
 * `~/.local/bin` (where the installers put them, not always on PATH yet).
 */
export function findBin(
  names: string[],
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home = homedir(),
): string | null {
  const win = platform === "win32";
  const exts = win ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean).map((e) => e.toLowerCase()) : [""];
  const dirs = [...(env.PATH ?? env.Path ?? "").split(win ? ";" : delimiter), join(home, ".local", "bin")].filter(Boolean);
  for (const name of names) {
    for (const dir of dirs) {
      for (const ext of exts) {
        const file = join(dir, name + ext);
        try {
          if (statSync(file).isFile()) return file;
        } catch {
          // Not there.
        }
      }
    }
  }
  return null;
}

/**
 * The agent running this process, from what it sets in its shell: `init`
 * runs inside the agent's own chat (the setup prompt), so the agent the
 * designer set Pilot up with is the one Pilot runs. Null when it can't be told.
 */
export function agentFromEnv(env: NodeJS.ProcessEnv = process.env): AgentKind | null {
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return "claude";
  if (env.CURSOR_AGENT || env.CURSOR_TRACE_ID) return "cursor";
  if (env.CODEX_SANDBOX || env.CODEX_SANDBOX_NETWORK_DISABLED || env.CODEX_MANAGED_BY_NPM || env.CODEX_THREAD_ID) return "codex";
  return null;
}

/** An agent found on this machine: its executable, and whether it's signed in. */
export interface FoundAgent {
  kind: AgentKind;
  bin: string;
  signedIn: boolean;
}

/** The agents installed here, each with whether it's signed in (each check takes about a second). */
/**
 * The long flags Pilot runs this agent with that its installed tool's help
 * doesn't list: a tool older than them fails every run, and Cursor's
 * printed nothing then ("The agent printed nothing", found with a
 * year-old cursor-agent that didn't know `--trust` or `--sandbox`). Null
 * when the help can't be read: then nothing is said. Only ever said, never
 * a reason to refuse to run: a help worded unlike Pilot expects mustn't stop
 * a tool that works.
 */
export async function missingFlags(cli: AgentCli, bin: string, run: typeof exec = exec): Promise<string[] | null> {
  const flags = [...new Set(cli.args({ resume: "session", readDirs: ["dir"], images: ["image.png"] }).filter((a) => a.startsWith("--")))];
  let help: ExecResult;
  try {
    help = await run(bin, cli.help, { timeoutMs: 15_000 });
  } catch {
    return null;
  }
  const text = `${help.stdout}\n${help.stderr}`;
  // A help that names none of them isn't one Pilot can read (another language, an error): nothing to say.
  if (help.killed || !text.trim() || !flags.some((f) => listed(text, f))) return null;
  return flags.filter((f) => !listed(text, f));
}

/** Whether a help text lists `flag` (`--trust`, not `--trusted`). */
function listed(text: string, flag: string): boolean {
  return new RegExp(`(^|[^\\w-])${flag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(text);
}

export async function detectAgents(kinds: readonly AgentKind[] = AGENT_KINDS): Promise<FoundAgent[]> {
  const found = await Promise.all(
    kinds.map(async (kind): Promise<FoundAgent | null> => {
      const cli = AGENTS[kind];
      const bin = findBin(cli.bins);
      if (!bin) return null;
      if (cli.keyEnv && process.env[cli.keyEnv]) return { kind, bin, signedIn: true };
      const { stdout, stderr, code } = await exec(bin, cli.status.args, { timeoutMs: 15_000 });
      return { kind, bin, signedIn: cli.status.ok(stdout + stderr, code) };
    }),
  );
  return found.filter((a): a is FoundAgent => !!a);
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number | null;
  /** Killed: the signal aborted it, or it ran out of time. */
  killed: boolean;
}

/**
 * Runs an executable with `input` on stdin. A `.cmd`/`.bat` (npm's global
 * installs on Windows) can only run through a shell: its arguments are then
 * quoted; they're Pilot's own flags, session ids and paths, never the prompt,
 * which always goes on stdin (no quoting, no length limit).
 */
export function exec(
  bin: string,
  args: string[],
  options: { cwd?: string; input?: string; signal?: AbortSignal; timeoutMs?: number; env?: NodeJS.ProcessEnv; onStdout?(chunk: string): void; onStderr?(chunk: string): void } = {},
): Promise<ExecResult> {
  return new Promise((resolve) => {
    const shell = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin);
    const child = shell
      ? spawn([bin, ...args].map(quoteForCmd).join(" "), { cwd: options.cwd, shell: true, windowsHide: true, env: options.env ?? childEnv() })
      : spawn(bin, args, { cwd: options.cwd, windowsHide: true, env: options.env ?? childEnv() });
    let stdout = "";
    let stderr = "";
    let killed = false;
    // Stop (the designer took the job back) and the run's timeout end the agent, not only what Pilot started: on
    // Windows a `.cmd` runs in a shell, and killing the shell leaves the agent running (and its output open, so the
    // run never ends). The whole tree goes there, as it does for a process of its own elsewhere.
    const kill = () => {
      killed = true;
      if (process.platform === "win32" && child.pid) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      else child.kill();
    };
    child.stdout?.on("data", (d: Buffer) => {
      const text = d.toString();
      stdout += text;
      options.onStdout?.(text);
    });
    child.stderr?.on("data", (d: Buffer) => {
      const text = d.toString();
      stderr += text;
      options.onStderr?.(text);
    });
    const timer = options.timeoutMs ? setTimeout(kill, options.timeoutMs) : null;
    options.signal?.addEventListener("abort", kill, { once: true });
    const finish = (code: number | null) => {
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener("abort", kill);
      resolve({ stdout, stderr, code, killed });
    };
    child.on("error", (e) => {
      stderr += String(e);
      finish(-1);
    });
    child.on("close", finish);
    child.stdin?.on("error", () => {});
    child.stdin?.end(options.input ?? "");
  });
}

/** One argument for cmd.exe: in double quotes when it needs them. */
function quoteForCmd(arg: string): string {
  return /^[\w\-.:\\/=,]+$/.test(arg) ? arg : `"${arg.replace(/"/g, '""')}"`;
}

/**
 * The environment of an agent's run: Pilot's own, without what marks a
 * process as running inside an agent's session (Claude Code won't start
 * inside another one), so `npx usepilot` works from an agent's terminal too.
 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const { CLAUDECODE: _a, CLAUDE_CODE_ENTRYPOINT: _b, ...rest } = env;
  return rest;
}

function jsonLine(line: string): Record<string, unknown> | null {
  const text = line.trim();
  if (!text.startsWith("{")) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function textOf(message: unknown): string {
  const content = (message as { content?: unknown } | undefined)?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((c): c is { type: string; text: string } => c?.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("");
}

function lastLines(text: string): string {
  return text.trim().split("\n").slice(-3).join("\n").slice(0, 500);
}
