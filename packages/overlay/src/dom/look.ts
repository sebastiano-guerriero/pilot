import type { LookRequest, LookState } from "@pilot/protocol";
import { withContent } from "../checks/stress.ts";
import { buildCheck, inFrame, type Measured, measure, pageCopy, problemLines } from "../checks/widths.ts";
import { copyGlass } from "./glass.ts";
import { copyMotionBlur } from "./motionBlur.ts";
import { copyProgressiveBlur } from "./progressiveBlur.ts";
import { elementPicture } from "./picture.ts";
import { loadWrittenSources, writtenRule } from "./written.ts";

/**
 * A look the agent asked for during its run (LookRequest): what it made as the designer's page shows it, drawn by
 * Pilot (dom/picture.ts) so the agent sees it, as it would checking in a browser. Always in a copy of the page as it
 * shows now (their edits in, `pageCopy({ live })`) in a hidden frame, laid out at the look's width (the designer's
 * when it has none), the state forced in the copy's stylesheets only: the page itself is never resized, hovered,
 * focused or moved, and the picture shows the page at rest, not what the mouse happens to be over (the live page
 * drew a `group-hover` the designer's mouse was on, 2026-12-04). With `content`, the stress test's odd content is put
 * into it first (Break and fix), in the copy only. Glass, which a script draws, is the live page's, put in the copy
 * (copyGlass): at another width, or in a version, it bends what's behind as the page shows it now.
 */
export interface DrawnLook {
  png: Blob | null;
  /** What spills at that width that doesn't at the designer's (the width check's lines). */
  notes?: string[];
  /** Why there's no picture. */
  error?: string;
}

/** An attribute the copy's state rules match instead of the state. */
const STATE_ATTR = "data-pilot-look";

const NOT_DRAWN = "Pilot couldn't draw it (an image from another site, or nothing showing).";

/**
 * `selector`: the element to draw, as it's found in the copy (its first match). `html`: the copy to draw it in (a
 * version of a `variants` job, PilotSession.versionCopy); the page as it shows now by default.
 */
export async function drawLook(selector: string, look: LookRequest, url: string, html?: string): Promise<DrawnLook> {
  const designer = innerWidth;
  const width = look.width ?? designer;
  // The stylesheet files' text first: what CSSOM can't give back of them is copied as written (dom/written.ts).
  if (!html) await loadWrittenSources();
  const drawn = await inFrame<DrawnLook>(
    url,
    selector,
    async (doc, at, source) => {
      // Odd content first (Break and fix), so what's measured at each width has it.
      if (look.content) {
        const first = doc.querySelector(selector);
        if (!first) return { png: null, error: "It isn't in Pilot's copy of the page." };
        if (!(await withContent(first, look.content))) return { png: null, error: "It has nothing that content changes (no text, list or images there)." };
      }
      // The width check at the designer's width first: what spills there too isn't news.
      const measured = new Map<number, Measured>();
      if (width !== designer) {
        await at(designer);
        measured.set(designer, measure(doc, selector, designer));
      }
      await at(width);
      const root = doc.querySelector(selector);
      if (!root) return { png: null, error: `It isn't on the page at ${width}px.` };
      if (width !== designer) measured.set(width, measure(doc, selector, width));
      if (look.state) {
        const target = look.inside ? safeQuery(root, look.inside) : root;
        if (!target) return { png: null, error: `Nothing matches \`${look.inside}\` inside it.` };
        forceState(doc, target, look.state);
        await at(width);
      }
      endTransitions(doc);
      // Glass as the designer sees it: the copy runs no scripts, so the live page's glass goes in (dom/glass.ts).
      // The progressive blur's layers and the motion blur's filters too.
      if (source === "copy") {
        copyGlass(doc);
        copyProgressiveBlur(doc);
        copyMotionBlur(doc);
      }
      const png = await elementPicture(root);
      const notes = width !== designer ? problemLines(buildCheck(selector, [designer, width], designer, measured)) : [];
      return { png, ...(notes.length ? { notes } : {}), ...(png ? {} : { error: NOT_DRAWN }) };
    },
    html ?? pageCopy(document, { live: true }),
  );
  return drawn ?? { png: null, error: "Pilot couldn't make a copy of the page to draw it in." };
}

/**
 * The copy's transitions at their end, so the picture shows what the state or the width leads to. It copies the
 * computed values (dom/picture.ts), and taken as the state was forced, a hover's 400ms fade showed its start:
 * the agent's hover pictures were all the same, and it told the designer it couldn't confirm its change (the
 * owner, 2026-12-15). Animations play on: one that loops has no end, and the picture shows it where it is.
 */
export function endTransitions(doc: Document): void {
  for (const animation of doc.getAnimations?.() ?? []) {
    if (!("transitionProperty" in animation)) continue;
    try {
      animation.finish();
    } catch {
      // One that can't finish (it never started): left as it is.
    }
  }
}

/** `selector` inside `root`, or null (none, or not a selector). */
function safeQuery(root: Element, selector: string): Element | null {
  try {
    return root.querySelector(selector);
  } catch {
    return null;
  }
}

/** The state's selectors, in the order they're replaced (`:focus-within` before `:focus`). */
const STATE_SELECTORS: Record<LookState, Array<[RegExp, string]>> = {
  hover: [[/:hover(?![\w-])/g, `[${STATE_ATTR}~="hover"]`]],
  focus: [
    [/:focus-within(?![\w-])/g, `[${STATE_ATTR}~="focus-within"]`],
    [/:focus(?:-visible)?(?![\w-])/g, `[${STATE_ATTR}~="focus"]`],
  ],
};

/**
 * `state` forced on `target` in the copy `doc`: each of its stylesheets' rules for the state gets a twin right after
 * it, the state replaced by an attribute the element (and, for hover and focus-within, the elements around it, as the
 * browser does) is given. The cascade does the rest: the project's order, layers, media queries and specificity hold.
 * Only in the copy's stylesheets (CSSOM): a sheet from another site, which can't be read, keeps its states off.
 */
export function forceState(doc: Document, target: Element, state: LookState): void {
  const replacements = STATE_SELECTORS[state];
  const visit = (rules: CSSRuleList) => {
    for (let i = rules.length - 1; i >= 0; i--) {
      const rule = rules[i] as CSSRule & { selectorText?: string; cssRules?: CSSRuleList; insertRule?: (rule: string, index: number) => number };
      if (rule.cssRules) visit(rule.cssRules);
      const selector = rule.selectorText;
      if (!selector || !replacements.some(([re]) => new RegExp(re.source).test(selector))) continue;
      const twin = replacements.reduce((s, [re, by]) => s.replace(re, by), selector);
      try {
        const parent = (rule.parentRule ?? rule.parentStyleSheet) as unknown as { insertRule(rule: string, index: number): number };
        const text = writtenRule(rule);
        parent.insertRule(twin + text.slice(text.indexOf("{")), i + 1);
      } catch {
        // A selector the browser takes back (an engine's own prefix): that rule stays off.
      }
    }
  };
  for (const sheet of doc.styleSheets) {
    try {
      visit(sheet.cssRules);
    } catch {
      // Another site's sheet.
    }
  }
  const add = (el: Element, value: string) => el.setAttribute(STATE_ATTR, `${el.getAttribute(STATE_ATTR) ?? ""} ${value}`.trim());
  add(target, state);
  for (let el = target.parentElement; el; el = el.parentElement) add(el, state === "hover" ? "hover" : "focus-within");
}
