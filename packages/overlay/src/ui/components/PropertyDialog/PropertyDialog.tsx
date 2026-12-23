import { actionsBox } from "../SelectionActions/SelectionActions.tsx";
import { isModifierQuery } from "../../../search/modifiers.ts";
import { usedModifiers } from "../../../search/used.ts";
import { type ElementState, type WidthRange, isColorScheme, isPseudoElement } from "@pilot/protocol";
import { defaultStates } from "../../../edits/states.ts";
import { Component, type ComponentChildren, Fragment } from "preact";
import { type Declared, conditionValue, declaredValue, isFromReset } from "../../../dom/declared.ts";
import { type Condition, conditionKey } from "../../../edits/condition.ts";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "preact/hooks";
import type { BoxArea } from "../../../dom/boxModel.ts";
import { layoutParent } from "../../../dom/layoutParent.ts";
import type { EditableElement } from "../../../dom/target.ts";
import { type ImageAttribute, attributeOf, attributeValue, isImage, storedPageAttribute } from "../../../dom/attributes.ts";
import { type Span, type WidthKey, applyChange, hasWidthRules, keyFor, mixedReach, pageValueAt, spansOf } from "../../../edits/reach.ts";
import { type WidthChip, clickWidth, partialWidth, sameChip, takeWidths, widthToFinish } from "../../../edits/widths.ts";
import { EditHistory, type RecordedChange, longhandsOf } from "../../../edits/history.ts";
import { editors as allEditors, matchEditors } from "../../../editors/registry.ts";
import { groupOf, inListOrder, rowsOf } from "../../../editors/listOrder.ts";
import { type FocusRequest, followedBy, type PropertyEditor, propertiesOf } from "../../../editors/types.ts";
import { type PlacedRect, shownRect } from "../../../select/useElementRect.ts";
import { focusablesIn } from "../../focusable.ts";
import { claimsFocus } from "../../panelFocus.ts";
import { draggedSpot, forgetDragged, keptSpot, rememberDragged, rememberHeight, rememberLifted, resizedHeight } from "../../panelSpot.ts";
import { useStillThroughZoom } from "../../useStillThroughZoom.ts";
import { px } from "../../px.ts";
import { type Box, panelRoom, toolbarBox } from "../../toolbarSpot.ts";

export { type Box, panelRoom };
import { useWindowScroll } from "../../useWindowScroll.ts";
import { Icon } from "../Icon/Icon.tsx";
import { PageAnchor } from "../PageAnchor/PageAnchor.tsx";
import { VariantSwitch } from "../VariantSwitch/VariantSwitch.tsx";
import { ScrollThumb } from "../ScrollThumb/ScrollThumb.tsx";
import { ContextMenu } from "../ContextMenu/ContextMenu.tsx";
import { copiedProperties, copyProperties, cssText, rowEntries } from "../../propertyClipboard.ts";
import { copyText } from "../../../edits/changeSet.ts";
import { PropertySearch } from "../PropertySearch/PropertySearch.tsx";
import { PanelFrame, type PanelTab } from "../PanelFrame/PanelFrame.tsx";
import { PanelEditor, PanelExit, escapePanels } from "../PropertyPanel/PropertyPanel.tsx";
import { magnified, pointerOnScreen, toScreen, unmagnified, windowSize, zoomOf } from "../../../dom/zoom.ts";

interface PropertyDialogProps {
  /** The selected element (the first one, when several are). */
  element: EditableElement;
  /** Its frame's tabs (PanelFrame): Chat swaps the dialog for the comment box, the selection kept. None: no header. */
  onTab?(tab: PanelTab): void;
  /**
   * The other selected elements (Shift+click, or the DOM tree), none for
   * one: every change goes to all of them, as one undo step, and a field
   * whose value differs across them reads "Mixed".
   */
  others?: readonly EditableElement[];
  /**
   * Its bounding box. The dialog picks its spot next to it when it opens
   * (dialogSpot); later changes of the box don't move it.
   */
  anchor: PlacedRect;
  /**
   * The element the spot is picked beside, when it isn't `element`: with
   * several selected, the latest one (App). Picked again when it changes,
   * so the panel follows the last element added.
   */
  placeBy?: Element;
  /**
   * Out of sight for a moment (the redlines, Alt held: App), still there:
   * its search, its fields and its focus stay as they are.
   */
  veiled?: boolean;
  /** Editors to search. Defaults to the built-in registry (overridable for tests). */
  editors?: PropertyEditor[];
  /**
   * Starting search text: the previous selection's (App carries it over), or
   * the dev option's. Empty by default.
   */
  initialQuery?: string;
  /**
   * With nothing typed, list every editor, with a value or not (true), or
   * only those for the properties the element has a value for (false).
   * Defaults to LIST_ALL_EDITORS.
   */
  listAll?: boolean;
  /** The search text changed (App keeps it for the next selection). */
  onQueryChange?(query: string): void;
  /** Where changes are applied and recorded. App passes its shared one so undo spans selections. */
  history?: EditHistory;
  /** Close the dialog (deselect): Esc on an empty search. */
  onClose?(): void;
  /** The editor wants areas of the element shown on the page (null: back to the highlight). */
  onInspect?(areas: BoxArea[] | null): void;
  /**
   * The editor whose change is being looked at (by id): its drag handle is
   * being dragged, or it changed the value in the last CHANGE_SHOWN_MS (↑/↓,
   * the wheel, Enter, a pick). null when none is. The focus alone isn't it.
   */
  onEditing?(id: string | null): void;
  /**
   * Where the property in use has values among the widths (edits/reach.ts),
   * while it's in use (its field focused, dragged or just changed) and has
   * rules for some widths: App draws them under the ruler. null otherwise.
   */
  onReach?(reach: Reach | null): void;
  /**
   * The width chip: the viewport widths changes are for (null: the rule
   * that applies at the window's width, edits/reach.ts). App keeps it across
   * selections, until it's removed.
   */
  widths?: WidthChip | null;
  /** The chip was typed in the search or removed. */
  onWidthsChange?(widths: WidthChip | null): void;
  /**
   * The state pills: the element states changes are for, together ([]: the
   * element as it is). App keeps them across selections, until removed.
   */
  states?: ElementState[];
  /**
   * The `default` pill is on instead of the states' (shown while there are
   * states): fields and changes are for the element as it is, the states'
   * pill kept to switch back. App keeps it, until the states change.
   */
  defaultState?: boolean;
  /** `default` or the states' pill was clicked. */
  onDefaultStateChange?(on: boolean): void;
  /** The state pills were typed, picked or removed. */
  onStatesChange?(states: ElementState[]): void;
  /** A condition described in words (edits/condition.ts), in the modifiers' pill: changes are for it too. */
  condition?: Condition | null;
  /** The condition was set (Create modifier in the `/` menu) or removed. */
  onConditionChange?(condition: Condition | null): void;
  /**
   * Focus the search when the dialog opens (default). False when the
   * selection came from the DOM tree, which keeps focus for its arrow keys.
   */
  autoFocus?: boolean;
  /** Set to what focuses the search, its text selected (typed over): for the DOM tree to hand typing to it (App). */
  focusRef?: { current: (() => void) | null };
  /** The window's width now (see ViewportWidth). */
  viewportWidth?: number;
  /**
   * The viewport width was clicked (a new object per click). The dialog sets
   * the chip, since a `from`/`to` being typed in the search decides it.
   */
  widthPick?: WidthPick;
  /** pilot-variants: the selection's versions from a `variants` job (their names, the one on the page): a switch at the bottom. */
  variants?: { names: string[]; on: number | null };
  /** Show a version (null: the original). */
  onVariant?(index: number | null): void;
}

/** Where the property in use has values among the widths, for the ruler (ViewportWidth). */
export interface Reach {
  property: string;
  spans: Span[];
  /** Where its edits go: the spans with this key are the ones they reach (all of them for All widths). */
  target: WidthKey | "all";
}

/** A click on the viewport width. */
export interface WidthPick {
  width: number;
  shift: boolean;
}

/** The room Pilot keeps between a panel and the window's edges, in px. */
export const GAP = 8;
/** How long a change (↑/↓, Enter, a pick) is looked at with the page's highlights hidden, when its editor clears the view (clearsView()), in ms. */
export const CHANGE_SHOWN_MS = 1000;
/**
 * The panel's least height, on both tabs: what it needs below its top, or it opens higher (dialogPosition), and the
 * shortest it can be resized to. One for Design and Chat, whatever each shows, so switching between them never moves
 * the panel (the owner's rule, 2026-12-17: Chat, needing more room than the search alone, opened higher than Design).
 * Chat's writing area and some of its thread, a chip in it: about 300px.
 */
export const MIN_HEIGHT = 300;

