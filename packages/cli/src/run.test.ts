import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ChangeSet, type Job, LOOK_AWAY, type PageEvent } from "@pilot/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { AGENTS, type FoundAgent, installCommand } from "./agents.ts";
import { activityOf, errorFor, outdatedNote, replyOf, sessionToResume, startRunner } from "./run.ts";
import { pendingRefusals } from "./config.ts";

const APP = "http://localhost:5173";
const changeSet = (id: string, extra: Partial<ChangeSet> = {}): ChangeSet => ({
  id,
  createdAt: new Date().toISOString(),
  page: { url: `${APP}/`, title: "App", viewport: { width: 1200, height: 800 } },
  edits: [
    {
      target: { selector: ".btn", path: "main > a.btn", tag: "a", classes: ["btn"], text: "Get started" },
      changes: [{ property: "padding-top", from: "10px", to: "22px" }],
    },
  ],
  ...extra,
});

/**
 * A stand-in for Claude Code's command-line tool: logs each run (its
 * arguments and the prompt from stdin) and prints a stream like the real one.
 * The prompt steers it: FAIL fails every run, FAIL_ONCE the first, SLOW never
 * ends, NOT_SIGNED_IN says so, EXPIRED as Claude Code does when its sign-in expired (a message, then the error), ASK ends with a question block, LOOK_PACKAGE asks to look and says what it was refused, LOOK_ME asks to look (LOOK_AGAIN: every time it's shown),
 * LOOK_VERSIONS proposes a version and asks to see it. DONE ends with `{"done": true}`, DONE_ASK with a question too.
 * REFUSE: Claude Code refused it an MCP server's tool and a command.
 */
const FAKE = `#!/usr/bin/env node
const fs = require("node:fs");
let prompt = "";
process.stdin.on("data", (d) => (prompt += d));
process.stdin.on("end", () => {
  const args = process.argv.slice(2);
  fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args, prompt }) + "\\n");
  const runs = fs.readFileSync(process.env.FAKE_LOG, "utf8").trim().split("\\n").length;
  const resume = args.includes("--resume") ? args[args.indexOf("--resume") + 1] : null;
  const session = resume || "aaaaaaaa-0000-0000-0000-00000000000" + runs;
  const say = (o) => console.log(JSON.stringify({ ...o, session_id: session }));
  if (prompt.includes("SLOW")) return setTimeout(() => {}, 60000);
  if (prompt.includes("EXPIRED")) {
    say({ type: "assistant", error: "authentication_failed", message: { model: "<synthetic>", content: [{ type: "text", text: "Failed to authenticate: this login reached its time limit." }] } });
    return say({ type: "result", is_error: true, result: "Failed to authenticate: this login reached its time limit." });
  }
  if (prompt.includes("NOT_SIGNED_IN")) return say({ type: "result", is_error: true, result: "Not logged in · Please run /login" });
  if (prompt.includes("FAIL") && !(prompt.includes("FAIL_ONCE") && runs > 1)) { process.stderr.write("boom"); process.exit(1); }
  say({ type: "system", subtype: "init" });
  say({ type: "assistant", message: { content: [{ type: "text", text: "Looking." }] } });
  const done = prompt.includes("DONE_ASK") ? '\\n\\n\`\`\`pilot\\n{"done": true, "question": {"text": "Every card?", "choices": ["All of them", "Only this"]}}\\n\`\`\`'
    : prompt.includes("DONE") ? '\\n\\n\`\`\`pilot\\n{"done": true}\\n\`\`\`' : "";
  const ask = prompt.includes("ASK") && !done ? '\\n\\n\`\`\`pilot\\n{"question": {"text": "All cards, or only this one?", "choices": ["All of them", "Only this"]}}\\n\`\`\`' : "";
  const looked = prompt.includes("# Pilot: what you asked to see");
  const look = prompt.includes("LOOK_PACKAGE") && !looked ? '\\n\\n\`\`\`pilot\\n{"look": [{"element": 1}], "refused": [{"command": "npm install usepilot-glass"}]}\\n\`\`\`' : prompt.includes("LOOK_ME") || (looked && fs.readFileSync(process.env.FAKE_LOG, "utf8").includes("LOOK_AGAIN")) ? '\\n\\n\`\`\`pilot\\n{"look": [{"element": 1, "width": 375}]}\\n\`\`\`'
    : prompt.includes("LOOK_VERSIONS") ? '\\n\\n\`\`\`pilot\\n{"variants": [{"name": "Airy", "changes": [{"element": 1, "property": "padding", "value": "32px"}]}], "look": [{"variant": 1}]}\\n\`\`\`' : "";
  say({ type: "assistant", message: { content: [{ type: "text", text: (looked && !look ? "Fixed after looking." : "Done, run " + runs + ".") + ask + look + done }] } });
  const denials = prompt.includes("REFUSE") ? { permission_denials: [{ tool_name: "mcp__nucleo-icons__nucleo_search_icons", tool_input: {} }, { tool_name: "Bash", tool_input: { command: "curl x" } }] } : {};
  say({ type: "result", is_error: false, result: "Done.", ...denials });
});
`;

