import { alignContentEditor } from "./align/AlignContentEditor.tsx";
import { alignItemsEditor } from "./align/AlignItemsEditor.tsx";
import { alignSelfEditor, justifySelfEditor } from "./align/SelfEditors.tsx";
import { backgroundBlendModeEditor, mixBlendModeEditor } from "./blend/BlendEditors.tsx";
import { boxSizingEditor } from "./box-sizing/BoxSizingEditor.tsx";
import {
  appearanceEditor,
  cursorEditor,
  pointerEventsEditor,
  userSelectEditor,
  willChangeEditor,
} from "./interactivity/InteractivityEditors.tsx";
import { lineClampEditor } from "./line-clamp/LineClampEditor.tsx";
import {
  textDecorationColorEditor,
  textDecorationLineEditor,
  textDecorationStyleEditor,
  textDecorationThicknessEditor,
  textUnderlineOffsetEditor,
} from "./text-decoration/TextDecorationEditors.tsx";
import { outlineColorEditor, outlineOffsetEditor, outlineStyleEditor, outlineWidthEditor } from "./outline/OutlineEditors.tsx";
import { listStylePositionEditor, listStyleTypeEditor } from "./list-style/ListStyleEditors.tsx";
import { overscrollEditor } from "./overscroll/OverscrollEditor.tsx";
import { fillEditor, strokeEditor, strokeWidthEditor } from "./svg/SvgEditors.tsx";
import { backdropFilterEditor, filterEditor } from "./filter/FilterEditor.tsx";
import { transformEditor } from "./transform/TransformEditor.tsx";
import {
  backfaceVisibilityEditor,
  perspectiveEditor,
  perspectiveOriginEditor,
  transformOriginEditor,
  transformStyleEditor,
} from "./perspective/PerspectiveEditors.tsx";
import {
  transitionDelayEditor,
  transitionDurationEditor,
  transitionEasingEditor,
  transitionEditor,
} from "./transition/TransitionEditor.tsx";
import { boxShadowEditor } from "./box-shadow/BoxShadowEditor.tsx";
import { glassEditor } from "./glass/GlassEditor.tsx";
import { progressiveBlurEditor } from "./progressive-blur/ProgressiveBlurEditor.tsx";
import { aspectRatioEditor } from "./aspect-ratio/AspectRatioEditor.tsx";
import { borderEditor } from "./border/BorderEditor.tsx";
import { borderRadiusEditor } from "./border-radius/BorderRadiusEditor.tsx";
import { cornerShapeEditor } from "./corner-shape/CornerShapeEditor.tsx";
import { displayEditor } from "./display/DisplayEditor.tsx";
import { floatEditor } from "./float/FloatEditor.tsx";
import { flexDirectionEditor, flexWrapEditor } from "./flex/FlexEditors.tsx";
import { flexBasisEditor, flexGrowEditor, flexShrinkEditor } from "./flex-item/FlexItemEditors.tsx";
import { gapEditor } from "./gap/GapEditor.tsx";
import { backgroundColorEditor, textColorEditor } from "./color/ColorEditor.tsx";
import { backgroundImageEditor } from "./background/BackgroundImageEditor.tsx";
import { backgroundClipEditor } from "./background/BackgroundOptions.tsx";
import {
  colEndEditor,
  colSpanEditor,
  colStartEditor,
  rowEndEditor,
  rowSpanEditor,
  rowStartEditor,
} from "./grid-column/GridColumnEditor.tsx";
import { gridColumnsEditor } from "./grid-columns/GridColumnsEditor.tsx";
import { gridRowsEditor } from "./grid-rows/GridRowsEditor.tsx";
import { heightEditor, maxHeightEditor, minHeightEditor } from "./height/HeightEditor.tsx";
import { justifyContentEditor } from "./justify/JustifyContentEditor.tsx";
import { justifyItemsEditor } from "./justify/JustifyItemsEditor.tsx";
import { marginEditor } from "./margin/MarginEditor.tsx";
import { orderEditor } from "./order/OrderEditor.tsx";
import { paddingEditor } from "./padding/PaddingEditor.tsx";
import { positionEditor } from "./position/PositionEditor.tsx";
import { insetEditor } from "./inset/InsetEditor.tsx";
import { isolationEditor } from "./isolation/IsolationEditor.tsx";
import { objectFitEditor, objectPositionEditor } from "./object-fit/ObjectFitEditor.tsx";
import { opacityEditor } from "./opacity/OpacityEditor.tsx";
import { overflowEditor } from "./overflow/OverflowEditor.tsx";
import {
  fontFamilyEditor,
  fontSizeEditor,
  fontStyleEditor,
  fontVariantNumericEditor,
  fontWeightEditor,
  letterSpacingEditor,
  lineHeightEditor,
  textAlignEditor,
  textIndentEditor,
  textOverflowEditor,
  textTransformEditor,
  textWrapEditor,
  verticalAlignEditor,
  whiteSpaceEditor,
} from "./typography/TypographyEditors.tsx";
import { visibilityEditor } from "./visibility/VisibilityEditor.tsx";
import { contentEditor } from "./content/ContentEditor.tsx";
import { imageAltEditor, imageSrcEditor } from "./image/ImageEditors.tsx";
import { clipPathEditor } from "./clip-path/ClipPathEditor.tsx";
import { maskCompositeEditor } from "./mask/MaskCompositeEditor.tsx";
import { maskImageEditor } from "./mask/MaskImageEditor.tsx";
import { zIndexEditor } from "./z-index/ZIndexEditor.tsx";
import { sizeEditor } from "./size/SizeEditor.tsx";
import { normalizeQuery } from "./query.ts";
import type { PropertyEditor } from "./types.ts";
import { maxWidthEditor, minWidthEditor, widthEditor } from "./width/WidthEditor.tsx";
import { groupEntries } from "./listOrder.ts";