/**
 * The dialog next to the selected element. It starts with only the search
 * field; as the designer types, it adds the editors for the query below it:
 * the best matches plus their family (see matchEditors). Remounted for every
 * new selection, starting from the previous selection's query (selected, so
 * typing replaces it).
 *
 * Keyboard loop, Tailwind-fast: type a property (`pt`), Tab or Enter into its
 * editor, type a value, Enter: back in the search, ready for the next one.
 * Esc steps back one level: editor → search → clear search → close.
 */
export function PropertyDialog({
  element,
  onTab,
  others = [],
  anchor,
  placeBy,
  veiled = false,
  editors: givenEditors = allEditors,
  initialQuery = "",
  listAll = LIST_ALL_EDITORS,
  onQueryChange,
  history: sharedHistory,
  onClose,
  onInspect,
  onEditing,
  onReach,
  widths: pillWidths = null,
  onWidthsChange,
  states: pillStates = NO_STATES,
  defaultState = false,
  onDefaultStateChange,
  onStatesChange,
  condition: pillCondition = null,
  onConditionChange,
  autoFocus = true,
  focusRef,
  viewportWidth,
  widthPick,
  variants,
  onVariant,
}: PropertyDialogProps) {
  const [query, setQueryState] = useState(initialQuery);
  // The editors for this element: an image's own (its src and alt) only for an `<img>` (appliesTo).
  const editors = useMemo(() => givenEditors.filter((e) => !e.appliesTo || e.appliesTo(element)), [givenEditors, element]);
  const [ownHistory] = useState(() => new EditHistory());
  const history = sharedHistory ?? ownHistory;
  // The window's width: with no chip, where each property's edits go (the rule that applies there).
  const windowWidth = viewportWidth ?? window.innerWidth;
  // The modifiers edits are for: the pill's, or none while `default` is on (the element with no modifier,
  // its fields following the rule that applies at the window's width; a width modifier drops that), but for its
  // pseudo-element, which says which box is edited (defaultStates).
  const keptStates = useMemo(() => defaultStates(pillStates), [pillStates]);
  const states = defaultState ? keptStates : pillStates;
  const widths = defaultState ? null : pillWidths;
  const condition = defaultState ? null : pillCondition;
  const conditionId = conditionKey(condition);
  // State pills only say where edits go: the element isn't shown in those states (the owner's call,
  // 2026-11-26: forcing them over the page hid how its other states behave). Hide Pilot (Option+P) and hover.
  const stateKey = states.join(",");
  // The editors shown for the query: the best matches, plus their family
  // (`w` → width, min-width, max-width). See matchEditors. With nothing
  // typed: the editors for every property the element has a value for. That
  // list is taken when the search becomes empty and kept while you edit, so
  // clearing a value doesn't make its row vanish under the cursor.
  const empty = !query.trim();
  // Listing every editor: what the revealing ones (display, position) show as rows depends on their value, so the list follows it.
  const revealing = listAll ? revealingValues(element, editors, history) : "";
  const withValues = useMemo(
    () => (!empty ? [] : listAll ? listedEditors(element, editors, history) : editorsWithValues(element, editors, history, states, widths, windowWidth, condition)),
    [element, empty, listAll, revealing, stateKey, JSON.stringify(widths), conditionId],
  );
  // `from-` / `to-` being finished: its widths are listed (PropertySearch), not properties.
  const finishingWidth = !!widthToFinish(query);
  // After `/` it's the modifiers (and Create modifier's words), never a property: "if it has" found aspect-ratio.
  const matches = empty ? withValues : finishingWidth || isModifierQuery(query) ? [] : matchEditors(query, editors);
  const matchKey = matches.map((m) => m.id).join(",");

  const searchRef = useRef<HTMLInputElement>(null);
  // Which editor should take focus, and why. A new object each time so the
  // editor focuses again. Cleared on typing, so a newly matched editor never
  // grabs focus away from the search.
  const [focus, setFocus] = useState<{ index: number; request: FocusRequest } | null>(null);
  const setQuery = (q: string) => {
    setQueryState(q);
    setFocus(null);
    onQueryChange?.(q);
  };

  // A click on the viewport width sets the chip (clickWidth). With `from`,
  // `to-`… typed in the search, that word decides: `from` (or `to`) the
  // clicked width, as if `from-1108 ` had been typed, and the word goes.
  // The pick the dialog mounted with was handled already (by the previous one).
  const handledPick = useRef(widthPick);
  useEffect(() => {
    if (!widthPick || widthPick === handledPick.current) return;
    handledPick.current = widthPick;
    const typed = partialWidth(query);
    if (typed) {
      onWidthsChange?.(takeWidths(`${typed.end}-${widthPick.width} `, pillWidths).range);
      setQuery("");
    } else onWidthsChange?.(clickWidth(pillWidths, widthPick.width, widthPick.shift));
  }, [widthPick]);

  // Tab past an editor's last field (or Shift+Tab before its first): on to the
  // next/previous editor, or back to the search past either end.
  const tabOut = (index: number, direction: 1 | -1) => {
    const next = index + direction;
    if (next < 0 || next >= matches.length) return returnToSearch();
    setFocus({ index: next, request: { query: query.trim().toLowerCase(), edge: direction === 1 ? "first" : "last" } });
  };
  // An editor asked to take the focus (from the search, or tabbed into) that didn't: its first control has it (its last,
  // Shift+Tabbed into), so the focus never stays behind in the search. Once the editor had its turn: some focus a
  // field a render later (the split editors). The timing rows took none (the keyboard audit, 2026-12-07).
  useEffect(() => {
    if (!focus) return;
    const id = matches[focus.index]?.id;
    const frame = requestAnimationFrame(() => {
      const block = id ? listRef.current?.querySelector<HTMLElement>(`.editor[data-editor="${CSS.escape(id)}"]`) : null;
      if (!block) return;
      const active = (block.getRootNode() as ShadowRoot | Document).activeElement;
      if (active && (block.contains(active) || active.closest(".property-panel"))) return;
      const controls = focusablesIn(block);
      const target = focus.request.edge === "last" ? controls.at(-1) : controls[0];
      target?.focus();
      if (target instanceof HTMLInputElement) target.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  // Tab no editor handled (most fields hand it on themselves, `onTab`): to the editor's next control, in order, or on
  // past its last (tabOut). Never out of the dialog to the page, nor stuck: a + or a select that didn't hand it on
  // left the focus on the page, or where it was (the keyboard audit, 2026-12-07).
  const tabWithin = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement;
    const block = target.closest<HTMLElement>(".editor[data-editor]");
    const index = block ? matches.findIndex((m) => m.id === block.dataset.editor) : -1;
    if (!block || index < 0) return;
    e.preventDefault();
    const direction = e.shiftKey ? -1 : 1;
    const controls = focusablesIn(block);
    const at = controls.findIndex((c) => c === target || c.contains(target));
    const next = at >= 0 ? controls[at + direction] : undefined;
    if (!next) return tabOut(index, direction);
    next.focus();
    if (next instanceof HTMLInputElement) next.select();
  };

  // Where focus is, for the footer's hint: the search field or the editor.
  const [focusArea, setFocusArea] = useState<"search" | "editor">("search");
  // A message the editor puts in the footer for what's happening right now
  // (e.g. during a drag); it wins over the default hint.
  const [editorHint, setEditorHint] = useState<ComponentChildren | null>(null);
  useEffect(() => setEditorHint(null), [matchKey]);

  // Areas of the element each shown editor wants on the page (keyed by
  // editor id), combined: with several rows, one row's "nothing" must not wipe
  // another row's area, whatever order they report in.
  const [inspectBy, setInspectBy] = useState<Record<string, BoxArea[]>>({});
  const inspectFor = (id: string) => (areas: BoxArea[] | null) =>
    setInspectBy((current) => {
      if (!areas && !(id in current)) return current;
      const next = { ...current };
      if (areas) next[id] = areas;
      else delete next[id];
      return next;
    });
  const inspected = Object.values(inspectBy).flat();
  const inspectKey = inspected.map((a) => `${a.box}-${"side" in a ? a.side : ""}`).join(",");
  useLayoutEffect(() => {
    onInspect?.(inspected.length ? inspected : null);
  }, [inspectKey]);
  // The editor whose change is being looked at: what's being dragged (its
  // drag handle), else what just changed a value, for a moment.
  const [draggedEditor, setDraggedEditor] = useState<string | null>(null);
  const [changedEditor, setChangedEditor] = useState<string | null>(null);
  const scrubbing = useRef(false);
  // The row changing a value right now (a drag, a scrub, held arrows): the other rows skip their render then (EditorRow).
  const live = useRef<{ id: string; at: number } | null>(null);
  const changeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editing = draggedEditor ?? changedEditor;
  useEffect(() => onEditing?.(editing), [editing]);
  useEffect(
    () => () => {
      clearTimeout(changeTimer.current);
      onEditing?.(null);
    },
    [],
  );
  const changedBy = (id: string) => {
    // A drag's changes are looked at for as long as it lasts (onPointerDown).
    if (scrubbing.current) return;
    clearTimeout(changeTimer.current);
    setChangedEditor(id);
    changeTimer.current = setTimeout(() => setChangedEditor(null), CHANGE_SHOWN_MS);
  };
  // On the PageAnchor, around the dialog and its panels: a panel's wheel (transform's translate-y) is its editor's too.
  const onPointerDown = (e: PointerEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    const id = target?.closest(".scrub-handle") ? (target.closest<HTMLElement>("[data-editor]")?.dataset.editor ?? null) : null;
    if (!id || e.button !== 0) return;
    scrubbing.current = true;
    clearTimeout(changeTimer.current);
    setChangedEditor(null);
    setDraggedEditor(id);
    const done = () => {
      scrubbing.current = false;
      setDraggedEditor(null);
      window.removeEventListener("pointerup", done, true);
      window.removeEventListener("pointercancel", done, true);
    };
    window.addEventListener("pointerup", done, true);
    window.addEventListener("pointercancel", done, true);
  };

  // A right-click on a property's name: Copy CSS, Copy properties, Paste
  // properties, for that row's properties (its editor's, the ones it reads
  // with them: line-clamp's companions, mask-image's composite).
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; editor: PropertyEditor } | null>(null);
  const [, repaint] = useReducer((n: number) => n + 1, 0);
  const onContextMenu = (e: MouseEvent) => {
    const label = (e.composedPath()[0] as Element | null)?.closest?.(".property-label");
    // A panel's rows (a mask's type, from…) aren't properties.
    if (!label || label.closest(".property-panel")) return;
    const id = label.closest<HTMLElement>("[data-row]")?.dataset.row ?? label.closest<HTMLElement>(".editor[data-editor]")?.dataset.editor;
    const editor = id ? findEditor(editors, id) : undefined;
    if (!editor) return;
    e.preventDefault();
    setRowMenu({ ...pointerOnScreen(e), editor });
  };
  const rowValues = (editor: PropertyEditor) => {
    // CSS only: an image's src and alt aren't (dom/attributes.ts).
    const properties = [...editor.properties, ...(editor.reads ?? [])].filter((p) => !attributeOf(p));
    return rowEntries(properties, fieldValues(element, properties, history, states, widths, windowWidth, condition));
  };
  const paste = () => {
    const entries = copiedProperties();
    if (!entries) return;
    // On every selected element, as one undo step, for the width chip and the state pills.
    const gesture = {};
    for (const el of [element, ...others]) for (const [p, v] of entries) applyChange(history, el, p, v, gesture, { chip: widths, states, condition, width: windowWidth });
    repaint(0);
  };

  // The editor whose field has focus (by id), for the ruler's bars.
  const [focusedEditor, setFocusedEditor] = useState<string | null>(null);
  const onFocusIn = (e: FocusEvent) => {
    const target = e.target as Element | null;
    if (target === searchRef.current) setFocusArea("search");
    else if (target?.closest(".editor")) setFocusArea("editor");
    setFocusedEditor(target?.closest<HTMLElement>(".editor[data-editor]")?.dataset.editor ?? null);
  };
  const onFocusOut = (e: FocusEvent) => {
    if (!(e.relatedTarget instanceof Element) || !ref.current?.contains(e.relatedTarget)) setFocusedEditor(null);
  };

  // The focused editor's value is forced by the element's own style attribute (`style="…!important"`), which nothing
  // beats: Pilot's change can't show on the page, so the footer says why (an `!important` in the project's CSS is
  // matched instead, dom/anchored.ts).
  const focusedMatch = focusedEditor ? matches.find((m) => m.id === focusedEditor) : undefined;
  const forced =
    !!focusedMatch &&
    propertiesOf(focusedMatch).some((p) => {
      const d = declaredValue(element, p);
      return d?.source === "inline" && d.important;
    });

  // The property in use (its field focused, dragged or just changed): where its values apply among the
  // widths, for the bars under the ruler, when it has rules for some widths (the owner's design, 2026-11-26).
  const inUse = editing ?? focusedEditor;
  const usedEditor = inUse ? findEditor(matches, inUse) : undefined;
  // Under a condition, Pilot's own rule for it: no bars among the page's breakpoints.
  const reach = usedEditor && !condition && !isAttributeEditor(usedEditor) ? reachOf(element, usedEditor, history, states, widths, windowWidth) : null;
  const reachKey = reach ? JSON.stringify(reach) : "";
  // Several selected, no chip: the property in use goes to different widths on them (one's `lg:pt-8`, another's
  // base `pt-4`). Each follows its own rule; the footer says so (the owner's call, 2026-11-28).
  const mixed = usedEditor && others.length && !condition ? mixedReach([element, ...others], propertiesOf(usedEditor), widths, states, windowWidth, history) : null;
  useEffect(() => onReach?.(reach), [reachKey]);
  useEffect(() => () => onReach?.(null), []);


  const returnToSearch = () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  };
  useEffect(() => {
    if (!focusRef) return;
    focusRef.current = returnToSearch;
    return () => {
      if (focusRef.current === returnToSearch) focusRef.current = null;
    };
  });
  // Esc closed a panel: on to the search, its text kept and selected, to type over or to step back from (the owner's
  // call, 2026-12-17: emptied, it was strange; before, 2026-12-08, it was emptied so a second Esc closed the dialog).
  const exitPanel = returnToSearch;

  const onSearchKeyDown = (e: KeyboardEvent) => {
    const into = (e.key === "Tab" && !e.shiftKey) || e.key === "Enter";
    if (!into) return;
    e.preventDefault();
    if (matches.length) setFocus({ index: 0, request: { query: query.trim().toLowerCase() } });
  };

  // Esc, one level at a time. Editors may handle it first (e.g. to discard
  // typed text) but let it bubble here.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    // A panel open (a mask's, a color picker): it closes first, the focus on the search (escapePanels).
    if (escapePanels()) return;
    if (e.target !== searchRef.current) returnToSearch();
    else if (query) setQuery("");
    else onClose?.();
  };

  // Size comes from CSS (width in PropertyDialog.css; height grows when an
  // editor appears). Measure it so the placement keeps it on screen. Runs
  // before paint, so the first frame is already placed correctly.
  const ref = useRef<HTMLDivElement>(null);
  // The scrolling list, for its scroll thumb.
  const listRef = useRef<HTMLDivElement>(null);
  // A row whose value the window's resize changed (another rule applies now, edits/reach.ts): a brief
  // tint says "this updated" (PropertyDialog.css), started over if it changes again.
  // Only the rows whose values changed: a revealing editor (display) shows other editors as its rows, and
  // flashing it whole turned every name green when only grid-columns changed (the owner, 2026-11-26). Its
  // own value changing changes its rows too: then the whole of it.
  const flashRow = (editor: PropertyEditor, properties: string[]) => {
    const block = listRef.current?.querySelector<HTMLElement>(`.editor[data-editor="${CSS.escape(editor.id)}"]`);
    if (!block) return;
    const own = [...editor.properties, ...(editor.reads ?? [])];
    const rows = (editor.embeds ?? []).filter((row) => propertiesOf(row).some((p) => properties.includes(p)));
    const targets =
      !editor.embeds?.length || properties.some((p) => own.includes(p))
        ? [block]
        : rows.flatMap((row) => [...block.querySelectorAll<HTMLElement>(`[data-row="${CSS.escape(row.id)}"]`)]);
    // Within each, the names of the properties that changed (margin's sides, stacked in one row: only
    // margin-top), else every name in it (one row with a name of its own: grid-columns, a shorthand's value).
    const names = (target: HTMLElement) => {
      const all = [...target.querySelectorAll<HTMLElement>(".row-labels > span, .property-label")].filter((l) => !l.querySelector(".row-labels"));
      const changed = all.filter((label) => properties.includes(label.textContent?.trim() ?? ""));
      return changed.length ? changed : [...target.querySelectorAll<HTMLElement>(".property-label")];
    };
    for (const target of targets.flatMap(names)) {
      target.removeAttribute("data-updated");
      void target.offsetWidth;
      target.setAttribute("data-updated", "");
      target.addEventListener("animationend", () => target.removeAttribute("data-updated"), { once: true });
    }
  };
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const width = ref.current?.offsetWidth ?? 0;
    const height = ref.current?.offsetHeight ?? 0;
    if (width !== size.width || height !== size.height) setSize({ width, height });
  });
  const { width, height } = size;

  // Where the dialog sits (see dialogSpot): picked once, when it opens beside
  // the element, then fixed to the page. Editing the element (growing,
  // shrinking, moving) never moves it; scrolling moves it with the page; it
  // only shifts to stay on screen. A window resize picks the spot again.
  // Pinch-zoomed (dom/zoom.ts): the screen's size, the scroll in the magnified page; the spot is kept in page px.
  const zoom = zoomOf();
  const { width: vw, height: vh } = windowSize(zoom);
  const scroll = useWindowScroll(!anchor.at);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  // Picked at the first layout (before paint, so the first frame is already in
  // place), with the dialog's real width and the element's box measured right
  // then: after a window resize, the `anchor` prop can still be the old layout's.
  const beside = placeBy ?? element;
  const placedBeside = useRef(beside);
  useLayoutEffect(() => {
    if (placedBeside.current !== beside) {
      placedBeside.current = beside;
      if (spot) return setSpot(null);
    }
    if (spot || !ref.current) return;
    // Dragged there with the other tool's panel (the comment box): the same spot (panelSpot.ts).
    const box = beside.isConnected ? toScreen(shownRect(beside), zoom) : anchor;
    setSpot(keptSpot(beside) ?? unmagnified(dialogSpot(box, ref.current.offsetWidth, vw, scroll), zoom));
  });
  useEffect(() => {
    const repick = () => {
      forgetDragged();
      setSpot(null);
    };
    window.addEventListener("resize", repick);
    return () => window.removeEventListener("resize", repick);
  }, []);
  const kept = spot ?? keptSpot(beside);
  // Still on screen while the page is zoomed by Pilot, as if dragged where it is (useStillThroughZoom).
  const { zoomed } = useStillThroughZoom(kept, beside, setSpot);
  const spotNow = kept ? magnified(kept, zoom) : dialogSpot(anchor, width, vw, scroll);
  // Clear of the toolbar (panelRoom): moved up, and no taller than the room above it. Where Pilot puts it only: dragged
  // (here or as the comment box, draggedSpot) or resized from its bottom, it goes where the designer puts it, over the
  // toolbar too, within the window (the owner's call, 2026-12-14: held off the toolbar by hand felt unnatural).
  const [resized, setResized] = useState(false);
  const placedByHand = resized || !!draggedSpot(beside);
  const toolbar = placedByHand ? undefined : toolbarBox(ref.current);
  const { left, top } = dialogPosition(spotNow, { width, height }, { width: vw, height: vh }, scroll, toolbar);
  const room = panelRoom(left, width, { width: vw, height: vh }, toolbar);
  // When growing pushed it up (less than MIN_HEIGHT left below it), the spot
  // moves up with it: shrinking afterwards (the / menu, a shorter list) keeps
  // its top where it is instead of dropping back down.
  useLayoutEffect(() => {
    if (!spot) return;
    const shown = magnified(spot, zoom);
    const raised = raisedSpot(shown, { width, height }, { width: vw, height: vh }, scroll, toolbar);
    if (raised === shown) return;
    const next = unmagnified(raised, zoom);
    setSpot(next);
    // The comment box opens there too (panelSpot.ts).
    rememberLifted(beside, next);
  }, [height]);

  // Dragging the strip along the top edge moves the dialog where the designer
  // wants it: the spot follows the pointer (in page coordinates, so it still
  // moves with scrolling), kept on screen like any spot. It lasts for this
  // selection; selecting another element (or resizing the window) picks a
  // spot beside it again. Focus stays where it was (the search).
  const drag = useRef<{ x: number; y: number; from: { left: number; top: number }; height: number } | null>(null);
  const [dragging, setDragging] = useState<"move" | "resize" | null>(null);
  // Moved, it keeps the height it had (movedWhole): neither shorter toward the bottom nor taller away from it, until
  // what it lists changes (a search, another element): then it grows down again (roomBelow).
  const [held, setHeld] = useState<number | null>(null);
  const listed = `${matches.map((e) => e.id).join(" ")}|${query}`;
  useLayoutEffect(() => setHeld(null), [listed, beside]);
  // Rows an editor reveals let go of it too (the owner's find, 2026-12-19: clip-path's polygon, picked in a moved
  // dialog, put its rows under the footer, to scroll to): when its rows get taller, it grows down again (roomBelow).
  const rowsHeight = useRef(0);
  useLayoutEffect(() => {
    const now = listRef.current?.scrollHeight ?? 0;
    const grew = now > rowsHeight.current;
    rowsHeight.current = now;
    if (grew && held !== null && !drag.current) setHeld(null);
  });
  useLayoutEffect(() => setResized(false), [beside]);
  const capture = (e: PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onDragStart = (e: PointerEvent) => {
    if (e.button !== 0) return;
    capture(e);
    const at = pointerOnScreen(e, zoom);
    drag.current = { x: at.x, y: at.y, from: { left: left + scroll.x, top: top + scroll.y }, height };
    setHeld(height);
    setDragging("move");
  };
  const onDragMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = pointerOnScreen(e, zoom);
    const moved = { left: d.from.left + at.x - d.x, top: d.from.top + at.y - d.y };
    // Kept on screen, whole: store where it's actually drawn, so the next drag starts there.
    // By hand: within the window, over the toolbar too (no toolbar given).
    const placed = dialogPosition(moved, { width, height }, { width: vw, height: vh }, scroll);
    const shown = movedWhole(placed, d.height, panelRoom(placed.left, width, { width: vw, height: vh }));
    const next = unmagnified({ left: shown.left + scroll.x, top: shown.top + scroll.y }, zoom);
    setSpot(next);
    // Kept for the comment box too, while this selection lasts (panelSpot.ts).
    rememberDragged(beside, next);
  };
  // Dragging the bottom edge sets how tall it is (the DOM tree's way): its rows scroll beyond that, and fewer leave
  // room below them (the owner's call, 2026-12-21: taller than its rows does no harm). Its top stays where it is.
  // Down to MIN_HEIGHT (or as short as it is, if it's shorter), and down to the window's bottom edge (less GAP). Kept
  // for the next selections (resizedHeight, panelSpot.ts; the comment box has its own), until the panel closes (App). A drag
  // that ends as tall as it started, or a press, leaves it as it was (the owner's find, 2026-12-21: a drag up that did
  // nothing was kept, and every later dialog stopped at 300px, its rows scrolling).
  const resize = useRef<{ y: number; from: number; to: number; before: { sized: number | null; held: number | null } } | null>(null);
  const [sized, setSized] = useState<number | null>(() => resizedHeight("design"));
  const onResizeStart = (e: PointerEvent) => {
    if (e.button !== 0) return;
    capture(e);
    resize.current = { y: pointerOnScreen(e, zoom).y, from: height, to: height, before: { sized, held } };
    // Where and as tall as it's drawn until the pointer moves: let go of the height a move held, it grew to the
    // last resize's for a frame, and placed by hand (the toolbar no longer counting), Pilot's spot clear of the
    // toolbar dropped back down (the owner saw it jump, 2026-12-15).
    const placed = unmagnified({ left: left + scroll.x, top: top + scroll.y }, zoom);
    setSpot(placed);
    // Placed by hand: the comment box opens there too (panelSpot.ts), as after a move.
    rememberDragged(beside, placed);
    setSized(height);
    setHeld(null);
    setResized(true);
    setDragging("resize");
  };
  const onResizeMove = (e: PointerEvent) => {
    const r = resize.current;
    if (!r) return;
    // Down to the window's bottom, over the toolbar too: resized by hand.
    const below = vh - GAP - top;
    r.to = Math.round(Math.max(Math.min(MIN_HEIGHT, r.from), Math.min(r.from + pointerOnScreen(e, zoom).y - r.y, below)));
    setSized(r.to);
  };
  const onDragEnd = () => {
    const r = resize.current;
    if (r) {
      // As tall as it started (pressed, or dragged back): as it was. Otherwise kept for the next selections.
      const same = r.to === r.from;
      if (same) {
        setSized(r.before.sized);
        setHeld(r.before.held);
      }
      rememberHeight("design", same ? r.before.sized : r.to);
    }
    drag.current = null;
    resize.current = null;
    setDragging(null);
  };

  return (
    <PanelExit.Provider value={exitPanel}>
    <PageAnchor at={zoomed ? null : dialogAnchor(spotNow, { left, top }, scroll)} onPointerDown={onPointerDown}>
      <div
        ref={ref}
        class="property-dialog panel-frame"
        // Never past the room's bottom (the window's, or the toolbar's top, panelRoom): it grows down, its rows
        // scrolling (roomBelow), nor taller than it was when moved (`held`). Resized: that tall (`sized`).
        style={{
          left: px(left),
          top: px(top),
          maxHeight: px(Math.min(held ?? Number.POSITIVE_INFINITY, roomBelow(top, room))),
          ...(sized === null ? {} : { height: px(Math.min(sized, held ?? Number.POSITIVE_INFINITY, roomBelow(top, room))) }),
        }}
        role="dialog"
        aria-label="Edit properties"
        data-dragging={dragging || undefined}
        data-veiled={veiled || undefined}
        onKeyDown={onKeyDown}
        onFocusIn={onFocusIn}
        onFocusOut={onFocusOut}
        onContextMenu={onContextMenu}
        // Pressed where nothing takes the focus, while it's elsewhere (the DOM tree): on to the search (panelFocus.ts).
        onMouseDown={(e) => {
          if (!claimsFocus(e, e.currentTarget)) return;
          e.preventDefault();
          returnToSearch();
        }}
      >
        {/* The drag strip: 12px along the top edge, over the search (it adds no
            height), with the grip as the visual clue. */}
        <div
          class="drag-handle"
          aria-hidden="true"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <Icon name="grip" />
        </div>
        <PanelFrame active="design" onTab={onTab} onClose={onClose}>
          <PropertySearch
            value={query}
            onChange={setQuery}
            onKeyDown={onSearchKeyDown}
            inputRef={searchRef}
            widths={pillWidths}
            onWidthsChange={onWidthsChange}
            states={pillStates}
            onStatesChange={onStatesChange}
            defaultState={defaultState}
            onDefaultStateChange={onDefaultStateChange}
            used={isModifierQuery(query) || finishingWidth ? usedModifiers(element, history, others) : undefined}
            viewportWidth={viewportWidth}
            autoFocus={autoFocus}
            element={element}
            others={others}
            condition={pillCondition}
            onConditionChange={onConditionChange}
            history={history}
          />
          {matches.length > 0 && (
            // Wrapper for the property editors shown below the search. Only
            // rendered when something matches, so the empty dialog is just the search.
            <>
              {/* The list scrolls inside the frame; the frame draws the line under the
                  search and the fades at the list's top and bottom edges. */}
              <div class="properties-frame">
                <div class="properties" ref={listRef} onKeyDown={tabWithin}>
                  {/* Editors own everything inside `.editor` (see the @scope boundary in the CSS). */}
                  {(() => {
                    const liveId = live.current && performance.now() - live.current.at < LIVE_MS ? live.current.id : null;
                    // Pilot's changes, read once for every row's signature (EditorRow).
                    const changes = history.changes();
                    return matches.map((match, index) => {
                    // With nothing typed, the list is grouped (LIST_ORDER): each group
                    // starts with its label, after a dotted line between groups.
                    // Searching shows the matches alone, without labels.
                    const group = empty ? groupOf(match.id) : undefined;
                    const previous = matches[index - 1];
                    const startsGroup = !!group && (!previous || groupOf(previous.id) !== group);
                    return (
                      <Fragment key={match.id}>
                        {startsGroup && previous && <div class="group-divider" aria-hidden="true" />}
                        {startsGroup && <div class="group-label">{group}</div>}
                        <div class="editor" data-editor={match.id}>
                          <PanelEditor.Provider value={match.id}>
                            <EditorRow
                              quiet={!!liveId && liveId !== match.id}
                              changes={changes}
                              index={index}
                              count={matches.length}
                              editor={match}
                              element={element}
                              others={others}
                              history={history}
                              widths={widths}
                              width={windowWidth}
                              states={states}
                              condition={condition}
                              query={query}
                              focusRequest={focus?.index === index ? focus.request : undefined}
                              onReturnToSearch={returnToSearch}
                              onTabOut={(direction) => tabOut(index, direction)}
                              onHint={setEditorHint}
                              onInspect={inspectFor(match.id)}
                              onChanged={() => {
                                live.current = { id: match.id, at: performance.now() };
                                changedBy(match.id);
                              }}
                              onResized={(properties) => flashRow(match, properties)}
                            />
                          </PanelEditor.Provider>
                        </div>
                      </Fragment>
                    );
                    });
                  })()}
                </div>
                <div class="fade" data-edge="top" aria-hidden="true" />
                <div class="fade" data-edge="bottom" aria-hidden="true" />
                <ScrollThumb target={listRef} />
              </div>
              <footer class="footer" data-area={editorHint ? "editor-hint" : focusArea} aria-live="polite">
                {editorHint ?? (forced ? <ForcedHint /> : mixed ? <MixedReachHint places={mixed} /> : <Hint area={focusArea} />)}
              </footer>
            </>
          )}
          {/* Something typed that no property matches (not the `/` modifiers, which have their own menu): say so, rather than nothing. */}
          {!empty && !matches.length && !isModifierQuery(query) && !finishingWidth && (
            <div class="properties-frame">
              <p class="no-match" role="status">
                No property matches “{query.trim()}”
              </p>
            </div>
          )}
          {variants && onVariant && <VariantSwitch names={variants.names} on={variants.on} onShow={onVariant} />}
        </PanelFrame>
        {/* The resize strip: 6px along the bottom edge (it adds no height). */}
        <div
          class="resize-handle"
          aria-hidden="true"
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        />
        {rowMenu && (
          <ContextMenu
            x={rowMenu.x}
            y={rowMenu.y}
            onClose={() => setRowMenu(null)}
            items={(() => {
              const entries = rowValues(rowMenu.editor);
              return [
                { label: "Copy CSS", disabled: !entries.length, onSelect: () => void copyText(cssText(entries)) },
                { label: "Copy properties", disabled: !entries.length, onSelect: () => copyProperties(entries) },
                { label: "Paste properties", disabled: !copiedProperties(), onSelect: paste },
              ];
            })()}
          />
        )}
      </div>
      {/* Where the dialog's panels are drawn (PropertyPanel, a portal): beside it, in its anchor, not
          clipped by it, and scrolled with the page by the browser. */}
      <div class="panel-layer" />
    </PageAnchor>
    </PanelExit.Provider>
  );
}

