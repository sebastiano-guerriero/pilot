import { useReducer, useRef, useState } from "preact/hooks";
import { parseValue } from "../../css/values.ts";
import { Icon } from "../../ui/components/Icon/Icon.tsx";
import { LayerList } from "../../ui/components/LayerList/LayerList.tsx";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { GradientEasingRows } from "../gradient-easing/EasingRows.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { ColorChip } from "../../ui/components/ColorChip/ColorChip.tsx";
import { shownColor } from "../color/shownColor.ts";
import { declaredOf, isMixed } from "../declared.ts";
import { DIRECTION_ICONS, POSITION_ICONS } from "../mask/MaskImageEditor.tsx";
import { angleText, POSITIONS, type Position, stepAngle, stopText } from "../mask/mask.ts";
import { useHeldDrag } from "../heldDrag.ts";
import { stepField } from "../step.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";
import {
  asType,
  BG_DIRECTIONS,
  BG_HUES,
  BG_SPACES,
  BG_TYPES,
  type BgDirection,
  type BgHue,
  type BgLayer,
  type BgSpace,
  type BgType,
  fileName,
  impliedPositions,
  layerText,
  NEW_LAYER,
  placeStop,
  POLAR,
  type Noise,
  noiseUrl,
  type Stop,
  urlOf,
  urlText,
  withStop,
} from "./background.ts";
import { LayerOptionRows, OPTION_ALIASES } from "./BackgroundOptions.tsx";
import { type BgEntry, entryOf, IMAGE, type LayerOption, LONGHANDS, readLayers, writeLayers } from "./layers.ts";

/** A stop's position parses, steps and drags as a length or percentage that can be negative: text-indent's kind (mask-image's stops'). */
const STOP = "text-indent";

/** What each gradient type looks like in its select: the accent fading out, as mask-image's samples. */
const TYPE_SAMPLES: Partial<Record<BgType, string>> = {
  "linear-gradient": "linear-gradient(to bottom, var(--plt-color-accent), transparent)",
  "radial-gradient": "radial-gradient(var(--plt-color-accent), transparent)",
  // Noise as itself, whole (a placeholder look, pending the owner's design).
  noise: urlText(noiseUrl({ grain: 0.8, opacity: 100, saturation: 0 })),
};

/**
 * A layer previewed in a 12px frame (mask-image's): a gradient drawn as it is, an image as itself (covering
 * the frame; with no url yet, its type's icon). Custom has its own icon (the image's, in the light text color: a
 * custom layer may be anything), none mask-image's. Also an image's src field's (ImageEditors.tsx).
 */
export function BgSwatch({ layer }: { layer: BgLayer | "none" }) {
  if (layer === "none") return <Icon name="mask-none" />;
  if (layer.type === "custom") return <Icon name="bg-custom" />;
  if (layer.type === "image" && !layer.url) return <Icon name="bg-image" />;
  // Noise at full opacity: at its own (20%), 12px of it wouldn't show.
  const image =
    layer.type === "image" ? (layer.url ? urlText(layer.url) : "") : layer.type === "noise" ? urlText(noiseUrl({ ...layer, opacity: 100 })) : layerText(layer);
  return (
    <span class="bg-swatch" aria-hidden="true">
      {image && <span class="bg-fill" style={{ backgroundImage: image }} />}
    </span>
  );
}

const typeOf = (layer: BgLayer | "none"): BgType => (layer === "none" ? "none" : layer.type);

/**
 * background-image, labeled `bg-image` (bg-color's way): mask-image's list (LayerList: a chip per layer, its
 * preview and type, × to take it off, + to add one, the first drawn on top). A layer is edited in a panel beside
 * the dialog: type first (image, linear-gradient, radial-gradient, noise, custom, none), which decides the rows under it.
 * An image is its url; a gradient its direction (linear) or position (radial), then its color stops, a row each
 * (StopRow) and a + under them; custom its CSS. Then the layer's own size, position and repeat (only there: the
 * owner's call, 2026-12-02), written as their longhands, one value or a list per layer (layers.ts).
 * × clears the property; `none` declares background-image: none and is the whole value.
 */
