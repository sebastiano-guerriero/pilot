import { type Rgb, colorOf, hexOf } from "../css/colorSpace.ts";
import { schemeToken } from "../dom/scheme.ts";
import { writtenDeclarations } from "../dom/written.ts";
import { inFrame, labelOf } from "./widths.ts";

/**
 * Pilot's accessibility audit (pilot-make-accessible): what it can measure
 * about an element and what's inside it, in its copy of the page (scripts
 * off: the page itself never changes), the code as it is (Pilot's previews
 * left out):
 *
 * - **Contrast** of each text against what's really behind it (its
 *   backgrounds composited up to the page), WCAG AA: 4.5:1, 3:1 for large
 *   text; in the project's dark mode too when it's a class or an attribute on
 *   the root. Behind a background image or gradient it can't be told: left out.
 * - **Names** of controls (links, buttons, fields, ARIA roles) and images: the
 *   accessible name as a screen reader computes it, simplified; a field with
 *   only a placeholder; an image without `alt` (not one the designer gave it
 *   in Pilot, not in the code yet: theirs to make, `alt=""` included).
 * - **Focus**: a visible change when it's focused (the browser's ring, or the
 *   project's focus style), for everything that can be tabbed to.
 * - **Tap targets** on a phone: 24×24px at least, unless it's a link in a
 *   sentence or nothing else is within 24px (WCAG 2.2's target size).
 * - **Motion**: animations with no `prefers-reduced-motion` rule for them.
 *
 * And the layout: every element's box at each width, to tell, after the job,
 * that the fixes moved or resized nothing (the designer's layout is theirs).
 */

/** One problem: its key (kind and element, the same before and after) and how it reads. */
export interface A11yProblem {
  key: string;
  text: string;
}

/** Every element's box at each width (by its place in the element: `div:1/p:2`), rounded. */
export type Boxes = Record<string, Record<string, [number, number, number, number]>>;

export interface AuditResult {
  problems: A11yProblem[];
  /** What it checked, for the agent and the designer. */
  tested: string;
  boxes: Boxes;
  /** How each place in `boxes` reads (`` `p.lead` "Six things…" ``), for what moved. */
  labels: Record<string, string>;
}

const MAX_ELEMENTS = 300;
const PHONE = 375;
const MIN_TARGET = 24;

/** The audit of `selector` (see the module's comment): its problems at the designer's width, tap targets on a phone, and the boxes at `widths`. */
export async function auditAccessibility(
  url: string,
  selector: string,
  widths: readonly number[],
  designerWidth: number,
  /** Images whose `alt` the designer gave in Pilot (their selectors), not in the code yet: not flagged. */
  altGiven: readonly string[] = [],
  /** A prepared copy of the page (a version's, pilot-variants) instead of the page as it is. */
  html?: string,
): Promise<AuditResult | null> {
  // The project's dark mode as a token on the root, read on the page (the copy has the same stylesheets).
  const dark = schemeToken("dark");
  const light = schemeToken("light");
  return inFrame(url, selector, async (doc, at) => {
    if (!doc.querySelector(selector)) return null;
    const problems: A11yProblem[] = [];
    const add = (p: A11yProblem) => {
      if (!problems.some((q) => q.key === p.key)) problems.push(p);
    };
    const root = () => doc.querySelector(selector) as Element;

    // The layout, at every width.
    const boxes: Boxes = {};
    for (const width of [...new Set([...widths, PHONE, designerWidth])].sort((a, b) => a - b)) {
      await at(width);
      boxes[String(width)] = boxesOf(root());
    }

    await at(designerWidth);
    const lightProblems = contrast(root(), "");
    for (const p of lightProblems) add(p);
    const schemes: string[] = [];
    if (dark && setScheme(doc, dark, light)) {
      schemes.push("light and dark");
      await at(designerWidth);
      // The same colors in both: said once.
      const said = new Set(lightProblems.map((p) => p.text));
      for (const p of contrast(root(), "dark")) if (!said.has(p.text.replace(/^In dark mode, /, ""))) add(p);
      setScheme(doc, light, dark);
      await at(designerWidth);
    }
    for (const p of names(root(), altGiven)) add(p);
    for (const p of focus(root(), doc)) add(p);
    for (const p of motion(root(), doc)) add(p);
    await at(PHONE);
    for (const p of targets(root())) add(p);

    const scheme = schemes.length ? ` (${schemes[0]})` : "";
    return {
      problems,
      tested: `text contrast${scheme}, names of controls, images and fields, visible focus, tap targets on a phone, motion; the layout at ${Object.keys(boxes).join(", ")}px`,
      boxes,
      labels: boxLabels(root()),
    };
  }, html);
}

