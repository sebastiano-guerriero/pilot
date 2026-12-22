import { useLayoutEffect, useState } from "preact/hooks";
import { closeMenus } from "../ui/openMenus.ts";
import { type EditableElement, isEditable } from "../dom/target.ts";
import { SELECT_CURSOR_STYLE_ID } from "../dom/preview.ts";
import { TEXT_EDIT_ATTRIBUTE } from "../dom/text.ts";
import { onPageZoom } from "../dom/pageZoom.ts";
import { holdsListKey } from "./useElementsShortcut.ts";

/** Pointer events Pilot swallows in select mode so the page doesn't react to picking clicks. */
const BLOCKED_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
  "auxclick",
  "contextmenu",
] as const;

/** Where a press started, and where its click went (useElementPicker's `onPress`). */
const PRESS_EVENTS = ["pointerdown", "click", "auxclick"] as const;

/**
 * Select mode. While `active`:
 * - tracks the element under the pointer (returned, for the hover highlight),
 * - intercepts clicks on the page (capture phase, before the app's own
 *   handlers) and reports the clicked element through `onPick`,
 * - shows a crosshair cursor over the page.
 *
 * - reports double-clicks through `onDoubleClick` (inline text editing),
 * - shows a crosshair cursor over the page.
 *
 * While an element's text is edited inline (`editing`), the pointer works
 * as in any text inside it (caret, selecting, the context menu) but still
 * never reaches the page's handlers, and a click there doesn't follow a
 * link or submit a form.
 *
 * Events coming from Pilot's own UI (inside `host`) pass through untouched.
 * Scrolling, keyboard and hover styles keep working normally.
 */
/** Whether the event's target is a disabled form control (or inside one, `<button disabled><span>`): it gets no click. */
function isDisabled(e: Event): boolean {
  return e.composedPath().some((n) => n instanceof Element && n.matches(":disabled"));
}

