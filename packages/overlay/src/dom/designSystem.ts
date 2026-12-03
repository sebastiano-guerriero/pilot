import type { ElementTarget, ProjectTheme, Variant } from "@pilot/protocol";
import { isPilotSheet } from "./preview.ts";
import { allTokens } from "./tokens.ts";

/**
 * Pilot's check of a version's values against the project's design system (pilot-variants): the prompt asks for its
 * tokens, and this says where a version didn't use them. A value is the system's when:
 * - it uses tokens (`var(--…)`), each one the project's: the page's variables, its token files', the theme the runner
 *   found (ProjectTheme: a Tailwind project's `@theme`, the page outputting only what it uses), or, in a Tailwind
 *   project, one of Tailwind's default names (its palette, its shadows);
 * - or, a plain value, it comes out the same as one of those tokens or as a value the page's own CSS already uses for
 *   that kind of property (a color as any color, at any opacity: Tailwind's `brand-500/10` is the system's; a radius
 *   as any radius), compared as the browser computes them; a
 *   spacing on the project's spacing step (`--spacing`, half steps too) is the system's as well.
 * Keywords (`none`, `auto`), zero and percentages always are. Only what a design system has scales for is judged:
 * colors, spacing, radii, typefaces, font sizes and weights, shadows; a width or a layout value is the version's own
 * business. Tailwind's default font names aren't the project's unless it uses them: a serif a sans project never
 * loads is new.
 */

/** Tailwind's default theme names, besides what the runner sends with values. */
const TAILWIND_DEFAULT =
  /^--(color-(black|white|(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|mauve|olive|mist|taupe)-(50|[1-9]00|950))|(inset-|drop-|text-)?shadow-[\w-]+|blur-[\w-]+|ease-[\w-]+|animate-[\w-]+|perspective-[\w-]+|aspect-[\w-]+|container-[\w-]+|breakpoint-[\w-]+|text-[\w-]+|font-weight-[\w-]+|tracking-[\w-]+|leading-[\w-]+|radius-[\w-]+|spacing(-[\w-]+)?)$/;

/** What's judged, and the property each kind is read through (one value at a time). */
const KINDS: Array<{ kind: string; test: RegExp; probe: string; split?: boolean }> = [
  {
    kind: "color",
    test: /^(color|background-color|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-color|outline-color|text-decoration-color|fill|stroke|accent-color|caret-color|column-rule-color)$/,
    probe: "color",
  },
  { kind: "spacing", test: /^((padding|margin|inset|scroll-margin|scroll-padding)(-.+)?|gap|row-gap|column-gap|top|right|bottom|left)$/, probe: "margin-left", split: true },
  { kind: "radius", test: /^border(-.+)?-radius$/, probe: "border-top-left-radius", split: true },
  { kind: "font-size", test: /^font-size$/, probe: "font-size" },
  { kind: "font-weight", test: /^font-weight$/, probe: "font-weight" },
  // A typeface by its first family: the one that shows.
  { kind: "font-family", test: /^font-family$/, probe: "font-family" },
  { kind: "shadow", test: /^box-shadow$/, probe: "box-shadow" },
  { kind: "text-shadow", test: /^text-shadow$/, probe: "text-shadow" },
];

/** How far apart two colors' sRGB channels may be and still be the same (about 5 of 255): a token written another way. */
const COLOR_NEAR = 0.02;

/** What an invalid value comes to in the probe (inherited from its wrapper): never the system's. */
const SENTINEL: Record<string, string> = { color: "rgb(1, 254, 3)", "font-size": "13.37px", "font-weight": "123", "font-family": "pilot-sentinel" };

/**
 * Each version's values that aren't the system's, as lines for the thread (`` `box-shadow: …` on the `button` ``), by
 * the version's index; a version with none isn't listed. `targets`: the elements the versions number.
 */
