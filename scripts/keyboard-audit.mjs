// Can every property be edited from the keyboard alone? Drives the playground's property dialog in headless Chrome
// over the DevTools protocol (real key presses, so Tab moves the focus as it does for the designer), for every
// editor in the registry:
//   landing   every search term (label, CSS properties, Tailwind aliases), then Tab and Enter: where the focus lands
//   walk      Tab from the editor's first control on: each stop, until the focus leaves the editor
//   popovers  Enter on each control that isn't a text field: what opened, where the focus went, and back after Esc
//   panels    in each panel a control opens (a +, a color): Tab through it, and Enter on its controls likewise
// Prints the problems (focus lost, left in the search, out of Pilot, stuck), and writes everything to a JSON file.
//   pnpm dev   (the playground), then:
//   node scripts/keyboard-audit.mjs [all|landing|walk|popovers] [--page <url>] [--out <file>] [--chrome <path>]
// Pages: /?select=.card for most, /keyboard.html?select=.kbd-image for an image's, .kbd-circle for SVG.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const MODE = args[0] && !args[0].startsWith("--") ? args[0] : "all";
const needsWalk = ["walk", "popovers", "panels", "all"].includes(MODE);
const PAGE = opt("page", "http://localhost:5180/?select=.card");
const OUT = opt("out", join(tmpdir(), "pilot-keyboard-audit.json"));
const CHROME = opt(
  "chrome",
  process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : process.platform === "win32"
      ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
      : "google-chrome",
);
const OVERLAY = join(dirname(fileURLToPath(import.meta.url)), "../packages/overlay/src").replaceAll("\\", "/");
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), "kbd-audit-"));
const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1400,1000", "--no-first-run", "about:blank"],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
let seq = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
        ws.onmessage = (m) => {
          const msg = JSON.parse(m.data);
          if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
          }
        };
        return;
      }
    } catch {}
    await sleep(200);
  }
  throw new Error("no chrome");
}
const send = (method, params = {}) =>
  new Promise((r) => {
    const id = ++seq;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
async function evaluate(expr, again = true) {
  const res = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  const error = res.result?.exceptionDetails;
  // The page reloaded under it (a source file saved, the dev server's reload): its helpers again, once.
  if (error && again && /__kbd is not defined/.test(error.exception?.description ?? "")) {
    await evaluate(HELPERS, false);
    return evaluate(expr, false);
  }
  if (error) throw new Error(JSON.stringify(error).slice(0, 500));
  return res.result?.result?.value;
}
const KEYS = {
  Tab: { code: "Tab", vk: 9 },
  Enter: { code: "Enter", vk: 13, text: "\r" },
  Escape: { code: "Escape", vk: 27 },
  ArrowDown: { code: "ArrowDown", vk: 40 },
  " ": { code: "Space", vk: 32, text: " " },
};
async function key(k, shift = false) {
  const d = KEYS[k];
  const base = { key: k, code: d.code, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk, modifiers: shift ? 8 : 0 };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(d.text ? { text: d.text, unmodifiedText: d.text } : {}) });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(60);
}
const insert = async (text) => {
  await send("Input.insertText", { text });
  await sleep(80);
};

