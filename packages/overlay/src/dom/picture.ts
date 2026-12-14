/**
 * A picture of an element as the page shows it now, as a PNG: for pilot-variants, so the agent sees what it designs
 * from (its words say the style; a picture says the look). Drawn in the page, never with a browser of its own: a copy
 * of the element with every computed style written on it, its fonts and images inlined, in an SVG `foreignObject`
 * drawn on a canvas. Best effort: null when the browser can't (a cross-origin image taints it, nothing rendered),
 * and whatever can't be fetched (a font, an image) is left out of the picture, not waited for.
 */

import { GLASS_OWN } from "./glass.ts";
import { withoutZoom } from "./pageZoom.ts";

/** Elements at most: a block a designer restyles, not a whole page. */
const MAX_ELEMENTS = 1500;
/** The picture's longer side at most, in pixels. */
const MAX_SIDE = 1600;
/** What a fetched font or image may take, and how long. */
const MAX_BYTES = 6_000_000;
const FETCH_TIME = 3_000;

/** Never in the picture. */
const SKIP = new Set(["script", "style", "link", "meta", "template", "noscript", "pilot-root"]);
/** How it moves or reacts, not how it looks. */
const SKIP_PROPERTY = /^(transition|animation|will-change|cursor|pointer-events|user-select|-webkit-user-select|caret-color|view-transition|interactivity|interpolate-size)/;
/** Inherited: said only where it differs from the parent's (the copy inherits it as the page does). */
const INHERITED = /^(color|font|letter-spacing|line-height|text-(align|indent|transform|shadow|rendering|wrap)|white-space|word-|overflow-wrap|hyphens|tab-size|direction|visibility|quotes|list-style|-webkit-text|-webkit-font-smoothing|writing-mode)/;

/**
 * `element` may be in a copy of the page in a frame (a look at another width, dom/look.ts): its styles, sheets and
 * nodes are read from its own document, and nothing is checked with `instanceof` (the frame's classes aren't the page's).
 */