export function offSystem(variants: readonly Variant[], targets: readonly ElementTarget[], theme?: ProjectTheme): Record<string, string[]> {
  if (typeof document === "undefined") return {};
  const judge = new Judge(theme);
  try {
    const out: Record<string, string[]> = {};
    variants.forEach((variant, i) => {
      // A value once, with the elements it's on.
      const on = new Map<string, Set<string>>();
      for (const c of variant.changes) {
        if (judge.ofSystem(c.property, c.value)) continue;
        const value = `\`${c.property}: ${c.value}\``;
        on.set(value, (on.get(value) ?? new Set()).add(elementName(targets[c.element - 1])));
      }
      if (on.size) out[String(i)] = [...on].map(([value, elements]) => `${value} on ${[...elements].join(", ")}`);
    });
    return out;
  } finally {
    judge.remove();
  }
}

function elementName(target: ElementTarget | undefined): string {
  if (!target) return "an element";
  return `the \`${target.tag}${target.classes[0] ? `.${target.classes[0]}` : ""}\``;
}

class Judge {
  private wrap: HTMLElement;
  private probe: HTMLElement;
  /** The project's token names. */
  private names: Set<string>;
  private tailwind: boolean;
  /** What the system's values come to, by kind. */
  private values = new Map<string, Set<string>>();
  /** The page's own declared values, by kind. */
  private declared: Map<string, Set<string>> | null = null;
  private step: number | null | undefined;

  constructor(theme?: ProjectTheme) {
    const doc = document;
    const pageNames = allTokens(doc).map((t) => t.name);
    this.names = new Set([...pageNames, ...(theme?.tokens ?? []).map((t) => t.name)]);
    this.tailwind = !!theme?.tailwind;
    this.wrap = doc.createElement("div");
    this.wrap.setAttribute("aria-hidden", "true");
    this.wrap.style.cssText = `position:fixed;left:-10000px;top:0;width:200px;visibility:hidden;pointer-events:none;color:${SENTINEL.color};font-size:${SENTINEL["font-size"]};font-weight:${SENTINEL["font-weight"]};font-family:${SENTINEL["font-family"]};`;
    // The theme's variables the page doesn't define, on Pilot's own element only: so they resolve here.
    const onPage = new Set(pageNames);
    for (const t of theme?.tokens ?? []) if (!onPage.has(t.name)) this.wrap.style.setProperty(t.name, t.value);
    this.probe = doc.createElement("div");
    this.wrap.append(this.probe);
    (doc.querySelector("pilot-root")?.shadowRoot ?? doc.body).append(this.wrap);
  }

  remove(): void {
    this.wrap.remove();
  }