/**
 * With nothing typed, the dialog lists only the properties the element has
 * a value for (editorsWithValues). True lists every editor, with a value or
 * not, side by side: handy while many editors are added and designed together.
 */
export const LIST_ALL_EDITORS = false;

const NO_STATES: ElementState[] = [];

/**
 * Every editor that can be listed (it writes properties), in LIST_ORDER. One
 * another editor shows as its rows (display's grid and flex rows) is left to
 * that one, as in editorsWithValues.
 */
/**
 * Every editor, for the design review (LIST_ALL_EDITORS). An editor another
 * one shows as a row is left out only while it shows it, for the element's
 * value now (display: grid shows gap, position always shows inset): else
 * it's listed on its own, right after the one that would show it, as the
 * list of set properties does. Before, every revealed editor was left out,
 * so with no display set, gap and the flex and grid rows weren't anywhere.
 */
function listedEditors(element: EditableElement, editors: PropertyEditor[], history: EditHistory): PropertyEditor[] {
  // Only rows of editors that are listed themselves count: size shows width
  // and height as rows, but isn't listed (it writes nothing of its own).
  const listable = editors.filter((e) => e.properties.length > 0);
  const values = revealedRowsBy(element, listable, history);
  return inListOrder(listable.filter((e) => !values.has(e.id)));
}