/**
 * All built-in property editors. Each lives in `editors/<name>/` with its
 * component (.tsx) and styles (.css); register it here and import its CSS in
 * `ui/styles/index.css`.
 */
export const editors: PropertyEditor[] = [
  imageSrcEditor,
  imageAltEditor,
  contentEditor,
  paddingEditor,
  marginEditor,
  widthEditor,
  minWidthEditor,
  maxWidthEditor,
  heightEditor,
  minHeightEditor,
  maxHeightEditor,
  sizeEditor,
  aspectRatioEditor,
  boxSizingEditor,
  displayEditor,
  floatEditor,
  gridColumnsEditor,
  gridRowsEditor,
  flexDirectionEditor,
  flexWrapEditor,
  gapEditor,
  justifyContentEditor,
  justifyItemsEditor,
  alignItemsEditor,
  alignContentEditor,
  alignSelfEditor,
  justifySelfEditor,
  colSpanEditor,
  colStartEditor,
  colEndEditor,
  rowSpanEditor,
  rowStartEditor,
  rowEndEditor,
  orderEditor,
  flexGrowEditor,
  flexShrinkEditor,
  flexBasisEditor,
  objectFitEditor,
  objectPositionEditor,
  overflowEditor,
  overscrollEditor,
  isolationEditor,
  positionEditor,
  insetEditor,
  zIndexEditor,
  backgroundColorEditor,
  backgroundImageEditor,
  backgroundClipEditor,
  borderEditor,
  borderRadiusEditor,
  cornerShapeEditor,
  opacityEditor,
  mixBlendModeEditor,
  backgroundBlendModeEditor,
  boxShadowEditor,
  filterEditor,
  backdropFilterEditor,
  progressiveBlurEditor,
  glassEditor,
  // translate, rotate and scale are its panel's rows (its embeds), not editors of their own.
  transformEditor,
  transformOriginEditor,
  transformStyleEditor,
  backfaceVisibilityEditor,
  perspectiveEditor,
  perspectiveOriginEditor,
  // Its timing rows are editors of their own too: `duration-300` shows just that row.
  transitionEditor,
  transitionDurationEditor,
  transitionEasingEditor,
  transitionDelayEditor,
  visibilityEditor,
  maskImageEditor,
  maskCompositeEditor,
  clipPathEditor,
  fontFamilyEditor,
  fontSizeEditor,
  fontStyleEditor,
  fontWeightEditor,
  lineHeightEditor,
  letterSpacingEditor,
  textAlignEditor,
  textColorEditor,
  fontVariantNumericEditor,
  textIndentEditor,
  textWrapEditor,
  whiteSpaceEditor,
  textOverflowEditor,
  lineClampEditor,
  outlineWidthEditor,
  outlineStyleEditor,
  outlineColorEditor,
  outlineOffsetEditor,
  textDecorationLineEditor,
  textDecorationColorEditor,
  textDecorationStyleEditor,
  textDecorationThicknessEditor,
  textUnderlineOffsetEditor,
  textTransformEditor,
  verticalAlignEditor,
  listStyleTypeEditor,
  listStylePositionEditor,
  cursorEditor,
  pointerEventsEditor,
  userSelectEditor,
  appearanceEditor,
  willChangeEditor,
  fillEditor,
  strokeEditor,
  strokeWidthEditor,
];

