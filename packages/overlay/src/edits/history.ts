import { samePage } from "../dom/pages.ts";
import type { ElementState, ElementTarget, StyleSource, WidthRange } from "@pilot/protocol";
import { sortStates } from "@pilot/protocol";
import { longhandsOf } from "../css/longhands.ts";
import { pickSide, sourcesOf } from "../dom/declared.ts";
import { type ForcedRequest, type Preview, stylesheetPreview } from "../dom/preview.ts";
import { attributeOf, attributePreview } from "../dom/attributes.ts";
import { type Copies, copyGroupOf } from "../dom/similar.ts";
import { type PageValue, pageValueOf } from "./clear.ts";
import { type Made, madeWith, withLost } from "./stale.ts";
import { type TextPreview, domTextPreview, textRunOf } from "../dom/text.ts";
import { type Condition, conditionKey, hasCss, sameCondition, wordsKey } from "./condition.ts";
import { forceableStates, sameStates } from "./states.ts";
import { type EditableElement, describeElement, goneFrom, isEditable, kept } from "../dom/target.ts";
import { inWidths } from "./widths.ts";
import { withoutZoom } from "../dom/pageZoom.ts";

/**
 * A value the designer removed (cleared a field the page's own CSS sets): the
 * element shouldn't declare the property. What the change set tells the agent.
 */
export interface Removal {
  /** The page's own value that was removed, as declared. */
  from: string;
  /** Where the page declares it. */
  source: StyleSource;
}

interface Entry {
  element: EditableElement;
  /**
   * How to find the element again (and tell the agent which it is), taken
   * when the element is first changed: what the change set and a reload's
   * restore use (see edits/persist.ts).
   */
  target: ElementTarget;
  /** The page it was changed on (`location.pathname`). */
  path: string;
  property: string;
  /** The value set; "" drops Pilot's value (the page's own shows again). */
  value: string;
  /** Set when this change removes the page's own value (see Removal); `value` is then its preview. */
  removal?: Removal;
  /** The viewport widths it's for (the search's width chip). None: every width. */
  widths?: WidthRange;
  /** The element states it's for, together (the search's state pills). None: the element as it is. */
  states?: ElementState[];
  /** A condition described in words it's for, besides widths and states (edits/condition.ts). None: always. */
  condition?: Condition;
  /**
   * The job it was sent in (Send to the agent, see bridge/jobs.ts): sent
   * changes stay on the page until the agent is done and they're checked,
   * and aren't sent again. None: not sent yet.
   */
  job?: string;
  /**
   * A text change (`property` is a text run's, see textProperty): the page's own text when it
   * was made, for the change set while the element isn't on the page.
   */
  from?: string;
  /**
   * The version of a `variants` job it shows (`<job id>:<index>`, see edits/variants.ts): switching versions takes
   * back what the shown one set. None: the designer's own change.
   */
  variant?: string;
  /**
   * The page's own value when it was made, and the copies the element is one of (dom/similar.ts): read from the page
   * at Send, when the element is on it. On another page by then, they were lost: the agent was told "not set" for a
   * padding the project sets, and changed every card for one, with no question (2026-12-23).
   */
  was?: PageValue | null;
  copies?: Copies;
  /** How the code changed under it since, while it isn't sent (edits/drift.ts): it has the same value now, or another. */
  drift?: "inCode" | "clash";
  /** What it relied on in the page when it was made, to tell when the code took it away (edits/stale.ts). */
  made?: Made;
  /** The page no longer defines a token it uses: shown with what it came to (withLost). */
  lost?: true;
  /** A job of Pilot's changed the code since: what the page gives next is the agent's doing, not a clash (rebase). */
  rebase?: true;
}

/** A change still in effect, for the change set. */
export interface RecordedChange {
  element: EditableElement;
  /** The element as described when it was first changed (see Entry). */
  target: ElementTarget;
  /** The page it was changed on (see Entry). */
  path: string;
  property: string;
  /** The value set (a removal's preview when `removal` is set). */
  value: string;
  removal?: Removal;
  widths?: WidthRange;
  states?: ElementState[];
  condition?: Condition;
  /** The job it was sent in; none when not sent yet. */
  job?: string;
  /** A text change: the page's own text when it was made (see Entry). */
  from?: string;
  /** The version of a `variants` job it shows (see Entry). */
  variant?: string;
  /** The page's own value, and the element's copies, when it was made (see Entry). */
  was?: PageValue | null;
  copies?: Copies;
  /** How the code changed under it (see Entry). */
  drift?: "inCode" | "clash";
  rebase?: true;
  /** What it relied on, and whether a token of it is gone (see Entry). */
  made?: Made;
  lost?: true;
}

/** One undo step: a single change, or every change made with the same gesture. */
interface Step {
  /** Continuous-interaction token: changes sharing it are one undo step. */
  gesture?: object;
  entries: Entry[];
  /**
   * A Clear: every change before it stops being in effect (undoing it brings
   * them back), but the step's own `entries`: a Discard keeps the sent
   * changes that way (the same entries, in effect again after it).
   */
  clears?: boolean;
  /**
   * Its place among the steps, in the order they were made: one undone from
   * the middle (undo is this page's, see isHere) and redone goes back there,
   * so a Discard clears the same changes as before.
   */
  at: number;
  /**
   * A Discard of one page's changes only: the page (its address's path), where alone it's undone and redone, and which
   * changes stop being in effect (stepKey). The others aren't copied into it, as a whole Discard's sent ones are: a
   * copy stayed in effect when the change itself was undone on its own page.
   */
  only?: { page: string; of: string[] };
}

/** Names a step's changes made on one page: steps keep their place (`at`), so it holds through undo, redo and reloads. */
const stepKey = (step: Step, entry: Entry) => `${step.at}|${entry.path}`;