/** The ids of the editors the revealing ones (display, position) show as rows now, for the element's values. */
function revealedRowsBy(element: EditableElement, editors: PropertyEditor[], history: EditHistory): Set<string> {
  // Revealing by a value of their own (display, position): size shows width and height but writes nothing.
  const revealing = editors.filter((e) => e.embeds?.length && e.properties.length);
  const values = fieldValues(element, revealing.map((e) => e.properties[0] as string), history);
  return new Set(revealing.flatMap((e) => rowsOf(e.id, values[e.properties[0] as string] ?? "")));
}

/** The revealing editors' values now (display's, position's), as a key: the listed rows change with them. */
function revealingValues(element: EditableElement, editors: PropertyEditor[], history: EditHistory): string {
  const properties = editors.filter((e) => e.embeds?.length && e.properties.length).map((e) => e.properties[0] as string);
  const values = fieldValues(element, properties, history);
  return properties.map((p) => values[p]).join("|");
}

/**
 * Whether a change to a ::before or ::after (its pill on) needs `content: ""`
 * with it: the pseudo-element has none now (`none`, or `normal`, which draws
 * nothing on them), so nothing would show. Not for content itself, a
 * clearing, or a placeholder (always drawn). Read from the page as it is,
 * Pilot's previews included, so it's added once.
 */
