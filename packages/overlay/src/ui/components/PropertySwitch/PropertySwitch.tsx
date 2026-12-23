import { useRef } from "preact/hooks";

interface PropertySwitchProps<T extends string> {
  /** In order, left to right. */
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  /** What it chooses, for screen readers. */
  label: string;
  onChange(value: T): void;
}

/**
 * Two (or few) versions of the same thing, side by side in a row's value area, the current one raised (the owner's
 * design, 2026-12-23, for a blur's Uniform and Progressive). A radio group: one Tab stop, ←/→ move and pick.
 */
export function PropertySwitch<T extends string>({ options, value, label, onChange }: PropertySwitchProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (by: number) => {
    const at = options.findIndex((o) => o.value === value);
    const next = (at + by + options.length) % options.length;
    const option = options[next];
    if (!option || option.value === value) return;
    onChange(option.value);
    ref.current?.querySelectorAll("button")[next]?.focus();
  };
  return (
    <div
      class="property-switch"
      role="radiogroup"
      aria-label={label}
      ref={ref}
      onKeyDown={(e) => {
        const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        move(by);
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          class={o.value === value ? "field-box" : undefined}
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
