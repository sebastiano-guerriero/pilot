import { type CheckProblem, problemKey } from "../edits/variants.ts";
import { backdrop, contrast } from "./a11y.ts";
import { labelOf } from "./widths.ts";

/**
 * Pilot's review of what an agent made (a comment that asks for something, a version): the craft mistakes that
 * make a design look careless, measured in the browser, not taste. Each is objective and conservative, so a design
 * that passes isn't told how to look:
 *
 * - lines too long to read (past LONG_LINE characters);
 * - a heading whose last line is one word;
 * - edges almost aligned (1–3px apart), which reads as a mistake;
 * - a heading no larger or bolder than the text around it;
 * - more font sizes than one component needs (past MAX_SIZES);
 * - text pressed against the edge of its box (under CRAMPED px);
 * - text contrast under WCAG's minimum, in the scheme shown.
 *
 * Measured on `root` and what's inside it, in its own document (the live page, or a copy of it). Only what the agent
 * added counts: the caller compares with the page as the designer left it (compareProblems), so their own choices,
 * and what the page already had, never come back.
 */

/** Characters per line past which a text is hard to read (comfortable: 45–75). */
const LONG_LINE = 90;
/** Different font sizes in one component past which it reads as unplanned. */
const MAX_SIZES = 6;
/** How close text may come to its box's edge, in px. */
const CRAMPED = 4;
/** Elements looked at, at most. */
const MAX_ELEMENTS = 1500;
/** Problems kept, at most: the first of each kind first. */
const MAX_PROBLEMS = 12;

export function craftProblems(root: Element): CheckProblem[] {
  const win = root.ownerDocument.defaultView;
  if (!win) return [];
  const elements = [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)].filter((el) => shown(el, win));
  const texts = elements.filter(ownText);
  const found: Array<{ kind: string; text: string }> = [];
  const add = (kind: string, text: string) => found.push({ kind, text });
  const label = (el: Element) => labelOf(el, el === root);

  // Lines too long.
  for (const el of texts) {
    if (!isParagraph(el, win)) continue;
    const perLine = charsPerLine(el);
    if (perLine && perLine > LONG_LINE)
      add("long", `${label(el)}: lines of about ${Math.round(perLine)} characters, hard to read; keep it under about 75 a line (a max-width in \`ch\`, or a narrower column).`);
  }

  // A heading's last line, one word.
  for (const el of texts) {
    if (!isHeading(el, win)) continue;
    const word = lonelyWord(el);
    if (word) add("lonely", `${label(el)}: its last line is one word ("${word}"); balance its lines (\`text-wrap: balance\`) or change its width.`);
  }

  // Edges almost aligned.
  for (const el of elements) {
    const near = nearlyAligned(el, win);
    if (near) add("aligned", `${label(el)}: the left edges of ${near.a} and ${near.b} inside it are ${near.gap}px apart, almost aligned; line them up.`);
  }

  // A heading that doesn't stand out.
  const body = bodyText(texts, win);
  if (body)
    for (const el of texts) {
      if (!isHeading(el, win)) continue;
      const cs = win.getComputedStyle(el);
      const size = Number.parseFloat(cs.fontSize);
      const weight = weightOf(cs.fontWeight);
      if (size < body.size * 1.1 && weight < body.weight + 200)
        add("heading", `${label(el)}: a heading no larger or bolder than the text around it (${px(size)}, weight ${weight}; the text: ${px(body.size)}, ${body.weight}); make it stand out.`);
    }

  // Too many font sizes.
  const sizes = [...new Set(texts.map((el) => Math.round(Number.parseFloat(win.getComputedStyle(el).fontSize) * 2) / 2))].sort((a, b) => a - b);
  if (sizes.length > MAX_SIZES)
    add("sizes", `${label(root)}: ${sizes.length} font sizes inside it (${sizes.map(px).join(", ")}); fewer, from one scale, read as planned.`);

  // Text pressed against its box's edge.
  for (const el of texts) {
    const gap = edgeGap(el, win);
    if (gap !== null && gap < CRAMPED) add("cramped", `${label(el)}: its text is ${Math.max(0, Math.round(gap))}px from the edge of its box; give it room (padding).`);
  }

  // Contrast, as the page shows it now.
  for (const p of contrast(root, "")) add("contrast", p.text);

  // The first of each kind first, so one kind can't fill the list.
  const kinds = [...new Set(found.map((f) => f.kind))];
  const ordered = [...kinds.map((k) => found.find((f) => f.kind === k) as { kind: string; text: string }), ...found.filter((f, i) => found.findIndex((g) => g.kind === f.kind) !== i)];
  return ordered.slice(0, MAX_PROBLEMS).map((f) => ({ key: problemKey(`craft:${f.kind}`, f.text), text: f.text }));
}