/** A change as saved (no element: it's found again from `target` on load). */
export type SavedEntry = Omit<Entry, "element">;

/** A step as saved: its changes, or a Clear (a Discard's with the changes it keeps). */
export type SavedStep = SavedEntry[] | { clears: true; entries?: SavedEntry[]; only?: Step["only"] };

/** The history as saved, to survive reloads (see edits/persist.ts). */
export interface SavedHistory {
  version: 1;
  done: SavedStep[];
  undone: SavedStep[];
  /** Each step's place (Step.at). Absent: saved before steps kept it, then their order is it. */
  at?: { done: number[]; undone: number[] };
}

/** Finds the element a saved change is for: the live one, or a detached stand-in. */
export type Resolve = (target: ElementTarget, path: string) => EditableElement;

/**
 * Every property change Pilot makes goes through here: it records the change
 * and shows it on the page through the preview (a stylesheet, see
 * dom/preview.ts; never the element's own `style`), so it can be undone
 * (Cmd/Ctrl+Z) and redone (Cmd/Ctrl+Shift+Z, Ctrl+Y). The change set is
 * built from it (`changes()`), and fields read Pilot's values from it
 * (`valueOf()`, `removalOf()`).
 *
 * The preview is rebuilt from the changes in effect after every change, undo
 * and redo, so there's nothing to restore: undoing a change just leaves it out.
 */
/** What force state makes hold: a pill's states (only its interaction states count) and its condition. */
export interface ForcePill {
  states?: readonly ElementState[];
  condition?: Condition | null;
}

/** A forced pill's key: its interaction states, sorted, and its condition's. */
function forceKey(states: readonly ElementState[], condition: Condition | null): string {
  return `${sortStates([...states]).join(",")}|${condition ? conditionKey(condition) : ""}`;
}

export class EditHistory {
  private done: Step[] = [];
  private undone: Step[] = [];
  private listeners = new Set<() => void>();
  /** Inside batch(): renders wait for its end. */
  private batching = 0;
  private pending = false;

  constructor(
    private readonly preview: Preview = stylesheetPreview,
    private readonly text: TextPreview = domTextPreview,
  ) {}

  /** Call `listener` after every change, undo, redo and restore. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Make many changes at once (a version of a `variants` job shown): the page is drawn and listeners are told once,
   * at the end. Changes sharing a gesture are still one undo step; batch() only spares the redraws between them.
   */
  batch(fn: () => void): void {
    this.batching++;
    try {
      fn();
    } finally {
      this.batching--;
      if (!this.batching && this.pending) {
        this.pending = false;
        this.render();
      }
    }
  }

  /** The history as plain data, to save (steps keep their order; gestures are dropped). */
  serialize(): SavedHistory {
    const save = (steps: Step[]): SavedStep[] =>
      steps.map((s) => {
        const entries = s.entries.map(({ element: _, ...rest }) => rest);
        return s.clears ? { clears: true, ...(entries.length && { entries }), ...(s.only && { only: s.only }) } : entries;
      });
    const at = (steps: Step[]) => steps.map((s) => s.at);
    return { version: 1, done: save(this.done), undone: save(this.undone), at: { done: at(this.done), undone: at(this.undone) } };
  }

  /**
   * Restore a saved history, finding each change's element with `resolve`
   * (an element that isn't on the page gets a detached stand-in, so nothing
   * is lost: see reattach). Shows it on the page.
   */
  load(saved: SavedHistory, resolve: Resolve): void {
    if (saved?.version !== 1) return;
    const elements = new Map<string, EditableElement>();
    const element = (e: SavedEntry) => {
      const key = `${e.path}|${e.target.selector}`;
      let el = elements.get(key);
      if (!el) elements.set(key, (el = resolve(e.target, e.path)));
      return el;
    };
    const steps = (list: SavedStep[], at: (index: number) => number): Step[] =>
      list.map((step, i) =>
        Array.isArray(step)
          ? { at: at(i), entries: step.map((e) => ({ ...e, element: element(e) })) }
          : { at: at(i), entries: (step.entries ?? []).map((e) => ({ ...e, element: element(e) })), clears: true, ...(step.only && { only: step.only }) },
      );
    const { done = [], undone = [] } = saved;
    this.done = steps(done, (i) => saved.at?.done[i] ?? i);
    // The latest undone is the last: the first to be redone.
    this.undone = steps(undone, (i) => saved.at?.undone[i] ?? done.length + undone.length - 1 - i);
    this.render();
  }

  /**
   * Find again the elements of changes whose element isn't on the page (a
   * stand-in after a reload, or replaced by a re-render), with `resolve`.
   * Shows the changes on them. Call it when the page may have changed (a
   * launch, a selection, navigation).
   */
  reattach(resolve: Resolve): void {
    const found = new Map<EditableElement, EditableElement>();
    let changed = false;
    for (const step of [...this.done, ...this.undone]) {
      for (const entry of step.entries) {
        if (entry.element.isConnected) continue;
        let el = found.get(entry.element);
        if (!el) found.set(entry.element, (el = resolve(entry.target, entry.path)));
        if (el.isConnected) {
          entry.element = el;
          changed = true;
        }
      }
    }
    if (changed) this.render();
  }

  /** This page's changes not sent yet, those the code has by now too: what review() looks at. */
  get reviewable(): RecordedChange[] {
    return this.changes().filter((c) => !c.job && c.element.isConnected && samePage(c.path));
  }