/**
 * The stand-in as an executable in `dir`, the way agents' tools are installed: a script with a shebang on macOS and
 * Linux; on Windows, which runs no shebang, a `.cmd` that runs it with Node (the way npm installs a tool there, so
 * Pilot's runs go through a shell, as they do for real).
 */
function standIn(dir: string): string {
  if (process.platform !== "win32") {
    const bin = join(dir, "claude");
    writeFileSync(bin, FAKE);
    chmodSync(bin, 0o755);
    return bin;
  }
  writeFileSync(join(dir, "claude.cjs"), FAKE.replace(/^#!.*\n/, ""));
  const bin = join(dir, "claude.cmd");
  writeFileSync(bin, `@"${process.execPath}" "%~dp0claude.cjs" %*\r\n`);
  return bin;
}

// Below 32768: Linux hands out 32768–60999 for outgoing connections (the tests' own fetches), so a port there may be
// held when the hub listens (EADDRINUSE, CI 2026-12-02); macOS and Windows hand out 49152 and up, and Windows reserves
// blocks there too (EACCES).
let nextPort = 23000 + Math.floor(Math.random() * 900);
const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

function fakePage(port: number, origin = APP, project?: string) {
  const events: PageEvent[] = [];
  const abort = new AbortController();
  const ready = fetch(`http://127.0.0.1:${port}/events${project ? `?project=${encodeURIComponent(project)}` : ""}`, { headers: { origin }, signal: abort.signal }).then(async (res) => {
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    void (async () => {
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let end = buffer.indexOf("\n\n");
        while (end >= 0) {
          const data = buffer.slice(0, end).split("\n").find((l) => l.startsWith("data: "));
          buffer = buffer.slice(end + 2);
          if (data) events.push(JSON.parse(data.slice(6)));
          end = buffer.indexOf("\n\n");
        }
      }
    })();
  });
  cleanup.push(() => abort.abort());
  const post = (path: string, body: object) =>
    fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  /** The job as the page last heard of it. */
  const job = (id: string) => events.filter((e): e is Extract<PageEvent, { type: "job" }> => e.type === "job" && e.job.id === id).at(-1)?.job;
  return { events, ready, post, job };
}

const until = async (check: () => unknown, ms = 5000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};

async function setup() {
  const port = nextPort++;
  const dir = mkdtempSync(join(tmpdir(), "pilot-runner-"));
  const project = join(dir, "app");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), "{}");
  const bin = standIn(dir);
  const log = join(dir, "runs.log");
  writeFileSync(log, "");
  process.env.FAKE_LOG = log;
  const lines: string[] = [];
  const runner = await startRunner({ cwd: project, port, url: APP, agent: "claude", bin, configFile: join(dir, "config.json"), out: (l) => lines.push(l) });
  cleanup.push(() => runner.close());
  const page = fakePage(port);
  await page.ready;
  const runs = () =>
    readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { args: string[]; prompt: string });
  return { port, page, runs, lines, runner, dir, project };
}

