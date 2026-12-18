import { EasingGraph } from "../../ui/components/EasingGraph/EasingGraph.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { type Bezier, bezierAt, bezierNumbers, formatBezier, parseBezierNumbers } from "../transition/easing.ts";
import { EASED, GRADIENT_EASINGS, gradientCurve } from "./easing.ts";

/** A curve's handles with their y held to 0–1: past them, a stop's color would go beyond the gradient's ends. */
const held = (b: Bezier): Bezier => b.map((n, i) => (i % 2 ? Math.min(1, Math.max(0, n)) : n)) as Bezier;

/**
 * A gradient's easing (the owner's design, 2026-12-18): **linear** (the gradient as CSS draws it, none set) or
 * **eased**, which starts on sine in-out (EASED) and shows its curve with two handles to drag and its four numbers
 * to type; however it's shaped, it's eased. Written as a cubic-bezier(); the stops it writes in between aren't shown.
 */
export function GradientEasingRows({ value, of, onSet }: { value: string | undefined; of: string; onSet(next: string, gesture?: object): void }) {
  const curve = gradientCurve(value);
  const set = (next: string, gesture?: object) => next !== (value || "linear") && onSet(next, gesture);
  return (
    <>
      <PropertyRow label="easing">
        <PropertySelect
          value={curve ? "eased" : "linear"}
          options={GRADIENT_EASINGS}
          label={`${of} easing`}
          clearable={false}
          onChange={(next) => (next === "eased" ? !curve && set(formatBezier(EASED)) : set("linear"))}
        />
      </PropertyRow>
      {curve && (
        <>
          <EasingGraph
            label={`${of} easing curve`}
            curve={(x) => bezierAt(curve, x)}
            handles={curve}
            range={[0, 1]}
            lines={[0, 1]}
            onHandles={(next, gesture) => set(formatBezier(held(next)), gesture)}
          />
          <PropertyRow label="curve">
            <PropertyInputText
              value={bezierNumbers(curve)}
              label={`${of} easing curve numbers`}
              placeholder="0.37, 0, 0.63, 1"
              onCommit={(text) => {
                const next = parseBezierNumbers(text);
                if (next) set(formatBezier(held(next)));
              }}
            />
          </PropertyRow>
        </>
      )}
    </>
  );
}