// In the page: what has the focus, and what's open.
const HELPERS = `
window.__kbd = {
  root() { const h = [...document.querySelectorAll('*')].find(e => e.shadowRoot && e.shadowRoot.querySelector('.property-dialog')); return h && h.shadowRoot; },
  active() { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; },
  describe(el) {
    const r = this.root();
    if (!el) el = this.active();
    const panels = r ? r.querySelectorAll('.property-panel').length : 0;
    const menu = r ? !!r.querySelector('.token-menu') : false;
    const expanded = r ? [...r.querySelectorAll('[aria-expanded="true"]')].map(e => e.getAttribute('aria-label')) : [];
    if (!el || el === document.body) return { none: true, panels, menu, expanded, dialog: !!r };
    const row = el.closest && el.closest('.property-row');
    return {
      tag: el.tagName.toLowerCase(), label: el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 30),
      cls: (el.className && el.className.baseVal === undefined ? el.className : '').split(' ').slice(0, 2).join(' '),
      role: el.getAttribute('role') || '',
      editor: el.closest && el.closest('.editor[data-editor]')?.dataset.editor || null,
      row: row ? (row.querySelector('.property-label, .label, label')?.textContent || '').trim().slice(0, 30) : null,
      search: el.matches && el.matches('input[aria-label="Add a property"]'),
      inDialog: !!(el.closest && el.closest('.property-dialog')),
      inPanel: el.closest && el.closest('.property-panel') ? (el.closest('.property-panel').getAttribute('aria-label') || 'panel') : null,
      inMenu: !!(el.closest && el.closest('.token-menu, .menu-list, [role=listbox], [role=menu]')),
      panels, menu, expanded, dialog: !!r,
      value: el.value !== undefined && el.tagName === 'INPUT' ? el.value : undefined,
    };
  },
  search() { return this.root()?.querySelector('input[aria-label="Add a property"]'); },
  clearSearch() { const s = this.search(); if (!s) return false; s.focus(); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); return true; },
  editors() { const r = this.root(); return r ? [...r.querySelectorAll('.editor[data-editor]')].map(e => e.dataset.editor) : []; },
};
true`;

async function load() {
  await evaluate("try { sessionStorage.clear(); localStorage.clear(); } catch {} true");
  await send("Page.navigate", { url: PAGE });
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    const ok = await evaluate(`(() => { const h = [...document.querySelectorAll('*')].find(e => e.shadowRoot && e.shadowRoot.querySelector('.property-dialog')); return !!h && !!h.shadowRoot.querySelector('input[aria-label="Add a property"]'); })()`).catch(() => false);
    if (ok) break;
  }
  await evaluate(HELPERS);
  await sleep(100);
}
const describe = () => evaluate("__kbd.describe()");
async function toSearch(term) {
  let ok = await evaluate("__kbd.clearSearch()").catch(() => false);
  if (!ok) {
    await load();
    ok = await evaluate("__kbd.clearSearch()");
  }
  await sleep(40);
  await insert(term);
  await sleep(120);
  return evaluate("__kbd.editors()");
}
const same = (a, b) => a && b && !a.none && !b.none && a.tag === b.tag && a.label === b.label && a.cls === b.cls && a.editor === b.editor && a.inPanel === b.inPanel;

