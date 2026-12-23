import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { EFFECT_PACKAGES, projectNameOf } from "@pilot/protocol";
import { type AgentKind, isAgentKind } from "./agents.ts";

/**
 * Pilot's own settings on this machine, per project folder: which agent runs
 * its jobs, and the agent's sessions kept for the editor's jobs (pool.ts). The designer's, never in the repo (a teammate may use another
 * agent): `~/.config/usepilot/projects.json` (`%APPDATA%\usepilot` on Windows).
 */

export function configFile(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, home = homedir()): string {
  // An empty variable is as good as none (the XDG spec says so): else the settings would land in the current folder.
  const base = platform === "win32" ? env.APPDATA || join(home, "AppData", "Roaming") : env.XDG_CONFIG_HOME || join(home, ".config");
  return join(base, "usepilot", "projects.json");
}

/** A session of the agent's kept for the editor's jobs (pool.ts). */
export interface SavedSession {
  agent: AgentKind;
  id: string;
  /** How many jobs it has run. */
  jobs: number;
  /** When it started (ms since the epoch). */
  since: number;
}

/**
 * What a run was refused that the designer can allow (an MCP server, a site; never a command): kept until
 * `npx usepilot allow` asks about it (allow.ts), from any folder, after a restart too.
 */
export interface PendingRefusal {
  jobId: string;
  /** The page's origin the job came from (`http://localhost:5180`). */
  origin: string;
  agent: AgentKind;
  servers: string[];
  sites: string[];
  /** Pilot's effect packages it couldn't install (EFFECT_PACKAGES). */
  packages?: string[];
  /** When (ms since the epoch). */
  at: number;
}

/** The most refusals kept per project: the latest. */
const PENDING_MAX = 10;

type Projects = Record<string, { agent?: string; editor?: SavedSession[]; setUp?: boolean; refused?: PendingRefusal[] }>;

function read(file: string): Projects {
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return data && typeof data === "object" ? (data as Projects) : {};
  } catch {
    return {};
  }
}

/** The agent saved for this project folder, if any. */
export function savedAgent(folder: string, file = configFile()): AgentKind | undefined {
  const agent = read(file)[resolve(folder)]?.agent;
  return isAgentKind(agent) ? agent : undefined;
}

/** Saves the agent for this project folder. */
export function saveAgent(folder: string, agent: AgentKind, file = configFile()): void {
  const projects = read(file);
  projects[resolve(folder)] = { ...projects[resolve(folder)], agent };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(projects, null, 2)}\n`);
}

/**
 * Whether Pilot is set up for this project folder on this computer: `init`
 * ran here (markSetUp), or an agent was saved for it (`init --agent`, or
 * `npx usepilot` here). The dev server starts Pilot only then (dev.ts): the
 * project's files are shared, and a teammate who never set Pilot up doesn't
 * get it started with their dev server.
 */
export function isSetUp(folder: string, file = configFile()): boolean {
  const here = canonical(folder);
  return Object.entries(read(file)).some(
    ([key, project]) => !!project && (project.setUp === true || isAgentKind(project.agent)) && canonical(key) === here,
  );
}

/**
 * A folder as one spelling, to tell the same folder from two paths: its real
 * path (links followed, Windows' short names like `RUNNER~1` expanded), and
 * on Windows without case. `init` and the dev server can name the project
 * differently (Vite's root, a temp folder's short name): found on Windows'
 * check machines, where the dev server didn't start Pilot.
 */
function canonical(folder: string, platform: NodeJS.Platform = process.platform): string {
  let path = resolve(folder);
  try {
    path = realpathSync.native(path);
  } catch {
    // Gone, or not readable: as given.
  }
  return platform === "win32" ? path.toLowerCase() : path;
}

/** Marks Pilot as set up for this project folder on this computer (see isSetUp): `init` does. */
export function markSetUp(folder: string, file = configFile()): void {
  const projects = read(file);
  if (projects[resolve(folder)]?.setUp) return;
  projects[resolve(folder)] = { ...projects[resolve(folder)], setUp: true };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(projects, null, 2)}\n`);
}

/** The sessions kept for the editor's jobs in this project folder. */
export function savedSessions(folder: string, file = configFile()): SavedSession[] {
  const list = read(file)[resolve(folder)]?.editor;
  return Array.isArray(list) ? list.filter((s) => s && isAgentKind(s.agent) && typeof s.id === "string") : [];
}

/** Saves the sessions kept for the editor's jobs in this project folder. */
export function saveSessions(folder: string, sessions: SavedSession[], file = configFile()): void {
  const projects = read(file);
  projects[resolve(folder)] = { ...projects[resolve(folder)], editor: sessions };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(projects, null, 2)}\n`);
}

/**
 * A project's name, the tag its pages carry (`mountPilot({ project })`,
 * written by `init`) so `npx usepilot` in its folder runs for its pages only:
 * its package.json's `name`, else its folder's name.
 */
export function projectName(folder: string): string {
  try {
    const name = projectNameOf((JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown }).name);
    if (name) return name;
  } catch {
    // No package.json, or not JSON.
  }
  return projectNameOf(basename(resolve(folder))) ?? "project";
}

/** Keeps what a run in this project folder was refused, to be asked about by `npx usepilot allow`. */
export function saveRefusal(folder: string, refusal: PendingRefusal, file = configFile()): void {
  const projects = read(file);
  const key = resolve(folder);
  const kept = pendingOf(projects[key]?.refused).filter((r) => r.jobId !== refusal.jobId);
  projects[key] = { ...projects[key], refused: [...kept, refusal].slice(-PENDING_MAX) };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(projects, null, 2)}\n`);
}

/** Every project folder's pending refusals, oldest first. */
export function pendingRefusals(file = configFile()): { folder: string; refusals: PendingRefusal[] }[] {
  return Object.entries(read(file))
    .map(([folder, project]) => ({ folder, refusals: pendingOf(project?.refused) }))
    .filter((p) => p.refusals.length);
}

/** Forgets a project folder's pending refusals (asked about, yes or no). */
export function clearRefusals(folder: string, file = configFile()): void {
  const projects = read(file);
  const key = resolve(folder);
  if (!projects[key]?.refused) return;
  const { refused: _, ...rest } = projects[key];
  projects[key] = rest;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(projects, null, 2)}\n`);
}

/** The saved list, checked: what's malformed is left out. */
function pendingOf(value: unknown): PendingRefusal[] {
  if (!Array.isArray(value)) return [];
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);
  return value.flatMap((r): PendingRefusal[] => {
    const x = r as Partial<PendingRefusal> | null;
    if (!x || typeof x.jobId !== "string" || typeof x.origin !== "string" || !isAgentKind(x.agent)) return [];
    const servers = names(x.servers);
    const sites = names(x.sites);
    // Only Pilot's own: `allow` installs what's named here.
    const packages = names(x.packages).filter((p) => (EFFECT_PACKAGES as readonly string[]).includes(p));
    return servers.length || sites.length || packages.length
      ? [{ jobId: x.jobId, origin: x.origin, agent: x.agent, servers, sites, ...(packages.length ? { packages } : {}), at: typeof x.at === "number" ? x.at : 0 }]
      : [];
  });
}
