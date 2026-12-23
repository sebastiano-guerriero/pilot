import { samePage } from "../dom/pages.ts";
import type { AgentRequest, ChangeSet, CommentAttachment, CommentMessage, CommentReference, ElementEdit, FileTokenUse, ElementTarget, InnerElement, FindRequest, NameRequest, StyleChange, SystemLevel } from "@pilot/protocol";
import { pageBreakpoints } from "../dom/breakpoints.ts";
import { componentProps } from "../dom/component.ts";
import { fileTokensNow } from "../dom/tokens.ts";
import { equivalentsOf } from "../dom/equivalents.ts";
import { currentStyle, tokensNow } from "../dom/currentStyle.ts";
import { type Copies, similarOf } from "../dom/similar.ts";
import { innerElements } from "../dom/inside.ts";
import { namingOutline } from "../dom/naming.ts";
import { aroundSelection } from "../dom/around.ts";
import { describeElement } from "../dom/target.ts";
import { attributeOf, attributeValue, pageAttribute } from "../dom/attributes.ts";
import { normalizeText, pageTextContent, textRunOf } from "../dom/text.ts";
import { cutOtherwise, staleNow } from "./stale.ts";
import { pageValueOf } from "./clear.ts";
import { withoutZoom } from "../dom/pageZoom.ts";
import type { EditHistory, RecordedChange } from "./history.ts";

/**
 * The change set for what's in the history now: one edit per element, in the
 * order they were first changed, each with its changes in effect.
 * - `from` is the page's own value, as declared in its CSS (Pilot's preview
 *   is left out of declared values), or "" when the page doesn't set it; with
 *   `source`, where it's declared (a rule's selector, how many elements it
 *   matches, its @media).
 * - A removal says so (`removed`), with the removed value and its source.
 * - `widths`, when the change is for some widths only.
 * - `equivalents`: the page's tokens and classes that give the new value now.
 * - Text changes are the edit's `texts`: per text run, the page's own text and the new one.
 * - An image's `src` and `alt` are its `attributes`: the page's own and the new one.
 * Elements still on the page are described afresh; one that isn't (another
 * page of the app, or re-rendered) keeps the description taken when it was
 * first changed, and names its page when that's another one (ElementEdit.page:
 * unsent changes follow the designer from page to page). `unsent`: only the changes not sent to the agent yet (what
 * Send hands over). `only`: just the
 * changes it picks (Send leaves out the ones that wait for a job).
 */
export function buildChangeSet(
  history: EditHistory,
  options: { unsent?: boolean; id?: string; only?: (change: RecordedChange) => boolean } = {},
): ChangeSet {
  // What's sent about each element (its current values, its tokens) is read at 100%: dom/pageZoom.ts.
  return withoutZoom(() => changeSetOf(history, options));
}