export function needsContent(element: Element, states: readonly ElementState[] | undefined, property: string, value: string): boolean {
  const pseudo = states?.find((s) => s === "before" || s === "after");
  if (!pseudo || property === "content" || value === "") return false;
  const content = getComputedStyle(element, `::${pseudo}`).getPropertyValue("content").trim();
  return content === "" || content === "none" || content === "normal";
}

/**
 * The dialog's spot beside the element, in page coordinates (viewport +
 * scroll), picked when it opens: the element's right side, else its left;
 * for an element too wide for either, overlapping its right edge. The comment box is as wide
 * (PanelFrame), so the other tab opens at the same spot. Level
 * with the element's top; overlapping it at the top of the window (the page
 * itself, a full-width header), below the selection's actions, which are
 * inside its corner then (actionsBox), so it doesn't cover them.
 */
export function dialogSpot(
  anchor: { left: number; right: number; top: number },
  width: number,
  viewportWidth: number,
  scroll: { x: number; y: number },
): { left: number; top: number } {
  const beside = anchor.right + GAP + width <= viewportWidth ? anchor.right + GAP : anchor.left - GAP - width >= 0 ? anchor.left - GAP - width : null;
  if (beside !== null) return { left: beside + scroll.x, top: anchor.top + scroll.y };
  const actions = actionsBox(new DOMRect(anchor.left, anchor.top, anchor.right - anchor.left, 0), 1, viewportWidth);
  const top = actions.inside ? actions.bottom + GAP : anchor.top;
  return { left: viewportWidth - GAP - width + scroll.x, top: top + scroll.y };
}