/** What moved or resized between two audits' boxes (`` `p.lead` at 375px: 343×48 → 343×72 ``), 12 at most. */
export function layoutChanges(before: Boxes, after: Boxes, labels?: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [width, boxes] of Object.entries(before)) {
    const now = after[width];
    if (!now) continue;
    for (const [key, [x, y, w, h]] of Object.entries(boxes)) {
      const b = now[key];
      const name = labels?.[key] ?? `\`${key}\``;
      if (!b) {
        out.push(`At ${width}px, ${name} isn't there anymore (or moved in the structure).`);
        continue;
      }
      const [x2, y2, w2, h2] = b;
      const resized = Math.abs(w - w2) > 1 || Math.abs(h - h2) > 1;
      const moved = Math.abs(x - x2) > 1 || Math.abs(y - y2) > 1;
      if (resized) out.push(`At ${width}px, ${name} changed size: ${w}×${h} → ${w2}×${h2}.`);
      else if (moved) out.push(`At ${width}px, ${name} moved by ${Math.round(x2 - x)}, ${Math.round(y2 - y)}px.`);
    }
  }
  // The outermost change says it: an element resized moves what follows it.
  return out.slice(0, 12);
}

// The layout

/** An element's place in `root`: each step its tag and which of its kind it is among its siblings (an element added of another kind moves nothing). */
export function pathOf(el: Element, root: Element): string {
  const steps: string[] = [];
  for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
    const parent = e.parentElement;
    const same = parent ? Array.from(parent.children).filter((c) => c.tagName === e?.tagName) : [e];
    steps.unshift(`${e.tagName.toLowerCase()}:${same.indexOf(e)}`);
  }
  return steps.join("/") || ".";
}

function boxesOf(root: Element): Record<string, [number, number, number, number]> {
  const out: Record<string, [number, number, number, number]> = {};
  const win = root.ownerDocument.defaultView as Window;
  for (const el of [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)]) {
    if (!el.getClientRects().length || win.getComputedStyle(el).display === "contents") continue;
    const r = el.getBoundingClientRect();
    // Visually hidden (sr-only): takes no space.
    if (r.width <= 1 && r.height <= 1) continue;
    out[pathOf(el, root)] = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  }
  return out;
}

/** The labels of an element's places (for layoutChanges), from a document laid out now. */
export function boxLabels(root: Element): Record<string, string> {
  const out: Record<string, string> = {};
  for (const el of [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)]) out[pathOf(el, root)] = labelOf(el, el === root);
  return out;
}

// Contrast

/** Relative luminance (WCAG). */
function luminance({ r, g, b }: Rgb): number {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** `top` over `bottom`, by `alpha`. */
function over(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return { r: top.r * alpha + bottom.r * (1 - alpha), g: top.g * alpha + bottom.g * (1 - alpha), b: top.b * alpha + bottom.b * (1 - alpha) };
}

/** What's behind `el`'s text: its backgrounds and its ancestors', composited on the page's white; null behind an image or gradient. */
export function backdrop(el: Element): Rgb | null {
  const win = el.ownerDocument.defaultView as Window;
  const layers: Array<{ rgb: Rgb; alpha: number }> = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    const cs = win.getComputedStyle(e);
    if (cs.backgroundImage !== "none") return null;
    const c = colorOf(cs.backgroundColor);
    if (c && c.alpha > 0) {
      layers.push(c);
      if (c.alpha >= 1) break;
    }
  }
  let rgb: Rgb = { r: 1, g: 1, b: 1 };
  for (const layer of layers.reverse()) rgb = over(layer.rgb, layer.alpha, rgb);
  return rgb;
}