  /**
   * Notes how the code changed under this page's unsent changes (`judge`: edits/drift.ts). They're only marked: one the
   * code has by now stays, and counts again if the code goes back (another branch). After a job of Pilot's (rebase),
   * another value is the agent's doing: what the change is measured against from now.
   */
  review(judge: (change: RecordedChange) => { drift: "same" | "inCode" | "clash"; now?: Pick<RecordedChange, "was" | "from" | "made">; lost?: boolean }): void {
    let changed = false;
    const mine = this.reviewable;
    for (const entry of this.rules()) {
      const change = mine.find((c) => c.element === entry.element && c.property === entry.property && !entry.job && covers(entry, c as Entry) && covers(c as Entry, entry));
      if (!change) continue;
      const { drift, now, lost } = judge(change);
      if (!!lost !== !!entry.lost) {
        entry.lost = lost ? true : undefined;
        changed = true;
      }
      const agents = drift === "clash" && !!entry.rebase;
      if (agents && now) Object.assign(entry, now);
      const next = drift === "same" || agents ? undefined : drift;
      if (next === entry.drift && !entry.rebase) continue;
      entry.drift = next;
      entry.rebase = undefined;
      changed = true;
    }
    if (changed) this.render();
  }

  /** A job of Pilot's changed the code: the unsent changes it may have touched (`by`), on any page, are measured against what it gives from now. */
  rebase(by: (property: string) => boolean = () => true): void {
    const mine = this.rules().filter((r) => r.value !== "" && !r.job && r.drift !== "clash" && by(r.property));
    for (const entry of mine) entry.rebase = true;
    if (mine.length) this.render();
  }

  /** Send took everything: the changes the code already has are done with. */
  dropInCode(): void {
    const done = new Set(this.rules().filter((r) => !r.job && r.drift === "inCode"));
    if (!done.size) return;
    const covered = [...done];
    const left = (steps: Step[]) =>
      steps
        .map((step) => ({ ...step, entries: step.entries.filter((e) => !done.has(e) && !(!e.job && covered.some((d) => covers(d, e)))) }))
        .filter((step) => step.clears || step.entries.length > 0);
    this.done = left(this.done);
    this.render();
  }

  /**
   * Keeps this page's changes on their own elements as the page changes under them (`follow`, dom/target.ts, gives
   * the element each is on now, or null for none: a stand-in until it's back). Returns the ones that moved.
   */
  track(follow: (target: ElementTarget, element: EditableElement) => Element | null): Map<EditableElement, EditableElement> {
    const moved = new Map<EditableElement, EditableElement>();
    const looked = new Set<EditableElement>();
    const entries = [...this.done, ...this.undone].flatMap((s) => s.entries);
    for (const { element, target, path } of entries) {
      if (looked.has(element) || !element.isConnected || !samePage(path)) continue;
      looked.add(element);
      const now = follow(target, element);
      if (now !== element) moved.set(element, isEditable(now) ? now : document.createElement(target.tag || "div"));
    }
    for (const entry of entries) {
      const now = moved.get(entry.element);
      if (!now) continue;
      entry.element = now;
      if (!now.isConnected) entry.target = goneFrom(entry.target);
    }
    // Described as they are now (a sent one as its job has it).
    const described = new Map<EditableElement, ElementTarget | null>();
    for (const entry of entries) {
      if (entry.job || !entry.element.isConnected || !samePage(entry.path)) continue;
      if (!described.has(entry.element)) described.set(entry.element, kept(entry.target, entry.element));
      entry.target = described.get(entry.element) ?? entry.target;
    }
    if (moved.size) this.render();
    else if ([...described.values()].some(Boolean)) for (const listener of this.listeners) listener();
    return moved;
  }

  /**
   * Set `property` to `value` on `element`. Pass the same `gesture` object
   * for every change that belongs together, and they're undone as a single
   * step: all the moves of a drag, or both sides of a linked `px` edit.
   * Setting what Pilot already sets there is a no-op, and so is "" where
   * Pilot sets nothing.
   *
   * `options.removal` marks the change as removing the page's own value (see
   * clearProperty): `value` is then only the preview of what applies without
   * it. `options.widths`: the viewport widths the change is for (none: every
   * width). Changes for different widths are separate changes, even within a
   * gesture.
   */
  apply(
    element: EditableElement,
    property: string,
    value: string,
    gesture?: object,
    options: {
      removal?: Removal;
      widths?: WidthRange;
      states?: readonly ElementState[];
      condition?: Condition | null;
      from?: string;
      again?: boolean;
      /** The version of a `variants` job it shows (see Entry.variant). */
      variant?: string;
    } = {},
  ): void {
    const { removal, widths } = options;
    const condition = options.condition ?? undefined;
    const states = options.states?.length ? sortStates(options.states) : undefined;
    const last = this.done.at(-1);
    const step = gesture && last?.gesture === gesture ? last : undefined;
    const existing = step?.entries.find(
      (e) =>
        e.element === element &&
        e.property === property &&
        sameWidths(e.widths, widths) &&
        sameStates(e.states, states) &&
        sameCondition(e.condition, condition),
    );
    if (existing) {
      existing.value = value;
      existing.removal = removal;
      existing.drift = undefined;
      existing.lost = undefined;
      this.keepMade(existing);
      existing.variant = options.variant;
      // Again: after what the step wrote since (a shorthand it must come after).
      if (options.again && step) step.entries.push(...step.entries.splice(step.entries.indexOf(existing), 1));
    } else {
      const current = this.currentFor(element, property, widths, states, condition);
      // Unchanged: nothing to record, unless asked for again (`again`: written after a shorthand that set it since,
      // so it stays a change of its own, as transition's rows do after its shorthand).
      if (!options.again && !removal && !current?.removal && (current?.value ?? "") === value) return;
      const entry: Entry = { element, target: this.targetOf(element), path: location.pathname, property, value, removal, widths, states };
      if (condition) entry.condition = condition;
      if (options.from !== undefined) entry.from = options.from;
      if (options.variant) entry.variant = options.variant;
      this.keepPage(entry);
      if (step) step.entries.push(entry);
      else this.done.push({ at: this.nextAt(), gesture, entries: [entry] });
    }
    this.undone = [];
    this.render();
  }

