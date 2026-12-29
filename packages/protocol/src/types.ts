import type { WebFont } from "./bridge.ts";
/**
 * The change-set model: what Pilot records while a designer edits, and what
 * gets handed to the agent (via clipboard or the local bridge).
 *
 * Pilot never edits source files. It captures *intent* as plain CSS
 * (property, before, after) on identifiable elements; the agent translates
 * that into the project's own conventions (Tailwind classes, CSS modules,
 * design tokens, styled-components...).
 */

/** How to find the edited element again. Several hints, from most to least precise. */
export interface ElementTarget {
  /** A CSS selector that matched exactly this element at capture time. */
  selector: string;
  /**
   * Where the element is, by tags and positions only (no classes):
   * `#react > main > div > article:nth-of-type(1)`. For Pilot to find it
   * again when its classes changed since (a variant picked, a prop set);
   * see the overlay's findTarget.
   */
  at?: string;
  /**
   * What tells it from the others like it, when the page changes around it (a card added before it, two swapped): how
   * many elements with its tag are beside it and each of its parents (`counts`, along `at`: its place holds while they
   * do), and the text of the copy it's in (`unit`: the card, `up` levels above it), as every card's button says "Buy".
   * `twin`: another on the page is just like it, words included. For Pilot to find it again; the prompt doesn't have it.
   */
  place?: { counts: string; unit?: { up: number; text: string }; twin?: true };
  /** The page it was on (the address's path), for Pilot to look for it there only: another page's `main > h1` isn't it. Absent: described before pages were kept. */
  page?: string;
  /** Human-readable DOM path, e.g. `main > section.hero > h1`. */
  path: string;
  tag: string;
  id?: string;
  classes: string[];
  /** Trimmed snippet of the element's text, to help the agent grep for it. */
  text?: string;
  /**
   * How many elements like it are on the page outside the job: the same
   * part of each copy of what repeats (every card's title), found by Pilot
   * from the page's structure. When they come from the same code, the
   * designer changed only some copies: the agent asks before changing them
   * all (see AgentQuestion). Absent: none.
   */
  lookAlikes?: number;
  /**
   * The component the look-alikes are instances of, when Pilot found them by
   * component (React, Vue: every `<ProductCard>`, whatever its props) rather
   * than by the page's structure.
   */
  lookAlikesOf?: string;
  /**
   * Every element like it on the page is in the job (Select similar, or each
   * one picked): the designer means them all. With `of`, they're every
   * instance of that component (the same part of each): the component itself
   * changes, wherever it's used, other pages too, never a variant. Without,
   * copies Pilot matched by the page's structure (plain HTML, no component):
   * the change stays on this page. Absent: none, or some left out (lookAlikes).
   */
  everyCopy?: { of?: string };
  /**
   * It's glass on the page (`--glass`, drawn by the glass script), or has glass in it: the prompt says how glass
   * works. Absent: no glass.
   */
  glass?: true;
  /**
   * It has the progressive blur on the page (`--progressive-blur`, drawn by its script), or something in it does: the
   * prompt says how it works. Absent: none.
   */
  progressiveBlur?: true;
  /** The same for the motion blur (`--motion-blur`). */
  motionBlur?: true;
  /** The component rendering it and its file, from the framework's dev info (React, Vue), when the page has it; the CLI finds a file the page couldn't name (`componentFile`). */
  source?: {
    component?: string;
    file?: string;
    line?: number;
  };
  /**
   * What Pilot's code search finds the element by, besides its own tag,
   * classes, id and text (the CLI's locate.ts): no one detail is reliable
   * (classes repeat, text comes from data), several together are.
   */
  context?: ElementContext;
  /**
   * Its style now, for a comment or a task (what they'll change isn't known):
   * see CurrentStyle. Absent for Send's edits, whose changes say it.
   */
  style?: CurrentStyle[];
}