/** A computed font weight as a number (`bold`: 700). */
function weightOf(value: string): number {
  if (value === "bold") return 700;
  return Number.parseInt(value, 10) || 400;
}

const px = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}px`;

/** On screen: rendered, visible. */
function shown(el: Element, win: Window): boolean {
  if (!el.getClientRects().length) return false;
  const visibility = win.getComputedStyle(el).visibility;
  return visibility !== "hidden" && visibility !== "collapse";
}

/** Has words of its own (a text node with something in it). */
function ownText(el: Element): boolean {
  return Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.nodeValue ?? "").trim());
}

const BLOCK = /^(block|flex|grid|table|list-item|flow-root)/;

/** Running text: a block of its own, nothing block-level inside (a card's not one; its paragraph is). */
function isParagraph(el: Element, win: Window): boolean {
  if (!BLOCK.test(win.getComputedStyle(el).display)) return false;
  if (/^(h[1-6]|button|a|label|input|select|textarea|summary|code|pre)$/i.test(el.localName)) return false;
  return !Array.from(el.children).some((c) => BLOCK.test(win.getComputedStyle(c).display));
}

/** A heading: a heading tag or role, or a block of large text (20px and up). */
function isHeading(el: Element, win: Window): boolean {
  if (/^h[1-6]$/i.test(el.localName) || el.getAttribute("role") === "heading") return true;
  const cs = win.getComputedStyle(el);
  return BLOCK.test(cs.display) && Number.parseFloat(cs.fontSize) >= 20 && !/^(button|a|label)$/i.test(el.localName);
}

/** The lines of `el`'s text, as boxes: one per line (its inline pieces on a line merged). */
export function lineBoxes(rects: readonly { top: number; bottom: number; left: number; right: number }[]): Array<{ top: number; left: number; right: number }> {
  const lines: Array<{ top: number; bottom: number; left: number; right: number }> = [];
  for (const r of rects) {
    if (r.right - r.left < 1) continue;
    const mid = (r.top + r.bottom) / 2;
    const line = lines.find((l) => mid >= l.top && mid <= l.bottom);
    if (line) {
      line.left = Math.min(line.left, r.left);
      line.right = Math.max(line.right, r.right);
    } else lines.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
  }
  return lines.sort((a, b) => a.top - b.top);
}

function textRects(el: Element): DOMRect[] {
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  return typeof range.getClientRects === "function" ? Array.from(range.getClientRects()) : [];
}

/**
 * About how many characters a full line of `el` holds: its characters over its lines, the last counted by how full
 * it is. Null under two lines (a short text can't be too long a line).
 */
function charsPerLine(el: Element): number | null {
  const lines = lineBoxes(textRects(el));
  if (lines.length < 2) return null;
  const widest = Math.max(...lines.map((l) => l.right - l.left));
  const last = lines.at(-1) as { left: number; right: number };
  const chars = (el.textContent ?? "").replace(/\s+/g, " ").trim().length;
  return widest > 0 ? chars / (lines.length - 1 + (last.right - last.left) / widest) : null;
}

/** The word alone on a multi-line text's last line, if one is. */
function lonelyWord(el: Element): string | null {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const words: Array<{ node: Text; start: number; end: number }> = [];
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null)
    for (const m of (n.nodeValue ?? "").matchAll(/\S+/g)) words.push({ node: n, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  if (words.length < 3) return null;
  const topOf = (w: { node: Text; start: number; end: number }) => {
    const range = doc.createRange();
    range.setStart(w.node, w.start);
    range.setEnd(w.node, w.end);
    const r = typeof range.getClientRects === "function" ? range.getClientRects()[0] : undefined;
    return r ? (r.top + r.bottom) / 2 : null;
  };
  const first = words[0] ? topOf(words[0]) : null;
  const before = words.at(-2) ? topOf(words.at(-2) as (typeof words)[number]) : null;
  const last = words.at(-1) ? topOf(words.at(-1) as (typeof words)[number]) : null;
  if (first === null || before === null || last === null || last - first < 4) return null;
  const word = words.at(-1);
  return last - before > 4 && word ? (word.node.nodeValue ?? "").slice(word.start, word.end) : null;
}

/**
 * Children of `el` stacked in a column, left-aligned, whose left edges (their text's, for text) are 1–3px apart: two
 * labels for them and the gap, else null.
 */
function nearlyAligned(el: Element, win: Window): { a: string; b: string; gap: number } | null {
  const children = Array.from(el.children).filter((c) => shown(c, win) && win.getComputedStyle(c).position !== "absolute" && win.getComputedStyle(c).position !== "fixed");
  if (children.length < 2) return null;
  const boxes = children.map((c) => c.getBoundingClientRect());
  // A column: each below the one before.
  if (boxes.some((b, i) => i > 0 && b.top < (boxes[i - 1] as DOMRect).bottom - 1)) return null;
  if (!/^(start|left|-webkit-left)$/.test(win.getComputedStyle(el).textAlign)) return null;
  const lefts = children.map((c, i) => {
    const first = ownText(c) ? lineBoxes(textRects(c))[0] : undefined;
    return first ? first.left : (boxes[i] as DOMRect).left;
  });
  for (let i = 1; i < lefts.length; i++)
    for (let j = 0; j < i; j++) {
      const gap = Math.abs((lefts[i] as number) - (lefts[j] as number));
      if (gap > 0.5 && gap <= 3) return { a: labelOf(children[j] as Element, false), b: labelOf(children[i] as Element, false), gap: Math.round(gap) };
    }
  return null;
}

/** The text most of the words are in, outside headings: its size and weight. Null with too little text to say. */
function bodyText(texts: readonly Element[], win: Window): { size: number; weight: number } | null {
  const by = new Map<string, number>();
  for (const el of texts) {
    if (isHeading(el, win)) continue;
    const cs = win.getComputedStyle(el);
    const key = `${Number.parseFloat(cs.fontSize)}|${weightOf(cs.fontWeight)}`;
    by.set(key, (by.get(key) ?? 0) + (el.textContent ?? "").trim().length);
  }
  const [key, chars] = [...by].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!key || (chars ?? 0) < 40) return null;
  const [size, weight] = key.split("|").map(Number);
  return { size: size as number, weight: weight as number };
}

/**
 * How close `el`'s text comes to its box's left or right edge, for a box you can see (a background unlike what's
 * behind it, or a border), in px. Null when it has no such box, or isn't a block (a highlighted word is meant to).
 */
function edgeGap(el: Element, win: Window): number | null {
  const cs = win.getComputedStyle(el);
  if (cs.display.startsWith("inline") && !/^inline-(block|flex|grid)/.test(cs.display)) return null;
  if (/^(input|select|textarea)$/i.test(el.localName)) return null;
  const border = (side: "Left" | "Right") => (cs[`border${side}Style`] !== "none" ? Number.parseFloat(cs[`border${side}Width`]) || 0 : 0);
  const own = backdrop(el);
  const behind = el.parentElement ? backdrop(el.parentElement) : null;
  // Channels 0–1: a fill you can tell from what's behind it.
  const filled = !!own && !!behind && (Math.abs(own.r - behind.r) > 0.03 || Math.abs(own.g - behind.g) > 0.03 || Math.abs(own.b - behind.b) > 0.03);
  if (!filled && !border("Left") && !border("Right")) return null;
  const lines = lineBoxes(textRects(el));
  if (!lines.length) return null;
  const box = el.getBoundingClientRect();
  const left = Math.min(...lines.map((l) => l.left)) - (box.left + border("Left"));
  const right = box.right - border("Right") - Math.max(...lines.map((l) => l.right));
  return Math.min(left, right);
}