function BackgroundImageEditor(props: PropertyEditorProps) {
  // Several selected, their images differ: Mixed (+ gives them all a new layer). Their size, position or repeat
  // differing is said in the panel's field, the layers still editable.
  const mixed = isMixed(props, IMAGE);
  const entries = readLayers((p) => declaredOf(props, p));
  // Layers picked as custom: their CSS is an image's or a gradient's, so it would be read back as that (and the
  // type select would seem not to take custom). Shown as custom while the editor's open, as mask-image's.
  const customs = useRef(new Set<number>());
  const read: Array<BgEntry | "none"> = mixed ? [] : entries === "none" ? ["none"] : entries;
  const list = read.map((entry, i): BgEntry | "none" =>
    customs.current.has(i) && entry !== "none" && entry.image.type !== "custom" ? { ...entry, image: { type: "custom", text: layerText(entry.image) } } : entry,
  );
  const layers = list.filter((l): l is BgEntry => l !== "none");
  const [open, setOpen] = useState<number | null>(null);
  // Picked as custom (or back), the CSS may stay the same: nothing written, so the editor draws itself again.
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // Every write is the layers whole: each longhand that changes, as one undo step per gesture. × on the last
  // layer clears them all ("": this element doesn't set them), never `none`, which is the type select's.
  const write = (next: BgEntry[] | "none", gesture: object = {}) => {
    const before = writeLayers(entries);
    const after = writeLayers(next);
    for (const [property, value] of Object.entries(after)) {
      if (value !== before[property]) props.onChange(property, value, { gesture });
    }
  };
  const add = () => {
    const next = [...layers, entryOf(NEW_LAYER)];
    write(next);
    setOpen(next.length - 1);
  };
  const remove = (index: number) => {
    customs.current.clear();
    write(layers.filter((_, i) => i !== index));
    setOpen(null);
  };
  /** The layer's image changed (its type, url, gradient, custom CSS); its size, position and repeat stay. */
  const update = (index: number, layer: BgLayer | "none", gesture?: object) => {
    // `none` is the whole value: the other layers go.
    if (layer === "none") {
      customs.current.delete(index);
      return write("none", gesture);
    }
    if (layer.type === "custom") customs.current.add(index);
    else customs.current.delete(index);
    const prev = list[index];
    const next = prev && prev !== "none" ? { ...prev, image: layer } : entryOf(layer);
    write(list.map((l, i) => (i === index ? next : l)).filter((l): l is BgEntry => l !== "none"), gesture);
    redraw(0);
  };
  const setOption = (index: number, option: LayerOption, value: string) => {
    write(layers.map((l, i) => (i === index ? { ...l, [option]: value } : l)));
  };

  const current = open !== null ? list[open] : undefined;
  return (
    <LayerList
      label="bg-image"
      items={list.map((entry) => {
        const layer = entry === "none" ? "none" : entry.image;
        return {
          name: typeOf(layer),
          // An image's file, dimmed (`hero.jpg`).
          hint: layer !== "none" && layer.type === "image" && layer.url ? fileName(layer.url) : undefined,
          swatch: <BgSwatch layer={layer} />,
          // The chip cuts an image's url and a custom layer's CSS: hovered, the whole of it.
          tooltip: layer !== "none" && (layer.type === "image" || layer.type === "custom") && layerText(layer) !== urlText("") ? layerText(layer) : undefined,
        };
      })}
      mixed={mixed}
      open={open}
      onOpen={setOpen}
      onAdd={add}
      noAdd={entries === "none"}
      onRemove={remove}
      noun="background image"
      panelTitle="Background Image"
      focusRequest={props.focusRequest}
    >
      {open !== null && current && (
        <>
          <LayerRows {...props} layer={current === "none" ? "none" : current.image} onUpdate={(layer, gesture) => update(open, layer, gesture)} />
          {/* Noise has no size of its own: it fills the element, so size, position and repeat would do nothing. */}
          {current !== "none" && current.image.type !== "noise" && (
            <LayerOptionRows
              element={props.element}
              values={props.values}
              mixed={props.mixed}
              entry={current}
              onOption={(option, value) => setOption(open, option, value)}
            />
          )}
        </>
      )}
    </LayerList>
  );
}

/**
 * A noise layer's values, each a field: what's typed (`0.6`, `12`, `12%`), ↑/↓ a step (shift: ten), and its drag
 * handle, held at the limits (heldDrag), all written into its SVG. The grain steps by a hundredth and stays above
 * 0; opacity is 0–100%, saturation from 0% (gray).
 */