/**
 * How tall a panel drawn at `top` may be: down to its room's bottom, 8px from it. It grows down, its rows scrolling
 * past that, rather than moving up (dialogPosition).
 */
export function roomBelow(top: number, room: { top: number; bottom: number }): number {
  return Math.max(0, room.bottom - GAP - top);
}

/**
 * Where a panel being moved is drawn: `shown` (dialogPosition's), its whole `height` kept in `room`, 8px from its
 * edges. Moving it never makes it shorter (the owner's call, 2026-12-14: dragged toward the bottom, it got shorter, as
 * if resized); only its bottom edge resizes it.
 */
export function movedWhole(shown: { left: number; top: number }, height: number, room: { top: number; bottom: number }) {
  return { left: shown.left, top: Math.round(Math.max(room.top + GAP, Math.min(shown.top, room.bottom - GAP - height))) };
}

/** How tall a panel may be in `room`, 8px from its edges. */
export function roomHeight(room: { top: number; bottom: number }): number {
  return Math.max(0, room.bottom - room.top - 2 * GAP);
}

/**
 * Where the dialog is drawn (viewport px) from its spot: moved with the
 * page's scroll, and kept on screen, 8px from the edges, clear of the toolbar
 * (`panelRoom`). Growing, it doesn't move: it gets taller down to the room's
 * bottom (`roomBelow`), its rows scrolling past it; only with less than
 * MIN_HEIGHT left below does it move up, enough for that (the owner's call,
 * 2026-12-14: a search with many results made it jump up, the search field
 * leaving the designer's eyes). Whole pixels: a fractional position antialiases the
 * dialog's 1px edges and clipped shapes differently, so they visibly drift
 * apart at the corners.
 */
export function dialogPosition(
  spot: { left: number; top: number },
  size: PanelSize,
  viewport: { width: number; height: number },
  scroll: { x: number; y: number },
  toolbar?: Box | null,
): { left: number; top: number } {
  const clamp = (v: number, min: number, max: number) => Math.round(Math.min(Math.max(min, v), Math.max(min, max)));
  const left = clamp(spot.left - scroll.x, GAP, viewport.width - GAP - size.width);
  const room = panelRoom(left, size.width, viewport, toolbar);
  return { left, top: clamp(spot.top - scroll.y, room.top + GAP, room.bottom - GAP - leastOf(size)) };
}

/**
 * A panel's size for placing it: `height` is what its content needs, `least` how much of it must show, by default
 * MIN_HEIGHT (its rows scroll in the rest). The comment box's is all but its thread, which alone scrolls: what's
 * being written, its chips and lists never go below the window's edge.
 */
export interface PanelSize {
  width: number;
  height: number;
  least?: number;
}

const leastOf = (size: PanelSize) => size.least ?? MIN_HEIGHT;

/**
 * Where the dialog is drawn from (PageAnchor): in the page while it's at its
 * spot (`shown`, from dialogPosition), so it scrolls with the page with no
 * lag; shifted to stay on screen, fixed in the window (null), where it's
 * kept.
 */
export function dialogAnchor(
  spot: { left: number; top: number },
  shown: { left: number; top: number },
  scroll: { x: number; y: number },
): { x: number; y: number } | null {
  return shown.left === Math.round(spot.left - scroll.x) && shown.top === Math.round(spot.top - scroll.y) ? scroll : null;
}

/**
 * The spot moved up to where the dialog is drawn, when its height (not the
 * scroll) pushed it above the spot: with less than its least height below it
 * (MIN_HEIGHT, dialogPosition); the same spot otherwise.
 * Scrolling still only shifts the drawn dialog: a spot pushed up by a
 * scroll would stay up after scrolling back.
 */
export function raisedSpot(
  spot: { left: number; top: number },
  size: PanelSize,
  viewport: { width: number; height: number },
  scroll: { x: number; y: number },
  toolbar?: Box | null,
): { left: number; top: number } {
  const { left } = dialogPosition(spot, size, viewport, scroll, toolbar);
  const room = panelRoom(left, size.width, viewport, toolbar);
  const top = room.bottom - GAP - leastOf(size) + scroll.y;
  return top < spot.top ? { left: spot.left, top: Math.max(top, room.top + GAP + scroll.y) } : spot;
}

/**
 * The editors for the properties `element` has a value for (from any source:
 * stylesheets, classes, inline styles, Pilot's edits; removed ones don't
 * count), in LIST_ORDER (editors/listOrder.ts). An editor another one shows as its rows (gap
 * under display: grid) is left to that one. A page value that only a reset
 * gives (a `*` rule: box-sizing, margin: 0 on every element, isFromReset)
 * doesn't count; Pilot's own edits always do. Searching still finds them.
 * With state pills (hover…), the values set for exactly those states, as the
 * fields read them (fieldValues): before, the element's own were listed, each
 * field empty for the state; none set for it, the list is empty, and the
 * search adds one.
 */
function editorsWithValues(
  element: EditableElement,
  editors: PropertyEditor[],
  history: EditHistory,
  states: readonly ElementState[] | undefined,
  widths: WidthChip | null | undefined,
  width: number,
  condition?: Condition | null,
): PropertyEditor[] {
  // Every editor's, and its embedded rows' (transform's translate, rotate and scale, not registered on their own).
  // CSS only: an image's src and alt (dom/attributes.ts) are always listed for an image, the editors for one only there.
  const properties = [...new Set(editors.flatMap((e) => [...e.properties, ...(e.embeds ?? []).flatMap((x) => x.properties)]))].filter((p) => !attributeOf(p));
  // As the fields read them (pageValues), Pilot's own changes too.
  const page = pageValues(element, properties, history, states, widths, width, condition);
  const isSet = (p: string) => {
    if (attributeOf(p)) return true;
    const { declared, at } = page[p] as PageValue;
    if (history.removalOf(element, p, at, states, condition)) return false;
    if (history.valueOf(element, p, at, states, condition) !== null) return true;
    return !!declared?.value && !isFromReset(declared, p);
  };
  const shown = editors.filter((e) => e.properties.some(isSet) || (e.listsEmbeds && (e.embeds ?? []).some((x) => x.properties.some(isSet))));
  const embedded = new Set(shown.flatMap((e) => e.embeds ?? []));
  return inListOrder(shown.filter((e) => !embedded.has(e)));
}

/**
 * What each field shows: Pilot's value at the window's width (from the
 * history, see EditHistory.valueOf), else the page's own declared value,
 * else "". A removed property shows nothing: the element doesn't set it (the
 * page shows what applies without it). See clearProperty.
 */
/** The editor with `id`, among `list` or the rows they reveal (display's gap). */
function findEditor(list: readonly PropertyEditor[], id: string): PropertyEditor | undefined {
  for (const editor of list) {
    if (editor.id === id) return editor;
    const inner = editor.embeds && findEditor(editor.embeds, id);
    if (inner) return inner;
  }
  return undefined;
}

function fieldValues(
  element: EditableElement,
  properties: string[],
  history: EditHistory,
  states?: readonly ElementState[],
  widths?: WidthChip | null,
  width: number = window.innerWidth,
  condition?: Condition | null,
): Record<string, string> {
  // With state pills: the values for exactly those states (Pilot's, else the
  // page's rules for them); empty when nothing sets one for them. Each
  // property's value where an edit of it goes (pageValues).
  const page = pageValues(element, properties, history, states, widths, width, condition);
  return Object.fromEntries(
    properties.map((p) => {
      const { declared, at } = page[p] as PageValue;
      return [
        p,
        history.removalOf(element, p, at, states, condition) ? "" : (history.valueOf(element, p, at, states, condition) ?? declared?.value ?? ""),
      ];
    }),
  );
}

