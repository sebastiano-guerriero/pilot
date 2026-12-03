import type { Variant, WebFont } from "@pilot/protocol";

/**
 * The typefaces from Google Fonts a version of a `variants` job uses (Variant.fonts), loaded in the designer's
 * browser while it's on the page: FontFaces added to the page's font set (`document.fonts`), never an element in the
 * page or anything in its code, and taken out when no version shown uses them. Only the version the designer sends
 * reaches the code, where the agent adds its typeface the project's way.
 *
 * Copies of the page (Pilot's checks, the compare strip) get the same faces as `@font-face` rules (`css`).
 */

/** Google Fonts' stylesheet API: one family, its weights and styles, the font files for this browser. */
const API = "https://fonts.googleapis.com/css2";

/** What loading a typeface came to: its `@font-face` rules; not on Google Fonts; or Pilot couldn't reach it. */
export type FontResult = { css: string } | { missing: true } | { failed: true };

/** Why a version's typeface doesn't show (VariantsReply.fonts). */
export interface FontProblem {
  family: string;
  why: "missing" | "failed";
}

/** The stylesheet URL for `font`: with its weights and italics (`axes`), or the family alone (its regular face). */
export function cssUrl(font: WebFont, axes = true): string {
  const family = encodeURIComponent(font.family).replace(/%20/g, "+");
  const weights = font.weights?.length ? font.weights : [400];
  let spec = "";
  if (axes && font.italic) spec = `:ital,wght@${[0, 1].flatMap((i) => weights.map((w) => `${i},${w}`)).join(";")}`;
  else if (axes && font.weights?.length) spec = `:wght@${weights.join(";")}`;
  return `${API}?family=${family}${spec}&display=swap`;
}

/** One `@font-face` of a stylesheet, as FontFace takes it: the family, the `src` and the other descriptors. */
export interface Face {
  family: string;
  src: string;
  descriptors: FontFaceDescriptors;
}