/**
 * One property of an element's style as the page has it: the value its CSS
 * declares (`var(--tracking-tight)`), what that comes to (`-0.4px`, when it
 * differs), and where it's set: a rule (its selector), the element's own
 * `style`, or inherited from a parent (typography).
 */
export interface CurrentStyle {
  property: string;
  value: string;
  computed?: string;
  source?: StyleSource | { kind: "inherited" };
}

/** A token of the page (a CSS variable on its root), with what it comes to at the page's width when that differs (a fluid `clamp()` in px). */
export interface PageToken {
  name: string;
  value: string;
  now?: string;
}

/** See ElementTarget.context. Each list short and capped: a few strings each. */
export interface ElementContext {
  /** The texts inside it, each on its own: its own text nodes and its descendants' (a nav's link labels), trimmed, in page order. */
  texts?: string[];
  /** Attribute values that say what it is, its own and its descendants': `href`, `src`, `alt`, `aria-label`, `title`, `name`, `placeholder`, `for`, `style`, `data-*`. */
  attrs?: string[];
  /** Its parent, grandparent and great-grandparent, nearest first. */
  parents?: Array<{ tag: string; id?: string; classes: string[] }>;
  /** The page's texts right before and right after it (outside it): which of several copies of the same markup it is (the `#` beside each heading). */
  before?: string;
  after?: string;
  /** The nearest heading above it on the page (outside it): which section of several alike it's in. */
  heading?: string;
}

export interface StyleChange {
  /** CSS property in kebab-case, e.g. `border-radius`. */
  property: string;
  /**
   * The page's own value before the edit, as declared in its CSS (`16px`,
   * `var(--space-4)`), or "" when the page doesn't set the property.
   */
  from: string;
  /** Value the designer set ("" when `removed`). */
  to: string;
  /**
   * The designer removed the property for this element: it shouldn't declare
   * it at all, so it gets whatever the cascade gives without that
   * declaration (another rule, the inherited value, or the default). Not the
   * same as setting it to `0` or `none`. `from` is the removed value.
   */
  removed?: boolean;
  /** Where `from` is declared in the page's CSS, when known. */
  source?: StyleSource;
  /**
   * `from` is declared `!important` (Tailwind's `!pt-4`, `padding: 1rem
   * !important`): the agent changes that declaration and keeps it important,
   * so the new value still wins where the old one did.
   */
  important?: boolean;
  /**
   * The viewport widths the change is for, as the designer set them (the
   * width chip in Pilot's search). Absent: the base value, the one declared
   * without a media query (the project's breakpoints keep theirs).
   */
  widths?: WidthRange;
  /**
   * The modifiers the change is for besides widths, together, in STATES
   * order: element states (`["hover", "active"]`: hovered and pressed), the
   * color scheme (`dark`, `light`: only in that mode), a pseudo-element
   * (`before`, `after`, `placeholder`: its `::before`, not the element
   * itself). Absent: the element as it is.
   */
  states?: ElementState[];
  /**
   * A condition the designer described in words ("the parent .card has
   * focus inside"), with Pilot's reading of it as CSS: the change applies
   * only while it holds, besides its widths and states. Absent: none.
   */
  condition?: StyleCondition;
  /** What the code took away from under it since it was made. */
  stale?: StaleChange;
  /**
   * What already gives `to` on the page now: its tokens (`var(--space-md)`)
   * and its single-purpose classes (`.padding-md`), compared as the browser
   * computes them. `fluid`: some tokens change with the viewport, equal at
   * this width only. Absent: none, or `to` is a token already.
   */
  equivalents?: { tokens: string[]; classes: string[]; fluid?: boolean };
}

/**
 * The modifiers a change can be for besides widths, Tailwind's variants:
 * the color scheme (`dark`, `light`), CSS's pseudo-classes (`hover`…), and
 * pseudo-elements (`before`, `after`, `placeholder`). Named states, as most
 * are.
 */
