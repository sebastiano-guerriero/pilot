import { shownUrl } from "./images.ts";

/**
 * An image's own attributes Pilot edits (the dialog's Image section, for an
 * `<img>`): `src`, the image it shows, and `alt`, what a screen reader says
 * for it. Not CSS: like a text edit, each is a history entry of its own
 * (`attr:src`, `attr:alt`), for every width and state, sent as the edit's
 * `attributes` and turned into the project's code by the agent. Pilot never
 * sets them on the element: `src` shows through the preview stylesheet
 * (`content: url(…)` on the image, which the browser draws in its place),
 * and `alt` has nothing to show.
 */
export const IMAGE_ATTRIBUTES = ["src", "alt"] as const;
export type ImageAttribute = (typeof IMAGE_ATTRIBUTES)[number];

const PREFIX = "attr:";

/** The history property for an attribute: `attr:src`. */
export function attributeProperty(name: ImageAttribute): string {
  return `${PREFIX}${name}`;
}

/**
 * `alt=""` in the history: the image is decorative, screen readers skip it.
 * Its own value, since an empty one there means "Pilot's dropped" (back to
 * the page's). Written as the attribute is in HTML, so a check's result reads
 * right too; `attributeValue()` turns it into the attribute's value.
 */
export const EMPTY_ALT = '""';

/** An attribute's value from the history's (`EMPTY_ALT` → `""`). */
export function attributeValue(stored: string): string {
  return stored === EMPTY_ALT ? "" : stored;
}

/** The page's own attribute as the history would hold it (`alt=""` → `EMPTY_ALT`); null when the element has none. */
export function storedPageAttribute(element: Element, name: ImageAttribute): string | null {
  const own = pageAttribute(element, name);
  return name === "alt" && own !== null && !own.trim() ? EMPTY_ALT : own;
}

/** The attribute a history property is for (`attr:alt` → `alt`), or null for CSS and text. */
export function attributeOf(property: string): ImageAttribute | null {
  if (!property.startsWith(PREFIX)) return null;
  const name = property.slice(PREFIX.length);
  return (IMAGE_ATTRIBUTES as readonly string[]).includes(name) ? (name as ImageAttribute) : null;
}

/** Whether `element` has an Image section: an `<img>`. */
export function isImage(element: Element): element is HTMLImageElement {
  return element.tagName === "IMG";
}

/** The attribute as the page's code gives it (Pilot never sets it); null when the element has none. */
export function pageAttribute(element: Element, name: ImageAttribute): string | null {
  return element.getAttribute(name);
}

/** A change's CSS for the preview stylesheet: `src` as the image drawn in place of the element's; `alt` has none. */
export function attributePreview(name: ImageAttribute, value: string): { property: string; value: string } | null {
  return name === "src" && value ? { property: "content", value: `url(${JSON.stringify(value)})` } : null;
}

/**
 * What the page gives for an attribute change now, to check it against the
 * designer's (edits/verify.ts): `src`, the image it shows (its `currentSrc`,
 * a `srcset`'s pick too), as a field writes it; `alt`, its text, spaces
 * evened (`EMPTY_ALT` for `alt=""`, "" for none).
 */
export function attributeNow(element: Element, name: ImageAttribute): string {
  if (name === "alt") {
    const alt = element.getAttribute("alt");
    if (alt === null) return "";
    return alt.trim() ? alt.replace(/\s+/g, " ").trim() : EMPTY_ALT;
  }
  const img = element as HTMLImageElement;
  const src = img.currentSrc || img.getAttribute("src") || "";
  return shownUrl(src, element.ownerDocument.baseURI) ?? src;
}

/**
 * Whether the image the page shows is the one asked for. The same address,
 * or the same file as the project's code gives it: through an image service
 * (Next.js's `/_next/image?url=%2Fimages%2Fhero.jpg&w=…`), or built with a
 * hash in its name (`/assets/hero-a1b2c3.jpg` for `/images/hero.jpg`).
 */
export function sameImage(actual: string, expected: string, base: string = location.href): boolean {
  const a = shownUrl(actual, base) ?? actual;
  const e = shownUrl(expected, base) ?? expected;
  if (a === e) return true;
  const path = (url: string) => (/^https?:/.test(url) ? new URL(url).pathname : (url.split(/[?#]/)[0] ?? url));
  const decoded = safeDecode(a);
  if (decoded.includes(path(e))) return true;
  const file = (url: string) => (path(url).split("/").pop() ?? "").toLowerCase();
  const [stemE, extE] = splitName(file(e));
  const [stemA, extA] = splitName(file(decoded));
  return !!stemE && extA === extE && (stemA === stemE || stemA.startsWith(`${stemE}-`) || stemA.startsWith(`${stemE}.`));
}

function splitName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot + 1)] : [name, ""];
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
