import { useLayoutEffect, useRef } from "preact/hooks";
import { EMPTY_ALT, type ImageAttribute, attributeProperty, isImage } from "../../dom/attributes.ts";
import { PropertyInputText } from "../../ui/components/PropertyInputText/PropertyInputText.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { BgSwatch } from "../background/BackgroundImageEditor.tsx";
import { isMixed, MIXED } from "../declared.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";

/**
 * An image's own attributes (dom/attributes.ts), the Image section of an
 * `<img>`: **src**, the image it shows, typed or picked from the field's
 * images button (the page's images and the project's, as background-image's
 * url), previewed at the field's left as background-image's chips do;
 * **alt**, what a screen reader says for it. Not CSS: the dialog reads
 * and writes them itself (its AttributeEditor), for every width and state.
 * Emptied, src isn't a change (an image without one is broken, not gone:
 * the field shows its image again; Cmd/Ctrl+Z takes a pick back), while alt
 * is `alt=""`, the image marked decorative (typed `""` too, for an image
 * with no alt yet), shown as an empty field saying "decorative".
 * Plain rows, the look to design.
 */
function AttributeRow({
  name,
  declared,
  mixed,
  onChange,
  focusRequest,
  onReturnToSearch,
  onTabOut,
}: PropertyEditorProps & { name: ImageAttribute }) {
  const property = attributeProperty(name);
  const inputRef = useRef<HTMLInputElement>(null);
  // As the history holds it: `alt=""` is EMPTY_ALT, an empty field saying so.
  const current = declared?.[property] ?? "";
  const decorative = name === "alt" && current === EMPTY_ALT;

  // Jumped in from the search (or tabbed in from another editor): focus it, selected.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusRequest]);

  return (
    <PropertyRow label={name}>
      <PropertyInputText
        value={decorative ? "" : current}
        label={name === "src" ? "image source" : "image alt text"}
        inputRef={inputRef}
        placeholder={isMixed({ mixed }, property) ? MIXED : decorative ? "decorative" : undefined}
        images={name === "src"}
        // The image the field holds, as background-image's chips preview one (none yet, or several that differ: its icon).
        icon={name === "src" ? <BgSwatch layer={{ type: "image", url: current }} /> : undefined}
        onCommit={(text) => {
          // A url typed with its `url(…)` and quotes: the url alone, none not a change. Alt as typed, its spaces evened.
          const next = name === "src" ? urlOf(text) : altOf(text);
          if (next && next !== current) onChange(property, next);
        }}
        onSubmit={onReturnToSearch}
        onTab={(direction) => (onTabOut ? onTabOut(direction) : onReturnToSearch?.())}
      />
    </PropertyRow>
  );
}

/** Alt as typed, its spaces evened; emptied, or typed `""`, `alt=""` (EMPTY_ALT). */
function altOf(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return !t || /^(["'])\1$/.test(t) ? EMPTY_ALT : t;
}

/** A url typed with its `url(…)` and quotes: the url alone. */
function urlOf(text: string): string {
  const t = text.trim();
  const inner = /^url\(\s*(.*?)\s*\)$/is.exec(t)?.[1] ?? t;
  return inner.replace(/^(['"])(.*)\1$/s, "$2");
}

export const imageSrcEditor: PropertyEditor = {
  id: "image-src",
  label: "Image source",
  properties: [attributeProperty("src")],
  // The row's label, the attribute's name.
  aliases: ["src"],
  appliesTo: isImage,
  component: (props) => <AttributeRow {...props} name="src" />,
};

export const imageAltEditor: PropertyEditor = {
  id: "image-alt",
  label: "Alt text",
  properties: [attributeProperty("alt")],
  aliases: ["alt"],
  appliesTo: isImage,
  component: (props) => <AttributeRow {...props} name="alt" />,
};