/**
 * Rank editors for a search query, best first (hyphens and spaces ignored):
 * 4. exact alias (`pt` → padding)
 * 3. exact label or property name
 * 2. label/property starting with the query (`pad`, `padding-t`)
 * 1½. a later word of a label/property/alias starting with it (`spa` → col-span,
 *    `cols` → grid-cols), so a word being typed beats letters in the middle of one
 * 1. label/property/alias containing it, within its words as written (`colu` in grid-columns; not `cols` in col-start)
 * Only names, properties, aliases (Tailwind's class names) and `types` (bg-image's noise) are searched.
 * ½. abbreviations: the query's letters appear in order in a label/property,
 *    starting at a word start (`wdt` → width, `mxw` → max-width). Ranked last,
 *    so it only matters when nothing better matches; among several, the one
 *    skipping the fewest letters (then the shortest name) wins.
 */
export function searchEditors(query: string, list: PropertyEditor[] = editors): PropertyEditor[] {
  const q = normalizeQuery(query);
  if (!q) return list;
  return rank(q, list).map((x) => x.editor);
}

/**
 * Most editors the dialog shows at once for an abbreviation. Prefix ties
 * aren't capped: they're a family the designer is typing (`font` → all five).
 */
const MAX_SHOWN = 4;

/**
 * The editors the dialog shows for a query:
 * - every editor tied for the best match, if that match is a prefix or better
 *   (`min` → min-width and, later, min-height; a Tailwind class's first word:
 *   `content` → contents, content-center) or an equally good abbreviation
 *   (`pdg` → the four padding rows, at most MAX_SHOWN); a substring-only best match shows just
 *   the top one, so a single letter doesn't flood the dialog;
 * - plus, for each shown editor that heads a family, the family's members
 *   (`w` → width, min-width, max-width);
 * - then, from two letters, every other editor with a word of its names that starts with the query (label, CSS
 *   property, Tailwind class, whose later words are often values: `row` finds flex-direction by flex-row), best
 *   first: `colu` → gap (column-gap), then grid-columns, col-span… Never inside a word: `ro` isn't overflow,
 *   background or grow, nor justify-content by justify-around (the owner's rule, 2026-12-14, after `ro` listed 27
 *   editors).
 */
export function matchEditors(query: string, list: PropertyEditor[] = editors): PropertyEditor[] {
  // A group's name, from three letters (`eff`, `typography`): every editor it lists, in its order, then what the name finds
  // otherwise (`image`: the image's src and alt, then background-image and mask-image). A property of that very name
  // first (`appearance`, before the Appearance group).
  const group = groupEntries(query);
  if (group) {
    const found = byName(query, list);
    const named = found.filter((e) => e.id === query.trim().toLowerCase());
    const listed = group.flatMap((id) => list.filter((e) => e.id === id && !named.includes(e)));
    return withoutHeld([...named, ...listed, ...found.filter((e) => !named.includes(e) && !listed.includes(e))]);
  }
  return withoutHeld(byName(query, list));
}

/**
 * Found with an editor that always shows it as a row of its own (`listsEmbeds`: transition's duration, easing and
 * delay), a row isn't listed again on its own, as the empty search's list doesn't (the owner's report, 2026-12-18:
 * `tr` and `transition` showed them twice, under the chips and after). Found alone (`duration`), it shows alone.
 * Not display's rows: display shows them only for some of its values (gap under grid).
 */
function withoutHeld(found: PropertyEditor[]): PropertyEditor[] {
  const held = new Set(found.filter((e) => e.listsEmbeds).flatMap((e) => e.embeds ?? []));
  return found.filter((e) => !held.has(e));
}

