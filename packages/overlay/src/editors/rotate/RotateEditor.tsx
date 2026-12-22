import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Tooltip } from "../../ui/components/Tooltip/Tooltip.tsx";
import { Icon } from "../../ui/components/Icon/Icon.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { declaredOf, isMixed, MIXED } from "../declared.ts";
import { normalizeQuery } from "../query.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import { usePerspectiveHint } from "../transforms/perspective.tsx";
import { AXES, type Axis, axesTransform, axisVar, parseAxis, parseRotate, rotationsOf, stepAngle, TAILWIND_VARS, turnOf, turnValue, withoutAxis, withoutTailwindVars } from "./rotate.ts";

const PROPERTY = "rotate";
type View = "one" | "axes";

/** Where the search lands: `rotate-x`/`-y`/`-z` (Tailwind's) on that axis, split. */
function landing(query: string): Axis | null {
  const q = normalizeQuery(query);
  for (const axis of AXES) if (q.startsWith(`rotate${axis}`)) return axis;
  return null;
}

/**
 * rotate (a prototype for the owner to try): one value, or split into X, Y
 * and Z, switched by the button at the right of the row (padding's way).
 * - One value: a field with any `rotate` value (`30deg`, `x 30deg`,
 *   `1 1 0 45deg`, `none`, typed; the dial for a plain angle), as translate
 *   and scale (no select: the owner's call, 2026-11-27).
 * - Split: a field per axis, each its own entry (so X alone can change on
 *   hover), written as a variable plus one `transform` that combines them
 *   (rotate.ts). Empty is "not set here" (the normal value applies); `0deg`
 *   is no rotation on that axis.
 *   The fields show what the page has too: the rotations its transform holds
 *   (what an axis set here comes back as, from the agent), or `rotate`'s own
 *   (`y 30deg` is Y), which moves to the transform once a second axis joins it.
 * It opens split when an axis is set; `rotate-x` in the search lands on X.
 */