/**
 * A condition described in words, read into CSS. `selector` has `&` for the
 * element, as its subject (`.card:focus-within &`, `&[data-open]`,
 * `&:has(+ .error)`); `media` is a media condition (`print`,
 * `(prefers-reduced-motion: reduce)`); `container` a container query. Any of them.
 */
export interface StyleCondition {
  /** The designer's words, as typed. */
  words: string;
  selector?: string;
  media?: string;
  /** A container query: the width of the element's nearest container (`(width < 400px)`). */
  container?: string;
  /**
   * A short name for it, given by the agent when it wrote it (`group-hover`,
   * `data-open`): what Pilot's pill and menu show from then on. A label only,
   * not code.
   */
  label?: string;
  /** A condition the project's CSS already has (found on the page): a change under it changes its rule. */
  project?: true;
  /**
   * A condition the project uses on another element, offered on this one (the `/` menu's, from around it): the
   * selector of the rule it was found in (`.card:hover .title`), for the agent to write it the same way.
   */
  usedOn?: string;
}

export type ElementState = ColorScheme | "hover" | "focus" | "focus-visible" | "active" | PseudoElement;

/** A color scheme: the page in dark or light mode. */
export type ColorScheme = "dark" | "light";
/** A pseudo-element of the element: its `::before`, `::after`, `::placeholder`. */
export type PseudoElement = "before" | "after" | "placeholder";

/**
 * Every state, in the order they're written (Tailwind's variant order: the
 * scheme first, the pseudo-element last: `dark:hover:before:`).
 */
export const STATES: readonly ElementState[] = ["dark", "light", "hover", "focus", "focus-visible", "active", "before", "after", "placeholder"];

/** Whether a state is a color scheme (a condition on the page, not the element). */
export function isColorScheme(state: ElementState): state is ColorScheme {
  return state === "dark" || state === "light";
}

/** Whether a state is a pseudo-element (what's styled, not a condition). */
export function isPseudoElement(state: ElementState): state is PseudoElement {
  return state === "before" || state === "after" || state === "placeholder";
}

/** States in STATES order, each once. */
export function sortStates(states: Iterable<ElementState>): ElementState[] {
  const set = new Set(states);
  return STATES.filter((s) => set.has(s));
}

/**
 * Viewport widths in CSS px, both ends included: `{ min: 768 }` is 768px and
 * up, `{ max: 767 }` is to 767px (and below), `{ min: 768, max: 1199 }` is 768–1199px.
 * At least one end is set.
 */
export interface WidthRange {
  min?: number;
  max?: number;
}

/** Where a value is declared in the page's CSS. */
export type StyleSource =
  /** The element's own style attribute, in the app's markup. */
  | { kind: "inline" }
  /**
   * A stylesheet rule. `elements`: how many elements on the page that
   * selector matches, so the agent can tell a one-off from a shared rule.
   */
  | {
      kind: "rule";
      selector: string;
      elements?: number;
      /** The `@media` conditions the rule sits in, e.g. `(min-width: 768px)`, when any. */
      media?: string;
      /**
       * For a removal: other rules on the element declaring the very same
       * value (a utility framework composing it from several classes,
       * Tailwind's `shadow-card` and `ring-1`): removed with it.
       */
      also?: string[];
    };

/**
 * The designer rewrote some of the element's text (double-click, inline):
 * its copy, not its style. The whole text of an element that has only text,
 * or one run of it between child elements (the text before a `<code>`).
 * Whitespace runs are one space, trimmed.
 */
export interface TextChange {
  /** The page's own text before the edit. */
  from: string;
  /** The text the designer typed. */
  to: string;
  /** The code cut the text up since (`Plan the <b>week</b>`): the element's whole text now. `from` is as it was when edited. */
  now?: string;
}

/**
 * What a change relied on when the designer made it, gone from the code since (a sync, another branch): written as it
 * is, it would do nothing.
 */
