import { longhandsOf } from "../css/longhands.ts";

/**
 * The page's CSS as written, where the browser's reading of it (CSSOM) lost values.
 *
 * A shorthand holding a `var()` that one of its own longhands follows in the same block
 * (`padding: var(--space-6); padding-top: var(--space-8)`) is applied right, but CSSOM can't give it back: the
 * shorthand's text is gone, its other longhands read as nothing (`padding-left: ;` in `cssText`, `""` from
 * `getPropertyValue`), and a rule written out from `cssText` has no padding there. Every shorthand does it (padding,
 * margin, inset, gap, border, border-radius, background, font, transition…), in Chrome and in the spec's CSSOM.
 * Pilot copied such rules that way: the copy of the page an agent's pictures are drawn in lost a card's padding, and
 * the agent asked to fix a title touching the edge that didn't (the owner, 2026-12-18).
 *
 * What CSSOM lost is read from the stylesheet's own text: a `<style>`'s, or a `<link>`'s or an `@import`'s file,
 * fetched (`loadWrittenSources()`; from the page's own origin only). A block of it is taken for the rule's only when
 * the browser reads both the same (`keyOf()`): a block the page's scripts or Pilot changed since keeps CSSOM's
 * reading, as before. Rules Pilot makes from the project's (dom/excluded.ts, dom/forced.ts) aren't in any file: their
 * text is remembered as they're put in (`rememberWritten()`).
 */

/** A longhand CSSOM read as nothing (`padding-left: ;`): what a var() shorthand followed by a longhand leaves. */
const LOST = /(?:^|[;{]\s*)(?!--)-?[a-z][a-z-]*: ;/;

/** Whether `text` (a rule's or a block's `cssText`) has a longhand CSSOM couldn't give back. */
export function hasLost(text: string): boolean {
  return LOST.test(text);
}

/** A block of declarations in a stylesheet's text: `text`, in the block after `prelude`. */
export interface Run {
  prelude: string;
  text: string;
}

/**
 * The blocks of declarations in a stylesheet's text, in order: each block's declarations up to a nested rule, after
 * it (CSSOM's CSSNestedDeclarations), and, for a block split so, all of them together (how browsers without
 * CSSNestedDeclarations read it). Comments left out; strings, `url()`s and brackets kept whole.
 */
export function runsOf(css: string): Run[] {
  const runs: Run[] = [];
  interface Frame {
    prelude: string;
    run: string[];
    all: string[];
    parts: number;
  }
  const frame = (prelude: string): Frame => ({ prelude, run: [], all: [], parts: 0 });
  const stack: Frame[] = [frame("")];
  let pending = "";
  let depth = 0;
  const top = () => stack[stack.length - 1] as Frame;
  const endDeclaration = () => {
    const text = pending.trim();
    pending = "";
    if (stack.length > 1 && /^-?-?[a-z][\w-]*\s*:/i.test(text)) {
      top().run.push(text);
      top().all.push(text);
    }
  };
  const endRun = () => {
    const f = top();
    if (f.run.length) {
      runs.push({ prelude: f.prelude, text: joined(f.run) });
      f.parts++;
    }
    f.run = [];
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i] as string;
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
      pending += " ";
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      pending += css.slice(i, j + 1);
      i = j;
      continue;
    }
    if (c === "\\") {
      pending += css.slice(i, i + 2);
      i++;
      continue;
    }
    if (c === "(" || c === "[") depth++;
    else if ((c === ")" || c === "]") && depth > 0) depth--;
    if (depth === 0 && c === ";") {
      endDeclaration();
      continue;
    }
    if (depth === 0 && c === "{") {
      const prelude = pending.trim();
      pending = "";
      endRun();
      stack.push(frame(prelude));
      continue;
    }
    if (depth === 0 && c === "}") {
      endDeclaration();
      endRun();
      const f = stack.length > 1 ? stack.pop() : undefined;
      if (f && f.parts > 1) runs.push({ prelude: f.prelude, text: joined(f.all) });
      continue;
    }
    pending += c;
  }
  return runs;
}

const joined = (declarations: string[]) => `${declarations.join("; ")};`;

/** One declaration of a block's text. */
export interface Declaration {
  name: string;
  value: string;
  important: boolean;
}

