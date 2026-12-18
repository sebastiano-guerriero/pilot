import { useRef, useState } from "preact/hooks";
import { parseValue } from "../../css/values.ts";
import { Icon, type IconName } from "../../ui/components/Icon/Icon.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { LayerList } from "../../ui/components/LayerList/LayerList.tsx";
import { GradientEasingRows } from "../gradient-easing/EasingRows.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { tokensFor } from "../../ui/components/TokenMenu/tokens.ts";
import { declaredOf, isMixed } from "../declared.ts";
import { useHeldDrag } from "../heldDrag.ts";
import { useScrub } from "../length/useScrub.ts";
import { stepField } from "../step.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import { urlOf } from "../background/background.ts";
import { LayerOptionRows } from "../background/BackgroundOptions.tsx";
import {
  angleText,
  DIRECTIONS,
  type Direction,
  isBoxMask,
  type Mask,
  MASK_TYPES,
  type MaskType,
  maskChanges,
  maskLayers,
  NEW_MASK,
  POSITIONS,
  type Position,
  readMasks,
  stepAngle,
  stopText,
  TYPE_HINTS,
} from "./mask.ts";

const PROPERTY = "mask-image";
/** The from/to fields parse, step and drag as a length or percentage that can be negative: text-indent's kind. */
const STOP = "text-indent";

/** Each direction's icon (the owner's), also background-image's gradients'. */
export const DIRECTION_ICONS: Record<Direction, IconName> = {
  "to top": "mask-to-top",
  "to top right": "mask-to-top-right",
  "to right": "mask-to-right",
  "to bottom right": "mask-to-bottom-right",
  "to bottom": "mask-to-bottom",
  "to bottom left": "mask-to-bottom-left",
  "to left": "mask-to-left",
  "to top left": "mask-to-top-left",
  "left and right": "mask-left-and-right",
  "top and bottom": "mask-top-and-bottom",
  angle: "rotate-angle",
};

/** Each position's icon (object-position's), also background-image's radial gradients'. */
export const POSITION_ICONS: Record<Position, IconName> = {
  center: "object-center",
  "top left": "object-top-left",
  top: "object-top",
  "top right": "object-top-right",
  right: "object-right",
  "bottom right": "object-bottom-right",
  bottom: "object-bottom",
  "bottom left": "object-bottom-left",
  left: "object-left",
};

/** What each type looks like in its select: a mask of it, previewed as its chip is (every type, so none is missed). */
const TYPE_SAMPLES: Record<MaskType, Mask | "none"> = {
  linear: { type: "linear", direction: "to bottom", angle: "", from: "", to: "" },
  radial: { type: "radial", at: "center", from: "", to: "" },
  image: { type: "image", url: "", size: "", position: "", repeat: "" },
  "padding-only": { type: "padding-only" },
  "border-only": { type: "border-only" },
  custom: { type: "custom", text: "" },
  none: "none",
};

/**
 * A mask previewed: in the rounded frame of the mask type icons, the accent masked
 * by it (its layers, intersected as the editor writes them), so each chip
 * shows its own direction and fade. Custom, none, image and the box masks
 * have icons of their own (an image wouldn't read at 12px).
 */
function MaskSwatch({ mask }: { mask: Mask | "none" }) {
  if (mask === "none") return <Icon name="mask-none" />;
  if (mask.type === "custom") return <Icon name="mask-custom" />;
  // An image and the box masks: their own icons (the owner's), the same with or without a url.
  if (mask.type === "image") return <Icon name="mask-image" />;
  if (isBoxMask(mask)) return <Icon name="mask-box" />;
  const layers = maskLayers(mask);
  return (
    <span class="mask-swatch" aria-hidden="true">
      <span class="mask-fill" style={{ maskImage: layers.join(", "), maskComposite: layers.length > 1 ? "intersect" : undefined }} />
    </span>
  );
}

const typeOf = (mask: Mask | "none"): MaskType => (mask === "none" ? "none" : mask.type);

