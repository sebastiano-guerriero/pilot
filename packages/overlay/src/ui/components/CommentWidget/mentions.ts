import { type CommentReference, type ComponentFile, mentionText } from "@pilot/protocol";
import type { Mentionables } from "../../../dom/mentions.ts";
import type { TokenKind } from "../../../dom/tokens.ts";
import { shownValue } from "../TokenMenu/tokens.ts";

/**
 * `@` in the comment box: what's being typed after it, and the matching
 * things to mention (tokens, components, elements on the page: App reads
 * them with dom/mentions.ts when the list opens). Picked, one goes into the
 * text as it reads (`--color-accent`, `@ProductCard`, `@section#features`)
 * and as a reference the comment carries, exact, for the agent. Typed
 * without the list, the same text counts too (see mentionsIn).
 */

/** One thing `@` can mention. */
export interface MentionOption {
  /** Its group in the list; "Unlisted": typed, found nowhere (never listed, sent for the agent to look for). */
  group: "Tokens" | "Components" | "Elements" | "Unlisted";
  /** Shown in the list, matched against what's typed, and the reference's name. */
  label: string;
  /** What goes into the comment's text. */
  insert: string;
  /** Beside the name: a token's value, a project component's folder. */
  detail?: string;
  /** A color token's value, for a swatch. */
  swatch?: string;
  /** A token's kind (dom/tokens.ts): what a query naming it lists (`color`, `font`, see KIND_WORDS). */
  kind?: TokenKind;
  /** The component's first instance, or the element: described when the comment is sent (App). */
  element?: Element;
  /** A component of the project's (not on the page): where it's declared, from Pilot's server. */
  source?: ComponentFile;
  /** A token from a file in the project (not a CSS variable on the page): where it's defined. */
  tokenFile?: ComponentFile;
  /** One of the page's breakpoints, in px: listed with the tokens, mentioned as `@768px`. */
  breakpoint?: number;
}

/** At most this many per group while nothing's typed after `@`: once something is, every match. */
export const PER_GROUP = 5;

/**
 * The words that list a kind of token, whatever its name: `color` lists every
 * color token (`--brand`, `--surface` too), `font` every font stack. Typed
 * from three letters (`col`, `fon`), or plural (`colors`). Only the kinds a
 * designer names this way: lengths and numbers have no one word.
 */
export const KIND_WORDS: Partial<Record<TokenKind, string[]>> = {
  color: ["color", "colour"],
  font: ["font", "typeface"],
  shadow: ["shadow"],
  easing: ["easing"],
  time: ["duration"],
};

/** The kinds `q` (already bare, lowercase) names, as a word in KIND_WORDS or its start. */
export function kindsNamed(q: string): TokenKind[] {
  if (q.length < 3) return [];
  const word = q.replace(/s$/, "");
  return (Object.entries(KIND_WORDS) as Array<[TokenKind, string[]]>)
    .filter(([, words]) => words.some((w) => w.startsWith(q) || w === word))
    .map(([kind]) => kind);
}

/**
 * The words that list a whole group, whatever the names: `com` (or
 * `components`) lists every component, `ele` every element, `tok` or `var`
 * every variable. Typed from three letters, or plural, as KIND_WORDS. Not the
 * breakpoints: they're listed with the tokens, but aren't variables.
 */
export const GROUP_WORDS: Record<"Tokens" | "Components" | "Elements", string[]> = {
  Tokens: ["token", "variable"],
  Components: ["component"],
  Elements: ["element"],
};

/** The groups `q` (already bare, lowercase) names, as a word in GROUP_WORDS or its start. */
export function groupsNamed(q: string): Array<keyof typeof GROUP_WORDS> {
  if (q.length < 3) return [];
  const word = q.replace(/s$/, "");
  return (Object.entries(GROUP_WORDS) as Array<[keyof typeof GROUP_WORDS, string[]]>)
    .filter(([, words]) => words.some((w) => w.startsWith(q) || w === word))
    .map(([group]) => group);
}

/** The page's mentionables as the list's options, by group. */
export function mentionOptions({ tokens, breakpoints = [], components, elements }: Mentionables): MentionOption[] {
  return [
    ...tokens.map((t): MentionOption => ({
      group: "Tokens",
      // A file's token as the file names it (`color.brand.primary`, `$brand`).
      label: t.source?.name ?? t.name,
      insert: t.source?.name ?? t.name,
      detail: shownValue(t.value, t.kind),
      swatch: t.kind === "color" ? t.value : undefined,
      kind: t.kind,
      ...(t.source ? { tokenFile: { file: t.source.file, ...(t.source.line ? { line: t.source.line } : {}) } } : {}),
    })),
    // The page's breakpoints with the tokens, after them (the owner's call, 2026-11-26): what a comment about layout names.
    ...breakpoints.map((b): MentionOption => ({ group: "Tokens", label: `${b}px`, insert: `@${b}px`, detail: "breakpoint", breakpoint: b })),
    ...components.map((c): MentionOption => ({ group: "Components", label: c.name, insert: `@${c.name}`, element: c.element })),
    ...elements.map((e): MentionOption => ({ group: "Elements", label: e.name, insert: `@${e.name}`, element: e.element })),
  ];
}

/** The `@` being typed right before the caret (at the start, or after a space), and what follows it; null otherwise. */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!m) return null;
  return { start: before.length - (m[2] as string).length - 1, query: m[2] as string };
}

