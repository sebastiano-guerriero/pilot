import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { DEFAULT_BRIDGE_PORT } from "@pilot/protocol";
import { AGENTS } from "./agents.ts";
import { addCommand, runCommand } from "./init.ts";
import { clearRefusals, configFile, type PendingRefusal, pendingRefusals } from "./config.ts";

/**
 * `npx usepilot allow`: what Pilot's runs were refused that the designer can
 * allow (an MCP server, a site; never a command), asked about one at a time
 * in the terminal, yes written into the agent's own settings for the folder
 * it runs in, and the jobs go on on their pages (the owner's ask,
 * 2026-12-18: "it either works or it doesn't"). Before, the thread copied a
 * request for the designer's agent chat, which failed when the agent
 * declined to change its own permissions, or wrote them in another folder.
 *
 * One thing it does itself: a package that draws one of Pilot's effects
 * (EFFECT_PACKAGES: glass, progressive blur), which most runs can't install
 * (commands refused, no network). Asked the same way, for any agent, then
 * installed with the project's package manager; the job goes on and loads it.
 *
 * From any folder: Pilot keeps what was refused (config.ts saveRefusal). The
 * yes is typed here, never given from the page (its scripts can click
 * Pilot's buttons), and the command takes no arguments, so whatever the page
 * shows can't change what it allows. Default No.
 */

export interface AllowOptions {
  /** Asks a yes/no question in the terminal (default no). Null: no terminal to ask in. */
  ask: ((question: string) => Promise<boolean>) | null;
  /** A line for the terminal. */
  out(line: string): void;
  configFile?: string;
  /** Tells the running Pilot which jobs to go on with; returns how many pages got it (null: Pilot isn't running). */
  notify?: (jobs: { jobId: string; origin: string }[]) => Promise<number | null>;
  /** Runs a command in a folder; true when it succeeded. Injected by tests. */
  run?: (command: string, args: string[], cwd: string) => boolean;
  /** Whether a file is in the project's git repository (a committed local settings file isn't applied to Pilot's runs). */
  tracked?: (file: string) => boolean;
}

/** Runs the command; returns its last line. */
export async function allow(options: AllowOptions): Promise<string> {
  const file = options.configFile ?? configFile();
  const projects = pendingRefusals(file);
  if (!projects.length) return "Nothing was refused lately: nothing to allow.";
  if (!options.ask) {
    for (const p of projects) for (const line of describe(p.folder, p.refusals)) options.out(line);
    return "Run `npx usepilot allow` in a terminal to answer.";
  }
  const going: { jobId: string; origin: string }[] = [];
  let allowedAny = false;
  for (const { folder, refusals } of projects) {
    for (const name of new Set(refusals.flatMap((r) => r.packages ?? []))) {
      const [pm, args] = addCommand(folder, name);
      if (!(await options.ask(`Install ${name} in ${folder}, to draw the effect? (y/N) `))) continue;
      if (!(options.run ?? runCommand)(pm, args, folder)) {
        options.out(`  Installing it didn't work. Run \`${pm} ${args.join(" ")}\` in ${folder}, then reply in the thread on the page.`);
        continue;
      }
      allowedAny = true;
      options.out(`  Installed ${name}.`);
      for (const r of refusals) if (r.packages?.includes(name)) going.push({ jobId: r.jobId, origin: r.origin });
    }
    for (const [kind, list] of byAgent(refusals)) {
      const cli = AGENTS[kind];
      const rules = cli.allowRules;
      if (!rules || !items(list).length) continue;
      const where = join(folder, rules.file);
      options.out(`${cli.label} was refused, in ${folder} (${[...new Set(list.map((r) => r.origin))].join(", ")}):`);
      const have = currentRules(where);
      if (have === null) {
        options.out(`  ${where} isn't readable as JSON: left as it is. Fix it, then run this again.`);
        continue;
      }
      const yes: string[] = [];
      for (const item of items(list)) {
        const rule = item.server !== undefined ? rules.server(item.server) : rules.site(item.site as string);
        if (have.includes(rule) || (await options.ask(`  Allow ${item.said}? (y/N) `))) yes.push(rule);
      }
      if (!yes.length) continue;
      addRules(where, yes);
      allowedAny = true;
      options.out(`  Allowed in ${where}.`);
      if (options.tracked?.(where)) options.out(`  ${relative(folder, where)} is in the project's repository: ${cli.label} doesn't apply a committed local file to Pilot's runs. Take it out of the repository.`);
      for (const r of list) {
        const ruleOf = (i: Item) => (i.server !== undefined ? rules.server(i.server) : rules.site(i.site as string));
        if (items([r]).some((i) => yes.includes(ruleOf(i)))) going.push({ jobId: r.jobId, origin: r.origin });
      }
    }
    // Asked about, yes or no: a later refusal brings it back.
    clearRefusals(folder, file);
  }
  if (!allowedAny) return "Nothing allowed.";
  const jobs = going.filter((g, i) => going.findIndex((o) => o.jobId === g.jobId) === i);
  const pages = jobs.length ? await (options.notify ?? notifyHub)(jobs) : null;
  return pages ? "Pilot is trying again on the page." : "Reply in the thread on the page to try again.";
}

