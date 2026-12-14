/**
 * Glass's settings: the glass script's `--glass-*` variables (packages/glass, its SETTINGS), each a number
 * with its unit, default and range. glass.test.ts checks they're the script's.
 */

export const GLASS = "--glass";

/** The value that makes an element glass (the only kind so far). */
export const LIQUID = "liquid";
/** Declared to take off glass the page sets (at a width, say): box-shadow's none. */
export const NONE = "none";
/** The panel's type select. */
export const GLASS_TYPES = [LIQUID, NONE] as const;

export interface GlassSetting {
  property: string;
  /** The row's label: the variable's name after `--glass-`, as every row's label is a CSS name. */
  label: string;
  /** What the script uses when it isn't set. */
  initial: number;
  unit: "" | "px" | "deg";
  min: number;
  max: number;
  /** How much ↑/↓, the wheel and a step of a drag move it. */
  step: number;
}

export const GLASS_SETTINGS: readonly GlassSetting[] = [
  { property: "--glass-refraction", label: "refraction", initial: 24, unit: "px", min: 0, max: 80, step: 1 },
  { property: "--glass-depth", label: "depth", initial: 16, unit: "px", min: 1, max: 80, step: 1 },
  { property: "--glass-lip", label: "lip", initial: 0, unit: "", min: 0, max: 1, step: 0.01 },
  { property: "--glass-dispersion", label: "dispersion", initial: 0, unit: "", min: 0, max: 1, step: 0.01 },
  { property: "--glass-blur", label: "blur", initial: 0, unit: "px", min: 0, max: 30, step: 0.5 },
  { property: "--glass-saturation", label: "saturation", initial: 1, unit: "", min: 0, max: 3, step: 0.05 },
  { property: "--glass-angle", label: "angle", initial: 30, unit: "deg", min: -180, max: 180, step: 1 },
  { property: "--glass-highlight", label: "highlight", initial: 0.5, unit: "", min: 0, max: 1, step: 0.01 },
  { property: "--glass-shadow", label: "shadow", initial: 0, unit: "", min: 0, max: 1, step: 0.01 },
  { property: "--glass-stroke", label: "stroke", initial: 1, unit: "px", min: 0.5, max: 4, step: 0.5 },
];

/** Every property glass writes: `--glass`, then its settings. */
export const GLASS_PROPERTIES = [GLASS, ...GLASS_SETTINGS.map((s) => s.property)];

/** Rounded to the setting's step's decimals, so a step of 0.01 doesn't leave 0.30000000000000004. */
function round(setting: GlassSetting, n: number): number {
  const decimals = (String(setting.step).split(".")[1] ?? "").length;
  return Number(n.toFixed(decimals));
}

/** Within the setting's range, rounded. */
export function clampSetting(setting: GlassSetting, n: number): number {
  return round(setting, Math.min(setting.max, Math.max(setting.min, n)));
}

/** The CSS for a number: `24px`, `0.5`, `-60deg`. */
export function settingValue(setting: GlassSetting, n: number): string {
  return `${round(setting, n)}${setting.unit}`;
}

/**
 * The number in a setting's text, or null: a bare number, or one in the setting's unit (`24`, `24px`; an
 * angle in any angle unit, `0.25turn`). Out of range is brought in.
 */
export function parseSetting(setting: GlassSetting, text: string): number | null {
  const t = text.trim().toLowerCase();
  if (/^-?\d*\.?\d+$/.test(t)) return clampSetting(setting, Number(t));
  if (setting.unit === "px") {
    const m = /^(-?\d*\.?\d+)px$/.exec(t);
    return m ? clampSetting(setting, Number(m[1])) : null;
  }
  if (setting.unit === "deg") {
    const m = /^(-?\d*\.?\d+)(deg|turn|rad|grad)$/.exec(t);
    if (!m) return null;
    const n = Number(m[1]);
    const deg = m[2] === "deg" ? n : m[2] === "turn" ? n * 360 : m[2] === "rad" ? (n * 180) / Math.PI : n * 0.9;
    return clampSetting(setting, deg);
  }
  return null;
}
