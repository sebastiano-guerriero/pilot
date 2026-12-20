/** Four values, CSS's order: top, right, bottom, left (a radius's: top-left, top-right, bottom-right, bottom-left). */
export type Four = [string, string, string, string];

/** A clip-path `inset()`: how far in each side is cut, and its corners' radius. "" is none (0). */
export interface InsetShape {
  sides: Four;
  radius: Four;
}

const ZERO = /^-?0*\.?0+(?:[a-z]+|%)?$/i;

/** `text` split on its spaces outside parentheses: `calc(1px + 2px) 4px` → two. */
function words(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let word = "";
  for (const ch of text.trim()) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (word) out.push(word);
      word = "";
    } else word += ch;
  }
  if (word) out.push(word);
  return out;
}

/** One to four values as four, CSS's way (`1px 2px` → top and bottom 1px, right and left 2px). */
function four(values: string[]): Four | null {
  const [a, b = a, c = a, d = b] = values;
  if (!a || values.length > 4) return null;
  return [a, b as string, c as string, d as string];
}

/** The fewest values that say the same four, CSS's way: `1px 2px 1px 2px` → `1px 2px`. */
function fewest([a, b, c, d]: Four): string[] {
  if (b !== d) return [a, b, c, d];
  if (a !== c) return [a, b, c];
  return a === b ? [a] : [a, b];
}

/** A zero, written or not (`0`, `0px`, ""), as "": an empty field. */
const blank = (v: string) => (ZERO.test(v) ? "" : v);

/**
 * The inset in a clip-path value (as parseValue writes it), or null when it isn't one: its sides and its radius
 * (`round`), zeros as "". An elliptical radius (`/`) and an inset with a box after it (`inset(1px) padding-box`)
 * aren't: custom.
 */
export function parseInset(value: string): InsetShape | null {
  const m = /^inset\((.*)\)$/.exec(value.trim());
  if (!m) return null;
  const all = words(m[1] as string);
  const at = all.indexOf("round");
  const sides = four(at < 0 ? all : all.slice(0, at));
  const radius = at < 0 ? (["", "", "", ""] as Four) : four(all.slice(at + 1));
  if (!sides || !radius || radius.includes("/")) return null;
  return { sides: sides.map(blank) as Four, radius: radius.map(blank) as Four };
}

/** The value for an inset: `inset(10px 0 round 8px)`, the fewest values each, a zero as `0`, no `round` when there's none. */
export function formatInset({ sides, radius }: InsetShape): string {
  const zero = (v: string) => v || "0";
  const round = radius.some((r) => r) ? ` round ${fewest(radius.map(zero) as Four).join(" ")}` : "";
  return `inset(${fewest(sides.map(zero) as Four).join(" ")}${round})`;
}
