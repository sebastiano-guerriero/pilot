import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addRules, allow, currentRules } from "./allow.ts";
import { type PendingRefusal, pendingRefusals, saveRefusal } from "./config.ts";

function setup(refusals: Partial<PendingRefusal>[] = [{}]) {
  const dir = mkdtempSync(join(tmpdir(), "pilot-allow-"));
  const project = join(dir, "app");
  mkdirSync(project);
  const configFile = join(dir, "config.json");
  refusals.forEach((r, i) =>
    saveRefusal(project, { jobId: `job${i}`, origin: "http://localhost:5180", agent: "claude", servers: ["nucleo-icons"], sites: [], at: i, ...r }, configFile),
  );
  const settings = join(project, ".claude", "settings.local.json");
  const asked: string[] = [];
  const lines: string[] = [];
  const notified: { jobId: string; origin: string }[][] = [];
  const run = (answers: boolean[], pages: number | null = 1) =>
    allow({
      ask: async (q) => {
        asked.push(q);
        return answers.shift() ?? false;
      },
      out: (l) => lines.push(l),
      configFile,
      notify: async (jobs) => {
        notified.push(jobs);
        return pages;
      },
    });
  return { project, configFile, settings, asked, lines, notified, run };
}

describe("npx usepilot allow", () => {
  it("asks about each refused thing once, and writes a yes into the agent's settings for the folder it runs in", async () => {
    const { run, settings, asked, notified, configFile } = setup([{}, { servers: ["nucleo-icons"], sites: ["linear.app"] }]);
    const last = await run([true, true]);
    expect(asked).toEqual(["  Allow the nucleo-icons MCP server (all its tools)? (y/N) ", "  Allow fetching linear.app? (y/N) "]);
    expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual({ permissions: { allow: ["mcp__nucleo-icons__*", "WebFetch(domain:linear.app)"] } });
    // Both jobs go on: their pages were told.
    expect(notified).toEqual([[{ jobId: "job0", origin: "http://localhost:5180" }, { jobId: "job1", origin: "http://localhost:5180" }]]);
    expect(last).toBe("Pilot is trying again on the page.");
    // Answered: nothing pending.
    expect(pendingRefusals(configFile)).toEqual([]);
  });

  it("No is the default: nothing written, nothing goes on, and it isn't asked again", async () => {
    const { run, settings, notified, configFile } = setup();
    expect(await run([false])).toBe("Nothing allowed.");
    expect(() => readFileSync(settings)).toThrow();
    expect(notified).toEqual([]);
    expect(pendingRefusals(configFile)).toEqual([]);
  });

  it("only the jobs whose refusals were allowed go on", async () => {
    const { run, notified } = setup([{ servers: ["nucleo-icons"] }, { servers: ["figma"] }]);
    await run([false, true]);
    expect(notified).toEqual([[{ jobId: "job1", origin: "http://localhost:5180" }]]);
  });

  it("Pilot not running: says to reply in the thread", async () => {
    expect(await setup().run([true], null)).toBe("Reply in the thread on the page to try again.");
  });

  it("nothing refused: says so", async () => {
    expect(await setup([]).run([])).toBe("Nothing was refused lately: nothing to allow.");
  });

  it("without a terminal to ask in: lists what was refused, writes nothing", async () => {
    const { configFile, settings } = setup();
    const lines: string[] = [];
    const last = await allow({ ask: null, out: (l) => lines.push(l), configFile });
    expect(lines.join("\n")).toContain("the nucleo-icons MCP server");
    expect(last).toContain("npx usepilot allow");
    expect(() => readFileSync(settings)).toThrow();
    expect(pendingRefusals(configFile)).toHaveLength(1);
  });

  it("settings that aren't JSON: left as they are, said, asked nothing", async () => {
    const { run, settings, asked, lines } = setup();
    mkdirSync(join(settings, ".."), { recursive: true });
    writeFileSync(settings, "{ not json");
    expect(await run([true])).toBe("Nothing allowed.");
    expect(readFileSync(settings, "utf8")).toBe("{ not json");
    expect(asked).toEqual([]);
    expect(lines.join("\n")).toContain("isn't readable as JSON");
  });

  it("already allowed: not asked again, and the job goes on", async () => {
    const { run, settings, asked, notified } = setup();
    mkdirSync(join(settings, ".."), { recursive: true });
    writeFileSync(settings, JSON.stringify({ permissions: { allow: ["mcp__nucleo-icons__*"] } }));
    await run([]);
    expect(asked).toEqual([]);
    expect(notified).toHaveLength(1);
  });
});

describe("addRules", () => {
  it("adds to `permissions.allow`, keeping everything else (other keys, rules, deny, ask, the mode), each rule once", () => {
    const dir = mkdtempSync(join(tmpdir(), "pilot-allow-"));
    const file = join(dir, "settings.local.json");
    const before = { model: "x", permissions: { allow: ["Bash(git status)"], deny: ["mcp__nucleo-icons__*"], ask: ["WebSearch"], defaultMode: "default" } };
    writeFileSync(file, JSON.stringify(before));
    addRules(file, ["mcp__nucleo-icons__*", "Bash(git status)"]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ ...before, permissions: { ...before.permissions, allow: ["Bash(git status)", "mcp__nucleo-icons__*"] } });
    expect(currentRules(file)).toEqual(["Bash(git status)", "mcp__nucleo-icons__*"]);
  });

  it("refuses a file that isn't a JSON object, or whose permissions isn't one", () => {
    const dir = mkdtempSync(join(tmpdir(), "pilot-allow-"));
    const file = join(dir, "settings.local.json");
    for (const text of ["[]", '{"permissions": []}', "nope"]) {
      writeFileSync(file, text);
      expect(currentRules(file)).toBeNull();
      expect(() => addRules(file, ["x"])).toThrow();
      expect(readFileSync(file, "utf8")).toBe(text);
    }
  });
});

describe("pending refusals", () => {
  it("per project folder, the latest few, malformed ones left out", () => {
    const dir = mkdtempSync(join(tmpdir(), "pilot-allow-"));
    const file = join(dir, "config.json");
    for (let i = 0; i < 14; i++) saveRefusal(dir, { jobId: `j${i}`, origin: "http://localhost:5180", agent: "claude", servers: ["a"], sites: [], at: i }, file);
    // The same job again replaces it.
    saveRefusal(dir, { jobId: "j13", origin: "http://localhost:5180", agent: "claude", servers: ["b"], sites: [], at: 14 }, file);
    const [project] = pendingRefusals(file);
    expect(project?.refusals.map((r) => r.jobId)).toEqual(["j4", "j5", "j6", "j7", "j8", "j9", "j10", "j11", "j12", "j13"]);
    expect(project?.refusals.at(-1)?.servers).toEqual(["b"]);
    const data = JSON.parse(readFileSync(file, "utf8"));
    data[dir].refused.push({ jobId: 3 }, { jobId: "x", origin: "o", agent: "nope", servers: ["a"] }, { jobId: "y", origin: "o", agent: "claude", servers: [] });
    writeFileSync(file, JSON.stringify(data));
    expect(pendingRefusals(file)[0]?.refusals).toHaveLength(10);
  });
});