/** Elements showing text of their own (a text node directly in them). */
function texts(root: Element): Element[] {
  return [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)].filter((el) =>
    Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.nodeValue ?? "").trim()),
  );
}

export function contrast(root: Element, scheme: "" | "dark"): A11yProblem[] {
  const out: A11yProblem[] = [];
  const win = root.ownerDocument.defaultView as Window;
  for (const el of texts(root)) {
    const cs = win.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!el.getClientRects().length || cs.visibility !== "visible" || r.width <= 1 || r.height <= 1) continue;
    const fg = colorOf(cs.color);
    const bg = backdrop(el);
    if (!fg || !bg || fg.alpha === 0) continue;
    let opacity = 1;
    for (let e: Element | null = el; e; e = e.parentElement) opacity *= Number.parseFloat(win.getComputedStyle(e).opacity) || 1;
    const shown = over(fg.rgb, fg.alpha * opacity, bg);
    const size = Number.parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number.parseInt(cs.fontWeight, 10) >= 700);
    const needed = large ? 3 : 4.5;
    const got = ratio(shown, bg);
    if (got + 0.005 >= needed) continue;
    const where = scheme ? "In dark mode, " : "";
    out.push({
      key: `contrast:${scheme}:${pathOf(el, root)}`,
      text: `${where}${labelOf(el, el === root)}'s text has a contrast of ${got.toFixed(1)}:1 (${hexOf(shown)} on ${hexOf(bg)}); it needs ${needed}:1${large ? " (large text)" : ""}.`,
    });
  }
  return out;
}

/** Switch the copy's root to the scheme `on` marks (and off the one `off` marks); false when the tokens can't be set. */
function setScheme(doc: Document, on: string | null, off: string | null): boolean {
  const html = doc.documentElement;
  const apply = (token: string | null, add: boolean): boolean => {
    if (!token) return true;
    const cls = /^\.([\w-]+)$/.exec(token);
    if (cls) {
      html.classList.toggle(cls[1] as string, add);
      return true;
    }
    const attr = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(token);
    if (attr) {
      if (add) html.setAttribute(attr[1] as string, attr[2] ?? "");
      else html.removeAttribute(attr[1] as string);
      return true;
    }
    return false;
  };
  return apply(off, false) && apply(on, true);
}

// Names

const ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "tab", "menuitem", "option", "combobox", "slider", "textbox", "searchbox"]);

/** Controls: what can be clicked, typed in or picked. */
function controls(root: Element): HTMLElement[] {
  return [root, ...Array.from(root.querySelectorAll("*"))].filter((el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === "a") return el.hasAttribute("href");
    if (tag === "input") return (el as HTMLInputElement).type !== "hidden";
    return ["button", "select", "textarea", "summary"].includes(tag) || ROLES.has(el.getAttribute("role") ?? "");
  }) as HTMLElement[];
}

/** The text a screen reader reads for `el`'s content: its text and its images' `alt`, without what's `aria-hidden`. */
function contentName(el: Element): string {
  if (el.getAttribute("aria-hidden") === "true") return "";
  if (el.tagName === "IMG") return el.getAttribute("alt") ?? "";
  const label = el.getAttribute("aria-label");
  if (label?.trim()) return label;
  let out = "";
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE) out += n.nodeValue ?? "";
    else if (n.nodeType === Node.ELEMENT_NODE) out += ` ${contentName(n as Element)} `;
  }
  if (!out.trim() && el.tagName.toLowerCase() === "svg") out = el.querySelector("title")?.textContent ?? "";
  return out;
}