function changeSetOf(
  history: EditHistory,
  options: { unsent?: boolean; id?: string; only?: (change: RecordedChange) => boolean },
): ChangeSet {
  const edits = new Map<Element, ElementEdit>();
  const away = new Map<ElementEdit, { path: string; copies: Copies }>();
  for (const change of history.changes({ unsent: options.unsent })) {
    if (options.only && !options.only(change)) continue;
    const { element, property, value, removal, widths, states, condition } = change;
    let edit = edits.get(element);
    if (!edit) {
      edit = element.isConnected
        ? { target: describeElement(element), changes: [] }
        : { target: change.target, changes: [], absent: true, ...(!samePage(change.path) && { page: change.path }) };
      edits.set(element, edit);
      if (edit.absent && change.copies) away.set(edit, { path: change.path, copies: change.copies });
    }
    const name = attributeOf(property);
    if (name) {
      // The page's own (Pilot never sets it), or as it was when changed for an element that isn't on the page.
      const from = element.isConnected ? pageAttribute(element, name) : (change.from ?? null);
      (edit.attributes ??= []).push({ name, ...(from !== null ? { from } : {}), to: attributeValue(value) });
      continue;
    }
    const run = textRunOf(property);
    if (run !== null) {
      const cut = element.isConnected && cutOtherwise(element, change.made);
      const from = element.isConnected && !cut ? history.pageText(element, run) : (change.from ?? "");
      (edit.texts ??= []).push({ from: normalizeText(from), to: normalizeText(value), ...(cut && { now: normalizeText(pageTextContent(element)) }) });
      continue;
    }
    // As the page has it now; for an element that isn't on it, as it was when changed.
    const page = removal ? null : element.isConnected ? pageValueOf(element, property, { widths, states, condition }) : (change.was ?? null);
    const styleChange: StyleChange = removal
      ? { property, from: removal.from, to: "", removed: true, source: removal.source }
      : { property, from: page?.value ?? "", to: value, ...(page && { source: page.source }), ...(page?.important && { important: true }) };
    if (widths) styleChange.widths = widths;
    if (states?.length) styleChange.states = states;
    if (condition) styleChange.condition = condition;
    const stale = element.isConnected && !removal ? staleNow(element, change) : undefined;
    if (stale) styleChange.stale = stale;
    // The project had it on this element, and doesn't now: "change that rule" would be about none.
    if (stale?.condition && condition?.project) {
      const { project: _, ...own } = condition;
      styleChange.condition = own;
    }
    const equivalents = removal ? null : equivalentsOf(property, value);
    if (equivalents) styleChange.equivalents = equivalents;
    edit.changes.push(styleChange);
  }
  withLookAlikes(edits, away);
  return {
    id: options.id ?? `cs_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    page: {
      url: location.href,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    },
    edits: [...edits.values()],
    ...fileTokensOf([...edits.values()]),
  };
}

/** The page's tokens, for a request's ChangeSet.tokens; nothing when it has none. */
function tokensOf(): { tokens?: ReturnType<typeof tokensNow> } {
  const tokens = tokensNow();
  return tokens.length ? { tokens } : {};
}

/**
 * The file tokens (Pilot's variables for the project's token files, see
 * setFileTokens) the edits' values use, as `fileTokens` for the prompt;
 * nothing when they use none.
 */
export function fileTokensOf(edits: readonly ElementEdit[]): { fileTokens?: FileTokenUse[] } {
  const used = new Set(edits.flatMap((e) => e.changes.flatMap((c) => [...c.to.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string))));
  const fileTokens = fileTokensNow()
    .filter((t) => t.source && used.has(t.name))
    .map((t) => ({ variable: t.name, name: t.source?.name as string, value: t.value, file: t.source?.file as string, ...(t.source?.line ? { line: t.source.line } : {}) }));
  return fileTokens.length ? { fileTokens } : {};
}

/**
 * A task for the agent about one element, as a change set with no edits
 * (see AgentRequest), with the page's breakpoints: Make responsive, or a
 * comment with its `thread` (the designer's latest message last).
 */
export function buildRequest(...args: Parameters<typeof requestOf>): ChangeSet {
  // The elements' styles now, inside them and the tokens, read at 100%: dom/pageZoom.ts.
  return withoutZoom(() => requestOf(...args));
}

function requestOf(
  element: Element,
  kind: AgentRequest["kind"],
  options: {
    id?: string;
    thread?: CommentMessage[];
    note?: string;
    attachments?: CommentAttachment[];
    references?: CommentReference[];
    others?: Element[];
    /** pilot-variants: Pilot's picture of the element (VariantsRequest.picture). */
    picture?: CommentAttachment;
    /** pilot-variants: how close to the design system (VariantsRequest.level). */
    level?: SystemLevel;
    /** pilot-name-elements: the project's own naming attributes (mountPilot's `nameAttributes`). */
    nameAttributes?: readonly string[];
  } = {},
): ChangeSet {
  // Several selected together: one request about all of them, `element` first.
  const selected = [element, ...(options.others ?? []).filter((e) => e !== element)];
  // Its style now, for what the comment or task changes (see currentStyle); `/props` changes props, a name job names.
  const unstyled = kind === "props" || kind === "name" || kind === "find";
  const styled = (e: Element) => (unstyled ? {} : { style: currentStyle(e) });
  const [target, ...others] = selected.map((e) => ({ ...describeElement(e), ...lookAlikes(e, selected), ...styled(e) })) as [
    ElementTarget,
    ...ElementTarget[],
  ];
  const several = others.length ? { others } : {};
  const breakpoints = pageBreakpoints();
  const extras = {
    ...(options.attachments?.length ? { attachments: options.attachments } : {}),
    ...(options.references?.length ? { references: options.references } : {}),
  };
  // `/props`: the instance's props as the page has them now, and where it's written.
  const instance = kind === "props" ? componentProps(element) : null;
  const request: AgentRequest =
    kind === "comment"
      ? { kind, target, ...several, breakpoints, thread: options.thread ?? [] }
      : kind === "props"
        ? {
            kind,
            target,
            ...several,
            breakpoints,
            component: instance?.component ?? target.source?.component ?? target.tag,
            current: instance?.props ?? {},
            ...(instance?.usedIn ? { usedIn: instance.usedIn } : {}),
            ...extras,
          }
        : kind === "variants"
          ? { kind, target, ...several, breakpoints, ...extras, ...insideOf(selected), ...(options.picture ? { picture: options.picture } : {}), ...(options.level ? { level: options.level } : {}) }
          : kind === "name"
            ? { kind, target, ...several, breakpoints, ...extras, ...namingOf(selected, options.nameAttributes) }
            : kind === "find"
              ? { kind, target, ...several, breakpoints, ...extras, ...findingOf(selected, options.nameAttributes) }
            : { kind, target, ...several, breakpoints, ...extras };
  return {
    id: options.id ?? `cs_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    page: {
      url: location.href,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    },
    edits: [],
    request,
    ...(unstyled ? {} : tokensOf()),
    ...(options.note?.trim() ? { note: options.note.trim() } : {}),
  };
}