export interface StaleChange {
  /** The layout its property needs (`gap`: `display: grid`), and what's there instead. */
  layout?: { was: string; now: string };
  /** Its condition: nothing on the page is what it's about anymore (`gone`), or the project's CSS no longer has it for this element (`unused`). */
  condition?: "gone" | "unused";
  /** Tokens it uses that the page no longer defines, with what they came to. */
  tokens?: Record<string, string>;
}

/**
 * An image's attribute the designer changed (the Image section, for an
 * `<img>`): `src`, the image it shows (an address on the site, as the page
 * loads it: `/images/hero.jpg`), or `alt`, what a screen reader says for it.
 * For every width and state.
 */
export interface AttributeChange {
  name: "src" | "alt";
  /** The attribute as the page's code gives it; absent when the element has none. */
  from?: string;
  to: string;
}

export interface ElementEdit {
  target: ElementTarget;
  /** CSS changes; empty when only the text or an attribute changed. */
  changes: StyleChange[];
  /** New texts for the element, when the designer edited them (one per text run). */
  texts?: TextChange[];
  /** An image's new `src` or `alt` (see AttributeChange). */
  attributes?: AttributeChange[];
  /**
   * The element wasn't on the page when this was sent: removed, or not shown now (a closed dialog, another view).
   * `target` is as it was when changed. The agent applies the changes if it finds its code, else skips them quietly.
   */
  absent?: true;
  /**
   * The path of the page it was changed on (`/pricing`), when sent from another one (then `absent` too): the change
   * set's `page` is where Send was pressed. Its code is looked for as that page's, and the agent says when it can't
   * find it: the designer isn't there to see it didn't land.
   */
  page?: string;
}

/**
 * A task for the agent about one element, sent instead of edits: the
 * selection's Make responsive action. The agent works out the changes
 * itself (formatPrompt spells out how); there are no designer values, so
 * Pilot can't check the result and takes the agent's word.
 */
export interface ResponsiveRequest {
  kind: "responsive";
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  /**
   * The viewport widths the page's media queries test, in CSS px, ascending
   * (Pilot reads them from its stylesheets). Empty when it has none.
   */
  breakpoints: number[];
  /** Files the designer attached when asking (from the comment box's `/` actions), as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment (see CommentReference). */
  references?: CommentReference[];
}

/**
 * Break and fix: the agent makes one element hold up with odd but realistic
 * content (very long text, long words, many items, images that fail or come
 * in odd shapes) without changing its usual look. Pilot stress-tests it
 * itself first, in its copy of the page (`found`: what breaks, at which
 * width, with which content), and again when the agent is done, with the
 * width check of its usual content.
 */
export interface BreakFixRequest {
  kind: "break-and-fix";
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  /** The page's breakpoints, as for ResponsiveRequest. */
  breakpoints: number[];
  /** Files the designer attached when asking, as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment (see CommentReference). */
  references?: CommentReference[];
  /** What Pilot's stress test found before the job, as lines (`With long text, at 375px: …`); empty: nothing broke. */
  found?: string[];
  /** What Pilot's stress test tried (`long text, long words, many items…, at 375, 768, 1440px`): for the agent. */
  tested?: string;
}

/**
 * Make accessible: the agent fixes what Pilot's accessibility audit of one
 * element finds (`found`: contrast, names, focus, tap targets, motion),
 * reviews its code for what can't be measured, and changes nothing of its
 * layout. Pilot audits it again when the agent is done, and checks every
 * element's box at every width against before.
 */
export interface AccessibleRequest {
  kind: "accessible";
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  /** The page's breakpoints, as for ResponsiveRequest. */
  breakpoints: number[];
  /** Files the designer attached when asking, as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment (see CommentReference). */
  references?: CommentReference[];
  /** What Pilot's audit found before the job, as lines; empty: nothing it measures. */
  found?: string[];
  /** What Pilot's audit checked (`contrast in light and dark, names, focus, tap targets, motion`): for the agent. */
  tested?: string;
}

