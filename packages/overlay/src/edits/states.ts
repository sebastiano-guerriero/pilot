import { type ElementState, STATES, isColorScheme, isPseudoElement, sortStates } from "@pilot/protocol";

/**
 * The state pills: which element states the designer's changes are for, all
 * together (hover and active: hovered and pressed). Set by typing Tailwind's
 * variant at the start of the search (`hover:`, `focus-visible:`) or from the
 * `/` menu. No pill: the element as it is.
 */

/** `hover:`, `focus-visible:`… (the colon ends it, as Tailwind writes them). */
const TOKEN = new RegExp(`^\\s*(${[...STATES].sort((a, b) => b.length - a.length).join("|")}):`, "i");

/**
 * Take the state tokens off the start of the search text: `hover:active:bg`
 * → hover and active (added to `current`) and the query `bg`. `states` is
 * null when the text starts with none (it's all search).
 */
export function takeStates(text: string, current: readonly ElementState[]): { states: ElementState[] | null; rest: string } {
  let states: ElementState[] | null = null;
  let rest = text;
  for (let match = TOKEN.exec(rest); match; match = TOKEN.exec(rest)) {
    states = withState(states ?? current, (match[1] as string).toLowerCase() as ElementState);
    rest = rest.slice(match[0].length);
  }
  return { states, rest };
}

/**
 * The states with one added. One color scheme and one pseudo-element at a
 * time: `light` replaces `dark` (a rule can't be for both), `after` replaces
 * `before`.
 */
export function withState(states: readonly ElementState[], state: ElementState): ElementState[] {
  const kind = (s: ElementState) => (isColorScheme(s) ? "scheme" : isPseudoElement(s) ? "pseudo" : s);
  return sortStates([...states.filter((s) => kind(s) !== kind(state)), state]);
}

/** The same states, in any order. */
export function sameStates(a: readonly ElementState[] | undefined, b: readonly ElementState[] | undefined): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((s) => y.includes(s));
}

/**
 * The states force state can make hold (the pill's checkbox, EditHistory.force): the element's interaction states,
 * hover, focus, focus-visible, active. Not a pseudo-element (it's which box is edited, not when) nor the color
 * scheme (forced on one element, only it would turn dark, not the page around it: the owner's call, 2026-12-18).
 */
export function forceableStates(states: readonly ElementState[] | undefined): ElementState[] {
  return (states ?? []).filter((s) => !isColorScheme(s) && !isPseudoElement(s));
}

/**
 * CSS for the states, after the element's selector: `:hover:active`, then a
 * pseudo-element last (`:hover::before`). A color scheme isn't written here:
 * it's a condition around the rule, the project's way (dom/scheme.ts schemeParts).
 */
export function stateSelector(states: readonly ElementState[] | undefined): string {
  const list = states ?? [];
  const classes = list.filter((s) => !isColorScheme(s) && !isPseudoElement(s)).map((s) => `:${s}`);
  const element = list.filter(isPseudoElement).map((s) => `::${s}`);
  return [...classes, ...element].join("");
}

/**
 * What `default` keeps of the state pills: the pseudo-element (`before`, `after`, `placeholder`). It says which box
 * is edited, not a condition it's edited under, so `default` beside `dark:before` is the `::before` without dark
 * (the owner's call, 2026-12-14: before, `default` dropped it too, and switched to the element itself, another box).
 */
export function defaultStates(states: readonly ElementState[]): ElementState[] {
  return states.filter(isPseudoElement);
}

/** Whether `default` has something to drop: a width, a condition, or a state that isn't a pseudo-element. With only `after`, there's no `default`. */
export function hasDefault(widths: unknown, states: readonly ElementState[], condition: unknown): boolean {
  return !!widths || !!condition || states.some((s) => !isPseudoElement(s));
}