  /**
   * The changes in effect (not undone), one per element, property and width
   * range, with its latest value, in the order of their latest change. A
   * change a later one replaced (see rules) isn't listed, and neither are
   * changes back to "" (Pilot's value dropped). What the change set is built from.
   * `unsent`: the ones left to send (one the code has by now isn't: Entry.drift).
   */
  changes(filter: { unsent?: boolean; job?: string } = {}): RecordedChange[] {
    return this.rules()
      .filter((r) => r.value !== "")
      .filter((r) => (filter.unsent ? !r.job && r.drift !== "inCode" : true) && (filter.job === undefined || r.job === filter.job))
      .map(({ element, target, path, property, value, removal, widths, states, condition, job, from, variant, was, copies, drift, rebase, made, lost }) => ({
        element,
        target,
        path,
        property,
        value,
        removal,
        widths,
        states,
        ...(condition && { condition }),
        job,
        ...(from !== undefined && { from }),
        ...(variant && { variant }),
        ...(was !== undefined && { was }),
        ...(copies && { copies }),
        ...(drift && { drift }),
        ...(rebase && { rebase }),
        ...(made && { made }),
        ...(lost && { lost }),
      }));
  }

  /**
   * The version of `variants` job `jobId` the page shows: the latest in effect of its changes (see Entry.variant), or
   * null (none of them is: the original, or what the designer set over it).
   */
  variantOn(jobId: string): number | null {
    const shown = this.rules()
      .filter((r) => r.value !== "" && r.variant?.startsWith(`${jobId}:`))
      .at(-1);
    return shown ? Number(shown.variant?.slice(jobId.length + 1)) : null;
  }

  /**
   * Send: the changes in effect that weren't sent yet now belong to job
   * `jobId`. They stay on the page (the agent is applying them) and aren't
   * sent again; new changes go in the next job. `only`: just the ones it
   * picks (the rest stay unsent). Returns how many it took.
   */
  send(jobId: string, only: (change: RecordedChange) => boolean = () => true): number {
    const unsent = this.rules().filter((r) => r.value !== "" && !r.job && r.drift !== "inCode" && only(r));
    for (const entry of unsent) entry.job = jobId;
    if (unsent.length) this.render();
    return unsent.length;
  }

  /** A job taken back (cancelled before the agent was done): its changes are unsent again. */
  unsend(jobId: string): void {
    let changed = false;
    for (const step of [...this.done, ...this.undone]) {
      for (const entry of step.entries) {
        if (entry.job !== jobId) continue;
        entry.job = undefined;
        changed = true;
      }
    }
    if (changed) this.render();
  }

  /**
   * A job's changes are in the code now: they leave the history for good (no
   * undo step: undoing them would cover the real code with a stale preview).
   * `keep`: the ones that came out different, which stay on the page, still
   * the job's. The earlier unsent changes a settled one replaced (the same
   * property set twice before Send: only the latest was sent) go with it:
   * left behind, they'd show again, unsent, once it's gone.
   */
  settle(jobId: string, keep: (change: RecordedChange) => boolean = () => false): void {
    const settled = (e: Entry) => e.job === jobId && !keep(e);
    // From the newest back: an unsent change before a settled one that covers it. Not a Discard's
    // copies (a Clear's entries): they say again changes made before, which cover what they covered.
    const replaced = new Set<Entry>();
    const later: Entry[] = [];
    for (const step of [...this.done].reverse()) {
      if (step.clears) continue;
      for (const entry of [...step.entries].reverse()) {
        if (settled(entry)) later.push(entry);
        else if (!entry.job && later.some((s) => covers(s, entry))) replaced.add(entry);
      }
    }
    const settle = (steps: Step[]) =>
      steps
        .map((step) => ({
          ...step,
          entries: step.entries.filter((e) => !settled(e) && !replaced.has(e)),
        }))
        .filter((step) => step.clears || step.entries.length > 0);
    this.done = settle(this.done);
    this.undone = settle(this.undone);
    this.render();
  }

  /**
   * Runs `measure` with only `changes` on the page instead of everything in
   * effect (none: the page's own CSS alone), then shows the real preview
   * again, in the same task (nothing is painted in between). How Pilot checks
   * what the page gives against what a job asked for (edits/verify.ts).
   */
  probe<T>(changes: RecordedChange[], measure: () => T): T {
    this.preview.render(asCss(changes).map((c) => (c.value === "" ? { ...c, value: "revert-layer" } : c)));
    try {
      // At 100% too: Pilot's zoom is a view, not the page (dom/pageZoom.ts).
      return withoutZoom(measure);
    } finally {
      this.preview.render(this.previewRules(), this.forcedRequests());
    }
  }

  /**
   * What Pilot sets `property` to on `element` at the viewport width `width`
   * (the window's, by default), or null where it sets nothing: the latest
   * preview rule that sets it there, a longhand read out of a shorthand
   * (`grid-column-start` from `grid-column`). What a field shows over the
   * page's own CSS. `"base"`: Pilot's base change only (no widths), what a
   * field shows with no width chip; a width range: Pilot's change for exactly
   * those widths, what a field shows with the chip set. Both whatever the
   * window's width.
   */
  valueOf(
    element: EditableElement,
    property: string,
    width: number | "base" | WidthRange = window.innerWidth,
    states?: readonly ElementState[],
    condition?: Condition | null,
  ): string | null {
    const rule = this.activeRule(element, property, width, states, condition);
    return rule ? valueIn(rule, property) || null : null;
  }