interface Item {
  server?: string;
  site?: string;
  said: string;
}

/** Each thing refused once, servers first. */
function items(list: PendingRefusal[]): Item[] {
  const servers = [...new Set(list.flatMap((r) => r.servers))];
  const sites = [...new Set(list.flatMap((r) => r.sites))];
  return [
    ...servers.map((server) => ({ server, said: `the ${server} MCP server (all its tools)` })),
    ...sites.map((site) => ({ site, said: `fetching ${site}` })),
  ];
}

function byAgent(list: PendingRefusal[]): Map<PendingRefusal["agent"], PendingRefusal[]> {
  const out = new Map<PendingRefusal["agent"], PendingRefusal[]>();
  for (const r of list) out.set(r.agent, [...(out.get(r.agent) ?? []), r]);
  return out;
}

function describe(folder: string, list: PendingRefusal[]): string[] {
  return [...byAgent(list)].flatMap(([kind, refusals]) => [
    `${AGENTS[kind].label} was refused, in ${folder}:`,
    ...items(refusals).map((i) => `  ${i.said}`),
    ...[...new Set(refusals.flatMap((r) => r.packages ?? []))].map((name) => `  installing ${name}`),
  ]);
}

/** The settings file's `permissions.allow` (none yet: empty); null when it isn't JSON Pilot can add to. */
export function currentRules(file: string): string[] | null {
  const data = readSettings(file);
  if (data === null) return null;
  const allow = (data.permissions as { allow?: unknown } | undefined)?.allow;
  return Array.isArray(allow) ? allow.filter((r): r is string => typeof r === "string") : [];
}

/**
 * Adds rules to the settings file's `permissions.allow`, keeping everything else as it is (other keys, other
 * rules, `deny`, `ask`, the mode). Throws when the file isn't JSON Pilot can add to.
 */
export function addRules(file: string, rules: string[]): void {
  const data = readSettings(file);
  if (data === null) throw new Error(`${file} isn't readable as JSON`);
  const permissions = (data.permissions ?? {}) as { allow?: unknown };
  const allow = Array.isArray(permissions.allow) ? permissions.allow : [];
  data.permissions = { ...permissions, allow: [...allow, ...rules.filter((r) => !allow.includes(r))] };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

/** The file's object: {} when there's no file; null when it isn't a JSON object, or its `permissions` isn't one. */
function readSettings(file: string): Record<string, unknown> | null {
  if (!existsSync(file)) return {};
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const permissions = (data as { permissions?: unknown }).permissions;
    if (permissions !== undefined && (!permissions || typeof permissions !== "object" || Array.isArray(permissions))) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Whether git tracks the file (not merely ignored or new). False outside a repository, or without git. */
export function trackedByGit(file: string): boolean {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", file], { cwd: dirname(file), stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** The running Pilot's hub (`PILOT_PORT`, else this version's port): its pages that have the jobs go on. Null: not running. */
async function notifyHub(jobs: { jobId: string; origin: string }[]): Promise<number | null> {
  const port = Number(process.env.PILOT_PORT) || DEFAULT_BRIDGE_PORT;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/agents/allowed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobs }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const { pages } = (await res.json()) as { pages?: unknown };
    return typeof pages === "number" ? pages : null;
  } catch {
    return null;
  }
}
