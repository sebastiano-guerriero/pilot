import type { ProjectImage } from "@pilot/protocol";
import { writtenDeclarations } from "./written.ts";

/**
 * The images a url field offers (background-image's, through its images
 * button, PropertyInputText): the ones the page loaded (`<img>`, CSS
 * backgrounds, anything the browser fetched as an image: their addresses
 * work, built ones too, `/assets/hero-a1b2c3.jpg`), then the project's that
 * the dev server serves (Pilot's server lists them, `setProjectImages`).
 * Each once, by its address on this site (`/images/hero.jpg`; another
 * site's, whole); not `data:` or `blob:` ones, which aren't addresses.
 */
export interface PageImage {
  /** As a url field writes it: the path on this site, or another site's whole address. */
  url: string;
  /** The project's file (`public/images/hero.jpg`), for one Pilot's server listed. */
  file?: string;
}

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)(?:[?#]|$)/i;

let projectList: PageImage[] = [];

/** Takes the server's list; none clears it. */
export function setProjectImages(images: readonly ProjectImage[]): void {
  projectList = images.map(({ url, file }) => ({ url, file }));
}

/** An address as a url field writes it: a path for this site's, whole for another's; null for one that isn't an address. */
export function shownUrl(href: string, base: string = location.href): string | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return url.origin === new URL(base).origin ? `${url.pathname}${url.search}` : url.href;
}

/** The page's images: `<img>` and `<picture>` sources, the browser's image loads, and `url(…)`s in its CSS that look like images. */
export function pageImages(doc: Document = document): string[] {
  const found: string[] = [];
  const add = (href: string | null | undefined, base?: string) => {
    if (!href) return;
    const url = shownUrl(href, base ?? doc.baseURI);
    if (url) found.push(url);
  };
  for (const img of doc.querySelectorAll("img")) add(img.currentSrc || img.getAttribute("src"));
  const perf = doc.defaultView?.performance;
  for (const entry of (perf?.getEntriesByType("resource") ?? []) as PerformanceResourceTiming[]) {
    if (entry.initiatorType === "img" || ((entry.initiatorType === "css" || entry.initiatorType === "link") && IMAGE.test(entry.name))) add(entry.name);
  }
  for (const sheet of doc.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // another site's sheet
    }
    collectUrls(rules, sheet.href ?? doc.baseURI, add);
  }
  return found;
}

function collectUrls(rules: CSSRuleList, base: string, add: (href: string, base: string) => void): void {
  for (const rule of rules) {
    if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) collectUrls((rule as CSSGroupingRule).cssRules, base, add);
    if (!(rule instanceof CSSStyleRule)) continue;
    // As written: a url() in a var() shorthand a longhand follows is lost to CSSOM (dom/written.ts).
    const text = writtenDeclarations(rule.style);
    if (!text.includes("url(")) continue;
    for (const m of text.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) {
      const href = m[2] as string;
      if (IMAGE.test(href)) add(href, base);
    }
  }
}

/** Every image a url field offers: the page's, then the project's, each once. */
export function allImages(doc: Document = document): PageImage[] {
  const seen = new Set<string>();
  const out: PageImage[] = [];
  for (const url of pageImages(doc)) {
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ url, ...projectList.find((p) => p.url === url) });
  }
  for (const image of projectList) {
    if (seen.has(image.url)) continue;
    seen.add(image.url);
    out.push(image);
  }
  return out;
}

/** The images matching what's typed (`hero` finds `/images/hero.jpg`), the ones whose file name starts with it first. */
export function matchImages(images: readonly PageImage[], query: string): PageImage[] {
  // Typed with its `url(…)` and quotes too.
  const q = query.trim().replace(/^url\(\s*['"]?/i, "").replace(/['"]?\s*\)?$/, "").toLowerCase();
  if (!q) return [...images];
  const fileName = (i: PageImage) => i.url.split(/[?#]/)[0]?.split("/").pop()?.toLowerCase() ?? "";
  const hit = images.filter((i) => i.url.toLowerCase().includes(q) || i.file?.toLowerCase().includes(q));
  return [...hit.filter((i) => fileName(i).startsWith(q)), ...hit.filter((i) => !fileName(i).startsWith(q))];
}