  ofSystem(property: string, value: string): boolean {
    const kind = KINDS.find((k) => k.test.test(property));
    const vars = [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string);
    // Tokens: each the project's (a fallback after it is for where the page lacks it).
    if (!vars.every((name) => this.names.has(name) || (this.tailwind && TAILWIND_DEFAULT.test(name)))) return false;
    if (!kind) return true;
    const parts = kind.split ? splitTop(value) : [value];
    return parts.every((part) => {
      // A token alone is the system's; one with other values around it (`Georgia, var(--font-serif)`) is judged whole.
      if (oneVar(part)) return true;
      const plain = !part.includes("var(");
      if (plain && (kind.kind === "font-family" ? /^(inherit|initial|unset|revert)$/.test(part) : !/[\d#]/.test(part) || /%/.test(part) || /^-?0(\.0+)?([a-z]+)?$/i.test(part))) return true;
      const now = this.as(kind, part);
      // Not worked out (a token with no value here): not judged.
      if (now === null || /var\(|calc\(/.test(now)) return true;
      if (kind.kind === "spacing" && this.onStep(now)) return true;
      return this.matches(kind, now);
    });
  }

  /** One of the system's values: the same, or, a color, within a hair of one (`#94a3b8` is Tailwind's slate-400 in oklch). */
  private matches(kind: (typeof KINDS)[number], now: string): boolean {
    const system = this.system(kind);
    if (system.has(now)) return true;
    if (kind.kind !== "color") return false;
    const [r, g, b] = now.split(",").map(Number) as [number, number, number];
    for (const key of system) {
      const [r2, g2, b2] = key.split(",").map(Number) as [number, number, number];
      if (Math.abs(r - r2) <= COLOR_NEAR && Math.abs(g - g2) <= COLOR_NEAR && Math.abs(b - b2) <= COLOR_NEAR) return true;
    }
    return false;
  }

  /** On the project's spacing step (`--spacing`), half steps too. */
  private onStep(now: string): boolean {
    if (this.step === undefined) {
      const step = this.names.has("--spacing") ? Number.parseFloat(this.computed("margin-left", "var(--spacing)") ?? "") : Number.NaN;
      this.step = step > 0 ? step / 2 : null;
    }
    const px = Number.parseFloat(now);
    if (!this.step || !/px$/.test(now) || Number.isNaN(px)) return false;
    const n = Math.abs(px) / this.step;
    return Math.abs(n - Math.round(n)) < 0.01;
  }

  /** What the system's values for a kind come to: its tokens', and the page's own values for it. */
  private system(kind: (typeof KINDS)[number]): Set<string> {
    const known = this.values.get(kind.kind);
    if (known) return known;
    const out = new Set<string>();
    const add = (value: string) => {
      for (const part of kind.split ? splitTop(value) : [value]) {
        const now = this.as(kind, part);
        if (now !== null) out.add(now);
      }
    };
    for (const name of this.names) add(`var(${name})`);
    for (const value of this.pageValues().get(kind.kind) ?? []) add(value);
    this.values.set(kind.kind, out);
    return out;
  }

  /** The values the page's own stylesheets declare, by kind (Pilot's own sheets left out). */
  private pageValues(): Map<string, Set<string>> {
    if (this.declared) return this.declared;
    const out = new Map<string, Set<string>>();
    const visit = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule) {
          const style = rule.style;
          for (let i = 0; i < style.length; i++) {
            const property = style.item(i);
            const kind = KINDS.find((k) => k.test.test(property));
            if (!kind) continue;
            const value = style.getPropertyValue(property).trim();
            if (!value) continue;
            if (!out.has(kind.kind)) out.set(kind.kind, new Set());
            out.get(kind.kind)?.add(value);
          }
        }
        if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      if (isPilotSheet(sheet)) continue;
      try {
        visit(sheet.cssRules);
      } catch {
        // Another origin's sheet: not read.
      }
    }
    this.declared = out;
    return out;
  }

  /** What a value of `kind` comes to, to compare: a color as its sRGB channels, whatever its opacity. */
  private as(kind: (typeof KINDS)[number], value: string): string | null {
    if (kind.kind === "font-family") return firstFamily(this.computed(kind.probe, value));
    if (kind.kind !== "color") return this.computed(kind.probe, value);
    return colorKey(this.computed("color", `color-mix(in srgb, ${value} 100%, transparent)`));
  }

  /** What `value` computes to as `property` on the probe; null when it isn't one (or comes out as the wrapper's). */
  private computed(property: string, value: string): string | null {
    this.probe.style.setProperty(property, value);
    const set = this.probe.style.getPropertyValue(property);
    const now = set ? getComputedStyle(this.probe).getPropertyValue(property).trim() : "";
    this.probe.style.removeProperty(property);
    if (!now || now === SENTINEL[property]) return null;
    return now;
  }
}

/** A value's parts at its top level (`8px 16px`; `calc(1px + 2px)` is one). */
export function splitTop(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let part = "";
  for (const ch of value.trim()) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (part) out.push(part);
      part = "";
    } else part += ch;
  }
  if (part) out.push(part);
  return out;
}

/** A computed sRGB color's channels, two decimals each, without its alpha (`color(srgb 1 0.5 0 / 0.1)`, `rgb(…)`). */
export function colorKey(color: string | null): string | null {
  if (!color) return null;
  const srgb = /^color\(srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)/.exec(color);
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color);
  const channels = srgb ? srgb.slice(1, 4).map(Number) : rgb ? rgb.slice(1, 4).map((c) => Number(c) / 255) : null;
  if (!channels || channels.some((c) => Number.isNaN(c))) return null;
  return channels.map((c) => c.toFixed(2)).join(",");
}

/** A font stack's first family, as it's compared (`"Inter", sans-serif` → `inter`). */
export function firstFamily(stack: string | null): string | null {
  const first = stack?.split(",")[0]?.trim().replace(/^["']|["']$/g, "").toLowerCase();
  return first || null;
}

/** A value that's one `var(…)` and nothing else. */
function oneVar(part: string): boolean {
  const text = part.trim();
  if (!text.startsWith("var(")) return false;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    if (text[i] === ")" && --depth === 0) return i === text.length - 1;
  }
  return false;
}
