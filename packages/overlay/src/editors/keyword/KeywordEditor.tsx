import { useLayoutEffect, useRef } from "preact/hooks";
import { Icon, type IconName } from "../../ui/components/Icon/Icon.tsx";
import { PropertyRow } from "../../ui/components/PropertyRow/PropertyRow.tsx";
import { PropertySelect } from "../../ui/components/PropertySelect/PropertySelect.tsx";
import { declaredOf, isMixed, MIXED, resetValueOf } from "../declared.ts";
import type { PropertyEditor, PropertyEditorProps } from "../types.ts";

interface KeywordOptions {
  /** The values to offer, in menu order. */
  options: readonly string[];
  /**
   * The icon variant: an icon per value, and for "" (nothing set). A value
   * that isn't offered shows the icon of the one it stands for (SAME_AS),
   * else none (`normal`). A function, when they depend on the element's
   * other values (`follows`: a flex column's alignments).
   */
  icons?: Record<string, IconName> | ((props: PropertyEditorProps) => Record<string, IconName>);
  /** The row's label, when it isn't the property's name (overscroll-behavior → overscroll). */
  name?: string;
}

/**
 * Other names for a place that's offered: projects' CSS says `flex-end` as
 * often as `end`. Shown as written, with that place's icon, unless the icons
 * have one for it (a reversed flex row's: align/flexIcons.ts).
 */
const SAME_AS: Record<string, string> = {
  "flex-start": "start",
  "self-start": "start",
  left: "start",
  "flex-end": "end",
  "self-end": "end",
  right: "end",
  "first baseline": "baseline",
};

/**
 * A one-value editor for a keyword property (justify-content, align-items…):
 * a label and a PropertySelect, in its icon variant when `icons` is given.
 * Shows the declared value; a value set some other way that isn't offered is
 * still listed. Tab moves on to the next editor.
 */
export function KeywordEditor({
  property,
  config,
  ...props
}: PropertyEditorProps & { property: string; config: KeywordOptions }) {
  const { onChange, focusRequest, onTabOut, onReturnToSearch } = props;
  // A value only a reset gives (`box-sizing: border-box` on every element) shows dimmed, as the placeholder.
  const fromReset = resetValueOf(props, property);
  const value = fromReset ? "" : declaredOf(props, property);
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (focusRequest) ref.current?.focus();
  }, [focusRequest]);
  const icons = typeof config.icons === "function" ? config.icons(props) : config.icons;
  const name = config.name ?? property;
  return (
    <PropertyRow label={name}>
      <PropertySelect
        value={value}
        options={config.options}
        label={name}
        placeholder={isMixed(props, property) ? MIXED : fromReset || undefined}
        triggerRef={ref}
        iconFor={
          icons
            ? (v) => {
                const name = icons[v] ?? (SAME_AS[v] ? icons[SAME_AS[v]] : undefined);
                return name ? <Icon name={name} /> : null;
              }
            : undefined
        }
        onChange={(next) => next !== value && onChange(property, next)}
        onTab={(direction) => (onTabOut ? onTabOut(direction) : onReturnToSearch?.())}
      />
    </PropertyRow>
  );
}

/** Define a keyword editor for `property`. */
export function keywordEditor(
  definition: {
    property: string;
    label: string;
    aliases?: string[];
    family?: string;
    follows?: string[];
    followsParent?: string[];
  } & KeywordOptions,
): PropertyEditor {
  const { property, options, icons, name, ...rest } = definition;
  const config: KeywordOptions = { options, icons, name };
  return {
    id: property,
    properties: [property],
    component: (props: PropertyEditorProps) => <KeywordEditor {...props} property={property} config={config} />,
    ...rest,
  };
}