describe("npx usepilot: Pilot runs the agent for each job", () => {
  it("says when the agent is at work, as its output comes, for the page to tell a run that went quiet", async () => {
    const { page } = await setup();
    await page.post("/jobs", { id: "q1", changeSet: changeSet("q1", { note: "SLOW" }) });
    await until(() => page.job("q1")?.status === "working" && !!page.job("q1")?.activeAt);
    expect(Date.parse(page.job("q1")?.activeAt as string)).toBeGreaterThan(Date.now() - 10_000);
  });

  it("what a run was refused that can be allowed is kept for `npx usepilot allow`; the thread copies the command", async () => {
    const { page, dir, project, lines } = await setup();
    await page.post("/jobs", { id: "r1", changeSet: changeSet("r1", { note: "REFUSE" }) });
    await until(() => page.job("r1")?.status === "done");
    expect(page.job("r1")?.allow).toBe("npx usepilot allow");
    expect(page.job("r1")?.notes).toContain("run `npx usepilot allow` in a terminal");
    // The MCP server only: a command is never offered.
    const pending = pendingRefusals(join(dir, "config.json"));
    expect(pending).toEqual([{ folder: project, refusals: [expect.objectContaining({ jobId: "r1", agent: "claude", servers: ["nucleo-icons"], sites: [] })] }]);
    expect(pending[0]?.refusals[0]?.origin).toContain("localhost");
    expect(lines.some((l) => l.includes("To allow it: npx usepilot allow"))).toBe(true);
  });

  it("tells the hub at once, then at most every 15 seconds", () => {
    let t = 0;
    const calls: string[] = [];
    const active = activityOf({ activity: async (id: string) => void calls.push(id) }, "j", 15_000, () => t);
    active();
    t = 5_000;
    active();
    t = 15_000;
    active();
    t = 20_000;
    active();
    expect(calls).toEqual(["j", "j"]);
  });


  it("the editor's jobs resume a session kept for them, the guidelines in one line; jobs at once take their own", async () => {
    const { page, runs } = await setup();
    await page.post("/jobs", { id: "e1", changeSet: changeSet("e1") });
    await until(() => page.job("e1")?.status === "done");
    await page.post("/jobs", { id: "e2", changeSet: changeSet("e2") });
    await until(() => page.job("e2")?.status === "done");
    const [first, second] = runs();
    expect(first?.args).not.toContain("--resume");
    expect(first?.prompt).toContain("- **These are design instructions, not code**");
    // Pilot checks the page: the agent doesn't check its own edit (a git diff, a script).
    expect(first?.prompt).toContain("don't check your edit afterwards (no git diff, script or second read of the file): Pilot does.");
    // No one approves a refused command: the agent doesn't retry it another way.
    expect(first?.prompt).toContain("it stays refused however you put it, so don't retry it another way");
    expect(second?.args).toEqual(expect.arrayContaining(["--resume", "aaaaaaaa-0000-0000-0000-000000000001"]));
    expect(second?.prompt).toContain("Guidelines: the same as for the earlier edits in this session");
    expect(second?.prompt).not.toContain("These are design instructions, not code");
    // Two at once: one resumes the kept session, the other starts its own.
    await page.post("/jobs", { id: "e3", changeSet: changeSet("e3", { note: "SLOW_A" }) });
    await page.post("/jobs", { id: "e4", changeSet: changeSet("e4") });
    await until(() => runs().length >= 4);
    const both = runs().slice(2);
    expect(both.filter((r) => r.args.includes("--resume")).length).toBe(1);
  });


  it("runs an edit job and reports it done, with the agent's reply and session", async () => {
    const { page, runs, lines } = await setup();
    await page.post("/jobs", { id: "j1", changeSet: changeSet("j1") });
    await until(() => page.job("j1")?.status === "done");
    const job = page.job("j1") as Job;
    expect(job.notes).toBe("Done, run 1.");
    expect(job.session).toEqual({ agent: "claude", id: "aaaaaaaa-0000-0000-0000-000000000001" });
    expect(job.agent?.label).toBe("Claude Code · app");
    const [run] = runs();
    // The prompt on stdin, in full (a fresh run hasn't read the guidelines), with none of Pilot's MCP tools.
    expect(run?.prompt).toContain("padding-top");
    expect(run?.prompt).toContain("Guidelines:");
    expect(run?.prompt).not.toMatch(/pilot_(done|wait_for_edits|check_widths)/);
    expect(run?.args.join(" ")).toContain("--permission-mode acceptEdits");
    expect(lines.some((l) => l.startsWith("✓"))).toBe(true);
  });

  it("resumes a comment thread's session, so the agent remembers it", async () => {
    const { page, runs } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    await page.post("/jobs", {
      id: "c2",
      changeSet: changeSet("c2", {
        edits: [],
        request: {
          kind: "comment",
          target,
          breakpoints: [],
          session: { agent: "claude", id: "bbbbbbbb-1111-2222-3333-444444444444" },
          thread: [
            { from: "designer", text: "Bigger", at: "" },
            { from: "agent", text: "Done.", at: "" },
            { from: "designer", text: "a bit more", at: "" },
          ],
        },
      }),
    });
    await until(() => page.job("c2")?.status === "done");
    expect(runs()[0]?.args.join(" ")).toContain("--resume bbbbbbbb-1111-2222-3333-444444444444");
    expect(page.job("c2")?.session?.id).toBe("bbbbbbbb-1111-2222-3333-444444444444");
  });

  it("a comment that resumes a session says it goes on from there, its thread closed or not; a new one, or tried again without the session, doesn't", async () => {
    const { page, runs } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    const session = { agent: "claude" as const, id: "bbbbbbbb-1111-2222-3333-444444444444" };
    const comment = (id: string, text: string, more = {}) =>
      changeSet(id, { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text, at: "" }], ...more } });
    await page.post("/jobs", { id: "c3", changeSet: comment("c3", "a bit more", { session }) });
    await until(() => page.job("c3")?.status === "done");
    expect(runs()[0]?.prompt).toContain("> a bit more\n\nIt follows what you just did in this conversation");
    await page.post("/jobs", { id: "c4", changeSet: comment("c4", "Bigger") });
    await until(() => page.job("c4")?.status === "done");
    expect(runs()[1]?.prompt).not.toContain("It follows what you just did");
    // Its session is gone: the second try has no conversation to go on from.
    await page.post("/jobs", { id: "c5", changeSet: comment("c5", "FAIL a bit more", { session }) });
    await until(() => page.job("c5")?.status === "done");
    expect(runs().slice(2).map((r) => [r.args.includes("--resume"), r.prompt.includes("It follows what you just did")])).toEqual([[true, true], [false, false]]);
  });

  it("asked to see what it made while the designer is on another page: told so, not that something's missing", async () => {
    const { page, runs } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    let answered = 0;
    const answer = setInterval(() => {
      const looks = page.events.filter((e): e is Extract<PageEvent, { type: "look" }> => e.type === "look");
      for (const e of looks.slice(answered)) {
        answered++;
        void page.post(`/looks/${e.requestId}`, { results: e.looks.map((look) => ({ look, error: LOOK_AWAY })) });
      }
    }, 20);
    cleanup.push(() => clearInterval(answer));
    await page.post("/jobs", { id: "a1", changeSet: changeSet("a1", { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "LOOK_ME bigger", at: "" }] } }) });
    await until(() => page.job("a1")?.status === "done");
    expect(runs()[1]?.prompt).toContain("the designer is on another page of the site now. That says nothing about your change.");
    expect(runs()[1]?.prompt).not.toContain("Open each picture");
  });

  it("what it said it was refused when it asked to look is still said at the end: an effect's package, with how to install it", async () => {
    const { page } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    const answered = new Set<string>();
    const answer = setInterval(() => {
      for (const e of page.events) {
        if (e.type !== "look" || answered.has(e.requestId)) continue;
        answered.add(e.requestId);
        void page.post(`/looks/${e.requestId}`, { results: e.looks.map((look) => ({ look, error: LOOK_AWAY })) });
      }
    }, 20);
    cleanup.push(() => clearInterval(answer));
    await page.post("/jobs", { id: "g1", changeSet: changeSet("g1", { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "LOOK_PACKAGE glass", at: "" }] } }) });
    await until(() => page.job("g1")?.status === "done");
    expect(page.job("g1")?.notes).toMatch(/^Fixed after looking\.\n\n\*\*`usepilot-glass` isn't installed yet\*\*/);
    expect(page.job("g1")?.allow).toBe("npx usepilot allow");
  });

  it("reads a question from the reply's pilot block", async () => {
    const { page } = await setup();
    await page.post("/jobs", { id: "q1", changeSet: changeSet("q1", { note: "ASK" }) });
    await until(() => page.job("q1")?.status === "done");
    expect(page.job("q1")?.question).toEqual({ text: "All cards, or only this one?", choices: ["All of them", "Only this"] });
    expect(page.job("q1")?.notes).toBe("Done, run 1.");
  });

  it("a comment's agent looks at what it made: the page draws it, the run goes on in its session with the pictures", async () => {
    const { page, runs, lines, port } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    // The page answers each look: a picture it uploaded, and what it measured.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const upload = await fetch(`http://127.0.0.1:${port}/attachments`, { method: "POST", headers: { origin: APP, "content-type": "image/png" }, body: png });
    const { id } = (await upload.json()) as { id: string };
    let answered = 0;
    const answer = setInterval(() => {
      const looks = page.events.filter((e): e is Extract<PageEvent, { type: "look" }> => e.type === "look");
      for (const e of looks.slice(answered)) {
        answered++;
        void page.post(`/looks/${e.requestId}`, { results: e.looks.map((look) => ({ look, picture: { id }, notes: ["375px: `span` sticks out of the viewport 12px on the right."] })) });
      }
    }, 20);
    cleanup.push(() => clearInterval(answer));
    const comment = (id: string, text: string) =>
      changeSet(id, { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text, at: "" }] } });
    await page.post("/jobs", { id: "l1", changeSet: comment("l1", "LOOK_ME make it a pricing table") });
    await until(() => page.job("l1")?.status === "done");
    const [first, second] = runs();
    expect(first?.prompt).toContain("See what you made before you finish");
    // The look's pictures, in the same session.
    expect(second?.args.join(" ")).toContain(`--resume ${page.job("l1")?.session?.id}`);
    expect(second?.prompt).toContain("Element 1, at 375px:");
    expect(second?.prompt).toMatch(/pilot-attachments[\\/]/);
    expect(second?.prompt).toContain("sticks out of the viewport");
    // The last reply is the job's.
    expect(page.job("l1")?.notes).toBe("Fixed after looking.");
    expect(page.job("l1")?.looked).toBe(1);
    expect(lines.some((l) => l.includes("Looking: 1 at 375px"))).toBe(true);
  });

  it("a comment done as asked: the job says so, and the terminal that its thread closes; not with a question, nor for an edits job", async () => {
    const { page, lines } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    const comment = (id: string, text: string) =>
      changeSet(id, { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text, at: "" }] } });
    await page.post("/jobs", { id: "d1", changeSet: comment("d1", "DONE more room on top") });
    await until(() => page.job("d1")?.status === "done");
    expect(page.job("d1")?.done).toBe(true);
    expect(page.job("d1")?.notes).toBe("Done, run 1.");
    expect(lines.some((l) => l.endsWith("· Done, run 1. · closed"))).toBe(true);
    await page.post("/jobs", { id: "d2", changeSet: comment("d2", "DONE_ASK more room on top") });
    await until(() => page.job("d2")?.status === "done");
    expect([page.job("d2")?.done, page.job("d2")?.question?.text]).toEqual([undefined, "Every card?"]);
    await page.post("/jobs", { id: "d3", changeSet: changeSet("d3", { note: "DONE" }) });
    await until(() => page.job("d3")?.status === "done");
    expect(page.job("d3")?.done).toBeUndefined();
  });

  it("pilot-variants: the agent sees its versions, drawn from the ones it proposed; a last reply without them keeps them", async () => {
    const { page, runs, lines } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    let answered = 0;
    const answer = setInterval(() => {
      const looks = page.events.filter((e): e is Extract<PageEvent, { type: "look" }> => e.type === "look");
      for (const e of looks.slice(answered)) {
        answered++;
        void page.post(`/looks/${e.requestId}`, { results: e.looks.map((look) => ({ look, error: "It isn't on the page now." })) });
      }
    }, 20);
    cleanup.push(() => clearInterval(answer));
    await page.post("/jobs", { id: "v1", changeSet: changeSet("v1", { edits: [], note: "LOOK_VERSIONS more premium", request: { kind: "variants", target, breakpoints: [] } }) });
    await until(() => page.job("v1")?.status === "done");
    expect(runs()[0]?.prompt).toContain("See your versions before you finish");
    // The page is sent the versions to draw them in its copy.
    const event = page.events.find((e): e is Extract<PageEvent, { type: "look" }> => e.type === "look");
    expect(event?.looks).toEqual([{ element: 1, variant: 1 }]);
    expect(event?.variants?.map((v) => v.name)).toEqual(["Airy"]);
    expect(runs()[1]?.prompt).toContain("Version 1 (Airy), at the designer's width: no picture.");
    expect(page.job("v1")?.notes).toBe("Fixed after looking.");
    expect(page.job("v1")?.variants?.map((v) => v.name)).toEqual(["Airy"]);
    expect(lines.some((l) => l.includes("Looking: version 1") && !l.includes("version 1 1"))).toBe(true);
  });

  it.each([
    ["responsive", "width by width"],
    ["accessible", "is each focus style clearly visible"],
    ["break-and-fix", "with each odd content"],
  ])("%s: the agent sees what it changed, and judges it the task's way", async (kind, judged) => {
    const { page, runs } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    let answered = 0;
    const answer = setInterval(() => {
      const looks = page.events.filter((e): e is Extract<PageEvent, { type: "look" }> => e.type === "look");
      for (const e of looks.slice(answered)) {
        answered++;
        void page.post(`/looks/${e.requestId}`, { results: e.looks.map((look) => ({ look, error: "It isn't on the page now." })) });
      }
    }, 20);
    cleanup.push(() => clearInterval(answer));
    await page.post("/jobs", { id: "r1", changeSet: changeSet("r1", { edits: [], note: "LOOK_ME", request: { kind, target, breakpoints: [768] } as ChangeSet["request"] }) });
    await until(() => page.job("r1")?.status === "done");
    expect(runs()[0]?.prompt).toMatch(/\*\*See .+ before you finish\.\*\*/);
    expect(runs()[1]?.prompt).toContain(judged);
    expect(page.job("r1")?.looked).toBe(1);
  });

  it("looks at most three times, then the agent finishes; edits sent alone get no look", async () => {
    const { page, runs } = await setup();
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    let answered = 0;
    const answer = setInterval(() => {
      const looks = page.events.filter((e): e is Extract<PageEvent, { type: "look" }> => e.type === "look");
      for (const e of looks.slice(answered)) {
        answered++;
        void page.post(`/looks/${e.requestId}`, { results: e.looks.map((look) => ({ look, error: "It isn't on the page now." })) });
      }
    }, 20);
    cleanup.push(() => clearInterval(answer));
    await page.post("/jobs", { id: "l2", changeSet: changeSet("l2", { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [{ from: "designer", text: "LOOK_AGAIN LOOK_ME", at: "" }] } }) });
    await until(() => page.job("l2")?.status === "done");
    expect(runs()).toHaveLength(4);
    expect(runs()[3]?.prompt).toContain("No looks left");
    expect(runs()[1]?.prompt).toContain("no picture. It isn't on the page now.");
    // Edits alone: the agent isn't told it can look, and a look it asks for anyway isn't taken.
    await page.post("/jobs", { id: "l3", changeSet: changeSet("l3", { note: "LOOK_ME" }) });
    await until(() => page.job("l3")?.status === "done");
    expect(runs()).toHaveLength(5);
    expect(runs()[4]?.prompt).not.toContain("See what you made");
  });

  it("tries a failed run once more, then says what went wrong", async () => {
    const { page, runs } = await setup();
    await page.post("/jobs", { id: "f1", changeSet: changeSet("f1", { note: "FAIL_ONCE" }) });
    await until(() => page.job("f1")?.status === "done");
    expect(runs()).toHaveLength(2);
    expect(page.job("f1")?.error).toBeUndefined();

    await page.post("/jobs", { id: "f2", changeSet: changeSet("f2", { note: "FAIL" }) });
    await until(() => page.job("f2")?.status === "done");
    expect(page.job("f2")?.error?.title).toBe("Claude Code couldn't do this job");
    expect(page.job("f2")?.notes).toBeUndefined();
  });

  it("says when the agent isn't signed in, and what to run", async () => {
    const { page, runs } = await setup();
    await page.post("/jobs", { id: "s1", changeSet: changeSet("s1", { note: "NOT_SIGNED_IN" }) });
    await until(() => page.job("s1")?.status === "done");
    expect(page.job("s1")?.error).toEqual({ title: "Claude Code isn't signed in", detail: "Run claude auth login in a terminal, then send again." });
    // No second try: it can't work until the designer signs in.
    expect(runs()).toHaveLength(1);

    // Its sign-in expired: the error it also prints as a message is never the agent's reply.
    await page.post("/jobs", { id: "s2", changeSet: changeSet("s2", { note: "EXPIRED" }) });
    await until(() => page.job("s2")?.status === "done");
    expect(page.job("s2")?.error?.title).toBe("Claude Code isn't signed in");
    expect(page.job("s2")?.notes).toBeUndefined();
    expect(runs()).toHaveLength(2);
  });

  it("stops a run when the designer takes the job back", async () => {
    const { page, runs, lines } = await setup();
    await page.post("/jobs", { id: "slow", changeSet: changeSet("slow", { note: "SLOW" }) });
    await until(() => runs().length === 1);
    await page.post("/jobs/slow/cancel", {});
    await until(() => lines.some((l) => l.startsWith("■ Stopped")), 8000);
    expect(page.job("slow")?.status).toBe("cancelled");
  });

  it("runs several jobs at once", async () => {
    const { page, runs } = await setup();
    await page.post("/jobs", { id: "slow", changeSet: changeSet("slow", { note: "SLOW" }) });
    await until(() => runs().length === 1);
    await page.post("/jobs", { id: "quick", changeSet: changeSet("quick") });
    await until(() => page.job("quick")?.status === "done");
    expect(page.job("slow")?.status).toBe("working");
  });
});

