import { useMemo, useRef, useState } from "preact/hooks";
import { parseValue } from "../../css/values.ts";
import type { IconName } from "../../ui/components/Icon/Icon.tsx";
import { splitEditor } from "../split/SplitEditor.tsx";
import type { FocusRequest, PropertyEditorProps } from "../types.ts";
import { type Four, formatInset, type InsetShape, parseInset } from "./inset.ts";

const SIDES = ["top", "right", "bottom", "left"] as const;
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;

/**
 * The inset's two rows, padding's and border-radius's split editors (SplitEditor): one value or each side, one value
 * or each corner, with their steps, drag handles and variables. Their fields stand for properties that measure the
 * same way, margin's sides (a length or a percentage, negative too: a side cut outward) and border-radius's corners,
 * for what they accept and the variables they list; what they write goes into the inset() instead.
 */
const insetSplit = splitEditor({
  id: "clip-inset",
  label: "Clip inset",
  title: "clip-inset",
  shorthand: "margin",
  icon: "clip-inset-all",
  parts: SIDES.map((side) => ({
    key: side,
    property: `margin-${side}`,
    label: `clip-inset ${side}`,
    icon: `clip-inset-${side}` as IconName,
    // Split, each row named for the clip (the owner's ask, 2026-12-20: `top` alone, in the list of every property set,
    // didn't say what it was of). The longest, clip-bottom-right, fits the label column (89px of 98).
    rowLabel: `clip-${side}`,
    aliases: [],
  })),
});
const radiusSplit = splitEditor({
  id: "clip-radius",
  label: "Clip radius",
  title: "clip-radius",
  shorthand: "border-radius",
  icon: "corners-all",
  parts: CORNERS.map((corner) => ({
    key: corner,
    property: `border-${corner}-radius`,
    label: `clip-radius ${corner.replace("-", " ")}`,
    icon: `corner-${corner}` as IconName,
    // A corner's radius, by its initials (`clip-radius-tl`): `clip-top-left` read as an inset of the top and left (the
    // owner's call, 2026-12-20), and `clip-radius-top-left` doesn't fit the label column.
    rowLabel: `clip-radius-${corner
      .split("-")
      .map((w) => w[0])
      .join("")}`,
    aliases: [],
  })),
});

const NONE: Four = ["", "", "", ""];

/**
 * clip-path's inset (the owner's ask, 2026-12-20): under the row, **clip-inset**, how far in each side is cut, and
 * **clip-radius**, its corners' rounding (`round`), each one value or split, written as one `inset()`
 * (`inset(10px 0 round 8px)`). Picked with none set, nothing's written until a value is typed. Tab runs through
 * clip-inset's fields, then clip-radius's, then on to the next editor.
 */
export function InsetRows({
  value,
  tab,
  onChange,
  onRevert,
  onReturnToSearch,
}: { value: string; tab(direction: 1 | -1): void } & PropertyEditorProps) {
  const written = value ? (parseValue("clip-path", value) ?? value) : "";
  const shape = parseInset(written) ?? { sides: NONE, radius: NONE };
  // The fields' properties are read from no element: an empty field steps from 0, not the element's own margin.
  const scratch = useMemo(() => document.createElement("div"), []);
  // What was last written, for the next change in the same render (a drag's steps): it builds on it.
  const latest = useRef(shape);
  latest.current = shape;
  const [insetFocus, setInsetFocus] = useState<FocusRequest | undefined>();
  const [radiusFocus, setRadiusFocus] = useState<FocusRequest | undefined>();

  const rows = (part: keyof InsetShape, shorthand: string, properties: string[]): PropertyEditorProps => ({
    element: scratch,
    values: Object.fromEntries([shorthand, ...properties].map((p) => [p, "0px"])),
    // An empty side or corner reads `0px`, dimmed, as a reset's value does (padding's preflight 0): what inset()
    // takes when it's not given (the owner's ask, 2026-12-20), shown, not written.
    declared: Object.fromEntries(properties.map((p, i) => [p, (shape[part][i] as string) || "0px"])),
    reset: new Set(properties.filter((_, i) => !shape[part][i])),
    onChange: (property, next, options) => {
      const list = [...latest.current[part]] as Four;
      if (property === shorthand) list.fill(next);
      else list[properties.indexOf(property)] = next;
      const shaped = { ...latest.current, [part]: list };
      const css = parseValue("clip-path", formatInset(shaped));
      if (!css || css === written) return;
      latest.current = shaped;
      onChange("clip-path", css, options);
    },
    onRevert: (_property, gesture) => onRevert?.("clip-path", gesture),
    onReturnToSearch,
  });

  return (
    <>
      <insetSplit.component
        {...rows("sides", "margin", SIDES.map((s) => `margin-${s}`))}
        focusRequest={insetFocus}
        onTabOut={(direction) => (direction > 0 ? setRadiusFocus({ query: "", edge: "first" }) : tab(-1))}
      />
      <radiusSplit.component
        {...rows("radius", "border-radius", CORNERS.map((c) => `border-${c}-radius`))}
        focusRequest={radiusFocus}
        onTabOut={(direction) => (direction > 0 ? tab(1) : setInsetFocus({ query: "", edge: "last" }))}
      />
    </>
  );
}