/** pilot-variants: the elements inside the selected ones, numbered after them (dom/inside.ts). */
function insideOf(selected: Element[]): { inside?: InnerElement[]; insideMore?: number } {
  const { inside, more } = innerElements(selected);
  return { ...(inside.length ? { inside } : {}), ...(more ? { insideMore: more } : {}) };
}

/** pilot-name-elements: what's named and what isn't, in and under the selected ones (dom/naming.ts). */
/** pilot-find-element: the elements around the selection, with what each paints (dom/around.ts). */
function findingOf(selected: Element[], nameAttributes: readonly string[] = []): Pick<FindRequest, "around" | "aroundMore"> {
  const { around, more } = aroundSelection(selected, nameAttributes);
  return { around, ...(more ? { aroundMore: more } : {}) };
}

function namingOf(selected: Element[], nameAttributes: readonly string[] = []): Pick<NameRequest, "outline" | "outlineMore" | "nameAttributes"> {
  const { outline, more } = namingOutline(selected, nameAttributes);
  return { outline, ...(more ? { outlineMore: more } : {}), ...(nameAttributes.length ? { nameAttributes: [...nameAttributes] } : {}) };
}

/**
 * How many elements like each one (dom/similar.ts) the job leaves out: the
 * agent asks before changing shared code the designer changed in only some
 * copies (ElementTarget.lookAlikes). For one that isn't on the page (`away`),
 * its copies as they were when it was changed: those of the same group and
 * page in the job aren't left out.
 */
function withLookAlikes(edits: Map<Element, ElementEdit>, away: Map<ElementEdit, { path: string; copies: Copies }>): void {
  const elements = [...edits.keys()];
  for (const [element, edit] of edits) if (element.isConnected) Object.assign(edit.target, lookAlikes(element, elements));
  for (const [edit, { path, copies }] of away) {
    const inJob = [...away.values()].filter((o) => samePage(o.path, path) && o.copies.first === copies.first && o.copies.total === copies.total).length;
    // A copy: the target is the history's own.
    edit.target = { ...edit.target, ...leftOut(copies.total - inJob, copies.of) };
  }
}

function lookAlikes(element: Element, inJob: readonly Element[]): Pick<ElementTarget, "lookAlikes" | "lookAlikesOf" | "everyCopy"> {
  if (!(element instanceof HTMLElement || element instanceof SVGElement)) return {};
  const similar = similarOf(element);
  const n = similar.elements.filter((e) => !inJob.includes(e)).length;
  return similar.elements.length ? leftOut(n, similar.component) : {};
}

function leftOut(n: number, component?: string): Pick<ElementTarget, "lookAlikes" | "lookAlikesOf" | "everyCopy"> {
  if (n > 0) return { lookAlikes: n, ...(component ? { lookAlikesOf: component } : {}) };
  // Every one in the job (Select similar): a component's instances mean the component, everywhere it's
  // used; copies matched by structure (plain HTML) stay on this page (the owner's call).
  return { everyCopy: component ? { of: component } : {} };
}

/**
 * Put `text` on the clipboard. The async Clipboard API where it's allowed
 * (localhost and https), else the old copy command through a hidden textarea.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}