function RotateEditor(props: PropertyEditorProps) {
  const { onChange, onRevert, focusRequest, onReturnToSearch, onTabOut, query = "" } = props;
  const value = declaredOf(props, PROPERTY);
  const transform = withoutTailwindVars(declaredOf(props, "transform"), (name) => declaredOf(props, name));
  const own = (axis: Axis) => declaredOf(props, axisVar(axis));
  const rotations = rotationsOf(transform);
  const inTransform = (axis: Axis) => own(axis) || rotations?.axes[axis] || "";
  const anyAxis = AXES.some((a) => inTransform(a));
  // rotate's own turn, on the axis it's around, while the transform turns nothing (both apply: the fields can't say both).
  const turn = anyAxis ? null : turnOf(value);
  const axisValue = (axis: Axis) => (turn?.axis === axis ? turn.angle : inTransform(axis));
  const [view, setView] = useState<View>(() => (anyAxis || landing(query) ? "axes" : "one"));
  useLayoutEffect(() => {
    if (landing(query)) setView("axes");
  }, [query]);

  const refs = useRef<Record<string, { current: HTMLInputElement | null }>>(
    Object.fromEntries(["one", ...AXES].map((k) => [k, { current: null }])),
  );
  const [pending, setPending] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const axis = landing(focusRequest.query);
    if (axis) {
      setView("axes");
      setPending(axis);
    } else setPending(view === "axes" ? (focusRequest.edge === "last" ? "z" : "x") : "one");
  }, [focusRequest]);
  useLayoutEffect(() => {
    if (!pending) return;
    refs.current[pending]?.current?.focus();
    refs.current[pending]?.current?.select();
    setPending(null);
  }, [pending, view]);

  const tabOut = (direction: 1 | -1) => (onTabOut ? onTabOut(direction) : onReturnToSearch?.());

  // Turning around X or Y tilts it in 3D: the footer asks for a perspective on the parent when it has none.
  const [tilting, setTilting] = useState(false);
  usePerspectiveHint(props.element, tilting, props.onHint);

  // An axis, with the transform that combines them, as one undo step. Emptied, the transform loses that axis's
  // rotation, the page's too, and keeps what else it holds.
  const writeAxis = (axis: Axis, next: string, gesture: object = {}) => {
    // The one axis `rotate` turns around: it stays there. Another one: both go to the transform, or it'd turn twice.
    if (turn?.axis === axis) return onChange(PROPERTY, next && turnValue(axis, next), { gesture });
    if (turn) {
      onChange(PROPERTY, "", { gesture });
      onChange(axisVar(turn.axis), turn.angle, { gesture });
    }
    onChange(axisVar(axis), next, { gesture });
    const combined = next ? axesTransform(transform) : withoutAxis(transform, axis, AXES.some((a) => a !== axis && own(a)));
    if (combined !== transform) onChange("transform", combined, { gesture });
  };
  // One value: the axes go with it (one undo step), as translate's, so it doesn't turn twice.
  const writeOne = (next: string, gesture: object = {}) => {
    for (const a of AXES) if (own(a)) onChange(axisVar(a), "", { gesture });
    const rest = anyAxis ? withoutAxis(transform, null, false) : transform;
    if (rest !== transform) onChange("transform", rest, { gesture });
    onChange(PROPERTY, next, { gesture });
  };
  // A drag back where it started: everything it wrote.
  const revertAll = (gesture: object) => {
    for (const p of [PROPERTY, "transform", ...AXES.map(axisVar)]) onRevert?.(p, gesture);
  };

  const toggle = () => {
    const next: View = view === "one" ? "axes" : "one";
    setView(next);
    setPending(next === "axes" ? "x" : "one");
  };
  const toggleButton = (
    <Tooltip text={view === "one" ? "Split" : "One value"}>
      <button
        type="button"
        class="split-toggle"
        aria-label={view === "one" ? "Rotate each axis" : "One rotate value"}
        aria-pressed={view === "axes"}
        tabIndex={-1}
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
      >
        {/* The owner's icons: one value (a turn on the screen), or each axis's, level with its field. */}
        {view === "one" ? <Icon name="rotate-all" /> : AXES.map((a) => <Icon key={a} name={`rotate-${a}`} />)}
      </button>
    </Tooltip>
  );

  if (view === "one") {
    return (
      <div class="split-editor rotate-editor" data-view="one">
        <PropertyRow label={PROPERTY} action={toggleButton}>
          <PropertyInputText
            // An axis set and no one value: empty, reading Mixed, as a split editor's parts that differ.
            value={value}
            label="rotate value"
            placeholder={isMixed(props, PROPERTY) || (anyAxis && !value) ? MIXED : "0deg"}
            inputRef={refs.current.one}
            onCommit={(text) => {
              if (!text.trim()) return (value || anyAxis) && writeOne("");
              const next = parseRotate(text);
              if (next && next !== value) writeOne(next);
            }}
            onStep={(delta, text, gesture) => {
              const next = stepAngle(text, delta);
              if (next) writeOne(next, gesture);
            }}
            onScrub={(steps, startText, gesture) => {
              if (steps === 0) return revertAll(gesture);
              const next = stepAngle(startText, steps);
              if (next) writeOne(next, gesture);
            }}
            onSubmit={onReturnToSearch}
            onTab={tabOut}
            dial
          />
        </PropertyRow>
      </div>
    );
  }

  return (
    <div class="split-editor rotate-editor" data-view="axes">
      <PropertyRow
        // Each axis's own label, level with its field, as padding's sides: Tailwind's names (rotate has no
        // longhand per axis), as gap's gap-x and gap-y.
        label={
          <span class="row-labels">
            {AXES.map((axis) => (
              <span key={axis}>{`rotate-${axis}`}</span>
            ))}
          </span>
        }
        class="parts"
        action={toggleButton}
      >
        <div class="stack">
          {AXES.map((axis, i) => (
            <span
              key={axis}
              class="field"
              onFocusIn={axis === "z" ? undefined : () => setTilting(true)}
              onFocusOut={axis === "z" ? undefined : () => setTilting(false)}
            >
              <PropertyInputText
                value={axisValue(axis)}
                label={`rotate ${axis}`}
                placeholder={isMixed(props, axisVar(axis)) ? MIXED : "0deg"}
                inputRef={refs.current[axis]}
                onCommit={(text) => {
                  const next = text.trim() ? parseAxis(text) : "";
                  if (next !== null && next !== axisValue(axis)) writeAxis(axis, next);
                }}
                onStep={(delta, text, gesture) => {
                  const next = stepAngle(text, delta);
                  if (next) writeAxis(axis, next, gesture);
                }}
                onScrub={(steps, startText, gesture) => {
                  if (steps === 0) return revertAll(gesture);
                  const next = stepAngle(startText, steps);
                  if (next) writeAxis(axis, next, gesture);
                }}
                onSubmit={onReturnToSearch}
                dial
                onTab={(direction) => {
                  const next = i + direction;
                  if (next >= 0 && next < AXES.length) setPending(AXES[next] as Axis);
                  else tabOut(direction);
                }}
              />
            </span>
          ))}
        </div>
      </PropertyRow>
    </div>
  );
}

export const rotateEditor: PropertyEditor = {
  id: PROPERTY,
  label: "Rotate",
  properties: [PROPERTY, ...AXES.map(axisVar)],
  // The axes write the transform that combines them.
  reads: ["transform", ...TAILWIND_VARS],
  // Tailwind's rotate-*, rotate-x-*, rotate-y-*, rotate-z-*.
  aliases: ["rotate-45", "rotate-none", "rotate-x-45", "rotate-y-45", "rotate-z-45"],
  component: RotateEditor,
};