/** A block's declarations, in order (`padding: var(--a) !important` → padding, `var(--a)`, important). */
export function declarationsIn(text: string): Declaration[] {
  const out: Declaration[] = [];
  for (const run of runsOf(`x{${text}}`)) {
    if (run.prelude !== "x") continue;
    for (const part of splitDeclarations(run.text)) {
      const colon = part.indexOf(":");
      if (colon < 0) continue;
      const name = part.slice(0, colon).trim();
      let value = part.slice(colon + 1).trim();
      const important = /!\s*important$/i.test(value);
      if (important) value = value.replace(/\s*!\s*important$/i, "");
      out.push({ name: name.startsWith("--") ? name : name.toLowerCase(), value, important });
    }
    break;
  }
  return out;
}

/** A run's text split at its top-level `;`. */
function splitDeclarations(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if ((c === ")" || c === "]") && depth > 0) depth--;
    else if (c === ";" && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

let scratchStyle: CSSStyleDeclaration | null = null;
const scratch = (): CSSStyleDeclaration => {
  scratchStyle ??= document.createElement("div").style;
  scratchStyle.cssText = "";
  return scratchStyle;
};

/** How the browser reads a block's declarations (its `cssText`): two texts with the same key are the same to CSSOM. */
export function keyOf(text: string): string {
  const style = scratch();
  style.cssText = text;
  return style.cssText;
}

// What Pilot put in itself, as written (rememberWritten).
const remembered = new WeakMap<CSSStyleDeclaration, string>();

/**
 * `style`'s declarations as written: its `cssText`, or, where CSSOM lost a value, the block's text in the
 * stylesheet (or as Pilot put it in). CSSOM's reading when the text can't be found.
 */
export function writtenDeclarations(style: CSSStyleDeclaration): string {
  const text = style.cssText;
  if (!hasLost(text)) return text;
  return writtenText(style, text) ?? text;
}

/** The text a block that lost values was written with, else null. */
function writtenText(style: CSSStyleDeclaration, text: string): string | null {
  const own = remembered.get(style);
  if (own !== undefined && keyOf(own) === text) return own;
  const sheet = sheetOf(style);
  if (!sheet) return null;
  const selector = selectorOf(style);
  for (const css of sourcesOf(sheet)) {
    const found = pick(indexOf(css).get(text) ?? [], selector);
    if (found) return found;
    if (found === null) return null;
  }
  // Not in the file as fetched: it may have changed since (a hot reload in place).
  if (sheet.href) refetch(sheet.href);
  return null;
}

/**
 * Among the blocks the browser reads as the rule's: their text when they agree, else the one whose selector is the
 * rule's (null when that can't tell them apart). Undefined when there's none.
 */
function pick(candidates: Run[], selector: string | null): string | null | undefined {
  if (!candidates.length) return undefined;
  const texts = new Set(candidates.map((c) => c.text));
  if (texts.size === 1) return candidates[0]?.text;
  if (selector === null) return null;
  const want = squash(selector);
  const same = new Set(candidates.filter((c) => squash(c.prelude) === want).map((c) => c.text));
  return same.size === 1 ? ([...same][0] as string) : null;
}

const squash = (selector: string) => selector.replace(/\s+/g, "").replace(/^&/, "");

function selectorOf(style: CSSStyleDeclaration): string | null {
  const rule = style.parentRule as (CSSRule & { selectorText?: string; keyText?: string }) | null;
  return rule?.selectorText ?? rule?.keyText ?? null;
}

function sheetOf(style: CSSStyleDeclaration): CSSStyleSheet | null {
  return style.parentRule?.parentStyleSheet ?? null;
}

/** A stylesheet's own text: its `<style>`'s, or its file's as fetched. */
function sourcesOf(sheet: CSSStyleSheet): string[] {
  const owner = sheet.ownerNode as (Node & { textContent: string | null }) | null;
  if (owner?.nodeName === "STYLE") return owner.textContent ? [owner.textContent] : [];
  if (!sheet.href) return [];
  const text = fetched.get(sheet.href);
  if (text === undefined) void fetchSource(sheet.href);
  return text ? [text] : [];
}

// Each stylesheet text's blocks that may have lost something (they hold a var()), by how the browser reads them.
// The last few texts only: a hot reload makes a new one.
const indexes = new Map<string, Map<string, Run[]>>();
const INDEXES = 24;

function indexOf(css: string): Map<string, Run[]> {
  let index = indexes.get(css);
  if (index) return index;
  index = new Map();
  for (const run of runsOf(css)) {
    if (!/var\(/i.test(run.text)) continue;
    const key = keyOf(run.text);
    if (!hasLost(key)) continue;
    const list = index.get(key) ?? [];
    list.push(run);
    index.set(key, list);
  }
  if (indexes.size >= INDEXES) indexes.delete(indexes.keys().next().value as string);
  indexes.set(css, index);
  return index;
}

/** `rule` (any kind) as text, as written: its `cssText`, with each block that lost values written as the stylesheet has it. */
export function writtenRule(rule: CSSRule): string {
  const text = rule.cssText;
  if (!hasLost(text)) return text;
  const r = rule as CSSRule & { style?: CSSStyleDeclaration; cssRules?: CSSRuleList; selectorText?: string; keyText?: string };
  const children = Array.from(r.cssRules ?? [], (child) => writtenRule(child));
  if (r.style && isNestedDeclarations(r)) return writtenDeclarations(r.style);
  const head = text.trimStart().startsWith("@") || (!r.selectorText && !r.keyText) ? text.slice(0, text.indexOf("{")).trim() : (r.selectorText ?? r.keyText);
  if (r.style) return `${head} { ${[writtenDeclarations(r.style), ...children].filter(Boolean).join(" ")} }`;
  if (r.cssRules) return `${head} { ${children.join(" ")} }`;
  return text;
}

function isNestedDeclarations(rule: CSSRule & { selectorText?: string; keyText?: string }): boolean {
  return rule.constructor.name === "CSSNestedDeclarations" || (rule.selectorText === undefined && rule.keyText === undefined && !rule.cssText.trimStart().startsWith("@"));
}

/**
 * Remember what Pilot put in as `rule` (its whole text, `css`): its blocks read as written later, should CSSOM lose a
 * value of theirs (a copy of the project's rule, dom/excluded.ts, dom/forced.ts; see forgetWritten for what's taken
 * out of it after).
 */
export function rememberWritten(rule: CSSRule, css: string): void {
  const byKey = new Map<string, string>();
  for (const run of runsOf(css)) if (/var\(/i.test(run.text)) byKey.set(keyOf(run.text), run.text);
  if (!byKey.size) return;
  const visit = (r: CSSRule & { style?: CSSStyleDeclaration; cssRules?: CSSRuleList }) => {
    const text = r.style && byKey.get(r.style.cssText);
    if (r.style && text !== undefined) remembered.set(r.style, text);
    for (const child of Array.from(r.cssRules ?? [])) visit(child);
  };
  visit(rule);
}

/** After Pilot took `properties` out of `style` through CSSOM: what it remembers of the block, without them too. */
export function forgetWritten(style: CSSStyleDeclaration, properties: readonly string[]): void {
  const own = remembered.get(style);
  if (own === undefined) return;
  const next = withoutProperties(own, properties);
  if (next !== null && keyOf(next) === style.cssText) remembered.set(style, next);
  else remembered.delete(style);
}

/**
 * A block's declarations without `properties`, as written, or null when that can't be written (a var() shorthand
 * that sets one of them among others: then only CSSOM can take it out). Checked against the browser's own removal.
 */
export function withoutProperties(text: string, properties: readonly string[]): string | null {
  if (!properties.length) return text;
  const removed = new Set(properties.flatMap((p) => longhandsOf(p)));
  const out: string[] = [];
  for (const d of declarationsIn(text)) {
    const own = longhandsOf(d.name);
    const hit = own.filter((l) => removed.has(l));
    const priority = d.important ? " !important" : "";
    if (!hit.length) out.push(`${d.name}: ${d.value}${priority}`);
    else if (hit.length < own.length) {
      if (/var\(/i.test(d.value)) return null;
      const style = scratch();
      style.setProperty(d.name, d.value, d.important ? "important" : "");
      const values = own.map((l) => [l, style.getPropertyValue(l)] as const);
      for (const [l, value] of values) if (!removed.has(l) && value) out.push(`${l}: ${value}${priority}`);
    }
  }
  const result = out.length ? joined(out) : "";
  const reference = scratch();
  reference.cssText = text;
  for (const p of properties) reference.removeProperty(p);
  const expected = reference.cssText;
  return keyOf(result) === expected ? result : null;
}

/**
 * The value `style` declares for `name` (`property` itself, or one of the shorthands it comes from), with its
 * importance; null when it doesn't. CSSOM's reading, or, where it lost the value, the block's own text: the last
 * declaration there that sets `property` (an important one over the others), when it's `name` and sets all of it.
 */
export function declaredIn(style: CSSStyleDeclaration, name: string, property: string): { value: string; important: boolean } | null {
  const value = style.getPropertyValue(name);
  if (value.trim()) return { value, important: style.getPropertyPriority(name) === "important" };
  const text = style.cssText;
  if (!hasLost(text)) return null;
  const written = writtenText(style, text);
  if (written === null) return null;
  const owner = ownerOf(declarationsIn(written), property);
  return owner && owner.name === name ? { value: owner.value, important: owner.important } : null;
}

/** The declaration of `declarations` `property`'s value comes from, when one sets all of it. */
export function ownerOf(declarations: Declaration[], property: string): Declaration | null {
  const target = longhandsOf(property);
  let normal: Declaration | null = null;
  let important: Declaration | null = null;
  for (const d of declarations) {
    const own = d.name === property ? target : longhandsOf(d.name);
    if (!target.some((l) => own.includes(l))) continue;
    if (d.important) important = d;
    else normal = d;
  }
  const owner = important ?? normal;
  if (!owner) return null;
  const own = owner.name === property ? target : longhandsOf(owner.name);
  return target.every((l) => own.includes(l)) ? owner : null;
}

// Stylesheet files' text, fetched (by address: a hot reload gives a new one).
const fetched = new Map<string, string>();
const fetching = new Map<string, Promise<void>>();
const refetched = new Map<string, number>();

function sameOrigin(href: string): boolean {
  try {
    return new URL(href, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

function fetchSource(href: string): Promise<void> {
  const busy = fetching.get(href);
  if (busy) return busy;
  if (!sameOrigin(href) || typeof fetch !== "function") return Promise.resolve();
  // As a stylesheet: Vite's dev server gives a CSS file's address fetched plainly as a JavaScript module.
  const done = fetch(href, { headers: { Accept: "text/css,*/*;q=0.1" } })
    .then((response) => (response.ok && /\btext\/css\b/i.test(response.headers.get("content-type") ?? "") ? response.text() : ""))
    .then(
      (text) => void fetched.set(href, text),
      () => void fetched.set(href, ""),
    )
    .finally(() => fetching.delete(href));
  fetching.set(href, done);
  return done;
}

/** The file fetched again, at most every few seconds: a stylesheet that changed under the same address. */
function refetch(href: string) {
  const now = Date.now();
  if (now - (refetched.get(href) ?? 0) < 3000 || fetching.has(href)) return;
  refetched.set(href, now);
  fetched.delete(href);
  void fetchSource(href);
}

/**
 * The text of the page's stylesheet files (`<link>`, `@import`) from its own origin, fetched if it isn't yet, so what
 * CSSOM lost in them can be read (see above). Waited for before Pilot copies the page; a second at most.
 */
export async function loadWrittenSources(doc: Document = document): Promise<void> {
  const hrefs = new Set<string>();
  const visit = (sheet: CSSStyleSheet) => {
    if (sheet.href && sheet.ownerNode?.nodeName !== "STYLE" && !fetched.has(sheet.href)) hrefs.add(sheet.href);
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      return;
    }
    for (const rule of Array.from(rules)) {
      const imported = (rule as CSSRule & { styleSheet?: CSSStyleSheet | null }).styleSheet;
      if (imported) visit(imported);
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) visit(sheet);
  if (!hrefs.size) return;
  const all = Promise.all([...hrefs].map((href) => fetchSource(href)));
  await Promise.race([all, new Promise((r) => setTimeout(r, 1000))]);
}