/** An element's accessible name, simplified (labelledby, label, the field's `<label>`, content, title, value). */
function nameOf(el: HTMLElement): string {
  const doc = el.ownerDocument;
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const text = by
      .split(/\s+/)
      .map((id) => doc.getElementById(id)?.textContent ?? "")
      .join(" ");
    if (text.trim()) return text;
  }
  const label = el.getAttribute("aria-label");
  if (label?.trim()) return label;
  const tag = el.tagName.toLowerCase();
  if (["input", "select", "textarea"].includes(tag)) {
    const input = el as HTMLInputElement;
    if (["button", "submit", "reset"].includes(input.type)) return input.value || (input.type === "submit" ? "Submit" : "");
    if (input.type === "image") return input.alt;
    const fromLabels = Array.from(input.labels ?? [])
      .map((l) => l.textContent ?? "")
      .join(" ");
    if (fromLabels.trim()) return fromLabels;
    return el.getAttribute("title") ?? "";
  }
  const content = contentName(el);
  if (content.trim()) return content;
  return el.getAttribute("title") ?? "";
}

/** The names problems (exported for tests); not an image in `altGiven`, whose `alt` the designer gave in Pilot. */
export function names(root: Element, altGiven: readonly string[] = []): A11yProblem[] {
  const given = new Set(altGiven.flatMap((selector) => matching(root.ownerDocument, selector)));
  const out: A11yProblem[] = [];
  for (const el of controls(root)) {
    if (!el.getClientRects().length) continue;
    const label = labelOf(el, el === root);
    if (nameOf(el).trim()) continue;
    const tag = el.tagName.toLowerCase();
    const field = ["input", "select", "textarea"].includes(tag);
    const placeholder = el.getAttribute("placeholder");
    out.push({
      key: `name:${pathOf(el, root)}`,
      text: field
        ? placeholder
          ? `${label} has only a placeholder ("${placeholder}"), no label: screen readers may not say what it's for, and it's gone once typed in.`
          : `${label} has no label: screen readers can't say what it's for.`
        : `${label} has no accessible name: screen readers say just "${tag === "a" ? "link" : "button"}".`,
    });
  }
  for (const img of [root, ...Array.from(root.querySelectorAll("img"))].filter((e) => e.tagName === "IMG")) {
    if (given.has(img) || img.hasAttribute("alt") || img.getAttribute("aria-hidden") === "true" || ["presentation", "none"].includes(img.getAttribute("role") ?? "")) continue;
    // Which image, by its file (`hero.jpg`): its label alone can't tell an image apart.
    const file = imageFile(img.getAttribute("src") ?? "");
    out.push({
      key: `alt:${pathOf(img, root)}`,
      text: `${labelOf(img, img === root)}${file ? `, \`${file}\`,` : ""} has no \`alt\`: describe it, or \`alt=""\` if it's decorative.`,
    });
  }
  return out;
}

function matching(doc: Document, selector: string): Element[] {
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}