  /** Whether Pilot sets `property` itself there (a value of its own, not one its shorthand gives). */
  setsItself(
    element: EditableElement,
    property: string,
    width: number | "base" | WidthRange = window.innerWidth,
    states?: readonly ElementState[],
    condition?: Condition | null,
  ): boolean {
    const rule = this.activeRule(element, property, width, states, condition);
    return rule?.property === property && !rule.removal && rule.value !== "";
  }

  /**
   * Whether `property` is removed on `element` at the viewport width `width`
   * (the window's, by default): the change in effect there is a removal. The
   * field then shows nothing, and the change set says "remove".
   */
  removalOf(
    element: EditableElement,
    property: string,
    width: number | "base" | WidthRange = window.innerWidth,
    states?: readonly ElementState[],
    condition?: Condition | null,
  ): Removal | null {
    const rule = this.activeRule(element, property, width, states, condition);
    return rule?.property === property ? (rule.removal ?? null) : null;
  }

  /** The removal in effect for `property` there, its own or its shorthand's (`property` says which), with what it removes. */
  removalFor(
    element: EditableElement,
    property: string,
    width: "base" | WidthRange,
    states?: readonly ElementState[],
  ): { property: string; removal: Removal } | null {
    const rule = this.activeRule(element, property, width, states);
    return rule?.removal ? { property: rule.property, removal: rule.removal } : null;
  }

  /** Whether Pilot removed the page's `property` there: its own removal, or its shorthand's (`padding` for padding-top). */
  removes(element: EditableElement, property: string, width: "base" | WidthRange, states?: readonly ElementState[], condition?: Condition | null): boolean {
    return !!this.activeRule(element, property, width, states, condition)?.removal;
  }

  /**
   * Take back what `gesture` did to `property` so far, as if it never touched
   * it, and drop it from the step. E.g. releasing Alt mid-drag un-mirrors the
   * opposite side.
   */
  revert(element: EditableElement, property: string, gesture: object): void {
    const step = this.done.at(-1);
    if (!step || step.gesture !== gesture) return;
    const index = step.entries.findIndex((e) => e.element === element && e.property === property);
    if (index === -1) return;
    step.entries.splice(index, 1);
    if (step.entries.length === 0) this.done.pop();
    this.render();
  }

  /**
   * Clear: no change is in effect anymore, so the page shows its own CSS again
   * (no button calls it now). One undo step: undo
   * brings every change back. Does nothing when there's nothing in effect.
   */
  clear(): void {
    if (!this.rules().length) return;
    this.done.push({ at: this.nextAt(), entries: [], clears: true });
    this.undone = [];
    this.render();
  }

  /**
   * Discard: the changes not sent yet stop being in effect, so the page
   * shows its own CSS for them again; the sent ones (a job on them) stay. One
   * undo step: undo brings the discarded ones back. Returns how many went
   * (as `changes({ unsent: true })` counts them); nothing to discard, no step.
   * `page`: only this page's, the other pages' stay too.
   */
  discard(scope: "page" | "all" = "all"): number {
    const goes = (e: Entry) => !e.job && (scope === "all" || e.element.isConnected || samePage(e.path));
    const rules = this.rules();
    if (!rules.some(goes)) return 0;
    const count = rules.filter((r) => goes(r) && r.value !== "").length;
    // In effect as if the unsent changes had never been made: a sent value
    // an unsent one replaced is back. The same entries, so a job's settle,
    // unsend and send reach them here as before it.
    const kept = this.rules((e) => !goes(e));
    if (scope === "all") this.done.push({ at: this.nextAt(), entries: kept, clears: true });
    else {
      const of = new Set(this.done.flatMap((s) => s.entries.filter(goes).map((e) => stepKey(s, e))));
      const from = new Map(this.done.flatMap((s) => s.entries.map((e) => [e, stepKey(s, e)] as const)));
      // The sent ones to put back: replaced by one that goes, or made in the same step as one.
      const back = kept.filter((e) => !rules.includes(e) || of.has(from.get(e) as string));
      this.done.push({ at: this.nextAt(), entries: back, clears: true, only: { page: location.pathname, of: [...of] } });
    }
    this.undone = [];
    this.render();
    return count;
  }

  /** The place of a step made now: after every other. */
  private nextAt(): number {
    return Math.max(-1, ...this.done.map((s) => s.at), ...this.undone.map((s) => s.at)) + 1;
  }

  /**
   * Whether undoing or redoing a step shows on this page: one of its changes
   * is on it, or was made on it (its element not rendered now). A Clear or a
   * Discard: one of the changes it takes away is.
   */
  private isHere(step: Step): boolean {
    if (step.only) return samePage(step.only.page);
    const here = (s: Step) => s.entries.some((e) => e.element.isConnected || samePage(e.path));
    return here(step) || (!!step.clears && this.done.some((s) => s.at < step.at && here(s)));
  }

  /**
   * Revert this page's latest step. Returns false when there's nothing to
   * undo here: another page's changes stay as they are (Cmd/Ctrl+Z went on to
   * them once this page's were undone, with nothing to see).
   */
  undo(): boolean {
    const step = this.done.filter((s) => this.isHere(s)).at(-1);
    if (!step) return false;
    this.done = this.done.filter((s) => s !== step);
    this.undone.push(step);
    this.render();
    return true;
  }

  /** Re-apply this page's latest undone step, in its place. Returns false when there's nothing to redo here. */
  redo(): boolean {
    const step = this.undone.filter((s) => this.isHere(s)).at(-1);
    if (!step) return false;
    this.undone = this.undone.filter((s) => s !== step);
    this.done = [...this.done, step].sort((a, b) => a.at - b.at);
    this.render();
    return true;
  }

  /** Whether a change made on this page has no element on it now: worth a reattach() while the page is arriving. */
  get missing(): boolean {
    return [...this.done, ...this.undone].some((s) => s.entries.some((e) => !e.element.isConnected && samePage(e.path)));
  }