/**
 * Variants: the agent proposes three versions of the element (or the
 * elements selected together) as plain CSS and text, in the direction the
 * designer's note gives, without editing any file (Job.variants). Pilot shows
 * each on the page, the designer switches between them and sends the one they
 * pick as ordinary edits.
 */
export interface VariantsRequest {
  kind: "variants";
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  /** The page's breakpoints, as for ResponsiveRequest. */
  breakpoints: number[];
  /** Files the designer attached when asking, as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment (see CommentReference). */
  references?: CommentReference[];
  /**
   * The elements inside the selected ones, numbered after them (the first selected is 1), each with its style now:
   * a version styles each on its own, as a designer would, never the container reaching in. Capped (MAX_INNER).
   */
  inside?: InnerElement[];
  /** How many more are inside, past the cap: not listed, so not changed. */
  insideMore?: number;
  /** A picture of the (first) selected element as the page shows it now, taken by Pilot: an image attachment. */
  picture?: CommentAttachment;
  /** How close the versions stay to the project's design system, as the designer set it (none: `stretch`). */
  level?: SystemLevel;
}

/**
 * How close a `variants` job's versions stay to the project's design system, the designer's choice: `system`, only
 * its tokens and what its components do (a mature system); `stretch`, tokens first, a new value where it makes the
 * idea work (the default); `explore`, new typefaces, colors and scales welcome (early or rebrand work).
 */
export type SystemLevel = "system" | "stretch" | "explore";
export const SYSTEM_LEVELS: readonly SystemLevel[] = ["system", "stretch", "explore"];

/** An element inside one a `variants` job is about (VariantsRequest.inside). */
export interface InnerElement {
  /** Its number in the job, after the selected elements'. */
  n: number;
  /** The number of the element it's directly in (a selected one, or another inner one). */
  in: number;
  /** How to find it, and its style now (`style`, as for a selected element's). */
  target: ElementTarget;
}

/** Inner elements at most in a `variants` job: what a designer restyles in one block, not a whole page. */
export const MAX_INNER = 40;

/**
 * pilot-name-elements (the owner's ask, 2026-12-21: overlapping elements are hard to tell apart, a plain `div` says
 * nothing): the agent names the selected element and the elements inside it that have no name yet, in the code, with
 * the project's naming attribute (`data-name` where it has none), so Pilot's hover label and DOM tree say what each
 * is, as a design tool's layer names. Nothing to check: taken on the agent's word, its reply the names it added.
 */
export interface NameRequest {
  kind: "name";
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  /** The page's breakpoints, as for ResponsiveRequest. */
  breakpoints: number[];
  /** Files the designer attached when asking, as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment (see CommentReference). */
  references?: CommentReference[];
  /** The selected elements and what's inside them, in page order, as an outline: what to name, and what's named. */
  outline: NamingEntry[];
  /** How many more are inside, past the cap (MAX_NAMING): not listed. */
  outlineMore?: number;
  /** The project's own naming attributes (mountPilot's `nameAttributes`), the one to write first. */
  nameAttributes?: string[];
}

/** An element in a `name` job's outline (NameRequest.outline). */
export interface NamingEntry {
  /** How deep it is: 0 for a selected element, 1 for what's directly in it… */
  depth: number;
  tag: string;
  classes: string[];
  /** Its own words, on a line. */
  text?: string;
  /** Its name, when it has one (a component's, `#id`, a naming attribute): left as it is. None: to name. */
  name?: string;
}

/** Elements at most in a `name` job's outline: a section of a page, not a whole app. */
export const MAX_NAMING = 80;

