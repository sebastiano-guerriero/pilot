import { type ElementState, isPseudoElement } from "@pilot/protocol";
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { forceableStates, hasDefault, takeStates, withState } from "../../../edits/states.ts";
import { type Condition, conditionFrom, conditionKey, conditionLabel, hasCss } from "../../../edits/condition.ts";
import type { EditHistory, ForcePill } from "../../../edits/history.ts";
import { pageBreakpoints } from "../../../dom/breakpoints.ts";
import { ALL_WIDTHS, type PartialWidth, type WidthChip, chipRange, inWidths, isBaseChip, takeWidths, widthSuggestion, widthToFinish } from "../../../edits/widths.ts";
import { MODIFIERS, type Modifier, isModifierQuery, matchModifiers } from "../../../search/modifiers.ts";
import { scrollWithin } from "../../../dom/reveal.ts";
import { Icon } from "../Icon/Icon.tsx";
import { ScrollThumb } from "../ScrollThumb/ScrollThumb.tsx";

interface PropertySearchProps {
  value: string;
  onChange(value: string): void;
  onKeyDown?(e: KeyboardEvent): void;
  /** The field itself, so the dialog can move focus back to it. */
  inputRef: RefObject<HTMLInputElement | null>;
  /** The width chip: the viewport widths changes are for. null: no chip (the rule that applies at the window's width). */
  widths?: WidthChip | null;
  /** The chip changed: typed (`from-1200 `, `base `), picked in the `/` menu, or removed (null). Without it, no chip. */
  onWidthsChange?(widths: WidthChip | null): void;
  /** The window's width now, to show when it's outside the chip's range. */
  viewportWidth?: number;
  /** The state pills: the element states changes are for, together. [] for none. */
  states?: ElementState[];
  /** The state pills changed: typed (`hover:`), picked in the `/` menu, or removed. */
  onStatesChange?(states: ElementState[]): void;
  /** The `default` pill is on instead of the states' (the element as it is). */
  defaultState?: boolean;
  /** `default` or the states' pill was clicked. */
  onDefaultStateChange?(on: boolean): void;
  /**
   * The modifiers used on the element (search/used.ts), listed first in the
   * `/` menu, marked; a state used alone takes its general row's place.
   */
  used?: Modifier[];
  /** Take focus when it appears (default). False when the selection came from somewhere that keeps focus (the DOM tree). */
  autoFocus?: boolean;
  /** The element edited: what a condition's words are read for (edits/condition.ts). */
  element?: Element;
  /** The other selected elements: force state is on for them too. */
  others?: readonly Element[];
  /** A condition described in words, in the modifiers' pill (null: none). */
  condition?: Condition | null;
  /** The condition was set (Create modifier) or removed. Without it, no Create modifier. */
  onConditionChange?(condition: Condition | null): void;
  /** Where a condition is forced on (the preview only): EditHistory.force. */
  history?: EditHistory;
}

/**
 * The property search field. Focused as soon as it appears, its text selected
 * (a query carried over from the previous selection): typing replaces it, and
 * Tab/Enter goes straight into its editor.
 */