describe("which site it runs for", () => {
  it("its own project's pages only, by the name their loader carries; it says why it leaves the others", async () => {
    const port = nextPort++;
    const dir = mkdtempSync(join(tmpdir(), "pilot-site-"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "shop" }));
    const lines: string[] = [];
    const starting = startRunner({ cwd: dir, port, agent: "claude", bin: process.execPath, configFile: join(dir, "c.json"), out: (l) => lines.push(l) });
    await until(() => lines.some((l) => l.startsWith("Waiting for a page of shop")));
    // Another project's page, and one whose loader names none (from before 0.15): left, each said once.
    const other = fakePage(port, "http://localhost:5180", "playground");
    const unnamed = fakePage(port, "http://localhost:3003");
    await other.ready;
    await unnamed.ready;
    await until(() => lines.some((l) => l.includes("for playground, not shop")) && lines.some((l) => l.includes("doesn't say which project")));
    // This project's page: taken.
    const mine = fakePage(port, APP, "shop");
    await mine.ready;
    const runner = await starting;
    cleanup.push(() => runner.close());
    expect(runner.origin).toBe(APP);
    expect(lines.filter((l) => l.includes("for playground, not shop"))).toHaveLength(1);
  });
});

describe("before the agent is ready (waitForAgent: Pilot started with the dev server)", () => {
  /** A runner waiting for its agent, with what `detect` finds switchable, and a page listening to it. */
  async function waiting(start: FoundAgent[], options: Partial<Parameters<typeof startRunner>[0]> = {}) {
    const { port, dir } = { port: nextPort++, dir: mkdtempSync(join(tmpdir(), "pilot-wait-")) };
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "app" }));
    const bin = standIn(dir);
    const log = join(dir, "runs.log");
    writeFileSync(log, "");
    process.env.FAKE_LOG = log;
    let agents = start.map((a) => ({ ...a, bin }));
    const lines: string[] = [];
    const runner = await startRunner({
      cwd: dir,
      port,
      url: APP,
      waitForAgent: true,
      setupPollMs: 30,
      detect: async () => agents,
      configFile: join(dir, "config.json"),
      out: (l) => lines.push(l),
      ...options,
    });
    cleanup.push(() => runner.close());
    const page = fakePage(port);
    await page.ready;
    /** The page's agents, as the last `agents` event said. */
    const shown = () => page.events.filter((e): e is Extract<PageEvent, { type: "agents" }> => e.type === "agents").at(-1)?.agents ?? [];
    return { page, runner, lines, shown, become: (next: FoundAgent[]) => (agents = next.map((a) => ({ ...a, bin }))), bin };
  }

  it("opens on the page with nothing installed, says what to do, and jobs wait for the agent", async () => {
    const { page, runner, shown, become, lines } = await waiting([]);
    expect(runner.agent).toBeNull();
    await until(() => shown()[0]?.setup?.state === "not-installed");
    // This platform's command: PowerShell's on Windows.
    expect(shown()[0]?.setup?.command).toContain(`Claude Code: ${installCommand(AGENTS.claude)}, then claude auth login`);
    expect(lines.some((l) => l.startsWith("Pilot is on http://localhost:5173, every page. Install your coding agent's command-line tool"))).toBe(true);
    // The designer sends: the hub takes it (Pilot runs for the site), and it waits.
    expect((await page.post("/jobs", { id: "w1", changeSet: changeSet("w1") })).status).toBe(202);
    await new Promise((r) => setTimeout(r, 150));
    expect(page.job("w1")?.status).toBe("queued");
    // Installed, not signed in: said so, and Pilot can sign it in.
    become([{ kind: "claude", bin: "", signedIn: false }]);
    await until(() => shown()[0]?.setup?.state === "not-signed-in");
    expect(shown()[0]?.setup).toMatchObject({ agent: "Claude Code", command: "claude auth login", canSignIn: true });
    expect(shown()[0]?.label).toBe("Claude Code · " + shown()[0]?.label.split(" · ")[1]);
    // Signed in (in a terminal): no restart; the job that waited runs.
    become([{ kind: "claude", bin: "", signedIn: true }]);
    await runner.ready;
    expect(runner.agent?.kind).toBe("claude");
    await until(() => page.job("w1")?.status === "done");
    expect(shown()[0]?.setup).toBeUndefined();
    expect(lines).toContain("Claude Code is ready: Pilot runs it for each job (the ones that waited go now).");
  });

  it("signs in from the page: the agent's own sign-in, its page's address shown, then the jobs run", async () => {
    let calls = 0;
    let finish: () => void = () => {};
    const { page, runner, shown, become } = await waiting([{ kind: "claude", bin: "", signedIn: false }], {
      signIn: async (_cli, _bin, onUrl) => {
        calls++;
        onUrl("https://claude.ai/oauth/authorize?code=1");
        await new Promise<void>((r) => (finish = r));
      },
    });
    await until(() => shown()[0]?.setup?.canSignIn === true);
    expect((await page.post("/setup/sign-in", {})).status).toBe(202);
    await until(() => shown()[0]?.setup?.state === "signing-in");
    expect(shown()[0]?.setup?.url).toBe("https://claude.ai/oauth/authorize?code=1");
    expect(shown()[0]?.setup?.canSignIn).toBeFalsy();
    // A second click while it's under way: no second sign-in (the page can't ask: canSignIn is off).
    expect((await page.post("/setup/sign-in", {})).status).toBe(409);
    become([{ kind: "claude", bin: "", signedIn: true }]);
    finish();
    await runner.ready;
    expect(calls).toBe(1);
    await page.post("/jobs", { id: "s1", changeSet: changeSet("s1") });
    await until(() => page.job("s1")?.status === "done");
  });

  it("a sign-in that didn't finish says to run it in a terminal, and can be tried again", async () => {
    let calls = 0;
    const { page, shown } = await waiting([{ kind: "claude", bin: "", signedIn: false }], {
      signIn: async () => {
        calls++;
      },
    });
    await until(() => shown()[0]?.setup?.canSignIn === true);
    await page.post("/setup/sign-in", {});
    await until(() => !!shown()[0]?.setup?.error);
    expect(shown()[0]?.setup).toMatchObject({ state: "not-signed-in", canSignIn: true, error: "The sign-in didn't finish. Run claude auth login in a terminal, then send again." });
    await page.post("/setup/sign-in", {});
    await until(() => calls === 2);
  });

  it("without waitForAgent (npx usepilot), an agent that isn't ready still stops it, with what to do", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pilot-nowait-"));
    writeFileSync(join(dir, "package.json"), "{}");
    await expect(startRunner({ cwd: dir, port: nextPort++, url: APP, detect: async () => [], configFile: join(dir, "c.json") })).rejects.toThrow(
      "Pilot runs your coding agent's command-line tool, and none is ready here.",
    );
  });
});