/** The editors `query` finds by their names (matchEditors, without the groups). */
function byName(query: string, list: PropertyEditor[]): PropertyEditor[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const ranked = rank(q, list);
  const best = ranked[0];
  if (!best) return [];
  // Ties count for prefix-or-better matches, and for abbreviations skipping
  // the same number of letters (`pdg` abbreviates every padding row alike;
  // the name-length tiebreak is ignored here).
  const tied = (x: (typeof ranked)[number]) =>
    x.score === best.score &&
    (best.score >= 1.75 || (best.score === 0.5 && Math.floor(x.penalty) === Math.floor(best.penalty)));
  const top = (best.score >= 1.75 || best.score === 0.5 ? ranked.filter(tied).map((x) => x.editor) : [best.editor])
    // Equally good matches keep the registry's order (padding: top, right, bottom, left).
    .sort((a, b) => list.indexOf(a) - list.indexOf(b));
  const shown: PropertyEditor[] = [];
  for (const editor of top) {
    for (const e of [editor, ...list.filter((m) => m.family === editor.id)]) {
      if (!shown.includes(e)) shown.push(e);
    }
  }
  const first = best.score >= 1.75 ? shown : shown.slice(0, MAX_SHOWN);
  // Then every other editor a word of whose names starts with the query, best first: an editor is found by any word of
  // its names (the owner's rule, 2026-12-11: `colu` showed gap, whose column-gap starts with it, and not
  // grid-columns), but only from a word's start (2026-12-14). From two letters: one letter starts most words.
  // Abbreviations (0.5) only count as the best match.
  if (q.length < 2) return first;
  // As written, with hyphens: `rows` isn't the start of Row start (`rowstart` without its hyphen).
  const part = asWritten(query);
  const rest = ranked
    .filter(
      (x) =>
        !first.includes(x.editor) &&
        ([x.editor.label, ...propertiesFor(x.editor, q)].some((n) => startsAWord(asWritten(n), part)) ||
          // A Tailwind class: from its start, and from a later word only from CLASS_WORDS_FROM letters.
          aliasesFor(x.editor, q).some((n) => (q.length >= CLASS_WORDS_FROM ? startsAWord(asWritten(n), part) : asWritten(n).startsWith(part)))),
    )
    .map((x) => x.editor);
  // Each with its family after it, as the best matches (`span` → col-span with col-start and col-end, then row-span
  // with row-start and row-end): a family is shown together wherever its head is.
  const withFamilies = [...first];
  for (const editor of rest) {
    for (const e of [editor, ...list.filter((m) => m.family === editor.id)]) if (!withFamilies.includes(e)) withFamilies.push(e);
  }
  return withFamilies;
}

/**
 * From how many letters a Tailwind class's later words count (`rou` finds bg-image by bg-repeat-round, `rot` filter
 * by hue-rotate-90): with two, `ro` listed them beside what it's mostly typed for, the rows and rotate (the owner's
 * call, 2026-12-14). A class's first word counts from the first letter, as the property names' words do.
 */
const CLASS_WORDS_FROM = 3;

/** The Tailwind classes whose later words count for a query (`q` normalized): every one, from CLASS_WORDS_FROM letters. */
const classesFor = (e: PropertyEditor, q: string) => (q.length >= CLASS_WORDS_FROM ? (e.aliases ?? []) : []);

/**
 * An editor's names for a query (`q` normalized), leaving out what's in its popover (`inPanel`: transform's rotate)
 * under CLASS_WORDS_FROM characters: `ro` is mostly typed for the rows, not for what's inside transform's panel.
 */
const outsidePanel = (e: PropertyEditor, q: string, names: string[]) =>
  q.length >= CLASS_WORDS_FROM || !e.inPanel?.length ? names : names.filter((n) => !e.inPanel?.includes(n));
const propertiesFor = (e: PropertyEditor, q: string) => outsidePanel(e, q, e.properties);
// An editor's feature types (`types`: bg-image's noise) are found as its Tailwind classes are.
const aliasesFor = (e: PropertyEditor, q: string) => outsidePanel(e, q, [...(e.aliases ?? []), ...(e.types ?? [])]);

/** A name or a query as written, lowercase, spaces as hyphens: `Grid columns` → `grid-columns`. */
const asWritten = (text: string) => text.toLowerCase().trim().replace(/\s+/g, "-");