export function useElementPicker(
  active: boolean,
  host: HTMLElement,
  /** A click picked `element`; `shift`: held, to add it to the selection (or take it out). */
  onPick: (element: EditableElement, how: { shift: boolean }) => void,
  options: {
    editing?: Element | null;
    onDoubleClick?(element: EditableElement, at: { x: number; y: number }): void;
    /** Cmd+right-click (Ctrl+right-click off a Mac), as Figma's Select layer menu: the elements under the pointer, listed at `at`. */
    onList?(at: { x: number; y: number }): void;
  } = {},
): EditableElement | null {
  const { editing = null, onDoubleClick, onList } = options;
  const [hovered, setHovered] = useState<EditableElement | null>(null);

  // Layout effect: listeners must be in place the moment select mode turns on,
  // before the next click can reach the page.
  useLayoutEffect(() => {
    if (!active) {
      setHovered(null);
      return;
    }

    const fromPage = (e: Event): EditableElement | null => {
      const path = e.composedPath();
      if (path.includes(host)) return null;
      // Deepest element, so components with their own shadow DOM still resolve.
      const el = path.find(isEditable);
      if (!el) return null;
      // Where the page has nothing (an empty page, below a short one, the body's margin) the pointer is on `<html>`:
      // the body, the page itself, so there's always something to select and comment on.
      if (el === document.documentElement) return document.body && isEditable(document.body) ? document.body : null;
      return el;
    };

    let pointer: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      setHovered(fromPage(e));
    };
    // Zoomed with the pointer still (the wheel, the keys: dom/pageZoom.ts): what's under it now.
    const stopZoom = onPageZoom(() => {
      if (!pointer) return;
      const el = document.elementFromPoint(pointer.x, pointer.y);
      if (!el || el === host) return setHovered(null);
      if (el === document.documentElement) return setHovered(document.body && isEditable(document.body) ? document.body : null);
      setHovered(isEditable(el) ? el : null);
    });
    const onLeave = (e: MouseEvent) => {
      if (!e.relatedTarget) setHovered(null);
    };
    // A disabled control (`<button disabled>`) gets no click, in Chromium nor Safari: only pointer events. So it's
    // picked on pointerup, when the press started on it, and a click that may still follow doesn't pick it again.
    let pressed: EditableElement | null = null;
    let pickedOnUp = false;
    // A press that started in Pilot's own UI (a panel's edge resized, a panel moved, a field scrubbed): its click is
    // never a pick, even when it lands on the page: let go over an element, it got selected (the owner saw it,
    // 2026-12-17). Pointer clicks only (`detail`): a key's click (Enter on a page's button) has no press.
    let pressedInPilot = false;
    // A press that closed a right-click menu (openMenus.ts): all of it swallowed, nothing picked, as a click outside a
    // native menu only closes it. The menu's own listener never hears it: onBlocked stops the page's presses first.
    let closedMenu = false;
    const onPress = (e: Event) => {
      const inPilot = e.composedPath().includes(host);
      if (e.type === "pointerdown") pressedInPilot = inPilot;
      else if (inPilot) pressedInPilot = false; // its click came back to Pilot: done
    };
    const onBlocked = (e: Event) => {
      const el = fromPage(e);
      if (!el) return;
      if (e.type === "pointerdown") closedMenu = closeMenus();
      // The elements list's shortcut, though: it opens the list there, as a right-click elsewhere moves a native menu
      // (the owner's call, 2026-12-21: Cmd held, right-click after right-click).
      const listing = e.type === "contextmenu" && holdsListKey(e);
      if (closedMenu) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === "click") closedMenu = false;
        if (listing) onList?.({ x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY });
        return;
      }
      if ((e.type === "click" || e.type === "auxclick" || e.type === "dblclick") && pressedInPilot && e instanceof MouseEvent && e.detail > 0) {
        if (e.type !== "dblclick") pressedInPilot = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (editing && e.composedPath().includes(editing)) {
        e.stopImmediatePropagation();
        if (e.type === "click" || e.type === "auxclick") e.preventDefault();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const shift = e instanceof MouseEvent && e.shiftKey;
      if (e.type === "pointerdown") {
        pressed = (e as PointerEvent).button === 0 ? el : null;
        pickedOnUp = false;
      }
      if (e.type === "pointerup" && el === pressed && isDisabled(e)) {
        pickedOnUp = true;
        onPick(el, { shift });
      }
      if (e.type === "click") {
        if (!pickedOnUp) onPick(el, { shift });
        pickedOnUp = false;
      }
      if (e.type === "dblclick" && e instanceof MouseEvent) onDoubleClick?.(el, { x: e.clientX, y: e.clientY });
      if (listing) onList?.({ x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY });
    };

    window.addEventListener("pointermove", onMove, { capture: true, passive: true });
    document.addEventListener("mouseout", onLeave, true);
    // Before onBlocked, which stops a page's pointerdown from reaching anything after it.
    for (const type of PRESS_EVENTS) window.addEventListener(type, onPress, true);
    for (const type of BLOCKED_EVENTS) window.addEventListener(type, onBlocked, true);

    // The only thing Pilot adds to the page outside its Shadow DOM, and only
    // while select mode is on. Pilot's host element is excluded: `cursor` is
    // inherited, so matching the host would put the crosshair on all of
    // Pilot's UI too (and `:host` can't override a page `!important`). Pilot's
    // UI then shows its own cursors: arrow on panels, text in inputs,
    // pointer on buttons.
    const cursor = document.createElement("style");
    cursor.id = SELECT_CURSOR_STYLE_ID; // left out of the page's declared values (dom/declared.ts)
    // The element edited inline shows the text cursor, and no focus ring of
    // its own: the selection outline marks it.
    cursor.textContent = `html, html *:not(${host.localName}) { cursor: crosshair !important; }
[${TEXT_EDIT_ATTRIBUTE}] { cursor: text !important; outline: none !important; }`;
    document.head.append(cursor);

    return () => {
      window.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("mouseout", onLeave, true);
      for (const type of PRESS_EVENTS) window.removeEventListener(type, onPress, true);
      for (const type of BLOCKED_EVENTS) window.removeEventListener(type, onBlocked, true);
      stopZoom();
      cursor.remove();
    };
  }, [active, host, onPick, editing, onDoubleClick, onList]);

  return hovered;
}
