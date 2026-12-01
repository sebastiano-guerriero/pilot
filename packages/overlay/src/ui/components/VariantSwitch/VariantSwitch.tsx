import { variantLetter } from "../VariantList/VariantList.tsx";

interface VariantSwitchProps {
  /** The versions' names, in order (A, B, C). */
  names: string[];
  /** The version the page shows (null: the original). */
  on: number | null;
  onShow(index: number | null): void;
}

/**
 * pilot-variants in the property dialog: while the selection has versions from a `variants` job, a compact switch
 * between the original and each version, so the designer tweaks one and switches in one place (the fields show the
 * version's values: they're Pilot's own changes). A plain look, for the owner to design.
 */
export function VariantSwitch({ names, on, onShow }: VariantSwitchProps) {
  const button = (index: number | null) => (
    <button
      key={index ?? "original"}
      type="button"
      class="variant-option"
      aria-pressed={on === index}
      title={index === null ? "Original" : `${variantLetter(index)} · ${names[index]}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onShow(index)}
    >
      {index === null ? "Original" : variantLetter(index)}
    </button>
  );
  return (
    <div class="variant-switch" role="group" aria-label="Versions">
      <span class="variant-label">Versions</span>
      {button(null)}
      {names.map((_, i) => button(i))}
    </div>
  );
}