export async function elementPicture(element: Element): Promise<Blob | null> {
  if (typeof document === "undefined" || !element.isConnected) return null;
  try {
    // Measured and copied at 100% (Pilot's zoom off: its scaled body would make the box, and the size the copy is
    // laid out at, a magnified one), all before the first await.
    const measured = withoutZoom(() => {
      const box = element.getBoundingClientRect();
      if (box.width < 1 || box.height < 1 || elementCount(element) > MAX_ELEMENTS) return null;
      const copy = new Copy();
      const root = copy.element(element, null);
      return root ? { box, copy, root } : null;
    });
    if (!measured) return null;
    const { box, copy, root } = measured;
    const width = Math.ceil(box.width);
    const height = Math.ceil(box.height);
    if (width < 2 || height < 2) return null;
    // In place at the picture's corner, at its size on the page.
    root.setAttribute(
      "style",
      `${root.getAttribute("style") ?? ""}margin:0;position:relative;inset:auto;float:none;transform:none;translate:none;width:${box.width}px;height:${box.height}px;`,
    );
    const [urls, fonts] = await Promise.all([fetchAll(copy.urls), fontFaces(element, copy)]);
    copy.inline(root, urls);
    const css = [...fonts, ...copy.pseudo.map((rule) => replaceUrls(rule, urls))].join("\n");
    const serializer = new XMLSerializer();
    const html = serializer.serializeToString(root);
    // The SVG filters, clips and masks its styles use (`url(#id)`, glass's filter), in the picture with it.
    const defs = [...copy.refs].map((id) => element.ownerDocument.getElementById(id)).filter((el) => el?.namespaceURI === SVG_NS);
    const svg =
      `<svg xmlns="${SVG_NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      (defs.length ? `<defs>${defs.map((el) => serializer.serializeToString(el as Element)).join("")}</defs>` : "") +
      `<foreignObject x="0" y="0" width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px">` +
      `<style>${css.replace(/</g, "\\3c ")}</style>${html}</div></foreignObject></svg>`;
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await image.decode();
    const scale = Math.min(window.devicePixelRatio || 1, 2, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    // What's behind it on the page, under a see-through element.
    for (const color of backdrop(element)) {
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  } catch {
    return null;
  }
}

/** The copy of an element, styled as computed, and what it needs fetched. */
class Copy {
  /** The resources its styles and images use, to inline. */
  urls = new Set<string>();
  /** Rules for its `::before` and `::after`, by `data-pilot-pseudo`. */
  pseudo: string[] = [];
  /** The ids its styles point to (`url(#id)`: a filter, a clip, a mask), to draw with it. */
  refs = new Set<string>();
  /** In a glass's copy of what's behind: what shows through it, the rest left out (see `backdrop`). */
  private shows: Set<Element> | null = null;
  /** The font families and characters it uses, for its fonts. */
  families = new Set<string>();
  text = "";

  element(source: Element, parent: CSSStyleDeclaration | null): Element | null {
    if (SKIP.has(source.localName)) return null;
    const style = styleOf(source);
    if (style.display === "none") return null;
    const copy = source.cloneNode(false) as Element;
    copy.removeAttribute("id");
    copy.removeAttribute("srcset");
    copy.removeAttribute("loading");
    copy.setAttribute("style", this.styleText(style, parent));
    for (const family of style.fontFamily.split(",")) this.families.add(unquote(family).toLowerCase());
    for (const at of ["::before", "::after"] as const) {
      const ps = styleOf(source, at);
      if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
      const id = String(this.pseudo.length);
      copy.setAttribute("data-pilot-pseudo", id);
      this.pseudo.push(`[data-pilot-pseudo="${id}"]${at}{${this.styleText(ps, null)}}`);
    }
    const image = source.localName === "img" ? (source as HTMLImageElement) : null;
    if (image?.currentSrc) {
      copy.setAttribute("src", image.currentSrc);
      this.urls.add(image.currentSrc);
    }
    if (source.localName === "input") copy.setAttribute("value", (source as HTMLInputElement).value);
    if (source.localName === "canvas") {
      try {
        const img = document.createElementNS("http://www.w3.org/1999/xhtml", "img");
        img.setAttribute("src", (source as HTMLCanvasElement).toDataURL());
        img.setAttribute("style", copy.getAttribute("style") ?? "");
        return img;
      } catch {
        return copy;
      }
    }
    const outer = this.shows;
    if (isBackdrop(source)) this.shows = showing(source);
    for (const node of source.childNodes) {
      if (this.shows && node.nodeType === Node.ELEMENT_NODE && !this.shows.has(node as Element)) {
        const space = this.space(node as Element, style);
        if (space) {
          copy.append(space);
          continue;
        }
      }
      if (node.nodeType === Node.TEXT_NODE) {
        copy.append(node.cloneNode());
        this.text += node.textContent ?? "";
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const child = this.element(node as Element, style);
        if (child) copy.append(child);
      }
    }
    this.shows = outer;
    if (source.localName === "textarea") copy.textContent = (source as HTMLTextAreaElement).value;
    return copy;
  }

  /**
   * What doesn't show through a glass (`shows`), in its copy of what's behind: its box alone, empty and hidden, so
   * what does show stays where it is. Null for what has no box of its own to keep (inline, `contents`): copied.
   */
  private space(source: Element, parent: CSSStyleDeclaration): Element | null {
    if (SKIP.has(source.localName)) return null;
    const style = styleOf(source);
    if (/^(inline|contents)$/.test(style.display)) return null;
    const copy = source.cloneNode(false) as Element;
    copy.removeAttribute("id");
    copy.setAttribute("style", `${style.display === "none" ? "" : this.styleText(style, parent)}display:${style.display};visibility:hidden;`);
    return copy;
  }

  /** Every computed property but the ones that don't show, an inherited one only where it differs from the parent's. */
  private styleText(style: CSSStyleDeclaration, parent: CSSStyleDeclaration | null): string {
    let out = "";
    for (let i = 0; i < style.length; i++) {
      const name = style.item(i);
      if (name.startsWith("--") || SKIP_PROPERTY.test(name)) continue;
      const value = style.getPropertyValue(name);
      if (!value || (parent && INHERITED.test(name) && parent.getPropertyValue(name) === value)) continue;
      for (const m of value.matchAll(/url\("([^"]+)"\)/g)) {
        const url = m[1] as string;
        if (url.startsWith("#")) this.refs.add(decodeURIComponent(url.slice(1)));
        else if (!url.startsWith("data:")) this.urls.add(url);
      }
      out += `${name}:${value};`;
    }
    return out;
  }

  /** Its resources as data URLs, where they could be fetched. */
  inline(root: Element, urls: Map<string, string>): void {
    for (const el of [root, ...root.querySelectorAll("*")]) {
      const style = el.getAttribute("style");
      if (style?.includes("url(")) el.setAttribute("style", replaceUrls(style, urls));
      const src = el.localName === "img" ? el.getAttribute("src") : null;
      if (src && urls.has(src)) el.setAttribute("src", urls.get(src) as string);
    }
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** A glass's copy of what's behind it (the glass script's: dom/glass.ts), a whole part of the page. */
function isBackdrop(element: Element): boolean {
  return element.hasAttribute(GLASS_OWN) && element.classList.contains("glass-backdrop");
}

/** Its elements, a glass's copy of what's behind left out: what's drawn of it is only what shows through (`showing`). */
function elementCount(element: Element): number {
  let count = element.querySelectorAll("*").length;
  for (const backdrop of element.querySelectorAll(".glass-backdrop")) if (isBackdrop(backdrop)) count -= backdrop.querySelectorAll("*").length;
  return count;
}

/**
 * What shows through a glass of what's behind it (its copy, `backdrop`): the elements that reach into its window
 * (the glass, and around it as far as the bend reaches), with the elements they're in. The rest of the copy, all of
 * what's behind's ancestor, is clipped away: not drawn.
 */
function showing(backdrop: Element): Set<Element> {
  const out = new Set<Element>();
  const area = (backdrop.closest(".glass-window") ?? backdrop).getBoundingClientRect();
  for (const el of backdrop.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.right < area.left || r.left > area.right || r.bottom < area.top || r.top > area.bottom) continue;
    for (let at: Element | null = el; at && at !== backdrop && !out.has(at); at = at.parentElement) out.add(at);
  }
  return out;
}

/** An element's computed style, from its own document's window (a frame's, for a copy of the page). */
function styleOf(element: Element, pseudo?: string): CSSStyleDeclaration {
  return (element.ownerDocument.defaultView ?? window).getComputedStyle(element, pseudo);
}

function replaceUrls(css: string, urls: Map<string, string>): string {
  return css.replace(/url\("([^"]+)"\)/g, (whole, url: string) => (urls.has(url) ? `url("${urls.get(url)}")` : whole));
}

function unquote(name: string): string {
  return name.trim().replace(/^["']|["']$/g, "");
}

/** Fetched as data URLs, the ones that could be, together within MAX_BYTES. */
async function fetchAll(urls: Iterable<string>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let bytes = 0;
  await Promise.all(
    [...urls].map(async (url) => {
      const data = await fetchData(url);
      if (!data || bytes + data.length > MAX_BYTES) return;
      bytes += data.length;
      out.set(url, data);
    }),
  );
  return out;
}

async function fetchData(url: string): Promise<string | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), FETCH_TIME);
  try {
    const response = await fetch(url, { signal: stop.signal });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The page's `@font-face` rules for the families the element uses, their files inlined: only the faces for its
 * characters (a `unicode-range` that has none of them is left out) and its weights.
 */
async function fontFaces(element: Element, copy: Copy): Promise<string[]> {
  const weights = new Set<number>();
  for (const el of [element, ...element.querySelectorAll("*")]) weights.add(Number(styleOf(el).fontWeight) || 400);
  const codes = [...new Set([...copy.text].map((c) => c.codePointAt(0) ?? 0))];
  const faces: Array<{ rule: CSSFontFaceRule; url: string; base: string }> = [];
  const visit = (rules: CSSRuleList, base: string) => {
    for (const rule of rules) {
      if (rule.type === 5 /* CSSRule.FONT_FACE_RULE, from any frame */) {
        const style = (rule as CSSFontFaceRule).style;
        if (!copy.families.has(unquote(style.getPropertyValue("font-family")).toLowerCase())) continue;
        if (!inRange(style.getPropertyValue("unicode-range"), codes) || !inWeight(style.getPropertyValue("font-weight"), weights)) continue;
        const sources = [...style.getPropertyValue("src").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1] as string);
        const url = sources.find((u) => /\.woff2(\?|#|$)/.test(u)) ?? sources[0];
        if (url) faces.push({ rule: rule as CSSFontFaceRule, url, base });
      } else if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules, base);
    }
  };
  const doc = element.ownerDocument;
  for (const sheet of doc.styleSheets) {
    try {
      visit(sheet.cssRules, sheet.href ?? doc.baseURI);
    } catch {
      // Another origin's sheet: its fonts aren't read.
    }
  }
  const urls = await fetchAll(faces.map((f) => new URL(f.url, f.base).href));
  return faces.flatMap(({ rule, url, base }) => {
    const data = urls.get(new URL(url, base).href);
    if (!data) return [];
    const style = rule.style;
    const keep = ["font-family", "font-weight", "font-style", "font-stretch", "unicode-range"]
      .map((p) => [p, style.getPropertyValue(p)] as const)
      .filter(([, v]) => v)
      .map(([p, v]) => `${p}:${v};`)
      .join("");
    return [`@font-face{${keep}src:url("${data}");font-display:block;}`];
  });
}

/** A `unicode-range` holds one of these characters (none: every character). */
export function inRange(range: string, codes: number[]): boolean {
  if (!range.trim() || !codes.length) return true;
  return range.split(",").some((part) => {
    const m = /U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/i.exec(part.trim());
    if (!m) return true;
    const from = Number.parseInt((m[1] as string).replace(/\?/g, "0"), 16);
    const to = m[2] ? Number.parseInt(m[2], 16) : Number.parseInt((m[1] as string).replace(/\?/g, "f"), 16);
    return codes.some((c) => c >= from && c <= to);
  });
}

/** A face's `font-weight` (one, or a range) covers one of these weights (none said: every weight). */
export function inWeight(weight: string, used: Set<number>): boolean {
  const parts = weight.trim().split(/\s+/).map((w) => (w === "normal" ? 400 : w === "bold" ? 700 : Number(w)));
  if (!weight.trim() || parts.some((p) => Number.isNaN(p))) return true;
  const [from, to = from] = parts as [number, number?];
  return [...used].some((w) => w >= from && w <= (to as number));
}

/**
 * What's behind the element, as colors to fill, from the bottom up: its ancestors' backgrounds down to the first
 * opaque one (the page's white without one), translucent ones over it. From its parent: its own background is in
 * the picture (a glass's tint, a rounded corner's outside).
 */
export function backdrop(element: Element): string[] {
  const colors: string[] = [];
  for (let el = element.parentElement; el; el = el.parentElement) {
    const color = styleOf(el).backgroundColor;
    if (!color || /^(transparent|rgba\(.*,\s*0\))$/.test(color.replace(/\s+/g, " "))) continue;
    colors.unshift(color);
    // Opaque: nothing under it shows.
    if (/^rgb\(/.test(color)) return colors;
  }
  return ["#fff", ...colors];
}