describe("a run's reply", () => {
  it("is the notes, without the pilot block", () => {
    expect(replyOf("Made it bigger.")).toEqual({ notes: "Made it bigger.", question: undefined, props: undefined });
    const reply = replyOf('Listed them.\n\n```pilot\n{"props": [{"name": "tone", "type": "options", "options": ["light", "dark"]}]}\n```');
    expect(reply.notes).toBe("Listed them.");
    expect(reply.props).toEqual([{ name: "tone", type: "options", options: ["light", "dark"] }]);
    // A block that isn't JSON asks nothing.
    expect(replyOf("Hm.\n```pilot\nnot json\n```").question).toBeUndefined();
  });

  it("a find job's element, from the same block: checked (a number, a property's name, a known state)", () => {
    expect(replyOf('On the wrapper.\n\n```pilot\n{"found": {"element": 2, "property": "box-shadow", "state": "hover"}}\n```').found).toEqual({ element: 2, property: "box-shadow", state: "hover" });
    expect(replyOf('```pilot\n{"found": {"element": 2, "property": "box shadow!", "state": "pressed"}}\n```').found).toEqual({ element: 2 });
    expect(replyOf('```pilot\n{"found": {"element": "two"}}\n```').found).toBeUndefined();
    // One that wasn't sent: a selector, plain (never a rule or markup); a number wins over it.
    expect(replyOf('```pilot\n{"found": {"selector": "ul > li:first-child svg circle", "property": "fill"}}\n```').found).toEqual({ selector: "ul > li:first-child svg circle", property: "fill" });
    expect(replyOf('```pilot\n{"found": {"selector": "a { color: red }"}}\n```').found).toBeUndefined();
    expect(replyOf('```pilot\n{"found": {"element": 3, "selector": "li"}}\n```').found).toEqual({ element: 3 });
  });

  it("a variants job's versions, from the same block", () => {
    const reply = replyOf('A: compact. B: bold.\n\n```pilot\n{"variants": [{"name": "Compact", "changes": [{"element": 1, "property": "padding", "value": "8px"}]}]}\n```');
    expect(reply.notes).toBe("A: compact. B: bold.");
    expect(reply.variants).toEqual([{ name: "Compact", changes: [{ element: 1, property: "padding", value: "8px" }] }]);
  });

  it("what the agent says it was refused, from the same block, with a question or alone", () => {
    const reply = replyOf('Used another icon.\n\n```pilot\n{"question": {"text": "Keep it?"}, "refused": [{"mcp": "nucleo-icons"}]}\n```');
    expect(reply.notes).toBe("Used another icon.");
    expect(reply.question?.text).toBe("Keep it?");
    expect(reply.refused).toEqual([{ mcp: "nucleo-icons" }]);
    expect(replyOf('Done.\n```pilot\n{"refused": [{"command": "curl x"}]}\n```').refused).toEqual([{ command: "curl x" }]);
  });

  it("the conditions it wrote, named, from the same block; a selector without & or with braces dropped", () => {
    const reply = replyOf(
      'Done.\n```pilot\n{"conditions": [{"element": 1, "words": "the card is hovered", "label": "group-hover", "selector": ".card:hover &"}, {"element": 2, "words": "x", "selector": ".card { color: red }"}]}\n```',
    );
    expect(reply.conditions).toEqual([{ element: 1, words: "the card is hovered", label: "group-hover", selector: ".card:hover &" }]);
  });

  it("resumes only the same agent's session: the job's own for its follow-up, else the thread's", () => {
    const base = { id: "j", origin: APP, status: "queued", createdAt: "", updatedAt: "" } as const;
    const target = changeSet("x").edits[0]?.target as ChangeSet["edits"][number]["target"];
    const comment = changeSet("j", {
      edits: [],
      request: { kind: "comment", target, breakpoints: [], thread: [], session: { agent: "claude", id: "thread-session-1" } },
    });
    expect(sessionToResume({ ...base, changeSet: comment }, "claude")).toBe("thread-session-1");
    expect(sessionToResume({ ...base, changeSet: comment }, "codex")).toBeUndefined();
    expect(sessionToResume({ ...base, changeSet: comment, attempt: 2, session: { agent: "claude", id: "job-session-1" } }, "claude")).toBe("job-session-1");
    // An id that isn't a plain id never reaches the command.
    const bad = changeSet("j", { edits: [], request: { kind: "comment", target, breakpoints: [], thread: [], session: { agent: "claude", id: "--evil" } } });
    expect(sessionToResume({ ...base, changeSet: bad }, "claude")).toBeUndefined();
  });

  it("explains a failed run", () => {
    expect(errorFor(AGENTS.codex, "401 Unauthorized").title).toBe("Codex isn't signed in");
    // A sign-in that expired, in the agents' words.
    for (const said of ["Your access token could not be refreshed. Please log out and sign in again.", "Session expired", "Your login has expired"]) {
      expect(errorFor(AGENTS.codex, said).title).toBe("Codex isn't signed in");
    }
    expect(errorFor(AGENTS.cursor, "stream disconnected").detail).toMatch(/^stream disconnected/);
    // The agent's own error, not the generic line before it.
    expect(errorFor(AGENTS.cursor, "The agent printed nothing.\nerror: unknown option '--trust'").detail).toMatch(/^error: unknown option '--trust'/);
    expect(errorFor(AGENTS.cursor, "The agent printed nothing. (exit code 1)").detail).toMatch(/^The agent printed nothing\. \(exit code 1\)/);
    // A tool older than Pilot's flags: in plain words (a designer may read it), what to do; no flags on the page.
    const old = errorFor(AGENTS.cursor, "The agent printed nothing. (exit code 1)", ["--trust", "--sandbox"]);
    expect(old.title).toBe("Cursor needs an update");
    expect(old.detail).toBe("This version of Cursor can't work with Pilot yet. In a terminal, run cursor-agent update, then send again.");
    // The terminal: what to do first, the command on its own line, the flags last.
    expect(outdatedNote(AGENTS.cursor, ["--trust", "--sandbox"])).toBe(
      "! Cursor needs an update to work with Pilot. In a terminal, run:\n    cursor-agent update\n  (This version doesn't support --trust, --sandbox, which Pilot uses.)",
    );
    // Signed out comes first: updating wouldn't help.
    expect(errorFor(AGENTS.cursor, "Not logged in", ["--trust"]).title).toBe("Cursor isn't signed in");
  });
});