async function main() {
  await connect();
  await send("Page.enable");
  await send("Runtime.enable");
  await load();
  // Every editor, with its search terms, from the registry itself.
  const reg = await evaluate(`(async () => {
    const m = await import('/@fs${OVERLAY.startsWith("/") ? "" : "/"}${OVERLAY}/editors/registry.ts');
    return { editors: m.editors.map(e => ({ id: e.id, label: e.label, properties: e.properties, aliases: e.aliases || [] })) };
  })()`);
  const results = { page: PAGE, editors: reg.editors.length, landing: [], walk: [], popovers: [], panels: [] };

  if (MODE === "landing" || MODE === "all") {
    const terms = new Map();
    for (const e of reg.editors) for (const t of [e.label, ...e.properties, ...e.aliases]) if (t && !terms.has(t)) terms.set(t, e.id);
    for (const [term, owner] of terms) {
      for (const k of ["Tab", "Enter"]) {
        const shown = await toSearch(term);
        await key(k);
        await sleep(60);
        const d = await describe();
        results.landing.push({ term, owner, key: k, first: shown[0] ?? null, shown: shown.length, focus: d });
        await key("Escape");
        await sleep(40);
        const back = await describe();
        if (!back.search) await load();
      }
    }
  }

  if (needsWalk) {
    for (const e of reg.editors) {
      const shown = await toSearch(e.label);
      if (!shown.includes(e.id)) {
        results.walk.push({ id: e.id, term: e.label, missing: true, shown });
        continue;
      }
      await key("Tab");
      const steps = [await describe()];
      for (let i = 0; i < 24; i++) {
        const last = steps.at(-1);
        if (last.search || last.none || !last.inDialog || (last.editor && last.editor !== e.id && i > 0)) break;
        await key("Tab");
        const d = await describe();
        steps.push(d);
        if (same(d, last)) {
          steps.push({ stuck: true });
          break;
        }
      }
      results.walk.push({ id: e.id, term: e.label, first: shown[0], steps });
      // Back again: Shift+Tab from the first field.
      await load();
    }
  }

  if (MODE === "popovers" || MODE === "all") {
    for (const w of results.walk) {
      if (w.missing || !w.steps) continue;
      for (let i = 0; i < w.steps.length; i++) {
        const s = w.steps[i];
        if (!s || s.stuck || s.none || s.search || !s.inDialog || s.editor !== w.id) continue;
        if (s.tag === "input") continue; // text fields: Enter applies
        if (/^Remove/.test(s.label)) continue;
        await toSearch(w.term);
        await key("Tab");
        for (let j = 0; j < i; j++) await key("Tab");
        const at = await describe();
        if (!same(at, s)) {
          results.popovers.push({ id: w.id, index: i, label: s.label, mismatch: at });
          continue;
        }
        await key("Enter");
        await sleep(150);
        const opened = await describe();
        await key("Escape");
        await sleep(120);
        const closed = await describe();
        results.popovers.push({ id: w.id, index: i, label: s.label, cls: s.cls, role: s.role, before: { panels: at.panels, menu: at.menu, expanded: at.expanded }, opened, closed });
        await load();
      }
    }
  }

  if (MODE === "panels" || MODE === "all") {
    // The controls that open a panel: a + (Add a shadow…), a color button.
    const opener = (s) => s && s.tag === "button" && !s.inPanel && (/^Add /.test(s.label) || (/ color$/.test(s.label) && !/^Variables/.test(s.label)));
    const reach = async (w, i) => {
      await toSearch(w.term);
      await key("Tab");
      for (let j = 0; j < i; j++) await key("Tab");
      await key("Enter");
      await sleep(200);
      return describe();
    };
    for (const w of results.walk) {
      if (w.missing || !w.steps) continue;
      for (let i = 0; i < w.steps.length; i++) {
        if (!opener(w.steps[i]) || w.steps[i].editor !== w.id) continue;
        const first = await reach(w, i);
        if (!first.inPanel) {
          results.panels.push({ id: w.id, opener: w.steps[i].label, notInPanel: first });
          await load();
          continue;
        }
        // Tab round the panel: it should stay in it, and come back to where it started.
        const steps = [first];
        for (let k = 0; k < 20; k++) {
          await key("Tab");
          const d = await describe();
          steps.push(d);
          if (same(d, steps.at(-2))) break;
          if (k > 0 && same(d, first)) break;
        }
        results.panels.push({ id: w.id, opener: w.steps[i].label, steps });
        // Enter on each of its controls that isn't a text field.
        for (let k = 0; k < steps.length; k++) {
          const s = steps[k];
          if (!s.inPanel || s.tag === "input" || /^Remove|^Close/.test(s.label) || (k > 0 && same(s, first))) continue;
          await load();
          await reach(w, i);
          for (let j = 0; j < k; j++) await key("Tab");
          const at = await describe();
          if (!same(at, s)) continue;
          await key("Enter");
          await sleep(200);
          const opened = await describe();
          await key("Escape");
          await sleep(150);
          const closed = await describe();
          results.popovers.push({ id: w.id, panel: at.inPanel, label: s.label, cls: s.cls, role: s.role, before: { panels: at.panels, menu: at.menu, expanded: at.expanded }, opened, closed });
        }
        await load();
      }
    }
  }

  writeFileSync(OUT, JSON.stringify(results, null, 1));
  const problems = report(results);
  console.log(problems.length ? problems.join("\n") : "No problems found.");
  console.log(`${results.landing.length} landings, ${results.walk.length} walks, ${results.popovers.length} popovers; all in ${OUT}`);
  process.exitCode = problems.length ? 1 : 0;
}