export function PropertySearch({
  value,
  onChange,
  onKeyDown,
  inputRef,
  widths = null,
  onWidthsChange,
  viewportWidth,
  states = [],
  onStatesChange,
  defaultState = false,
  onDefaultStateChange,
  used = NO_MODIFIERS,
  autoFocus = true,
  element,
  others = NO_ELEMENTS,
  condition = null,
  onConditionChange,
  history,
}: PropertySearchProps) {
  useEffect(() => {
    if (!autoFocus) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  // Modifiers typed at the start become pills: `from-1200 ` / `to-767 ` the
  // width chip, `hover:` / `active:`… a state; the rest is the search. They
  // can come in any order (`hover:from-768 `).
  const onInput = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    let rest = input.value;
    let range = widths;
    let nextStates = states;
    let taken = false;
    for (;;) {
      const w = onWidthsChange ? takeWidths(rest, range) : null;
      if (w?.range) {
        range = w.range;
        rest = w.rest;
        taken = true;
        continue;
      }
      const s = onStatesChange ? takeStates(rest, nextStates) : null;
      if (s?.states) {
        nextStates = s.states;
        rest = s.rest;
        taken = true;
        continue;
      }
      break;
    }
    // Spaces before the search mean nothing, and one left alone hid the placeholder (it was carried to the
    // next element's dialog, which looked empty but wasn't): they go.
    const trimmed = rest.trimStart();
    if (taken || trimmed !== rest) {
      if (range !== widths) onWidthsChange?.(range);
      if (nextStates !== states) onStatesChange?.(nextStates);
      rest = trimmed;
      input.value = rest;
    }
    onChange(rest);
  };

  // The `/` menu: typing `/` at the start lists the modifiers (see
  // search/modifiers.ts), filtered by what follows. ↑/↓ move, Enter or Tab
  // picks (its syntax goes in the search, to finish typing), Esc closes it by
  // clearing the `/…` text (it's not a property search).
  // `from-` (or `to-`) lists the widths to finish it with, the same way: the
  // window's first, then the page's breakpoints (widthOptions).
  const typedWidth = onWidthsChange ? widthToFinish(value) : null;
  const widthList = !!typedWidth;
  const menuOpen = !!onWidthsChange && (isModifierQuery(value) || widthList);
  const matched = !menuOpen
    ? []
    : widthList && typedWidth
      ? widthOptions(typedWidth, viewportWidth, used)
      : matchModifiers(value, menuList(used, states));
  // Typed after `/` and matching no modifier: Create modifier, the words as a condition (the owner's design,
  // 2026-11-28). Pilot doesn't read them: the agent names the condition when the changes are sent (CSS typed as such
  // is used as written).
  const typedWords = menuOpen && !widthList ? value.replace(/^\//, "").trim() : "";
  const options = !matched.length && typedWords && onConditionChange ? [createRow(typedWords)] : matched;
  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [value]);
  // The menu scrolls past its max height (PropertySearch.css): the highlighted row kept in view, and a fade
  // on each edge with more to scroll to.
  const menuRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ above: false, below: false });
  const readMore = () => {
    const list = menuRef.current;
    const next = list
      ? { above: list.scrollTop > 0, below: list.scrollTop + list.clientHeight < list.scrollHeight - 1 }
      : { above: false, below: false };
    setMore((current) => (current.above === next.above && current.below === next.below ? current : next));
  };
  useLayoutEffect(readMore);
  useLayoutEffect(() => {
    const list = menuRef.current;
    if (!list) return;
    // The first and last rows: to the very edge, past the padding, so no fade lies over them.
    if (active === 0) list.scrollTop = 0;
    else if (active === options.length - 1) list.scrollTop = list.scrollHeight;
    else scrollWithin(list, list.querySelector(".modifier[data-active]"));
  }, [active, value]);
  // The `/` menu's text when From width or To width was picked from it: Esc in the widths goes back there.
  const [cameFrom, setCameFrom] = useState<string | null>(null);
  useEffect(() => {
    if (!typedWidth) setCameFrom(null);
  }, [!!typedWidth]);
  // `from-` (or `to-`) suggests the rest of the width Enter or Tab would take, dimmed after the text: the
  // highlighted row's (the window's at first, a breakpoint's once moved to).
  const suggested = widthList ? options[active]?.width?.value : viewportWidth;
  const suggestion = onWidthsChange && suggested !== undefined ? widthSuggestion(value, suggested) : null;
  // What force state makes hold: the pill's interaction states and its condition (one checkbox for the pill, the
  // owner's call, 2026-12-18). Changed (a state added, another condition picked, the pill removed), the old one is let
  // go: the checkbox is the pill's, and starts unchecked for a new one, whatever the modifier.
  const forcedStates = forceableStates(states);
  const pill = useMemo(() => ({ states: forcedStates, condition }), [forcedStates.join(","), condition ? conditionKey(condition) : ""]);
  const forceable = forcedStates.length > 0 || !!condition;
  const lastPill = useRef(pill);
  useEffect(() => {
    if (lastPill.current !== pill) history?.force(lastPill.current, false);
    lastPill.current = pill;
  }, [pill]);
  const pick = (index: number) => {
    const modifier = options[index];
    if (!modifier) return;
    // A state, Base and All widths are complete as picked: their pill right away. A width needs its number typed.
    // One used on the element sets exactly its pills (its states, its widths or none).
    if (modifier.width) {
      onWidthsChange?.(takeWidths(`${modifier.width.end}-${modifier.width.value} `, widths).range);
      onChange("");
    } else if (modifier.used && aloneState(modifier, states)) {
      // One state alone: added to the pills, as the general row it stands for.
      onStatesChange?.(withState(states, aloneState(modifier, states) as ElementState));
      onChange("");
    } else if (modifier.used) {
      onStatesChange?.(modifier.used.states);
      onWidthsChange?.(modifier.used.widths ?? null);
      // Exactly its pills: its condition, or none.
      onConditionChange?.(modifier.used.condition ?? null);
      onChange("");
    } else if (modifier.state) {
      onStatesChange?.(takeStates(modifier.insert, states).states ?? states);
      onChange("");
    } else if (modifier.chip) {
      onWidthsChange?.(modifier.chip === "base" ? {} : modifier.chip);
      onChange("");
    } else if (modifier.nearby) {
      // From around the element: its condition, the other pills as they are (as Create modifier).
      onConditionChange?.(modifier.nearby);
      onChange("");
    } else if (modifier.words !== undefined) {
      // Create modifier: the words, for the agent to name (or CSS typed as such, used as written).
      onConditionChange?.(conditionFrom(modifier.words));
      onChange("");
    } else {
      setCameFrom(value);
      onChange(modifier.insert);
    }
    inputRef.current?.focus();
  };

  // Backspace at the very start of the field removes the chip. Tab takes the
  // suggested width: the chip, as if `from-1108 ` had been typed.
  const onSearchKeyDown = (e: KeyboardEvent) => {
    const input = e.currentTarget as HTMLInputElement;
    if (menuOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (options.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
        return;
      }
      if ((e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) && options.length) {
        e.preventDefault();
        pick(active);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // only the menu closes, not a step of the dialog
        // From the widths, a step back: the `/` menu they were picked from, as it was. Else it closes.
        onChange(widthList && cameFrom !== null ? cameFrom : "");
        setCameFrom(null);
        return;
      }
    }
    if (e.key === "Tab" && !e.shiftKey && suggestion) {
      e.preventDefault();
      onWidthsChange?.(takeWidths(`${value}${suggestion} `, widths).range);
      onChange("");
      return;
    }
    // Backspace at the very start removes the last pill: the condition, a state, then the width chip.
    if (e.key === "Backspace" && (condition || states.length || widths) && input.selectionStart === 0 && input.selectionEnd === 0) {
      e.preventDefault();
      if (condition) onConditionChange?.(null);
      else if (states.length) onStatesChange?.(states.slice(0, -1));
      else onWidthsChange?.(null);
      return;
    }
    onKeyDown?.(e);
  };

  const outside = !!widths && viewportWidth !== undefined && !inWidths(widths, viewportWidth);
  // `default` drops every modifier but a pseudo-element (which box is edited, defaultStates): with only `after`,
  // there's nothing for it to drop, so no `default` (the owner's call, 2026-12-14).
  const canDefault = hasDefault(widths, states, condition);
  const offModifiers = defaultState && canDefault;

  return (
    <div class="property-search" data-pills={widths || states.length || condition ? "" : undefined}>
      {/* Pills: the search's modifiers (today the width chip), in a row of their
          own above the field, so more can sit side by side. */}
      {(widths || states.length > 0 || !!condition) && (
        // The modifiers as a pair: `default`, the element with none (its fields following the rule that
        // applies at the window's width), and the modifiers together as one pill, written as they're typed
        // (`from-988:hover:focus`), one of the two on, a click switching. To compare a property with and
        // without them, or see what each sets, without retyping them (the owner's design, 2026-11-26).
        <div class="pills">
          {canDefault && (
            <button
              type="button"
              class="pill pill-toggle"
              data-pill="default"
              data-off={!defaultState || undefined}
              aria-pressed={defaultState}
              // Tooltips as short as they can be (the owner's call, 2026-11-28).
              title="Edits without the modifier"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onDefaultStateChange?.(true)}
            >
              default
            </button>
          )}
          <span class="pill" data-pill="modifiers" data-off={offModifiers || undefined} data-outside={(outside && !offModifiers) || undefined}>
            <button
              type="button"
              class="pill-label pill-switch"
              aria-pressed={!offModifiers}
              title={
                outside
                  ? `The window (${viewportWidth}px) is outside this modifier`
                  : widths === "all"
                    ? "One value at every width"
                    : "Edits with this modifier"
              }
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onDefaultStateChange?.(false)}
            >
              {modifiersLabel(widths, states, condition)}
            </button>
            <button
              type="button"
              class="pill-remove"
              aria-label={`No ${modifiersLabel(widths, states, condition)}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onWidthsChange?.(null);
                onStatesChange?.([]);
                onConditionChange?.(null);
                inputRef.current?.focus();
              }}
            >
              <Icon name="close-small" />
            </button>
          </span>
          {/* Where it lives is the owner's to decide: here for now, after the pill. */}
          {forceable && history && (
            <>
              {/* A line between the pills and the checkbox (the owner's design), 6px each side: the row's gap. */}
              <span class="pill-separator" aria-hidden="true" />
              <ForceState pill={pill} history={history} elements={element ? [element, ...others] : others} />
            </>
          )}
        </div>
      )}
      <div class="field">
        <input
          ref={inputRef}
          class="input"
          type="search"
          aria-label="Add a property"
          placeholder="Add a property, or / for modifiers"
          role="combobox"
          list={undefined}
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? "pilot-modifiers" : undefined}
          aria-activedescendant={menuOpen && options[active] ? `pilot-modifier-${options[active].id}` : undefined}
          value={value}
          onInput={onInput}
          onKeyDown={onSearchKeyDown}
        />
        {suggestion && (
          // The typed text, invisible, so the suggestion lands right after it.
          <span class="suggestion" aria-hidden="true">
            <span class="typed">{value}</span>
            {suggestion}
          </span>
        )}
      </div>
      {menuOpen && (
        <div class="modifiers-frame">
        <div
          ref={menuRef}
          class="modifiers"
          id="pilot-modifiers"
          role="listbox"
          aria-label={widthList ? "Widths" : "Modifiers"}
          data-list={widthList ? "widths" : undefined}
          onScroll={readMore}
        >
          {options.length ? (
            options.map((m, i) => (
              <div
                key={m.id}
                id={`pilot-modifier-${m.id}`}
                class="modifier"
                data-used={!!m.used || undefined}
                data-nearby={!!m.nearby || undefined}
                data-window={m.width?.window || undefined}
                role="option"
                aria-selected={i === active}
                data-active={i === active || undefined}
                onPointerEnter={() => setActive(i)}
                // Keep focus in the field.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
              >
                <span class="modifier-name">{m.name}</span>
                <span class="modifier-syntax">{m.syntax}</span>
                <span class="modifier-description" data-caution={m.caution || undefined}>
                  {m.description}
                </span>
              </div>
            ))
          ) : (
            <div class="modifier-none">{widthList ? "Any width: type it, then a space" : "No modifier matches"}</div>
          )}
        </div>
          <div class="fade" data-edge="top" data-shown={more.above || undefined} aria-hidden="true" />
          <div class="fade" data-edge="bottom" data-shown={more.below || undefined} aria-hidden="true" />
          <ScrollThumb target={menuRef} />
        </div>
      )}
    </div>
  );
}

const NO_ELEMENTS: readonly Element[] = [];
const NO_MODIFIERS: Modifier[] = [];

/**
 * The `/` menu's row for words that match no modifier: Create modifier, a condition of them. Words have no CSS until
 * the agent writes them, so the page can't follow them before the job (hovering the card does nothing): the row says
 * so in the accent, in the toolbar button's words, while they're being typed, the moment the designer decides (the owner's call, 2026-12-18; a line in the
 * dialog's footer after it was made went unseen). CSS typed as such is previewed as written.
 */
function createRow(words: string): Modifier {
  const css = hasCss(conditionFrom(words));
  return css
    ? { id: "create", name: "Create modifier", syntax: "", description: "CSS, previewed as written", insert: "", words }
    : {
        id: "create",
        name: "Create modifier using natural language",
        syntax: "",
        description: "Works on the page after you Send to agent",
        caution: true,
        insert: "",
        words,
      };
}

/**
 * The `/` menu's list: the ones used on the element first, then the general
 * ones, less a state used alone (its used row stands for it).
 *
 * With a pseudo-element's pill on (`before`), the box being edited is that one: the used rows are its own
 * (`hover:before`) and the other pseudo-elements alone (to switch box), and a state used alone is one used with it.
 * The element's own (`hover:`, its transform) set exactly their pills, so picking one dropped `before` (the owner's
 * report, 2026-12-18: hover couldn't be added to before from the menu, while `hover:` typed could), and stood for
 * the general Hover, which adds to the pills.
 */
export function menuList(used: readonly Modifier[], states: readonly ElementState[] = []): Modifier[] {
  const pseudo = states.find(isPseudoElement);
  const shown = pseudo ? used.filter((u) => !u.used || u.used.states.includes(pseudo) || isPseudoElement(aloneState(u, []) as ElementState)) : used;
  const alone = new Set(shown.map((u) => aloneState(u, states)).filter(Boolean));
  return [...shown, ...MODIFIERS.filter((m) => !m.state || !alone.has(m.state))];
}

/**
 * The one state a used row stands for, beside the pills' pseudo-element (`hover`, or `hover:before` with `before`
 * on), with no width or condition: picked, it's added to the pills, as the general row it stands for is (`/` Hover,
 * then `/` Before: `hover:before`; the owner's report, 2026-12-18: Before replaced hover). Null: a combination, which
 * sets exactly its pills.
 */
export function aloneState(row: Modifier, states: readonly ElementState[]): ElementState | null {
  if (!row.used || row.used.widths || row.used.condition) return null;
  const pseudo = states.find(isPseudoElement);
  const own = row.used.states.length === 1 ? row.used.states : row.used.states.filter((s) => s !== pseudo);
  return own.length === 1 ? (own[0] as ElementState) : null;
}

/**
 * The pill's "force state" checkbox (the owner's call, 2026-11-27, as the browser's developer tools force a state;
 * for every modifier that can hold or not, 2026-12-18: the element's states and conditions, not a pseudo-element, a
 * width or the color scheme): checked, the changes under the pill show as if it held, whatever the page does;
 * unchecked, Pilot doesn't interfere. EditHistory.force: the preview only, the page isn't touched. Never checked on
 * its own. A reading of whether it held right now (true now, false now) and forcing it false were tried first: too
 * many states for one control.
 */
function ForceState({ pill, history, elements }: { pill: ForcePill; history: EditHistory; elements: readonly Element[] }) {
  const [on, setOn] = useState(() => history.forced(pill));
  useEffect(() => setOn(history.forced(pill)), [pill]);
  // Forced on, then other elements selected with the pill still on: forced on them too (as the selection it shows).
  useEffect(() => {
    if (history.forced(pill)) history.force(pill, true, elements);
  }, [pill, ...elements]);
  const set = (next: boolean) => {
    history.force(pill, next, elements);
    setOn(next);
  };
  return (
    // The label's text toggles it too, by hand (the owner found a click on it did nothing, 2026-11-27): the click is
    // handled here and the browser's own label activation held back, so it toggles once.
    <label
      class="pill-force"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        if ((e.target as Element).tagName === "INPUT") return;
        e.preventDefault();
        set(!on);
      }}
    >
      {/* The owner's design: the box drawn over the native input (kept for the keyboard and screen readers),
          checked with the select's own checkmark. */}
      <span class="force-box">
        <input type="checkbox" checked={on} onChange={(e) => set((e.currentTarget as HTMLInputElement).checked)} />
        {on && <Icon name="check" />}
      </span>
      <span class="force-label">force state</span>
    </label>
  );
}

/** The modifiers as typed, together: `from-988:hover:focus`, `base:hover`, `all-widths`; a condition after them, in its words. */
function modifiersLabel(widths: WidthChip | null, states: readonly ElementState[], condition?: Condition | null): string {
  const range = chipRange(widths);
  const width =
    widths === ALL_WIDTHS
      ? ["all-widths"]
      : isBaseChip(widths)
        ? ["base"]
        : range
          ? [range.min !== undefined ? `from-${range.min}` : "", range.max !== undefined ? `to-${range.max}` : ""].filter(Boolean)
          : [];
  const typed = [...width, ...states].join(":");
  // The condition's label once the agent named it, else its words as typed, without a "when" (the owner's call).
  return condition ? [typed, conditionLabel(condition)].filter(Boolean).join(" · ") : typed;
}

/**
 * The widths to finish `from-` or `to-` with, under the search: the window's
 * width first (what's suggested after the text, and what Tab takes), then the
 * page's breakpoints, with No breakpoint where it falls on the number line
 * (from 0px first, to ∞ last; until digits are typed), the ones the ruler shows (pageBreakpoints). A
 * breakpoint `to` ends a pixel before it (`to-767` for 768). Filtered by the
 * digits typed (`from-7` → 768). Those the element uses are marked, with what
 * they set there (search/used.ts).
 */
function widthOptions(typed: PartialWidth, viewportWidth: number | undefined, used: readonly Modifier[]): Modifier[] {
  const { end } = typed;
  const digits = typed.digits ?? "";
  const rows: Modifier[] = [];
  if (viewportWidth !== undefined) {
    rows.push({
      id: "width-window",
      name: "Window width",
      description: "The width you're looking at now",
      syntax: `${end}-${viewportWidth}`,
      insert: "",
      width: { end, value: viewportWidth, window: true },
    });
  }
  // No breakpoint, on the number line: from 0px (first), up to ∞ (last). It holds at every width, as the
  // value without a media query does; it sets that, `base`, not a media query (the owner's call, 2026-11-26).
  const base = MODIFIERS.find((m) => m.chip === "base");
  const noBreakpoint = !digits && base ? { ...base, id: "width-base", name: end === "from" ? "0px" : "∞", description: "No breakpoint" } : null;
  if (noBreakpoint && end === "from") rows.push(noBreakpoint);
  for (const b of pageBreakpoints()) {
    const value = end === "from" ? b : b - 1;
    const here = used.filter((u) => (end === "from" ? u.used?.widths?.min === value : u.used?.widths?.max === value));
    rows.push({
      id: `width-${value}`,
      // Named by the breakpoint, as the ruler shows it: `to-767` is "Below 768px".
      name: end === "from" ? `${b}px` : `Below ${b}px`,
      description: here.length ? here.map((u) => (u.used?.states.length ? `${u.used.states.join(":")}: ${u.description}` : u.description)).join(" · ") : "A breakpoint of the page",
      syntax: `${end}-${value}`,
      insert: "",
      width: { end, value },
      ...(here.length && { used: { states: [] } }),
    });
  }
  if (noBreakpoint && end === "to") rows.push(noBreakpoint);
  return rows.filter((r) => !r.width || String(r.width.value).startsWith(digits));
}