/**
 * pilot-find-element (the owner's ask, 2026-12-21: which element has the shadow is hard to tell, and the one selected
 * is often not it): the designer says in their own words what they're looking for ("the card's shadow", "the
 * element with the background image"), the agent says which element it is, and Pilot selects it for them to edit by
 * hand. The agent reads what Pilot sends of the page around the selection (`around`), the code only when that isn't
 * enough, and changes nothing. Its answer is one of those elements, by number (Job.found), checked on the page.
 */
export interface FindRequest {
  kind: "find";
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  /** The page's breakpoints, as for ResponsiveRequest. */
  breakpoints: number[];
  /** Files the designer attached when asking, as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment (see CommentReference). */
  references?: CommentReference[];
  /**
   * The elements around the selection, numbered from 1 in this order: its ancestors from the page down, the selected
   * ones, what's inside them, their siblings, and what else is under them on screen (an overlay, a backdrop).
   */
  around: AroundEntry[];
  /** How many more are inside the selected ones, past the cap (MAX_AROUND): not listed. */
  aroundMore?: number;
}

/** An element in a `find` job's list (FindRequest.around). */
export interface AroundEntry {
  /** To find it again on the page when the agent names it. */
  target: ElementTarget;
  /** Where it is from the selection. */
  relation: "ancestor" | "selected" | "inside" | "sibling" | "under";
  tag: string;
  classes: string[];
  /** Its name (a component's, `#id`, a naming attribute), when it has one. */
  name?: string;
  /** Its own words, on a line. */
  text?: string;
  /** What it paints, as its CSS declares it (`box-shadow`, `background-image`…), its `::before`, `::after` and hover's apart. */
  paints?: AroundPaint[];
}

/** A property an element (in a state, or its pseudo-element) declares, in a `find` job's list. */
export interface AroundPaint {
  property: string;
  value: string;
  /** Only there: `hover`, `before`, `after`. */
  state?: "hover" | "before" | "after";
}

/** Elements at most in a `find` job's list. */
export const MAX_AROUND = 60;

/** A task about one element (not edits, not a comment): Pilot checks it when it's done. */
export type TaskRequest = ResponsiveRequest | BreakFixRequest | AccessibleRequest;

/** The task kinds, for code that treats them alike. */
export const TASK_KINDS: readonly TaskRequest["kind"][] = ["responsive", "break-and-fix", "accessible"];

/**
 * An action asked from the comment box (`/responsive`, `/break`, `/props`):
 * a job of its own about the element, shown in the thread as the
 * designer's message. The words typed with it go as its note.
 */
export type CommentAction = TaskRequest["kind"] | "props" | "variants" | "name" | "find";

/** A prop's value as Pilot reads it from the page, or as the designer sets it. */
export type PropValue = string | number | boolean;

/**
 * One prop of a component, as the agent reads it from the code (`/props`,
 * returned with `pilot_done`'s `props`): what the designer can set from the
 * thread. `options`: one of a set of values (a variant, a size); `boolean`:
 * on or off; `text` or `number`: typed.
 */
export interface PropSpec {
  name: string;
  type: "options" | "boolean" | "text" | "number";
  /** For `options`: every value it accepts, in the code's order. */
  options?: string[];
  default?: PropValue;
  /** What it does, in a few words, when its name doesn't say. */
  description?: string;
}

/** A prop the designer set on one instance, from what it was (on the page) to what they picked. */
export interface PropChange {
  name: string;
  from?: PropValue;
  to: PropValue;
}

/**
 * `/props` on a component's instance: the agent reads the component's code
 * and lists the props that change how it looks (see PropSpec), changing
 * nothing. Pilot shows them in the thread; the designer's picks go back as
 * a comment (`props` on the message).
 */
export interface PropsRequest {
  kind: "props";
  target: ElementTarget;
  others?: ElementTarget[];
  breakpoints: number[];
  /** The component the element is the top of: its instance's props are the ones listed. */
  component: string;
  /** The instance's props now, read from the page (strings, numbers, on-off; not handlers, children or objects). */
  current: Record<string, PropValue>;
  /** The file where this instance is written (`<ProductCard …>`), when the framework says. */
  usedIn?: string;
  /** Files the designer attached when asking, as on a comment. */
  attachments?: CommentAttachment[];
  /** What the designer mentioned with `@` in its note, as on a comment. */
  references?: CommentReference[];
}