  /**
   * The preview's rules: every change in effect, in the order made. A change
   * replaces the earlier ones it covers for the same element and widths: the
   * same property, or a longhand of it (`padding` replaces `padding-top`).
   * A change to "" drops Pilot's value: it's left out, unless an earlier
   * rule of Pilot's still sets the property (a shorthand, or the same
   * property for other widths) when all are in. Then it stays, and the preview writes
   * `revert-layer` for it: the page's own value, as if Pilot didn't set it.
   * `only`: as if the other entries had never been made.
   */
  private rules(only: (entry: Entry) => boolean = () => true): Entry[] {
    const out: Entry[] = [];
    const from = new Map<Entry, string>();
    for (const step of this.done) {
      const taken = step.only;
      if (taken) {
        for (let i = out.length - 1; i >= 0; i--) if (taken.of.includes(from.get(out[i] as Entry) as string)) out.splice(i, 1);
      } else if (step.clears) out.length = 0;
      for (const entry of step.entries) {
        if (!only(entry)) continue;
        from.set(entry, stepKey(step, entry));
        for (let i = out.length - 1; i >= 0; i--) if (covers(entry, out[i] as Entry)) out.splice(i, 1);
        if (entry.value !== "" || out.some((r) => cancels(entry, r))) out.push(entry);
      }
    }
    // Again once all are in: the rule that made a "" needed may have gone since (the original of a version shown,
    // its value at a breakpoint dropped before its base one). A "" left alone shows the browser's default, not the page's.
    return out.filter((entry) => entry.value !== "" || out.some((r) => r.value !== "" && cancels(entry, r)));
  }

  private render(): void {
    if (this.batching) {
      this.pending = true;
      return;
    }
    this.preview.render(this.previewRules(), this.forcedRequests());
    this.text.render(
      this.rules()
        .filter((r) => textRunOf(r.property) !== null && r.value !== "")
        .map((r) => ({ element: r.element, run: textRunOf(r.property) ?? 0, text: r.value, ...(r.made?.parts !== undefined && { parts: r.made.parts }) })),
    );
    for (const listener of this.listeners) listener();
  }

  /**
   * The stylesheet's rules: the CSS changes (text changes are shown by the text preview; an image's `src` as the
   * image drawn in its place, its `alt` not at all, see dom/attributes.ts). A change under a forced pill is marked
   * with what holds there: its condition (`forced`) and its states (`forcedStates`); the preview shows it as if they
   * held, beside the project's rules for them made to hold (dom/forced.ts), where the agent's will be.
   */
  private previewRules() {
    return (
      asCss(this.rules())
        .flatMap((r) => {
          const { condition, states } = this.holding(r);
          // Words only (no CSS to show it by): shown only when forced.
          if (r.condition && !hasCss(r.condition) && !condition) return [];
          return [{ ...r, ...(condition ? { forced: true } : {}), ...(states.length ? { forcedStates: states } : {}) }];
        })
        .map((r) => (r.value === "" ? { ...r, value: "revert-layer" } : r))
    );
  }

  /**
   * What the forced pills make hold for a change: its condition, and which of its states. A pill holds on the
   * elements it was forced on (the selection then); its condition also wherever there are changes under it (one
   * condition, one identity: its changes elsewhere show as if it held too). Everything in a pill holds at once, so a
   * change under part of it (hover alone, with hover and a condition forced) holds too.
   */
  private holding(r: { element: Element; condition?: Condition; states?: ElementState[] }): { condition: boolean; states: ElementState[] } {
    let condition = false;
    const states = new Set<ElementState>();
    if (!this.forcedKeys.size) return { condition, states: [] };
    const key = r.condition ? conditionKey(r.condition) : null;
    for (const pill of this.forcedKeys.values()) {
      const sameCondition = !!pill.condition && key === conditionKey(pill.condition);
      if (pill.elements.has(r.element)) {
        if (sameCondition) condition = true;
        for (const s of pill.states) if (r.states?.includes(s)) states.add(s);
      } else if (sameCondition) condition = true;
    }
    return { condition, states: [...states] };
  }

  /**
   * The pills forced on, as what the preview makes hold for each element: the project's rules for its condition and
   * states (dom/forced.ts). On the elements forced on (the selection then); a condition also on each element with
   * changes under it.
   */
  private forcedRequests(): ForcedRequest[] {
    const out: ForcedRequest[] = [];
    const seen = new Map<Element, Set<string>>();
    const add = (element: Element, condition: Condition | null, states: ElementState[]) => {
      const css = condition && hasCss(condition) ? condition : null;
      if (!css && !states.length) return;
      const key = forceKey(states, css);
      const keys = seen.get(element) ?? new Set<string>();
      if (keys.has(key)) return;
      keys.add(key);
      seen.set(element, keys);
      out.push({ element, states, ...(css ? { condition: { selector: css.selector, media: css.media, container: css.container } } : {}) });
    };
    const rules = this.forcedKeys.size ? this.rules() : [];
    for (const pill of this.forcedKeys.values()) {
      for (const element of pill.elements) if (element.isConnected) add(element, pill.condition, pill.states);
      if (!pill.condition) continue;
      const key = conditionKey(pill.condition);
      for (const r of rules) if (r.condition && conditionKey(r.condition) === key && !pill.elements.has(r.element)) add(r.element, r.condition, []);
    }
    return out;
  }

  /** The pills forced on, by key (forceKey), with the elements they were forced on: the preview's only, never saved or sent (see force). */
  private forcedKeys = new Map<string, { states: ElementState[]; condition: Condition | null; elements: Set<Element> }>();

  /** Conditions the agent named, by their words' key (see nameCondition): what a pill still on the words becomes. */
  private named = new Map<string, Condition>();