/** The `@font-face` rules of a Google Fonts stylesheet. */
export function parseFaces(css: string): Face[] {
  const faces: Face[] = [];
  for (const [, body] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const desc = new Map<string, string>();
    for (const part of (body ?? "").split(";")) {
      const at = part.indexOf(":");
      if (at > 0) desc.set(part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim());
    }
    const family = desc.get("font-family")?.replace(/^['"]|['"]$/g, "");
    const src = desc.get("src");
    if (!family || !src) continue;
    const descriptors: FontFaceDescriptors = {};
    const style = desc.get("font-style");
    const weight = desc.get("font-weight");
    const range = desc.get("unicode-range");
    const display = desc.get("font-display");
    if (style) descriptors.style = style;
    if (weight) descriptors.weight = weight;
    if (range) descriptors.unicodeRange = range;
    if (display) descriptors.display = display as FontDisplay;
    faces.push({ family, src, descriptors });
  }
  return faces;
}

/** A `font-weight` value as a number (`bold`: 700), or none for a relative one (`bolder`). */
function weightOf(value: string): number | undefined {
  const v = value.trim().toLowerCase().replace(/\s*!important$/, "");
  if (v === "normal") return 400;
  if (v === "bold") return 700;
  const n = Number(v);
  return Number.isInteger(n) && n >= 100 && n <= 900 ? n : undefined;
}

/**
 * The typefaces a version loads: the ones it lists, with the weights and italics its own changes set too (a
 * `font-weight: 600`, a `font-style: italic`), since the agent may list a typeface's regular face only, and the
 * browser would fake the rest.
 */
export function versionFonts(variant: Variant): WebFont[] {
  if (!variant.fonts?.length) return [];
  const weights = variant.changes.flatMap((c) => (c.property === "font-weight" ? [weightOf(c.value)] : [])).filter((w) => w !== undefined);
  const italic = variant.changes.some((c) => c.property === "font-style" && /italic|oblique/i.test(c.value));
  return variant.fonts.map((font) => {
    const all = [...new Set([...(font.weights?.length ? font.weights : [400]), ...weights])].sort((a, b) => a - b);
    const plain = all.length === 1 && all[0] === 400 && !font.weights?.length;
    return { family: font.family, ...(plain ? {} : { weights: all }), ...(font.italic || italic ? { italic: true } : {}) };
  });
}

/** A typeface's key: its family, weights and italics (two versions may load the same family differently). */
export function fontKey(font: WebFont): string {
  return `${font.family.toLowerCase()}|${font.weights?.join(",") ?? ""}|${font.italic ? "i" : ""}`;
}

interface WebFontsOptions {
  /** How the stylesheets are fetched (tests pass their own). */
  fetch?: (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
  /** The page's font set (none: Pilot can't add fonts, every typeface fails). */
  fonts?: { add(face: FontFace): unknown; delete(face: FontFace): unknown } | null;
  /** Makes a FontFace (tests pass their own). */
  face?: (family: string, src: string, descriptors: FontFaceDescriptors) => FontFace;
}

export class WebFonts {
  private readonly fetcher: NonNullable<WebFontsOptions["fetch"]>;
  private readonly set: WebFontsOptions["fonts"];
  private readonly face: NonNullable<WebFontsOptions["face"]>;
  /** Each typeface's stylesheet, fetched once per page load. */
  private loading = new Map<string, Promise<FontResult>>();
  private loaded = new Map<string, FontResult>();
  /** The typefaces shown now, by key, and their faces in the font set. */
  private shown = new Map<string, FontFace[]>();
  /** The ones wanted now (the last `show`): one that comes in after it's no longer wanted isn't added. */
  private wanted = new Set<string>();

  constructor(options: WebFontsOptions = {}) {
    this.fetcher = options.fetch ?? ((url) => fetch(url));
    this.set = options.fonts !== undefined ? options.fonts : typeof document !== "undefined" ? (document.fonts ?? null) : null;
    this.face = options.face ?? ((family, src, descriptors) => new FontFace(family, src, descriptors));
  }

  /** Load `font`'s stylesheet: with its weights, else the family alone (a weight it doesn't have), once. */
  load(font: WebFont): Promise<FontResult> {
    const key = fontKey(font);
    let pending = this.loading.get(key);
    if (!pending) {
      pending = this.fetchCss(font).then((result) => {
        this.loaded.set(key, result);
        // Couldn't reach it: tried again next time it's shown.
        if ("failed" in result) this.loading.delete(key);
        return result;
      });
      this.loading.set(key, pending);
    }
    return pending;
  }

  private async fetchCss(font: WebFont): Promise<FontResult> {
    try {
      for (const axes of [true, false]) {
        const res = await this.fetcher(cssUrl(font, axes));
        if (res.ok) {
          const css = await res.text();
          return parseFaces(css).length ? { css } : { failed: true };
        }
        // Google Fonts answers 400 to a family it doesn't have, and to weights the family doesn't have.
        if (res.status !== 400) return { failed: true };
        if (!font.weights?.length && !font.italic) break;
      }
      return { missing: true };
    } catch {
      return { failed: true };
    }
  }

  /**
   * Show these typefaces (the versions on the page): add the ones not added yet, take out the ones no longer used.
   * What can't be shown comes back, per typeface.
   */
  async show(fonts: readonly WebFont[]): Promise<FontProblem[]> {
    const want = new Map(fonts.map((f) => [fontKey(f), f]));
    this.wanted = new Set(want.keys());
    for (const [key, faces] of this.shown)
      if (!want.has(key)) {
        for (const face of faces) this.set?.delete(face);
        this.shown.delete(key);
      }
    const problems: FontProblem[] = [];
    await Promise.all(
      [...want].map(async ([key, font]) => {
        if (this.shown.has(key)) return;
        const result = await this.load(font);
        if (!("css" in result)) return problems.push({ family: font.family, why: "missing" in result ? "missing" : "failed" });
        if (!this.wanted.has(key) || this.shown.has(key)) return;
        if (!this.set) return problems.push({ family: font.family, why: "failed" });
        try {
          const faces = parseFaces(result.css).map((f) => this.face(f.family, f.src, f.descriptors));
          for (const face of faces) this.set.add(face);
          this.shown.set(key, faces);
        } catch {
          problems.push({ family: font.family, why: "failed" });
        }
      }),
    );
    return problems;
  }

  /** The `@font-face` rules of these typefaces, for a copy of the page (loaded first). */
  async css(fonts: readonly WebFont[]): Promise<string> {
    await Promise.all(fonts.map((f) => this.load(f)));
    return this.cssNow(fonts);
  }

  /** The same, from what's loaded already (the compare strip, after the checks have loaded them). */
  cssNow(fonts: readonly WebFont[]): string {
    return fonts
      .map((f) => this.loaded.get(fontKey(f)))
      .flatMap((r) => (r && "css" in r ? [r.css] : []))
      .join("\n");
  }
}