/** One message of a comment thread: the designer's, or the agent's reply (its `pilot_done` notes). */
export interface CommentMessage {
  from: "designer" | "agent";
  /** The words; may be empty when the designer sent only attachments. */
  text: string;
  /** ISO timestamp. */
  at: string;
  /** Files the designer attached (screenshots, sketches, notes, a spec): they may hold the instructions. */
  attachments?: CommentAttachment[];
  /** The designer's message asked for an action (Make responsive), sent as a task: see CommentAction. */
  action?: CommentAction;
  /**
   * The designer picked one of their agent's skills from the `/` list (its
   * name, see ProjectSkill): the comment goes as usual, and the agent uses
   * that skill for it.
   */
  skill?: string;
  /** What the designer mentioned with `@` (a token, a component, an element), picked from Pilot's list: exact, for the agent to use as is. */
  references?: CommentReference[];
  /** The element's pseudo-element that was selected when the designer wrote it (its row in the DOM tree, its pill on). */
  pseudo?: "before" | "after";
  /** The props the designer set on the instance, from the agent's `/props` list: where it's written, not in the component. */
  props?: { component: string; usedIn?: string; set: PropChange[] };
  /** pilot-variants: the version the edits sent with it are (`B · Brand halo`), picked from the agent's versions. */
  version?: string;
  /**
   * Its values that aren't the project's design system yet (Pilot's check), and the level it was asked at: new ones
   * become tokens. `fonts`: the version's typefaces from Google Fonts, which only Pilot's preview loaded so far.
   */
  newValues?: { values: string[]; level: SystemLevel; fonts?: WebFont[] };
}

/**
 * Something the designer mentioned in a comment with `@`, picked from
 * Pilot's list or typed: a design token with its value now, a component
 * (with an instance on the page, or its file in the project), an element on
 * the page, one of the page's breakpoints, or a name Pilot found nowhere (`unlisted`, for the agent to look
 * for). `name` is the thing's own name: the text reads it as `mentionText()`
 * (a token as is, the others after `@`).
 */
export type CommentReference =
  | { kind: "token"; name: string; value: string; source?: ComponentFile }
  | { kind: "component"; name: string; target?: ElementTarget; source?: ComponentFile }
  | { kind: "element"; name: string; target: ElementTarget }
  /** One of the page's breakpoints (`768px`): a width its media queries test. */
  | { kind: "breakpoint"; name: string; width: number }
  | { kind: "unlisted"; name: string };

/** Where a component is declared in the project, relative to the project's folder. */
export interface ComponentFile {
  file: string;
  line?: number;
}

/** How a reference reads in the comment's text: a token by its name (`--color-accent`), the others after `@` (`@ProductCard`). */
export function mentionText(reference: CommentReference): string {
  return reference.kind === "token" ? reference.name : `@${reference.name}`;
}

/**
 * A file attached to a comment: an image, a text file or a PDF. The page
 * uploads it to the hub, which saves it in the OS temp folder (never the
 * project) and names it by its content (`id`: a SHA-256 and the type's
 * extension). The page sends only the id; the hub, taking the job, adds
 * `path`, so a page can't point the agent at another file.
 */
export interface CommentAttachment {
  id: string;
  /** The file's name on the designer's machine, for the prompt. */
  name?: string;
  /** Where the hub saved it (absolute): set by the hub, never by the page. */
  path?: string;
}

/** The types an attachment can be, by the extension it's saved with. */
export const ATTACHMENT_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
} as const;

export type AttachmentExtension = keyof typeof ATTACHMENT_TYPES;