/** What's wrong, one line each. Fine: a field in the editor, a panel it opened, a select open on its trigger. */
function report(r) {
  const out = [];
  const where = (f) => (f.none ? "nowhere" : f.search ? "the search" : f.inPanel ? `the ${f.inPanel} panel: ${f.label}` : f.inDialog ? `${f.editor}: ${f.label}` : `the page (${f.tag})`);
  for (const l of r.landing) {
    if (!l.first) continue; // not for this element (an image's, on a box)
    const f = l.focus;
    if (f.none || f.search || (!f.inDialog && !f.inPanel)) out.push(`landing  ${l.key} on "${l.term}": the focus is on ${where(f)}`);
  }
  for (const w of r.walk) {
    if (w.missing) continue;
    const s = w.steps;
    if (s.at(-1)?.stuck) out.push(`walk     ${w.id}: Tab stuck on ${where(s.at(-2))}`);
    const out_ = s.find((x) => !x.stuck && (x.none || (!x.inDialog && !x.inPanel)));
    if (out_) out.push(`walk     ${w.id}: Tab went to ${where(out_)}`);
    if (s[0]?.search) out.push(`walk     ${w.id}: Tab from the search stayed there`);
  }
  for (const p of r.panels) {
    if (p.notInPanel) out.push(`panel    ${p.id} "${p.opener}": Enter left the focus on ${where(p.notInPanel)}, not in a panel`);
    else {
      const left = p.steps.find((x) => !x.inPanel);
      if (left) out.push(`panel    ${p.id} "${p.opener}": Tab left the panel for ${where(left)}`);
      const n = p.steps.length;
      if (n > 1 && same(p.steps[n - 1], p.steps[n - 2])) out.push(`panel    ${p.id} "${p.opener}": Tab stuck on ${where(p.steps[n - 1])}`);
    }
  }
  for (const p of r.popovers) {
    if (p.mismatch) continue;
    const o = p.opened;
    const openedPanel = o.panels > p.before.panels;
    const openedMenu = o.menu || o.expanded.length > 0;
    if (openedPanel && !o.inPanel) out.push(`popover  ${p.id} "${p.label}": a panel opened, the focus on ${where(o)}`);
    if (o.none || (!o.inDialog && !o.inPanel)) out.push(`popover  ${p.id} "${p.label}": Enter left the focus on ${where(o)}`);
    if ((openedPanel || openedMenu) && (p.closed.panels > p.before.panels || p.closed.menu || p.closed.expanded.length > (p.before.expanded?.length ?? 0))) out.push(`popover  ${p.id} "${p.label}": still open after Esc`);
    if (p.panel && !p.closed.inPanel && !p.closed.none) out.push(`popover  ${p.id} "${p.label}" in its panel: after Esc, the focus on ${where(p.closed)}, out of the panel`);
    if ((openedPanel || openedMenu) && (p.closed.none || (!p.closed.inDialog && !p.closed.inPanel))) out.push(`popover  ${p.id} "${p.label}": after Esc, the focus on ${where(p.closed)}`);
    if (!p.closed.dialog) out.push(`popover  ${p.id} "${p.label}": Esc closed the dialog`);
    // A panel of the dialog's own (not one opened from a panel): Esc moves on to an empty search, for the next property.
    if (openedPanel && !p.panel && p.closed.dialog && !p.closed.search) out.push(`popover  ${p.id} "${p.label}": after Esc, the focus on ${where(p.closed)}, not the search`);
  }
  return out;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    chrome.kill();
  });