/** An image's file name from its `src` (`/images/hero.jpg?v=2` → `hero.jpg`); none for a `data:` one. */
export function imageFile(src: string): string {
  if (!src || src.startsWith("data:")) return "";
  const path = src.split(/[?#]/)[0] ?? "";
  const name = path.split("/").pop() ?? "";
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

// Focus

/** What can be tabbed to: controls not disabled, and `tabindex` 0 or more. */
function focusables(root: Element): HTMLElement[] {
  const all = [root, ...Array.from(root.querySelectorAll("*"))] as HTMLElement[];
  const native = new Set(controls(root).filter((el) => !el.getAttribute("role") || ["a", "button", "input", "select", "textarea", "summary"].includes(el.tagName.toLowerCase())));
  return all.filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    const tabindex = el.getAttribute("tabindex");
    if (tabindex !== null) return Number.parseInt(tabindex, 10) >= 0;
    return native.has(el);
  });
}

/**
 * What the page's rules do to `el`'s focus: whether they take the browser's focus ring away (`outline: none`,
 * Tailwind's `outline-none` or `outline-hidden`, `focus:outline-none`, `*:focus { outline: 0 }`), and whether a
 * `:focus` or `:focus-visible` rule gives it a style that shows (a ring, a shadow, a border, a background, an
 * outline). Read from the rules: a hidden frame never has the keyboard's focus, so the browser's own ring can't be
 * seen there by focusing it.
 */
function focusRules(el: Element, doc: Document): { removed: boolean; shown: boolean } {
  let removed = false;
  let shown = false;
  const matches = (selector: string) => {
    try {
      return el.matches(selector);
    } catch {
      return false;
    }
  };
  const removes = (text: string) => /outline(?:-style)?:\s*none|outline:\s*(?:0|0px)(?:;|$)|outline:\s*[^;]*transparent|outline-color:\s*transparent|outline-width:\s*0/.test(text);
  const shows = (text: string) =>
    /box-shadow|--tw-ring|--tw-shadow|border|background|text-decoration|(?:^|;\s*)color:/.test(text) || (/outline/.test(text) && !removes(text));
  const visit = (rules: CSSRuleList, parent?: string): void => {
    for (const rule of Array.from(rules)) {
      const r = rule as CSSRule & { selectorText?: string; cssRules?: CSSRuleList; style?: CSSStyleDeclaration };
      // A nested rule (`&:focus-visible`) under its parent's selector.
      const selectorText = r.selectorText && parent && r.selectorText.includes("&") ? r.selectorText.replace(/&/g, parent) : r.selectorText;
      const text = r.style ? writtenDeclarations(r.style) : "";
      const own = selectorText ?? parent;
      if (own && text) {
        for (const selector of own.split(/,(?![^(]*\))/)) {
          // Not a class's escaped colon (`.focus\:outline-none`).
          const focused = /(?<!\\):focus(?:-visible)?(?![\w-])/.test(selector);
          if (!matches(selector.replace(/(?<!\\):focus(?:-visible|-within)?/g, "").trim() || "*")) continue;
          // Within: about an ancestor's focus, not this element's.
          if (/(?<!\\):focus-within/.test(selector) && !focused) continue;
          if (removes(text)) removed = true;
          if (focused && shows(text)) shown = true;
        }
      }
      if (r.cssRules?.length) visit(r.cssRules, selectorText ?? parent);
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      // Another origin's.
    }
  }
  return { removed, shown };
}

function focus(root: Element, doc: Document): A11yProblem[] {
  const out: A11yProblem[] = [];
  for (const el of focusables(root)) {
    if (!el.getClientRects().length) continue;
    // The browser's ring shows unless the page takes it away; taken away, a focus style of its own must show.
    const { removed, shown } = focusRules(el, doc);
    if (!removed || shown) continue;
    out.push({ key: `focus:${pathOf(el, root)}`, text: `${labelOf(el, el === root)} shows no focus style (its outline is removed, nothing replaces it): keyboard users can't see when they're on it.` });
  }
  return out;
}

// Tap targets

/**
 * Where a control can be tapped: its box, grown by a positioned pseudo-element over it (`after:absolute
 * after:-inset-2`: the hit area made bigger without changing its look, as the prompt asks).
 */
function hitArea(el: Element): DOMRect {
  const r = el.getBoundingClientRect();
  const win = el.ownerDocument.defaultView as Window;
  let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
  for (const pseudo of ["::before", "::after"]) {
    const cs = win.getComputedStyle(el, pseudo);
    if (cs.content === "none" || cs.content === "normal" || cs.position !== "absolute") continue;
    const px = (v: string) => (v.endsWith("px") ? Number.parseFloat(v) : Number.NaN);
    const [t, rt, b, l] = [px(cs.top), px(cs.right), px(cs.bottom), px(cs.left)];
    if (Number.isFinite(l)) left = Math.min(left, r.left + l);
    if (Number.isFinite(t)) top = Math.min(top, r.top + t);
    if (Number.isFinite(rt)) right = Math.max(right, r.right - rt);
    if (Number.isFinite(b)) bottom = Math.max(bottom, r.bottom - b);
  }
  return new DOMRect(left, top, right - left, bottom - top);
}

function targets(root: Element): A11yProblem[] {
  const out: A11yProblem[] = [];
  const all = controls(root).filter((el) => el.getClientRects().length);
  const win = root.ownerDocument.defaultView as Window;
  const rects = new Map(all.map((el) => [el, hitArea(el)]));
  for (const el of all) {
    const r = rects.get(el) as DOMRect;
    if (r.width >= MIN_TARGET && r.height >= MIN_TARGET) continue;
    // A link in a sentence: exempt.
    const parent = el.parentElement;
    if (win.getComputedStyle(el).display === "inline" && parent && (parent.textContent ?? "").trim().length > (el.textContent ?? "").trim().length + 1) continue;
    // WCAG 2.2's spacing: a 24px circle on its middle touches no other target, nor another small one's circle.
    const center = (q: DOMRect) => ({ x: q.left + q.width / 2, y: q.top + q.height / 2 });
    const small = (q: DOMRect) => q.width < MIN_TARGET || q.height < MIN_TARGET;
    const c = center(r);
    const crowded = all.some((other) => {
      if (other === el || other.contains(el) || el.contains(other)) return false;
      const o = rects.get(other) as DOMRect;
      const nearest = Math.hypot(Math.max(o.left - c.x, 0, c.x - o.right), Math.max(o.top - c.y, 0, c.y - o.bottom));
      if (nearest < MIN_TARGET / 2) return true;
      const oc = center(o);
      return small(o) && Math.hypot(oc.x - c.x, oc.y - c.y) < MIN_TARGET;
    });
    if (!crowded) continue;
    out.push({
      key: `target:${pathOf(el, root)}`,
      text: `${labelOf(el, el === root)} is a ${Math.round(r.width)}×${Math.round(r.height)}px tap target on a phone, next to others: it needs 24×24px (its hit area, not its look).`,
    });
  }
  return out;
}

// Motion

/**
 * Whether a `prefers-reduced-motion` rule of the page's applies to `el`: one in such a media query, or such a
 * query nested in a rule for it (Tailwind v4's `motion-safe:animate-spin`: `.x { @media (…: no-preference) { … } }`).
 */
function reducedMotionRule(el: Element, doc: Document): boolean {
  const matches = (selector: string) => {
    try {
      // A pseudo-element at its end left out (not a class's escaped colon: `.motion-safe\:animate-spin`).
      return el.matches(selector.replace(/(?<!\\)::?(?:before|after|placeholder|marker|selection|backdrop|first-line|first-letter)$/, "") || "*");
    } catch {
      return false;
    }
  };
  const visit = (rules: CSSRuleList, inside: boolean, parent?: string): boolean => {
    for (const rule of Array.from(rules)) {
      const r = rule as CSSRule & { selectorText?: string; cssRules?: CSSRuleList; conditionText?: string };
      const here = inside || /prefers-reduced-motion/.test(r.conditionText ?? "");
      const selector = r.selectorText && parent && r.selectorText.includes("&") ? r.selectorText.replace(/&/g, parent) : (r.selectorText ?? parent);
      if (here && selector && matches(selector)) return true;
      if (r.cssRules?.length && visit(r.cssRules, here, selector)) return true;
    }
    return false;
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      if (visit(sheet.cssRules, false)) return true;
    } catch {
      // Another origin's.
    }
  }
  return false;
}

function motion(root: Element, doc: Document): A11yProblem[] {
  const out: A11yProblem[] = [];
  const win = doc.defaultView as Window;
  for (const el of [root, ...Array.from(root.querySelectorAll("*")).slice(0, MAX_ELEMENTS - 1)]) {
    const cs = win.getComputedStyle(el);
    if (!cs.animationName || cs.animationName === "none") continue;
    if (reducedMotionRule(el, doc)) continue;
    const forever = cs.animationIterationCount.includes("infinite");
    out.push({
      key: `motion:${pathOf(el, root)}`,
      text: `${labelOf(el, el === root)} animates (\`${cs.animationName}\`${forever ? ", forever" : ""}) with nothing for people who ask for reduced motion.`,
    });
  }
  return out;
}