/** An attachment id: a SHA-256 of the file, and its type's extension. */
export const ATTACHMENT_ID = /^[a-f0-9]{64}\.(png|jpg|gif|webp|pdf|txt|md|csv|json)$/;

/** What an attachment is, from its id or file name: how it's previewed and shown to the agent. */
export function attachmentKind(name: string): "image" | "pdf" | "text" {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext === "pdf" ? "pdf" : ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "gif" || ext === "webp" ? "image" : "text";
}

/** File extensions taken as each type when the browser gives none (or a vague one): `.md`, `.log`… */
const BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  log: "text/plain",
  text: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  json: "application/json",
};

/** The type a file is attached as, from its name and the type the browser gave; null when Pilot doesn't take it. */
export function attachmentType(name: string, type: string): string | null {
  const given = type.split(";")[0]?.trim().toLowerCase() ?? "";
  if ((Object.values(ATTACHMENT_TYPES) as string[]).includes(given)) return given;
  return BY_EXTENSION[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/** What the file picker offers: the types, and the extensions browsers may give no type for. */
export const ATTACHMENT_ACCEPT = [...new Set(Object.values(ATTACHMENT_TYPES))].join(",") + "," + Object.keys(BY_EXTENSION).map((e) => `.${e}`).join(",");

/**
 * A comment on one element (the toolbar's Comment tool): free text, sent
 * right away. The thread's last message is the designer's, what to do now;
 * the ones before it are the conversation so far.
 */
export interface CommentRequest {
  kind: "comment";
  /** The thread's agent session, when Pilot ran the agent for its earlier messages: resumed, so the agent remembers the thread (see AgentSession). */
  session?: AgentSession;
  target: ElementTarget;
  /** The other elements selected with `target` (see requestTargets). */
  others?: ElementTarget[];
  thread: CommentMessage[];
  /** The page's breakpoints, as for ResponsiveRequest: the comment may be about one width. */
  breakpoints: number[];
}

export type AgentRequest = TaskRequest | CommentRequest | PropsRequest | VariantsRequest | NameRequest | FindRequest;

/**
 * A session of the agent's command-line tool, when Pilot runs the agent for
 * a job (docs/handoff.md, *Agent runs*): which agent (`claude`, `codex`,
 * `cursor`), and its session id there. Resumed for the job's follow-up and
 * a comment thread's next message; only by the same agent.
 */
export interface AgentSession {
  agent: string;
  id: string;
}

/**
 * The elements a request is about: `target`, the first the designer
 * selected (where the comment's thread is, and the one Pilot's width check
 * measures), then the others selected with it. A comment or a task on
 * several elements is one job about all of them ("these cards").
 */
export function requestTargets(request: AgentRequest): ElementTarget[] {
  return [request.target, ...(request.others ?? [])];
}

export interface ChangeSet {
  id: string;
  /** ISO timestamp. */
  createdAt: string;
  page: {
    url: string;
    title: string;
    viewport: { width: number; height: number };
  };
  edits: ElementEdit[];
  /** A task instead of edits (then `edits` is empty): see AgentRequest. */
  request?: AgentRequest;
  /**
   * The page's tokens, for a comment or a task: the scales the agent can pick
   * from, whatever they change. Pilot's CLI says them, or the project's
   * Tailwind theme instead.
   */
  tokens?: PageToken[];
  /** Free-form note from the designer ("make this feel lighter", etc.). */
  note?: string;
  /**
   * The project's file tokens its changes use (`var(--color-brand-primary)`):
   * CSS variables of Pilot's own, for the preview, that stand for tokens in
   * the project's files (`color.brand.primary` in `tokens/colors.json`). The
   * agent writes the token the project's way, never the `var(--…)`.
   */
  fileTokens?: FileTokenUse[];
}

/** A file token a change uses: its variable in Pilot's preview, and the token it stands for. */
export interface FileTokenUse {
  variable: string;
  name: string;
  value: string;
  file: string;
  line?: number;
}