/** The element that lays out what's edited: its parent, or, for its ::before and ::after, the element itself. */
function containerOf(element: EditableElement, states?: readonly ElementState[]): EditableElement | null {
  return states?.some(isPseudoElement) ? element : (layoutParent(element) as EditableElement | null);
}

/**
 * What applies to the element for `properties` an editor only follows: as its
 * field would show it, else, where the picked state, condition or breakpoint
 * sets none, what applies without them (a hovered flex column is still a
 * column). A color scheme and a pseudo-element are kept as long as they can
 * be: `::before` is another box, never read as the element.
 */
function followedValues(
  element: EditableElement,
  properties: string[],
  history: EditHistory,
  states: readonly ElementState[] | undefined,
  widths: WidthChip | null | undefined,
  width: number,
  condition?: Condition | null,
): Record<string, string> {
  const kept = states?.filter((s) => isColorScheme(s) || isPseudoElement(s));
  const pseudo = states?.filter(isPseudoElement);
  const base = widths ? {} : widths;
  const reads: Array<[readonly ElementState[] | undefined, WidthChip | null | undefined, (Condition | null)?]> = [
    [states, widths, condition],
    [states, widths],
    [kept, widths],
    [pseudo, widths],
    [pseudo, base],
  ];
  const out: Record<string, string> = {};
  const done = new Set<string>();
  let left = properties;
  for (const [s, w, c] of reads) {
    const key = JSON.stringify([s ?? [], w ?? null, c ? conditionKey(c) : null]);
    if (!left.length || done.has(key)) continue;
    done.add(key);
    Object.assign(out, fieldValues(element, left, history, s, w, width, c));
    left = left.filter((p) => !out[p]);
  }
  return out;
}

/** What the same properties read on several elements: each one's value, or "" where they differ. */
function shared(values: Array<Record<string, string>>): Record<string, string> {
  const [first = {}, ...rest] = values;
  return Object.fromEntries(Object.entries(first).map(([p, v]) => [p, rest.every((r) => r[p] === v) ? v : ""]));
}

/** A property's page value, and the widths Pilot's own is read at (the history's key). */
interface PageValue {
  declared: Declared | null;
  at: "base" | WidthRange;
}

/**
 * The page's values the fields show, and where Pilot's own are read: per
 * property, where an edit of it goes (keyFor): pills read like CSS, no
 * assumptions (the owner's call, 2026-11-26). With a range chip, what's set
 * for exactly its range (Pilot's change for it, else the project's rule for
 * that breakpoint; nothing, empty, when neither sets it); Base and All
 * widths, what's set outside any media query; no chip, the rule that applies
 * at the window's width (`md:pt-4` between md and lg), so the field follows
 * resizes. With state pills, those states' rules (`.btn:hover`, a hover
 * rule inside a breakpoint only at its widths). What a field shows is what
 * an edit there changes.
 */
function pageValues(
  element: EditableElement,
  properties: string[],
  history: EditHistory,
  states: readonly ElementState[] | undefined,
  widths: WidthChip | null | undefined,
  width: number,
  condition?: Condition | null,
): Record<string, PageValue> {
  return Object.fromEntries(
    properties.map((p) => {
      const key = keyFor(element, p, widths, states, width, history, condition);
      // Under a condition: the project's own value for it (its rules for that condition), else none.
      return [p, { declared: condition ? conditionValue(element, p, condition, states ?? [], key === "base" ? undefined : key) : pageValueAt(element, p, key, states), at: key }];
    }),
  );
}

/**
 * The property in use: where its values apply among the widths, when it has
 * rules for some (else null, no bars). Of an editor's properties, the first
 * with such rules; a shorthand's sides are read rather than the shorthand
 * (`md:pt-4` sets padding-top, not padding).
 */
function reachOf(
  element: EditableElement,
  editor: PropertyEditor,
  history: EditHistory,
  states: readonly ElementState[] | undefined,
  widths: WidthChip | null | undefined,
  width: number,
): Reach | null {
  const all = propertiesOf(editor);
  const properties = all.filter((p) => !longhandsOf(p).some((l) => l !== p && all.includes(l)));
  for (const property of properties) {
    const target = widths === "all" ? "all" : keyFor(element, property, widths, states, width, history);
    const spans = spansOf(element, property, states, history, target === "all" ? undefined : target);
    if (hasWidthRules(spans)) return { property, spans, target };
  }
  return null;
}

/** The properties whose field value only a reset gives: Pilot sets none there, and the page's comes from a `*` rule. */
function resetValues(
  element: EditableElement,
  properties: string[],
  history: EditHistory,
  states: readonly ElementState[] | undefined,
  widths: WidthChip | null | undefined,
  width: number,
  condition?: Condition | null,
): Set<string> {
  const page = pageValues(element, properties, history, states, widths, width, condition);
  return new Set(
    properties.filter((p) => {
      const { declared, at } = page[p] as PageValue;
      return (
        !history.removalOf(element, p, at, states, condition) && history.valueOf(element, p, at, states, condition) === null && isFromReset(declared, p)
      );
    }),
  );
}

/**
 * The footer's helper message: the keys that matter for what the designer is
 * doing. Property-agnostic on purpose: every property panel follows the same
 * keyboard pattern, so the copy never names a property.
 */
function Hint({ area }: { area: "search" | "editor" }) {
  if (area === "editor") {
    return (
      <>
        <kbd>Enter</kbd> to apply, <kbd>Esc</kbd> to go back
      </>
    );
  }
  return (
    <>
      <kbd>Tab</kbd> or <kbd>Enter</kbd> to edit
    </>
  );
}

/** The footer while the selected elements' edits go to different widths: where, on how many. */
function MixedReachHint({ places }: { places: { place: string; count: number }[] }) {
  return <>Widths differ: {places.map((p) => `${p.place} on ${p.count}`).join(", ")}</>;
}

/** The footer while a value is forced by the element's style attribute: why the page doesn't change. */
function ForcedHint() {
  return <>The element's style attribute forces this value: the page won't show changes, the agent still makes them.</>;
}

/**
 * Feeds an editor the element's current values and routes its changes through
 * the edit history (which shows them on the page and makes them undoable).
 */
/** How long after a row's change it counts as changing still (the next frame of a drag comes well within it). */
const LIVE_MS = 400;

type MatchedEditorProps = Parameters<typeof MatchedEditor>[0];

/**
 * A row of the dialog that renders again only when what it shows may have
 * changed. While another row is changing a value (`quiet`: a drag, a scrub,
 * held arrows), it skips its render unless Pilot's own values for its
 * properties changed (`signatureOf`), or it moved, or its element, widths,
 * states, search or focus did: reading its fields (the page's cascade, the
 * computed style) was most of each frame with every property listed (~12ms
 * of ~17 for 84 rows). At any other time it renders as before, so nothing
 * it shows from the page goes stale.
 */
type EditorRowProps = MatchedEditorProps & { quiet: boolean; index: number; count: number; changes: RecordedChange[] };

class EditorRow extends Component<EditorRowProps> {
  private signature = "";

  override shouldComponentUpdate(next: EditorRowProps): boolean {
    const prev = this.props;
    const same =
      next.quiet &&
      prev.editor === next.editor &&
      prev.element === next.element &&
      prev.history === next.history &&
      prev.index === next.index &&
      prev.count === next.count &&
      prev.query === next.query &&
      prev.focusRequest === next.focusRequest &&
      sameChip(prev.widths, next.widths) &&
      prev.width === next.width &&
      (prev.states ?? []).join() === (next.states ?? []).join() &&
      conditionKey(prev.condition) === conditionKey(next.condition) &&
      (prev.others ?? []).length === (next.others ?? []).length &&
      (prev.others ?? []).every((o, i) => o === next.others?.[i]) &&
      signatureOf(next) === this.signature;
    return !same;
  }

  override render() {
    this.signature = signatureOf(this.props);
    const { quiet: _quiet, index: _index, count: _count, changes: _changes, ...props } = this.props;
    return <MatchedEditor {...props} />;
  }
}

/**
 * Pilot's changes a row could show (and removals): on its elements, for one
 * of its properties, or a shorthand or longhand of one (`padding` for
 * padding-top, `border-top-width` for border-width). A change elsewhere
 * alters it only if this does. From the changes the dialog read once.
 */