/**
 * The options matching `query`, by group in their order (Tokens,
 * Components, Elements). Matched without case and without the names' own
 * prefixes (`--`, `@`); a token's value matches too (`#1cf69e`), and so does
 * its kind when the query names one (`color`, `font`: kindsNamed), and a
 * whole group when it names one (`com`, `elements`: groupsNamed). Ranked:
 * the names starting with it, then the ones containing it, then those
 * matched only by value, kind or group. With nothing typed, at most PER_GROUP each;
 * once something is, every match (the list scrolls), so none is out of reach
 * when many share the start the designer typed.
 */
export function matchMentions(options: readonly MentionOption[], query: string): MentionOption[] {
  const bare = (s: string) => s.toLowerCase().replace(/^(--|@)/, "");
  const q = bare(query);
  const kinds = kindsNamed(q);
  const groups = groupsNamed(q);
  // A kind in the plural (`colors`) matches names by the word too (`--color-surface`).
  const words = kinds.length && q.endsWith("s") ? [q, q.slice(0, -1)] : [q];
  /** 0 a name starting with it, 1 containing it, 2 the value or the kind; -1 no match. */
  const rank = (o: MentionOption) => {
    const name = bare(o.label);
    if (words.some((w) => name.startsWith(w))) return 0;
    if (words.some((w) => name.includes(w))) return 1;
    if ((o.detail ?? "").toLowerCase().includes(q) || (o.kind && kinds.includes(o.kind))) return 2;
    if (o.group !== "Unlisted" && groups.includes(o.group) && o.breakpoint === undefined) return 2;
    return -1;
  };
  const cap = (list: MentionOption[]) => (q ? list : list.slice(0, PER_GROUP));
  const out: MentionOption[] = [];
  for (const group of ["Tokens", "Components", "Elements"] as const) {
    const matching = options
      .filter((o) => o.group === group)
      .map((o) => ({ o, rank: rank(o) }))
      .filter((m) => m.rank >= 0)
      .sort((a, b) => a.rank - b.rank)
      .map((m) => m.o);
    // Breakpoints count apart from the variables: the few of them never push the variables out, nor the reverse.
    out.push(...cap(matching.filter((o) => o.breakpoint === undefined)));
    out.push(...cap(matching.filter((o) => o.breakpoint !== undefined)));
  }
  return out;
}

/** `text` with the `@query` at `mention` replaced by `insert` and a space; and where the caret goes (after the space). */
export function insertMention(text: string, mention: { start: number; query: string }, insert: string): { text: string; caret: number } {
  const end = mention.start + 1 + mention.query.length;
  const rest = text.slice(end);
  const spaced = rest.startsWith(" ") ? insert : `${insert} `;
  return { text: text.slice(0, mention.start) + spaced + rest, caret: mention.start + spaced.length + (rest.startsWith(" ") ? 1 : 0) };
}

/** The project's components (from Pilot's server) as options after the page's: those with a name on the page are left out (the page's has an instance). */
export function projectOptions(
  components: ReadonlyArray<{ name: string; file: string; line?: number }>,
  page: readonly MentionOption[],
): MentionOption[] {
  const onPage = new Set(page.filter((o) => o.group === "Components").map((o) => o.label));
  return components
    .filter((c) => !onPage.has(c.name))
    .map((c) => ({
      group: "Components",
      label: c.name,
      insert: `@${c.name}`,
      detail: c.file.includes("/") ? c.file.slice(0, c.file.lastIndexOf("/")) : c.file,
      source: { file: c.file, line: c.line },
    }));
}

/**
 * What the comment mentions, in the order it reads, once each: every `@name`
 * (at the start of a word; trailing punctuation isn't part of it) and every
 * `--token` the page defines. Each is what was picked for that text, else the
 * listed thing it names (`options`, without case when only one matches),
 * else, for an `@name`, an "Unlisted" one, for the agent to look for. A pick
 * taken out of the text isn't there.
 */
export function mentionsIn(text: string, picked: readonly MentionOption[], options: readonly MentionOption[]): MentionOption[] {
  const out = new Map<string, MentionOption>();
  const find = (word: string) => {
    const exact = picked.find((o) => o.insert === word) ?? options.find((o) => o.insert === word);
    if (exact) return exact;
    const loose = options.filter((o) => o.insert.toLowerCase() === word.toLowerCase());
    return loose.length === 1 ? loose[0] : undefined;
  };
  for (const m of text.matchAll(/(^|[\s(])(@[^\s@]+|--[\w-]+)/g)) {
    const word = (m[2] as string).replace(/[.,;:!?)"'’]+$/, "").replace(/['’]s$/, "");
    if (word.length < 2 || out.has(word)) continue;
    const found = find(word);
    if (found) out.set(word, found);
    else if (word.startsWith("@")) out.set(word, { group: "Unlisted", label: word.slice(1), insert: word });
  }
  return [...out.values()];
}

/** `text` cut into plain runs and mentions (of `references`), to show the mentions apart in the thread. */
export function splitMentions(text: string, references: readonly CommentReference[] = []): Array<{ text: string; mention?: true }> {
  const inserts = [...new Set(references.map(mentionText))].sort((a, b) => b.length - a.length);
  if (!inserts.length) return [{ text }];
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts: Array<{ text: string; mention?: true }> = [];
  let last = 0;
  // Without case: a typed `@productcard` names `ProductCard` (see mentionsIn).
  for (const m of text.matchAll(new RegExp(inserts.map(escape).join("|"), "gi"))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: m[0], mention: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