/** The mask as another type: a fade keeps its stops, custom starts from its CSS. */
function asType(mask: Mask | "none", type: MaskType): Mask | "none" {
  if (type === "none") return "none";
  if (type === "padding-only" || type === "border-only") return { type };
  // An image keeps a custom mask's url, if it's one.
  if (type === "image") {
    const url = mask !== "none" && mask.type === "custom" && /^url\(/i.test(mask.text.trim()) ? urlOf(mask.text) : "";
    return { type: "image", url, size: "", position: "", repeat: "" };
  }
  // A fade keeps its stops, their opacities and its easing.
  const stops =
    mask !== "none" && "from" in mask
      ? {
          from: mask.from,
          to: mask.to,
          ...(mask.fromOpacity ? { fromOpacity: mask.fromOpacity } : {}),
          ...(mask.toOpacity ? { toOpacity: mask.toOpacity } : {}),
          ...(mask.easing ? { easing: mask.easing } : {}),
        }
      : { from: "", to: "" };
  if (type === "linear") return { type: "linear", direction: "to bottom", angle: "", ...stops };
  if (type === "radial") return { type: "radial", at: "center", ...stops };
  return { type: "custom", text: mask === "none" ? "" : maskLayers(mask).join(", ") };
}

/**
 * mask-image (the owner's design): the row lists the element's masks as
 * chips (LayerList: a preview, the type's name, × to take it off) and a +
 * that adds one. A mask is edited in a panel beside the dialog (PropertyPanel):
 * type first (linear, radial, image, padding-only, border-only, custom, none), which decides the rows under
 * it. × clears the property (the element declares no mask); `none` declares
 * mask-image: none (to take a mask off at a width) and is the whole value.
 * Linear and radial masks write `mask-composite: intersect` with them, as
 * line-clamp writes its companions (maskChanges).
 */
function MaskImageEditor(props: PropertyEditorProps) {
  const mixed = isMixed(props, PROPERTY);
  // Box masks are read from mask-clip and mask-composite too, an image's options from their lists (readMasks).
  const masks = mixed ? null : readMasks((p) => declaredOf(props, p));
  // Masks picked as custom: their CSS is a linear or radial one's, so it would be read back as that
  // (and the type select would seem not to take custom). Shown as custom while the editor's open, as
  // box-shadow's customs.
  const customs = useRef(new Set<number>());
  // An image picked, its url not given yet: not written (an empty url hides the element), shown at its place
  // until it's given one, taken off (×), or another type picked; its panel closed, it stays (the owner's report,
  // 2026-12-15: closing it dropped the chip, the mask seeming to go).
  const [draft, setDraft] = useState<{ index: number; mask: Mask } | null>(null);
  const read: Array<Mask | "none"> = masks === "none" ? ["none"] : (masks ?? []);
  const shown = read.map((mask, i): Mask | "none" =>
    customs.current.has(i) && mask !== "none" && mask.type !== "custom" ? { type: "custom", text: maskLayers(mask).join(", ") } : mask,
  );
  const list = draft ? [...shown.slice(0, draft.index), draft.mask, ...shown.slice(draft.index)] : shown;
  const [open, setOpen] = useState<number | null>(null);
  const isDraft = (m: Mask | "none") => m !== "none" && m.type === "image" && !m.url;

  // Every write is the whole value, with what goes with it (maskChanges), as one undo step.
  const write = (next: Array<Mask | "none"> | null, gesture: object = {}) => {
    const masks = next?.includes("none") ? "none" : (next as Mask[] | null);
    for (const [p, val] of maskChanges(masks, (p) => declaredOf(props, p))) props.onChange(p, val, { gesture });
  };
  const add = () => {
    // The new mask goes last, after a draft too.
    write([...list.filter((m) => m !== "none" && !isDraft(m)), NEW_MASK]);
    setOpen(list.filter((m) => m !== "none").length);
  };
  const remove = (index: number) => {
    customs.current.clear();
    const removed = list[index];
    setOpen(null);
    // A draft was never written: nothing to take off.
    if (removed && isDraft(removed)) return setDraft(null);
    // A draft after the removed mask moves up with the rest.
    if (draft && draft.index > index) setDraft({ ...draft, index: draft.index - 1 });
    const next = list.filter((m, i) => i !== index && !isDraft(m));
    write(next.length ? next : null);
  };
  const update = (index: number, mask: Mask | "none", gesture?: object) => {
    if (mask !== "none" && mask.type === "custom") customs.current.add(index);
    else customs.current.delete(index);
    // `none` and the box masks are the whole value: the other masks go.
    if (mask === "none" || isBoxMask(mask)) {
      setDraft(null);
      if (mask !== "none") setOpen(0);
      return write([mask], gesture);
    }
    if (isDraft(mask)) setDraft({ index, mask });
    else if (draft?.index === index) setDraft(null);
    const next = list.map((m, i) => (i === index ? mask : m)).filter((m): m is Mask => m !== "none" && !isDraft(m));
    write(next.length ? next : null, gesture);
  };

  const current = open !== null ? list[open] : undefined;
  return (
    <LayerList
      label="mask"
      class="mask-image-editor"
      items={list.map((mask) => ({
        name: typeOf(mask),
        swatch: <MaskSwatch mask={mask} />,
        // An image's url (a data URI's too) is cut by the chip: hovered, the whole of it, as bg-image's.
        tooltip: mask !== "none" && mask.type === "image" && mask.url ? mask.url : undefined,
      }))}
      mixed={mixed}
      open={open}
      onOpen={setOpen}
      onAdd={add}
      // `none` and the box masks are the whole value: nothing can be added to them (× takes them off).
      noAdd={masks === "none" || (Array.isArray(masks) && masks.some(isBoxMask))}
      onRemove={remove}
      noun="mask"
      panelTitle="Mask"
      footer={current && TYPE_HINTS[typeOf(current)]}
      focusRequest={props.focusRequest}
    >
      {open !== null && current && <MaskRows {...props} mask={current} onUpdate={(mask, gesture) => update(open, mask, gesture)} />}
    </LayerList>
  );
}

/** The panel's rows for one mask: its type, then what that type has. */
function MaskRows({
  element,
  values,
  mixed,
  mask,
  onUpdate,
  onRevert,
}: PropertyEditorProps & { mask: Mask | "none"; onUpdate(mask: Mask | "none", gesture?: object): void }) {
  const type = typeOf(mask);
  // From/to drag like any length (useScrub), into the mask.
  const scrub = useScrub({
    onChange: (stop, next, options) => mask !== "none" && "from" in mask && onUpdate({ ...mask, [stop]: next }, options?.gesture),
    onRevert: (_stop, gesture) => {
      onRevert?.(PROPERTY, gesture);
      onRevert?.("mask-composite", gesture);
    },
  });
  // An end's opacity (from-opacity, to-opacity): a percentage, 0–100, its usual (100% at from, 0% at to) shown when
  // it's not set; typed at the usual, it's unset again (the fade written black to transparent).
  const heldFrom = useHeldDrag();
  const heldTo = useHeldDrag();
  const opacityRow = (stop: "from" | "to") => {
    if (mask === "none" || !("from" in mask)) return null;
    const key = stop === "from" ? "fromOpacity" : "toOpacity";
    const usual = stop === "from" ? 100 : 0;
    const held = stop === "from" ? heldFrom : heldTo;
    const current = mask[key] ?? "";
    const numberOf = (text: string) => {
      const m = /^(\d*\.?\d+)\s*%?$/.exec(text.trim());
      return m ? Math.min(100, Math.max(0, Number(Number(m[1]).toFixed(2)))) : null;
    };
    const set = (n: number | null, gesture?: object) => {
      const next = n === null || n === usual ? "" : `${n}%`;
      if (next === current) return;
      const { [key]: _, ...rest } = mask;
      onUpdate(next ? { ...rest, [key]: next } : (rest as Mask), gesture);
    };
    const start = (text: string) => numberOf(text) ?? usual;
    return (
      <PropertyRow label={`${stop}-opacity`}>
        <PropertyInputText
          value={current}
          label={`mask ${stop} opacity`}
          placeholder={`${usual}%`}
          onCommit={(text) => {
            if (!text.trim()) return set(null);
            const n = numberOf(text);
            if (n !== null) set(n);
          }}
          onStep={(delta, text, gesture) => set(Math.min(100, Math.max(0, start(text) + delta)), gesture)}
          onScrub={(steps, startText, gesture) => {
            const from = start(startText);
            const { offset, overflow } = held(gesture, steps, from, 1, 0, 100);
            if (offset === 0) {
              onRevert?.(PROPERTY, gesture);
              onRevert?.("mask-composite", gesture);
            } else set(from + offset, gesture);
            return overflow;
          }}
        />
      </PropertyRow>
    );
  };
  const stopRow = (stop: "from" | "to", placeholder: string) => {
    if (mask === "none" || !("from" in mask)) return null;
    return (
      <PropertyRow label={stop}>
        <PropertyInputText
          value={mask[stop]}
          label={`mask ${stop}`}
          placeholder={placeholder}
          tokens={tokensFor(STOP)}
          onCommit={(text) => {
            const t = stopText(text);
            const next = t ? parseValue(STOP, t) : "";
            if (next !== null && next !== mask[stop]) onUpdate({ ...mask, [stop]: next });
          }}
          onStep={(delta, text, gesture) => {
            const next = stepField(STOP, stopText(text) || placeholder, delta, placeholder);
            if (next) onUpdate({ ...mask, [stop]: next }, gesture);
          }}
          onScrub={(steps, startText, gesture) =>
            scrub({ property: STOP, writes: stop, base: () => placeholder }, steps, stopText(startText) || placeholder, gesture)
          }
        />
      </PropertyRow>
    );
  };
  return (
    <>
      <PropertyRow label="type">
        <PropertySelect
          value={type}
          options={MASK_TYPES}
          label="mask type"
          clearable={false}
          iconFor={(t) => <MaskSwatch mask={TYPE_SAMPLES[t as MaskType]} />}
          onChange={(t) => t !== type && onUpdate(asType(mask, t as MaskType))}
        />
      </PropertyRow>
      {mask !== "none" && mask.type === "linear" && (
        <>
          <PropertyRow label="direction">
            <PropertySelect
              value={mask.direction}
              options={DIRECTIONS}
              label="mask direction"
              clearable={false}
              iconFor={(d) => <Icon name={DIRECTION_ICONS[d as Direction]} />}
              onChange={(d) => d !== mask.direction && onUpdate({ ...mask, direction: d as Direction, angle: d === "angle" ? mask.angle || "180deg" : "" })}
            />
          </PropertyRow>
          {mask.direction === "angle" && (
            <PropertyRow label="angle">
              <PropertyInputText
                value={mask.angle}
                label="mask angle"
                placeholder="180deg"
                onCommit={(text) => {
                  const next = angleText(text);
                  if (next && next !== mask.angle) onUpdate({ ...mask, angle: next });
                }}
                onStep={(delta, text, gesture) => {
                  const next = stepAngle(text || "180deg", delta);
                  if (next) onUpdate({ ...mask, angle: next }, gesture);
                }}
                // rotate's dial: dragged, the angle turns with it, a degree a step; back where it started, the earlier value.
                onScrub={(steps, startText, gesture) => {
                  if (steps === 0) {
                    onRevert?.(PROPERTY, gesture);
                    onRevert?.("mask-composite", gesture);
                    return;
                  }
                  const next = stepAngle(startText || "180deg", steps);
                  if (next) onUpdate({ ...mask, angle: next }, gesture);
                }}
                dial
              />
            </PropertyRow>
          )}
        </>
      )}
      {mask !== "none" && mask.type === "radial" && (
        <PropertyRow label="position">
          <PropertySelect
            value={mask.at}
            options={POSITIONS}
            label="mask position"
            clearable={false}
            iconFor={(p) => <Icon name={POSITION_ICONS[p as Position]} />}
            onChange={(p) => p !== mask.at && onUpdate({ ...mask, at: p as Position })}
          />
        </PropertyRow>
      )}
      {mask !== "none" && mask.type === "image" && (
        <>
          <PropertyRow label="url">
            <PropertyInputText
              value={mask.url}
              label="mask image url"
              placeholder="/icons/star.svg"
              images
              onCommit={(text) => {
                const url = urlOf(text);
                if (url !== mask.url) onUpdate({ ...mask, url });
              }}
            />
          </PropertyRow>
          {/* bg-image's layer rows, for this image's own mask-size, mask-position and mask-repeat. */}
          <LayerOptionRows
            element={element}
            values={values}
            mixed={mixed}
            entry={mask}
            prefix="mask"
            onOption={(option, value) => onUpdate({ ...mask, [option]: value })}
          />
        </>
      )}
      {stopRow("from", "0%")}
      {opacityRow("from")}
      {stopRow("to", "100%")}
      {opacityRow("to")}
      {mask !== "none" && (mask.type === "linear" || mask.type === "radial") && (
        <GradientEasingRows
          value={mask.easing}
          of="mask"
          onSet={(next, gesture) => {
            const { easing: _, ...rest } = mask;
            onUpdate(next === "linear" ? rest : { ...rest, easing: next }, gesture);
          }}
        />
      )}
      {mask !== "none" && mask.type === "custom" && (
        <PropertyRow label="value">
          <PropertyInputText
            value={mask.text}
            label="mask value"
            placeholder="url(…)"
            onCommit={(text) => {
              const t = text.trim();
              const valid = !t || typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports(PROPERTY, t);
              if (valid && t !== mask.text) onUpdate({ type: "custom", text: t });
            }}
          />
        </PropertyRow>
      )}
    </>
  );
}

export const maskImageEditor: PropertyEditor = {
  id: PROPERTY,
  // `mask`: it writes mask-image, mask-composite and mask-clip, as one mask (the owner's call, 2026-12-15).
  label: "Mask",
  properties: [PROPERTY],
  // It writes mask-composite with its fades and box masks, mask-clip with box masks, an image's size, position
  // and repeat (maskChanges).
  reads: ["mask-composite", "mask-clip", "mask-size", "mask-position", "mask-repeat"],
  // Tailwind's mask utilities: mask-linear-*, mask-radial-*, and the edge fades (mask-t-from-50%, mask-x-…).
  // An image's mask-size, mask-position and mask-repeat, and the box masks' mask-clip, with Tailwind's classes for them.
  aliases: [
    "mask",
    "mask-linear",
    "mask-radial",
    "mask-t",
    "mask-r",
    "mask-b",
    "mask-l",
    "mask-x",
    "mask-y",
    "mask-size",
    "mask-position",
    "mask-repeat",
    "mask-clip",
    "mask-auto",
    "mask-cover",
    "mask-contain",
    "mask-no-repeat",
  ],
  component: MaskImageEditor,
};