type NoiseField = { key: keyof Noise; label: string; percent: boolean; step: number; min: number; max: number };
const NOISE_FIELDS: NoiseField[] = [
  { key: "grain", label: "grain", percent: false, step: 0.01, min: 0.01, max: 10 },
  { key: "opacity", label: "opacity", percent: true, step: 1, min: 0, max: 100 },
  { key: "saturation", label: "saturation", percent: true, step: 1, min: 0, max: 1000 },
];

const clampTo = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number(n.toFixed(4))));

function NoiseRows({ noise, onUpdate, onRevert }: { noise: Noise; onUpdate(noise: Noise, gesture?: object): void; onRevert?(property: string, gesture: object): void }) {
  return (
    <>
      {NOISE_FIELDS.map((field) => (
        <NoiseFieldRow key={field.key} field={field} noise={noise} onUpdate={onUpdate} onRevert={onRevert} />
      ))}
    </>
  );
}

function NoiseFieldRow({
  field: { key, label, percent, step, min, max },
  noise,
  onUpdate,
  onRevert,
}: {
  field: NoiseField;
  noise: Noise;
  onUpdate(noise: Noise, gesture?: object): void;
  onRevert?(property: string, gesture: object): void;
}) {
  const held = useHeldDrag();
  const shown = (n: number) => (percent ? `${n}%` : String(n));
  const read = (text: string) => {
    const m = (percent ? /^(\d*\.?\d+)\s*%?$/ : /^(\d*\.?\d+)$/).exec(text.trim());
    return m ? clampTo(Number(m[1]), min, max) : null;
  };
  const set = (n: number, gesture?: object) => n !== noise[key] && onUpdate({ ...noise, [key]: n }, gesture);
  return (
    <PropertyRow label={label}>
      <PropertyInputText
        value={shown(noise[key])}
        label={`noise ${label}`}
        onCommit={(text) => {
          const n = read(text);
          if (n !== null) set(n);
        }}
        onStep={(delta, text, gesture) => set(clampTo((read(text) ?? noise[key]) + delta * step, min, max), gesture)}
        onScrub={(steps, startText, gesture) => {
          const start = read(startText) ?? noise[key];
          const { offset, overflow } = held(gesture, steps, start, step, min, max);
          // Back where it started: the earlier value, not a fake edit.
          if (offset === 0) onRevert?.(IMAGE, gesture);
          else set(clampTo(start + offset * step, min, max), gesture);
          return overflow;
        }}
      />
    </PropertyRow>
  );
}