/** Whether `part` is in `name` from the start of one of its words (`template-col` in grid-template-columns), never inside one. */
const startsAWord = (name: string, part: string) => name.split("-").some((_, i, words) => words.slice(i).join("-").startsWith(part));

/** A name's words, each with the rest of the name after it, hyphens gone: `Grid template rows` → `templaterows`, `rows`. */
function laterWords(name: string): string[] {
  const words = name.toLowerCase().split(/[\s-]+/);
  return words.slice(1).map((_, i) => words.slice(i + 1).join(""));
}

function rank(q: string, list: PropertyEditor[]): Array<{ editor: PropertyEditor; score: number; penalty: number }> {
  // `q` is already normalized; compare against normalized names too.
  const score = (e: PropertyEditor): number => {
    // What's in its popover only from CLASS_WORDS_FROM characters (outsidePanel).
    const aliases = aliasesFor(e, q);
    const properties = propertiesFor(e, q);
    if (aliases.some((a) => normalizeQuery(a) === q)) return 4;
    const names = [e.label, ...properties].map(normalizeQuery);
    if (names.some((n) => n === q)) return 3;
    if (names.some((n) => n.startsWith(q))) return 2;
    // A Tailwind class that starts with it, by whole words, or the first
    // word's start (`items` → items-center: align-items, not justify-items,
    // whose name only has the word later; `hue-rotate` → hue-rotate-90).
    // Not into a later word: `cols` isn't col-start.
    if (aliases.some((a) => startsByWords(a, q))) return 1.75;
    // A later word of its label, a CSS property or a Tailwind class (often a value: flex-row), and the words after it
    // (`rows` in Grid rows, `template-rows`, `cols` in grid-cols). Never inside a word. A class's later words only
    // from CLASS_WORDS_FROM letters.
    if ([e.label, ...properties, ...classesFor(e, q)].flatMap(laterWords).some((w) => w.startsWith(q))) return 1.5;
    return 0;
  };
  const abbreviation = (e: PropertyEditor): number | null => {
    const penalties = [e.label, ...propertiesFor(e, q)]
      .map((name) => {
        const skipped = abbreviationPenalty(q, name);
        return skipped === null ? null : skipped + name.length * 0.01; // shorter names win ties
      })
      .filter((p): p is number => p !== null);
    return penalties.length ? Math.min(...penalties) : null;
  };
  return list
    .map((editor) => {
      const s = score(editor);
      if (s > 0) return { editor, score: s, penalty: 0 };
      const p = abbreviation(editor);
      return { editor, score: p === null ? 0 : 0.5, penalty: p ?? 0 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.penalty - b.penalty);
}

const SEPARATOR = /[\s-]/;

/** Whether `alias` starts with the normalized query `q`: within its first word, or as whole words. */
function startsByWords(alias: string, q: string): boolean {
  const words = alias.toLowerCase().split(/[\s-]+/);
  if (words[0]?.startsWith(q)) return true;
  let joined = "";
  for (const word of words) {
    joined += word;
    if (joined === q) return true;
    if (joined.length >= q.length) return false;
  }
  return false;
}

/**
 * How many letters of `name` are skipped to find the query's letters in order,
 * starting at a word start (the beginning, or after a hyphen/space), plus 1
 * when that start isn't the name's first word. Null when the query isn't an
 * abbreviation of `name`. `wdt` in "width" skips 1 (the i).
 */
export function abbreviationPenalty(q: string, name: string): number | null {
  const n = name.toLowerCase();
  let best: number | null = null;
  for (let start = 0; start < n.length; start++) {
    const wordStart = start === 0 || SEPARATOR.test(n[start - 1] as string);
    if (!wordStart || n[start] !== q[0]) continue;
    let matched = 1;
    let skipped = 0;
    for (let j = start + 1; j < n.length && matched < q.length; j++) {
      const ch = n[j] as string;
      if (SEPARATOR.test(ch)) continue;
      if (ch === q[matched]) matched++;
      else skipped++;
    }
    // Starting at a later word ("width" in min-width) is a weaker abbreviation
    // than starting at the name itself: one extra step, so `wdt` prefers width.
    const penalty = skipped + (start > 0 ? 1 : 0);
    if (matched === q.length && (best === null || penalty < best)) best = penalty;
  }
  return best;
}
