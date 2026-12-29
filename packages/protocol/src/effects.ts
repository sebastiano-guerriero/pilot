import { blurSteps, blurWorks, glassSteps, glassWorks, motionSteps, motionWorks } from "./format.ts";

/**
 * The effects Pilot has a panel for, and how to write each so Pilot reads it back: for an agent asked for one in a
 * comment, or using one in a version (docs/handoff.md, *Effects asked for in a comment*). Too long for every
 * comment's prompt, so it's a file the prompt points to in a line (EFFECTS_NAMES), read only when it's needed: the
 * agent recognizes the ask, never Pilot by its words. Glass and the blurs say here what they say in an edit's
 * prompt (format.ts). The overlay's effects.test.ts checks every example here is read back by its editor.
 */

/** What the prompt's line names. */
const EFFECTS_NAMES = "liquid glass, progressive blur, motion blur, grain or noise, smooth layered shadows, eased gradients and fades";

/** The line a comment's prompt has: what Pilot has, and where to read how. */
export function effectsLine(file: string): string {
  return `**Pilot's own effects** (${EFFECTS_NAMES}): if the comment asks for one, by any name, read \`${file}\` first and build it that way: the designer can then edit it in Pilot. Not where the project has its own, or the designer names another way.`;
}

/** The same for a \`variants\` job, whose versions are plain CSS on the page's elements. */
export function effectsLineForVariants(file: string): string {
  return `   **Pilot's own effects** (${EFFECTS_NAMES}): for a version that uses one, read \`${file}\` first and write it that way.`;
}

/** A gradient's stops eased by a sine in-out: where each goes, and how far it's mixed, in %. (The overlay's EASED curve.) */
const EASED_STOPS: ReadonlyArray<readonly [at: number, mixed: number]> = [
  [9.03, 1.97],
  [17.69, 7.41],
  [26.03, 15.63],
  [34.15, 25.93],
  [42.11, 37.62],
  [50, 50],
  [57.89, 62.38],
  [65.85, 74.07],
  [73.97, 84.38],
  [82.31, 92.59],
  [90.97, 98.03],
];

const round = (n: number) => Number(n.toFixed(3));

/** Each effect's example, as the file shows it. */
export const EFFECT_EXAMPLES = {
  noise: `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><filter id='n'><feTurbulence baseFrequency='0.8' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.2'/></svg>")`,
  shadow: "0 1px 2px -0.6px #00000004, 0 4px 8px -2.4px #00000008, 0 9px 18px -5.4px #0000000c, 0 16px 32px -9.6px #00000010",
  gradient: `linear-gradient(to bottom, #2563eb, ${EASED_STOPS.map(([at, mixed]) => `color-mix(in srgb, #f43f5e ${mixed}%, #2563eb) ${at}%`).join(", ")}, #f43f5e)`,
  mask: `linear-gradient(to bottom, black, ${EASED_STOPS.map(([at, mixed]) => `rgb(0 0 0 / ${round(1 - mixed / 100)}) ${at}%`).join(", ")}, transparent)`,
};

/** The file, as Markdown. */
export function effectsGuide(): string {
  return `${[
    "# Pilot's effects",
    "",
    "Each one below has a panel in Pilot, which shows an effect's settings only when it's written this way. Read the one you need. Write values the way the project writes its CSS (its classes, its utilities, its tokens for colors), and keep the forms below exactly.",
    "",
    "For a version (a `variants` job): only the CSS declarations count, since you edit no files. Skip the packages' steps: Pilot draws the effect on the page itself. Noise can't be used in one (no `url()`). Pictures you ask for (`look`) of a version show it without its glass, progressive blur or motion blur, so don't judge those by them.",
    "",
    "## Liquid glass",
    "",
    "For glass that bends what's behind it. A plain frosted panel (only a blur of what's behind, the same all over) is `backdrop-filter: blur()`, with no script.",
    "",
    ...glassWorks(),
    "",
    "Start from `--glass: liquid` and a translucent background color, and set only the settings the ask is about.",
    "",
    ...glassSteps(),
    "",
    "## Progressive blur",
    "",
    "For a blur that grows along a direction (a caption over a photo that blurs under it, a header that blurs what scrolls under it). The same blur all over is `backdrop-filter: blur()`.",
    "",
    ...blurWorks(),
    "",
    ...blurSteps(),
    "",
    "## Motion blur",
    "",
    "For a blur along one direction (a streak, a speed blur), on something still or moving. The same blur every way is `filter: blur()`. One only while something moves: set it in the state or the `@keyframes` that moves it.",
    "",
    ...motionWorks(),
    "",
    ...motionSteps(),
    "",
    "## Grain, noise",
    "",
    "A layer of `background-image`, this SVG as a data URI, exactly in this form:",
    "",
    "```css",
    `background-image: ${EFFECT_EXAMPLES.noise};`,
    "```",
    "",
    "Change only its numbers: `baseFrequency` is the grain (higher is finer), `values` the saturation (0 is gray, 1 is colored), the `rect`'s `opacity` how strong it is. It goes first when the element has other background layers, and fills the box: no size, position or repeat. For grain over an element's content, put it on a pseudo-element above it with `pointer-events: none`.",
    "",
    "## Smooth shadow",
    "",
    "For a soft, natural, layered shadow, when no shadow token of the project's gives it. A `box-shadow` of 2 to 10 layers, closest first, all from four numbers: how far it falls (`distance`), how soft it is (`elevation`), its color's opacity in % (`total`) and how many layers (`n`). Layer `i`, from 1 to `n`:",
    "",
    "- offset: `distance × (i/n)²` px (down; for another direction, split it between x and y)",
    "- blur: `elevation × (i/n)²` px",
    "- spread: `-0.3 ×` its blur",
    "- color: the same for every layer, at `total × 2i / (n × (n + 1))` % opacity",
    "",
    "Distance 16, elevation 32, 4 layers, black at 16%:",
    "",
    "```css",
    `box-shadow: ${EFFECT_EXAMPLES.shadow};`,
    "```",
    "",
    "## Eased gradients and fades",
    "",
    "For a gradient with no visible edge or band where it starts and ends. Between two of its stops, these 11 more, each at a position (in % of the way from the first to the second) and mixed that far into the second color:",
    "",
    EASED_STOPS.map(([at, mixed]) => `${at}%: ${mixed}%`).join(" · "),
    "",
    "Colors are mixed with `color-mix()`, in `srgb` (`in oklab` when either color is written in `oklch()`, `oklab()`, `lab()`, `lch()` or a variable):",
    "",
    "```css",
    `background-image: ${EFFECT_EXAMPLES.gradient};`,
    "```",
    "",
    "An element that fades out is a mask, black where it shows, its opacity going down by the same amounts:",
    "",
    "```css",
    `mask-image: ${EFFECT_EXAMPLES.mask};`,
    "```",
    "",
    "From 40% to 100% instead of the whole box, a stop at 50% goes at 70%.",
  ].join("\n")}\n`;
}