/** The panel's rows for one layer: its type, then what that type has. */
function LayerRows({
  layer,
  onUpdate,
  onRevert,
  element,
}: PropertyEditorProps & { layer: BgLayer | "none"; onUpdate(layer: BgLayer | "none", gesture?: object): void }) {
  const type = typeOf(layer);
  const gradient = layer !== "none" && (layer.type === "linear-gradient" || layer.type === "radial-gradient") ? layer : null;
  const setStops = (stops: Stop[], gesture?: object) => gradient && onUpdate({ ...gradient, stops }, gesture);
  const placeholders = gradient ? impliedPositions(gradient.stops) : [];
  return (
    <>
      <PropertyRow label="type">
        <PropertySelect
          value={type}
          options={BG_TYPES}
          label="background image type"
          clearable={false}
          iconFor={(t) => {
            const sample = TYPE_SAMPLES[t as BgType];
            if (sample) {
              return (
                <span class="bg-swatch" aria-hidden="true">
                  <span class="bg-fill" style={{ backgroundImage: sample }} />
                </span>
              );
            }
            return <Icon name={t === "image" ? "bg-image" : t === "custom" ? "bg-custom" : "mask-none"} />;
          }}
          onChange={(t) => t !== type && onUpdate(asType(layer, t as BgType))}
        />
      </PropertyRow>
      {layer !== "none" && layer.type === "image" && (
        <PropertyRow label="url">
          <PropertyInputText
            value={layer.url}
            label="background image url"
            placeholder="/images/hero.jpg"
            images
            onCommit={(text) => {
              const url = urlOf(text);
              if (url !== layer.url) onUpdate({ type: "image", url });
            }}
          />
        </PropertyRow>
      )}
      {layer !== "none" && layer.type === "noise" && <NoiseRows noise={layer} onUpdate={(noise, gesture) => onUpdate({ type: "noise", ...noise }, gesture)} onRevert={onRevert} />}
      {layer !== "none" && layer.type === "linear-gradient" && (
        <>
          <PropertyRow label="direction">
            <PropertySelect
              value={layer.direction}
              options={BG_DIRECTIONS}
              label="gradient direction"
              clearable={false}
              iconFor={(d) => <Icon name={DIRECTION_ICONS[d as BgDirection]} />}
              onChange={(d) =>
                d !== layer.direction && onUpdate({ ...layer, direction: d as BgDirection, angle: d === "angle" ? layer.angle || "180deg" : "" })
              }
            />
          </PropertyRow>
          {layer.direction === "angle" && (
            <PropertyRow label="angle">
              <PropertyInputText
                value={layer.angle}
                label="gradient angle"
                placeholder="180deg"
                onCommit={(text) => {
                  const next = angleText(text);
                  if (next && next !== layer.angle) onUpdate({ ...layer, angle: next });
                }}
                onStep={(delta, text, gesture) => {
                  const next = stepAngle(text || "180deg", delta);
                  if (next) onUpdate({ ...layer, angle: next }, gesture);
                }}
                // rotate's dial: dragged, the angle turns with it, a degree a step; back where it started, the earlier value.
                onScrub={(steps, startText, gesture) => {
                  if (steps === 0) return void onRevert?.(IMAGE, gesture);
                  const next = stepAngle(startText || "180deg", steps);
                  if (next) onUpdate({ ...layer, angle: next }, gesture);
                }}
                dial
              />
            </PropertyRow>
          )}
        </>
      )}
      {layer !== "none" && layer.type === "radial-gradient" && (
        // `at`, CSS's word (`radial-gradient(at top, …)`): the layer's own `position` row is background-position.
        <PropertyRow label="at">
          <PropertySelect
            value={layer.at}
            options={POSITIONS}
            label="gradient position"
            clearable={false}
            iconFor={(p) => <Icon name={POSITION_ICONS[p as Position]} />}
            onChange={(p) => p !== layer.at && onUpdate({ ...layer, at: p as Position })}
          />
        </PropertyRow>
      )}
      {gradient && (
        <>
          {/* The color space it blends in (`in oklch`), and in a polar one which way round the hue goes. Plain
              selects: the look is the owner's to design. Empty (Select): none written, the browser's. */}
          <PropertyRow label="interpolation">
            <PropertySelect
              value={gradient.space}
              options={BG_SPACES}
              label="gradient interpolation"
              onChange={(s) => {
                const space = s as BgSpace | "";
                if (space !== gradient.space) onUpdate({ ...gradient, space, hue: POLAR.includes(space as BgSpace) ? gradient.hue : "" });
              }}
            />
          </PropertyRow>
          {POLAR.includes(gradient.space as BgSpace) && (
            <PropertyRow label="hue">
              <PropertySelect
                value={gradient.hue}
                options={BG_HUES}
                label="gradient hue interpolation"
                onChange={(h) => h !== gradient.hue && onUpdate({ ...gradient, hue: h as BgHue | "" })}
              />
            </PropertyRow>
          )}
          {gradient.stops.map((stop, i) => (
            <StopRow
              key={i}
              element={element}
              stop={stop}
              index={i}
              placeholder={placeholders[i] || "auto"}
              // A gradient needs two: the × is off at two.
              removable={gradient.stops.length > 2}
              onChange={(next, gesture) => setStops(gradient.stops.map((s, j) => (j === i ? next : s)), gesture)}
              // A position typed: the stop moves to where it falls (only if that changes anything).
              onPlace={(position) => {
                const next = placeStop(gradient.stops, i, position);
                if (JSON.stringify(next) !== JSON.stringify(gradient.stops)) setStops(next);
              }}
              onRemove={() => setStops(gradient.stops.filter((_, j) => j !== i))}
              onRevert={(gesture) => onRevert?.(IMAGE, gesture)}
            />
          ))}
          {/* Under the stops, the + that adds one (a copy of the last, at the end): LayerList's. */}
          <PropertyRow label="">
            <button type="button" class="stop-add" aria-label="Add a color stop" onClick={() => setStops(withStop(gradient.stops))}>
              <Icon name="plus" />
            </button>
          </PropertyRow>
          <GradientEasingRows
            value={gradient.easing}
            of="gradient"
            onSet={(next, gesture) => {
              const { easing: _, ...rest } = gradient;
              onUpdate(next === "linear" ? rest : { ...rest, easing: next }, gesture);
            }}
          />
        </>
      )}
      {layer !== "none" && layer.type === "custom" && (
        <PropertyRow label="value">
          <PropertyInputText
            // A new layer's image with no url yet (`url("")`): an empty field, its placeholder saying what goes there.
            value={layer.text === urlText("") ? "" : layer.text}
            label="background image value"
            placeholder="url(…)"
            onCommit={(text) => {
              const t = text.trim();
              if (!t && layer.text === urlText("")) return;
              const valid = !t || typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports(IMAGE, t);
              if (valid && t !== layer.text) onUpdate({ type: "custom", text: t });
            }}
          />
        </PropertyRow>
      )}
    </>
  );
}