export function signatureOf({
  editor,
  element,
  others = [],
  changes,
}: Pick<EditorRowProps, "editor" | "element" | "others" | "changes">): string {
  const selected = [element, ...others];
  // What it follows on the parents counts there (align-self's icons).
  const { followsParent } = editor;
  const elements = followsParent ? [...selected, ...selected.map((e) => layoutParent(e) as EditableElement | null).filter((e) => !!e)] : selected;
  const properties = [...propertiesOf(editor), ...followedBy(editor), ...(followsParent ?? [])];
  const related = (property: string) =>
    properties.some((p) => p === property || longhandsOf(property).includes(p) || longhandsOf(p).includes(property));
  return changes
    .filter((c) => elements.includes(c.element) && related(c.property))
    .map((c) => `${elements.indexOf(c.element)}:${c.property}:${c.value}:${c.removal?.from ?? ""}:${c.widths?.min}-${c.widths?.max}:${c.states?.join() ?? ""}:${conditionKey(c.condition)}`)
    .join("|");
}

function MatchedEditor({
  editor,
  element,
  others = [],
  history,
  widths,
  width,
  states,
  condition,
  query,
  focusRequest,
  onReturnToSearch,
  onTabOut,
  onHint,
  onInspect,
  onChanged,
  onResized,
}: {
  editor: PropertyEditor;
  element: EditableElement;
  others?: readonly EditableElement[];
  history: EditHistory;
  /** The width chip (null: the rule that applies at `width`). */
  widths?: WidthChip | null;
  /** The window's width. */
  width: number;
  states?: ElementState[];
  condition?: Condition | null;
  query?: string;
  focusRequest?: FocusRequest;
  onReturnToSearch(): void;
  onTabOut(direction: 1 | -1): void;
  onHint(hint: ComponentChildren | null): void;
  onInspect?(areas: BoxArea[] | null): void;
  /** The editor changed a value (or took one back). */
  onChanged?(): void;
  /** The window's resize changed what the fields show (another rule applies there now): those properties. */
  onResized?(properties: string[]): void;
}) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  // An image's src and alt: not CSS, so none of the cascade below (AttributeEditor).
  if (isAttributeEditor(editor))
    return (
      <AttributeEditor
        editor={editor}
        element={element}
        others={others}
        history={history}
        query={query}
        focusRequest={focusRequest}
        onReturnToSearch={onReturnToSearch}
        onTabOut={onTabOut}
        onHint={onHint}
        onChanged={() => {
          onChanged?.();
          rerender(0);
        }}
      />
    );
  // A pseudo-element's pill: its own computed values (`::before`'s), for steps and drags.
  const pseudo = states?.find(isPseudoElement);
  const computed = getComputedStyle(element, pseudo ? `::${pseudo}` : null);
  const properties = propertiesOf(editor);
  const values = Object.fromEntries(properties.map((p) => [p, computed.getPropertyValue(p)]));
  const all = [element, ...others];
  const declared = fieldValues(element, properties, history, states, widths, width, condition);
  // Several selected: a property whose value differs across them is "Mixed" (an empty field).
  const mixed = new Set<string>();
  for (const other of others) {
    const theirs = fieldValues(other, properties, history, states, widths, width, condition);
    for (const p of properties) if (theirs[p] !== declared[p]) mixed.add(p);
  }
  for (const p of mixed) declared[p] = "";
  // Values only a reset gives (Pilot sets none, the page's comes from a `*` rule).
  const reset = resetValues(element, properties, history, states, widths, width, condition);
  // The page's own, without Pilot's changes, and what Pilot sets itself (transition: a longhand a shorthand gives isn't
  // one set on its own).
  const pageNow = pageValues(element, properties, history, states, widths, width, condition);
  const page = Object.fromEntries(Object.entries(pageNow).map(([p, v]) => [p, v.declared?.value ?? ""]));
  const own = new Set(properties.filter((p) => history.setsItself(element, p, (pageNow[p] as PageValue).at, states, condition)));
  // What the fields show changed with the window's width, not an edit: say so (the dialog's flashRow).
  const shownKey = JSON.stringify(declared);
  const shown = useRef({ width, values: shownKey, declared });
  useEffect(() => {
    const before = shown.current;
    shown.current = { width, values: shownKey, declared };
    if (before.width === width || before.values === shownKey) return;
    onResized?.(properties.filter((p) => before.declared[p] !== declared[p]));
  }, [width, shownKey]);
  // What it only follows (the alignment icons, flex-direction), on the elements and on their parents.
  const follows = followedBy(editor);
  const followed = follows.length ? shared(all.map((el) => followedValues(el, follows, history, states, widths, width, condition))) : undefined;
  const { followsParent } = editor;
  const followedParent = followsParent
    ? shared(
        all.map((el) => {
          const container = containerOf(el, states);
          // The element's hover isn't its parent's: only the color scheme is both's.
          const theirs = states?.filter(container === el ? (s) => !isPseudoElement(s) : isColorScheme);
          return container ? followedValues(container, followsParent, history, theirs, widths, width) : {};
        }),
      )
    : undefined;
  const Editor = editor.component;
  return (
    <Editor
      element={element}
      values={values}
      declared={declared}
      followed={followed}
      followedParent={followedParent}
      // Under what's set here (a breakpoint's rule taken off): the base value.
      applied={(property) =>
        followedValues(element, [property], history, states, widths, width, condition)[property] ||
        (widths ? "" : followedValues(element, [property], history, states, {}, width, condition)[property] || "")
      }
      pseudo={!!pseudo}
      page={page}
      own={own}
      mixed={mixed}
      reset={reset}
      onChange={(property, value, options) => {
        // Every selected element, with one gesture: one undo step for all of them (and the content added below).
        const gesture = options?.gesture ?? {};
        // Each element where the chip sends it (no chip: its rule that applies at the window's
        // width, each element its own); cleared, the element doesn't set it (a removal, when the page's CSS does).
        for (const el of all) {
          // A ::before or ::after isn't drawn without content: its first change brings `content: ""`, in the
          // same step, when nothing gives it one (the owner's call, 2026-11-26).
          if (needsContent(el, states, property, value)) applyChange(history, el, "content", '""', gesture, { chip: widths, states, condition, width });
          applyChange(history, el, property, value, gesture, { chip: widths, states, condition, width, again: options?.again });
        }
        onChanged?.();
        rerender(0);
      }}
      onRevert={(property, gesture) => {
        for (const el of all) history.revert(el, property, gesture);
        onChanged?.();
        rerender(0);
      }}
      query={query}
      focusRequest={focusRequest}
      onReturnToSearch={onReturnToSearch}
      onTabOut={onTabOut}
      onHint={onHint}
      onInspect={onInspect}
    />
  );
}

/** An editor of an image's own attributes (src, alt: dom/attributes.ts), not CSS. */
function isAttributeEditor(editor: PropertyEditor): boolean {
  return editor.properties.length > 0 && editor.properties.every((p) => attributeOf(p));
}

/**
 * An image's src or alt, edited: what the field shows is Pilot's value (from
 * the history), else the page's own attribute; a change goes to every
 * selected image, for every width and state (an attribute has none: the
 * chip and the pills don't apply), as one undo step. The page's own value
 * again drops Pilot's (back to the page's), as `""` from the editor does.
 * Values as the history holds them: `alt=""` is `EMPTY_ALT`.
 */
function AttributeEditor({
  editor,
  element,
  others = [],
  history,
  query,
  focusRequest,
  onReturnToSearch,
  onTabOut,
  onHint,
  onChanged,
}: Pick<MatchedEditorProps, "editor" | "element" | "others" | "history" | "query" | "focusRequest" | "onReturnToSearch" | "onTabOut" | "onHint"> & {
  onChanged(): void;
}) {
  const images = [element, ...others].filter(isImage);
  const valueFor = (el: EditableElement, property: string) => {
    const name = attributeOf(property) as ImageAttribute;
    return history.valueOf(el, property, "base") ?? storedPageAttribute(el, name) ?? "";
  };
  const declared = Object.fromEntries(editor.properties.map((p) => [p, valueFor(element, p)]));
  const mixed = new Set(editor.properties.filter((p) => images.some((el) => valueFor(el, p) !== declared[p])));
  for (const p of mixed) declared[p] = "";
  const Editor = editor.component;
  return (
    <Editor
      element={element}
      values={{}}
      declared={declared}
      page={Object.fromEntries(editor.properties.map((p) => [p, storedPageAttribute(element, attributeOf(p) as ImageAttribute) ?? ""]))}
      mixed={mixed}
      onChange={(property, value, options) => {
        const name = attributeOf(property) as ImageAttribute;
        const gesture = options?.gesture ?? {};
        for (const el of images) {
          const own = storedPageAttribute(el, name);
          // Back to the page's own: Pilot's dropped.
          history.apply(el, property, value === own ? "" : value, gesture, own === null ? {} : { from: attributeValue(own) });
        }
        onChanged();
      }}
      query={query}
      focusRequest={focusRequest}
      onReturnToSearch={onReturnToSearch}
      onTabOut={onTabOut}
      onHint={onHint}
    />
  );
}