  /**
   * The agent named a condition it wrote for job `jobId` (Job.conditions): the job's changes under those words on
   * `element` (none: any of the job's) get its label and CSS, so the pill and the menu show the label, and the
   * preview, force state and the check after done use the CSS. CSS the designer typed stays; only the label is added.
   * The unsent changes under those words on the same elements are named too: one condition, one identity, so the
   * job's settle takes the earlier values its change replaced (left on the words, they came back once it settled and
   * went with the next job, 2026-12-18: a hover translate set to 0 after -27px came back as -27px).
   */
  nameCondition(jobId: string, element: EditableElement | null, words: string, named: Omit<Condition, "words">): void {
    const key = wordsKey(words);
    let renamed: Condition | null = null;
    const entries = [...this.done, ...this.undone].flatMap((step) => step.entries);
    const under = (entry: Entry) => !!entry.condition && wordsKey(entry.condition.words) === key && (!element || entry.element === element);
    // The elements the job has changes on under those words: the unsent changes there are named with them.
    const elements = new Set(entries.filter((e) => e.job === jobId && under(e)).map((e) => e.element));

    for (const entry of entries) {
      const c = entry.condition;
      if (!c || !under(entry) || !(entry.job === jobId || (!entry.job && elements.has(entry.element)))) continue;
      const before = conditionKey(c);
      entry.condition = hasCss(c) ? { ...c, ...(named.label ? { label: named.label } : {}) } : { words: c.words, ...named };
      // A pill forced with those words: forced with the CSS now.
      for (const [k, pill] of [...this.forcedKeys]) {
        if (!pill.condition || conditionKey(pill.condition) !== before) continue;
        this.forcedKeys.delete(k);
        this.forcedKeys.set(forceKey(pill.states, entry.condition), { ...pill, condition: entry.condition });
      }
      if (entry.job === jobId) renamed = entry.condition;
    }
    if (!renamed) return;
    this.named.set(key, renamed);
    this.render();
  }

  /** The condition the agent made of these words, if it named them: a pill still on the words becomes it. */
  namedAs(condition: Condition | null | undefined): Condition | null {
    return condition && !hasCss(condition) ? (this.named.get(wordsKey(condition.words)) ?? null) : null;
  }

  /**
   * Force a pill on (its "force state", as the browser's developer tools force a state): its interaction states
   * (forceableStates) and its condition hold for `elements` (the selection), and its condition wherever it has
   * changes: the project's rules for them, and the changes under them, show as if they held, whatever the page does
   * (dom/forced.ts). Off, Pilot doesn't interfere. The preview only: nothing is recorded, saved or sent, and the
   * page isn't touched. A pill with nothing to force (a width, a pseudo-element, the scheme alone) does nothing.
   */
  force(pill: ForcePill, on: boolean, elements: readonly Element[] = []): void {
    const states = forceableStates(pill.states);
    const condition = pill.condition ?? null;
    if (!states.length && !condition) return;
    const key = forceKey(states, condition);
    const there = this.forcedKeys.get(key);
    if (!on) {
      if (!there) return;
      this.forcedKeys.delete(key);
    } else {
      // On for these elements too (another selection with the pill still forced).
      if (there && elements.every((e) => there.elements.has(e))) return;
      this.forcedKeys.set(key, { states, condition, elements: new Set([...(there?.elements ?? []), ...elements]) });
    }
    this.preview.render(this.previewRules(), this.forcedRequests());
  }

  /** Whether a pill is forced on (see force). */
  forced(pill: ForcePill): boolean {
    const states = forceableStates(pill.states);
    const condition = pill.condition ?? null;
    return (!!states.length || !!condition) && this.forcedKeys.has(forceKey(states, condition));
  }

  /** Whether a condition holds by force somewhere (a forced pill has it): the page alone doesn't say whether it holds. */
  conditionForced(condition: Condition): boolean {
    const key = conditionKey(condition);
    return [...this.forcedKeys.values()].some((p) => !!p.condition && conditionKey(p.condition) === key);
  }

  /**
   * The text of `element`'s run `run` (0: the first, a text-only element's
   * whole text), as the page has it without Pilot's text change: what a text
   * change is checked against (edits/verify.ts) and its `from`.
   */
  pageText(element: EditableElement, run = 0): string {
    return this.text.pageText(element, run);
  }

  /** Keeps with a new change what the page says about it now (Entry.was, Entry.copies). */
  private keepMade(entry: Entry): void {
    const { element } = entry;
    if (!element.isConnected || entry.value === "") return;
    // A drag's next values: the layout around it is the same.
    const layout = !this.rules().some((r) => r !== entry && r.value !== "" && /^(display|position)$/.test(r.property) && (r.element === element || r.element === element.parentElement));
    const made = madeWith(element, entry, layout);
    if (made) entry.made = made;
    else delete entry.made;
  }

  private keepPage(entry: Entry): void {
    const { element, property } = entry;
    if (!element.isConnected || entry.value === "") return;
    const css = !entry.removal && textRunOf(property) === null && !attributeOf(property);
    const was = css ? pageValueOf(element, property, entry) : null;
    if (css) entry.was = was;
    this.keepMade(entry);
    // Its copies once per element, as its description.
    const before = [...this.done, ...this.undone].flatMap((s) => s.entries).find((e) => e.element === element);
    const copies = before ? before.copies : copyGroupOf(element);
    if (copies) entry.copies = copies;
  }

  /** The element's description: the one taken at its first change, so all its changes agree. */
  private targetOf(element: EditableElement): ElementTarget {
    for (const step of [...this.done, ...this.undone]) {
      const entry = step.entries.find((e) => e.element === element);
      if (entry) return entry.target;
    }
    return describeElement(element);
  }