/**
 * A color stop's row (the owner's design, 2026-12-02): "stops" labels the first; its position (empty: where the
 * browser puts it, said by the placeholder, `0%`… `100%`), then its color as a ColorChip (picked, not typed:
 * clicking opens the color picker, which sets the opacity too), its × taking the stop off, as a layer's.
 */
function StopRow({
  element,
  stop,
  index,
  placeholder,
  removable,
  onChange,
  onPlace,
  onRemove,
  onRevert,
}: {
  element: PropertyEditorProps["element"];
  stop: Stop;
  index: number;
  placeholder: string;
  removable: boolean;
  onChange(stop: Stop, gesture?: object): void;
  /** Its position typed, or stepped and the field left: set, and the stop moved to where it falls (placeStop). */
  onPlace(position: string): void;
  onRemove(): void;
  onRevert(gesture: object): void;
}) {
  // Its opacity too: the swatch is over the checkerboard.
  const shown = shownColor(element, stop.color, "");
  // Stepped (↑/↓, the wheel) since the field was focused: the stop takes its place when the field is left, not
  // while it steps (its row would jump away under the arrows). A typed value places it as it's committed.
  const stepped = useRef(false);
  return (
    <PropertyRow label={index === 0 ? "stops" : ""} class="stop-row">
      <PropertyInputText
        value={stop.position}
        label={`stop ${index + 1} position`}
        placeholder={placeholder}
        onCommit={(text) => {
          const t = stopText(text);
          const next = t ? parseValue(STOP, t) : "";
          stepped.current = false;
          if (next !== null) onPlace(next);
        }}
        onBlur={() => {
          if (!stepped.current) return;
          stepped.current = false;
          onPlace(stop.position);
        }}
        onStep={(delta, text, gesture) => {
          const from = text || (placeholder === "auto" ? "0%" : placeholder);
          const next = stepField(STOP, stopText(from), delta, "0%");
          if (!next) return;
          stepped.current = true;
          onChange({ ...stop, position: next }, gesture);
        }}
      />
      <ColorChip
        color={stop.color}
        shown={shown}
        computed={shown}
        label={`stop ${index + 1} color`}
        property="color"
        onPick={(color, gesture) => onChange({ ...stop, color }, gesture)}
        onRevert={onRevert}
        onRemove={onRemove}
        noRemove={!removable}
        removeLabel={`Remove color stop ${index + 1}`}
      />
    </PropertyRow>
  );
}

export const backgroundImageEditor: PropertyEditor = {
  id: IMAGE,
  label: "Background image",
  // The images, and each layer's own size, position and repeat (its panel's).
  properties: [IMAGE, ...LONGHANDS],
  // Tailwind's background-image classes (bg-linear-to-r…, bg-radial, bg-conic, bg-gradient-to-r (v3), bg-none), and
  // its size, position and repeat ones.
  aliases: ["bg-image", "bg-linear", "bg-radial", "bg-conic", "bg-gradient", "bg-none", ...OPTION_ALIASES],
  // Noise is only a type in its panel: searched by name, it shows this row.
  types: ["noise"],
  // Its layers' panels: the gradient types, and each layer's size, position and repeat.
  inPanel: [...LONGHANDS, "bg-linear", "bg-radial", "bg-conic", "bg-gradient", ...OPTION_ALIASES],
  component: BackgroundImageEditor,
};