  /** The rule that wins for `property` on `element` at `width`: the latest that sets it there. */
  private activeRule(
    element: EditableElement,
    property: string,
    width: number | "base" | WidthRange,
    states?: readonly ElementState[],
    condition?: Condition | null,
  ): Entry | undefined {
    const rules = this.rules();
    for (let i = rules.length - 1; i >= 0; i--) {
      const r = rules[i] as Entry;
      const there = width === "base" ? !r.widths : typeof width === "object" ? sameWidths(r.widths, width) : inWidths(r.widths ?? null, width);
      if (r.element === element && sameStates(r.states, states) && sameCondition(r.condition, condition) && sets(r, property) && there) return r;
    }
    return undefined;
  }

  /**
   * What Pilot sets `property` to for exactly these widths (the latest rule
   * for them that sets it), to tell a change from a no-op.
   */
  private currentFor(
    element: EditableElement,
    property: string,
    widths?: WidthRange,
    states?: readonly ElementState[],
    condition?: Condition | null,
  ): { value: string; removal?: Removal } | undefined {
    const rules = this.rules();
    for (let i = rules.length - 1; i >= 0; i--) {
      const r = rules[i] as Entry;
      if (r.element !== element || !sameWidths(r.widths, widths) || !sameStates(r.states, states) || !sameCondition(r.condition, condition) || !sets(r, property))
        continue;
      return { value: valueIn(r, property), removal: r.property === property ? r.removal : undefined };
    }
    return undefined;
  }
}

/** Whether a change sets `property`: it's that property, or a shorthand of it. */
/** `later` replaces `earlier` (see rules): the same element, widths and states, and the same property or a shorthand of it. */
function covers(later: Entry, earlier: Entry): boolean {
  return (
    later.element === earlier.element &&
    sameWidths(later.widths, earlier.widths) &&
    sameStates(later.states, earlier.states) &&
    sameCondition(later.condition, earlier.condition) &&
    sets(later, earlier.property)
  );
}

/**
 * Whether "" entry `drop` cancels rule `r` of Pilot's (the same element, states and condition, `r` setting the
 * property). A version taken back off (its "", tagged with the version, edits/variants.ts) cancels that version's
 * values only: never a value of the next version shown, even one written before it in the same step (2026-12-01:
 * a version's padding for 768px and up, taken back, removed the next one's padding there).
 */
function cancels(drop: Entry, r: Entry): boolean {
  return (
    r.element === drop.element &&
    sameStates(r.states, drop.states) &&
    sameCondition(r.condition, drop.condition) &&
    sets(r, drop.property) &&
    (!drop.variant || r.variant === drop.variant)
  );
}

function sets(entry: Entry, property: string): boolean {
  return entry.property === property || longhandsOf(entry.property).includes(property);
}

/**
 * `property`'s value in a change: the value itself, or a longhand read out of a shorthand. "" for none, and for a
 * longhand the shorthand leaves out (implicitReset()).
 */
function valueIn(entry: Entry, property: string): string {
  if (entry.property === property || entry.value === "") return entry.value;
  const style = document.createElement("div").style;
  style.setProperty(entry.property, entry.value);
  const value = style.getPropertyValue(property);
  // A var() keeps the browser from splitting a shorthand (`border-color: var(--brand)` gives no border-top-color):
  // the longhand's part read from its text, as the page's own shorthands are (dom/declared.ts).
  if (!value && /var\(/i.test(entry.value)) {
    const source = sourcesOf(property).find((s) => s.property === entry.property);
    return (source?.side ? pickSide(entry.value, source.side) : source?.pick ? source.pick(entry.value) : null) ?? "";
  }
  return implicitReset(entry.value, value) ? "" : value;
}

/**
 * Whether a longhand's value, read out of a shorthand's, is only the shorthand's implicit reset: `initial` (an
 * entry per layer, `initial, initial`) that the shorthand doesn't write. The browser reads background-clip as
 * `initial` out of `background: linear-gradient(…) #0f172a`; the field shows nothing set, as for the page's own
 * shorthands (dom/declared.ts, isImplicitReset).
 */
export function implicitReset(shorthand: string, longhand: string): boolean {
  const parts = longhand.split(",").map((p) => p.trim().toLowerCase());
  return parts.every((p) => p === "initial") && !/\binitial\b/i.test(shorthand);
}

// A change to a shorthand replaces Pilot's earlier changes to its longhands (css/longhands.ts).
export { longhandsOf };

function sameWidths(a?: WidthRange, b?: WidthRange): boolean {
  return a?.min === b?.min && a?.max === b?.max;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Cmd+Z / Ctrl+Z → "undo"; Cmd+Shift+Z / Ctrl+Shift+Z / Ctrl+Y → "redo". */
export function historyShortcut(e: KeyboardEvent, mac = isMac): "undo" | "redo" | null {
  if (e.altKey || !(mac ? e.metaKey : e.ctrlKey)) return null;
  const key = e.key.toLowerCase();
  if (key === "z") return e.shiftKey ? "redo" : "undo";
  if (key === "y" && !mac) return "redo";
  return null;
}

/**
 * The changes the preview stylesheet shows: the CSS ones, and an image's `src` as its CSS (`content: url(…)`,
 * dom/attributes.ts), for every width and state; text and `alt` changes have none.
 */
function asCss<T extends { property: string; value: string; widths?: WidthRange; states?: ElementState[]; condition?: Condition; made?: Made; lost?: true }>(changes: T[]): T[] {
  return changes.flatMap((c): T[] => {
    if (textRunOf(c.property) !== null) return [];
    const name = attributeOf(c.property);
    if (!name) return [c.lost ? { ...c, value: withLost(c.value, c.made) } : c];
    const css = attributePreview(name, c.value);
    if (!css) return [];
    const { widths: _w, states: _s, condition: _c, ...rest } = c;
    return [{ ...rest, ...css } as T];
  });
}
