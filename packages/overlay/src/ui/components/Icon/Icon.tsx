import type { JSX } from "preact";

/** A box of content in a layout icon, in px. */
type Item = { x: number; y: number; w?: number; h?: number };

/** The icons' frame (the owner's, 2026-11-28): a 12×12 box with rounded corners, drawn as a 1px line. */
const ROUNDED_FRAME =
  "M2.5 11.5H9.5C10.6046 11.5 11.5 10.6046 11.5 9.5V2.5C11.5 1.39543 10.6046 0.5 9.5 0.5L2.5 0.5C1.39543 0.5 0.5 1.39543 0.5 2.5V9.5C0.5 10.6046 1.39543 11.5 2.5 11.5Z";

/** The rounded frame's outside, as a shape (0 to 12, the same corners): mask-custom's fade, margin-all's ring. */
const ROUNDED_SQUARE =
  "M0 2.5C0 1.11929 1.11929 0 2.5 0H9.5C10.8807 0 12 1.11929 12 2.5V9.5C12 10.8807 10.8807 12 9.5 12H2.5C1.11929 12 0 10.8807 0 9.5V2.5Z";

/** An outer shadow under the rounded frame (the owner's shadow-outer and shadow-custom): an ellipse below it, around its bottom corners. */
const SHADOW_BELOW =
  "M10.9209 11.5547C11.2911 11.6892 11.5 11.8394 11.5 12C11.5 12.5523 9.03757 13 6 13C2.96243 13 0.5 12.5523 0.5 12C0.5 11.8395 0.708467 11.6891 1.07812 11.5547C1.48196 11.8347 1.97138 12 2.5 12H9.5C10.0283 12 10.5172 11.8344 10.9209 11.5547Z";

/** The rounded square turned 45° (the owner's rotate-all and rotate-z), corner to corner across the icon. */
const ROTATED_SQUARE =
  "M11.0454 4.58578L7.41421 0.954558C6.63316 0.173509 5.36683 0.17351 4.58579 0.954558L0.954566 4.58578C0.173518 5.36683 0.173518 6.63316 0.954567 7.41421L4.58579 11.0454C5.36683 11.8265 6.63317 11.8265 7.41421 11.0454L11.0454 7.4142C11.8265 6.63316 11.8265 5.36683 11.0454 4.58578Z";

/**
 * A layout icon: the container (the rounded frame, a 1px line at 20%, the owner's, 2026-11-28) and accent items
 * where the content goes, flush on its edges where they reach them (justify's, align's, flex-wrap's,
 * object-position's…). Colors are tokens, not currentColor: the design uses two.
 */
const rounded = (items: Item[], fill = "var(--plt-color-accent)") => ({
  size: 12,
  body: (
    <>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      {items.map(({ x, y, w = 2, h = 2 }) => (
        <rect key={`${x},${y},${w},${h}`} x={x} y={y} width={w} height={h} fill={fill} />
      ))}
    </>
  ),
});

/**
 * object-fit's icons: the picture (accent) cut to the rounded frame's shape, so it never shows past its
 * corners, and the frame over it.
 */
const fitted = (picture: JSX.Element) => ({
  size: 12,
  body: (
    <>
      <clipPath id="plt-rounded-clip">
        <path d={ROUNDED_SQUARE} />
      </clipPath>
      <g clip-path="url(#plt-rounded-clip)" fill="var(--plt-color-accent)">
        {picture}
      </g>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
    </>
  ),
});

/** A box's sides as 2px bars flush on the frame's edges (margin's icons). */
const BARS = {
  top: { x: 0, y: 0, w: 12, h: 2 },
  right: { x: 10, y: 0, w: 2, h: 12 },
  bottom: { x: 0, y: 10, w: 12, h: 2 },
  left: { x: 0, y: 0, w: 2, h: 12 },
} as const;

/**
 * A border's side (the owner's `border-top`, 2026-11-28; the others turn it): the rounded frame's other three sides
 * dimmed, open where the side is, and that side a straight line in the accent, corner to corner.
 */
const BORDER_TURNS = { top: 0, right: 90, bottom: 180, left: 270 } as const;
const borders = (side: keyof typeof BORDER_TURNS) => ({
  size: 12,
  body: (
    <g transform={BORDER_TURNS[side] ? `rotate(${BORDER_TURNS[side]} 6 6)` : undefined} stroke-linecap="round">
      <path
        opacity="0.2"
        d="M0.5 2.5V9.5C0.5 10.6046 1.39543 11.5 2.5 11.5H9.5C10.6046 11.5 11.5 10.6046 11.5 9.5V2.5"
        stroke="var(--plt-color-contrast-high)"
      />
      <path d="M0.5 0.5H11.5" stroke="var(--plt-color-accent)" />
    </g>
  ),
});

/**
 * Padding's icons (the owner's, 2026-11-28): the mask types' rounded frame, and inside it the padded sides in the
 * accent. `padding-all` and `padding-top` are the owner's; right, bottom and left turn the top's bar.
 */
const PADDING_ALL =
  "M3 9H9V3H3V9ZM11 9.5L10.9922 9.65332C10.9205 10.3593 10.3593 10.9205 9.65332 10.9922L9.5 11H2.5L2.34668 10.9922C1.64069 10.9205 1.07949 10.3593 1.00781 9.65332L1 9.5V2.5C1 1.67157 1.67157 1 2.5 1H9.5C10.3284 1 11 1.67157 11 2.5V9.5Z";
const PADDING_TOP = "M1 2.5C1 1.67157 1.67157 1 2.5 1H9.5C10.3284 1 11 1.67157 11 2.5V3H1V2.5Z";
const PADDING_TURNS = { top: 0, right: 90, bottom: 180, left: 270 } as const;
const paddingSide = (side: keyof typeof PADDING_TURNS) => ({
  size: 12,
  body: (
    <>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      <path
        d={PADDING_TOP}
        transform={PADDING_TURNS[side] ? `rotate(${PADDING_TURNS[side]} 6 6)` : undefined}
        fill="var(--plt-color-accent)"
      />
    </>
  ),
});

/**
 * A mask direction icon: the fade's way as accent arrows, under the mask
 * types' rounded frame (the owner's: the frame drawn last). To right and to
 * top right are the owner's (the rounded frame, 2026-11-28); the other sides
 * and corners turn them. Both edges of an axis (left and right, the owner's
 * arrows from before) take the same frame, turned for top and bottom.
 */
const turned = (deg: number, body: JSX.Element) => ({
  size: 12,
  body: (
    <>
      <g transform={deg ? `rotate(${deg} 6 6)` : undefined} stroke="var(--plt-color-accent)" stroke-linecap="round" stroke-linejoin="round">
        {body}
      </g>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
    </>
  ),
});
const SIDE_ARROW = (
  <>
    <path d="M2.5 6H9.5" />
    <path d="M7.5 4L9.5 6L7.5 8" />
  </>
);
const CORNER_ARROW = (
  <>
    <path d="M2.52148 9.4763L9.22123 2.77655" />
    <path d="M6.62866 2.54285H9.45709V5.37127" />
  </>
);
const AXIS_ARROWS = (
  <>
    <path d="M2.5 6H9.5" />
    <path d="M7.5 4L9.5 6L7.5 8" />
    <path d="M4.5 4L2.5 6L4.5 8" />
  </>
);

/**
 * A margin side icon: the element, a box (contrast-high at 20%) in the
 * middle, and an accent bar (2px) along each side it stands for, on the
 * icon's outer edge: the space around the box. Top is designed; right,
 * bottom and left are derived from it (all four is its own, rounded).
 */
const MARGIN_BOX = "M9 3V9H3V3H9ZM4 8H8V4H4V8Z";
const margins = (...names: Array<keyof typeof BARS>) => ({
  size: 12,
  body: (
    <>
      {names.map((n) => {
        const { x, y, w, h } = BARS[n];
        return <rect key={n} x={x} y={y} width={w} height={h} fill="var(--plt-color-accent)" />;
      })}
      <path d={MARGIN_BOX} fill="var(--plt-color-contrast-high)" fill-opacity="0.2" />
    </>
  ),
});

/**
 * An inset icon: the mask types' rounded frame (a 1px line, the owner's, 2026-11-28), and an accent bar (2px) from
 * the side it stands for to the center, over the frame's edge. Top is designed; the other sides rotate it.
 */
const INSET_BARS = {
  top: { x: 5, y: 0, w: 2, h: 6 },
  right: { x: 6, y: 5, w: 6, h: 2 },
  bottom: { x: 5, y: 6, w: 2, h: 6 },
  left: { x: 0, y: 5, w: 6, h: 2 },
} as const;
const insets = (...names: Array<keyof typeof INSET_BARS>) => ({
  size: 12,
  body: (
    <>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      {names.map((n) => {
        const { x, y, w, h } = INSET_BARS[n];
        return <rect key={n} x={x} y={y} width={w} height={h} fill="var(--plt-color-accent)" />;
      })}
    </>
  ),
});

/**
 * A gap icon: the cells (contrast-high at 20%, 1px rounded corners: the owner's, 2026-11-28) on either side of each gap,
 * and an accent bar (2px) through the middle for each gap it stands for: a
 * horizontal one for the gap between rows (gap-y), a vertical one for the
 * gap between columns (gap-x). Both and the row gap are designed; the column
 * gap rotates the row gap.
 */
type Rect = { x: number; y: number; w: number; h: number };
const GAP_ICONS = {
  all: {
    cells: [
      { x: 0, y: 0, w: 4, h: 4 },
      { x: 8, y: 0, w: 4, h: 4 },
      { x: 0, y: 8, w: 4, h: 4 },
      { x: 8, y: 8, w: 4, h: 4 },
    ],
    bars: [
      { x: 5, y: 0, w: 2, h: 12 },
      { x: 0, y: 5, w: 12, h: 2 },
    ],
  },
  row: {
    cells: [
      { x: 0, y: 0, w: 12, h: 4 },
      { x: 0, y: 8, w: 12, h: 4 },
    ],
    bars: [{ x: 0, y: 5, w: 12, h: 2 }],
  },
  column: {
    cells: [
      { x: 0, y: 0, w: 4, h: 12 },
      { x: 8, y: 0, w: 4, h: 12 },
    ],
    bars: [{ x: 5, y: 0, w: 2, h: 12 }],
  },
} satisfies Record<string, { cells: Rect[]; bars: Rect[] }>;
const gap = (kind: keyof typeof GAP_ICONS) => ({
  size: 12,
  body: (
    <>
      {GAP_ICONS[kind].cells.map(({ x, y, w, h }) => (
        <rect key={`${x},${y}`} x={x} y={y} width={w} height={h} rx={1} fill="var(--plt-color-contrast-high)" fill-opacity="0.2" />
      ))}
      {GAP_ICONS[kind].bars.map(({ x, y, w, h }) => (
        <rect key={`${x},${y},${w}`} x={x} y={y} width={w} height={h} fill="var(--plt-color-accent)" />
      ))}
    </>
  ),
});

/**
 * flex-wrap: no-wrap is three items (3px) in one row running out of a frame
 * that's open on the right; wrap is the closed frame with the third item
 * moved down to a second line; wrap-reverse is wrap flipped (the second line
 * above the first).
 */
/** no-wrap's frame (the owner's, 2026-11-28): the rounded frame, open on the right between 3 and 9. */
const NOWRAP_FRAME =
  "M9.5 0C10.8807 0 12 1.11929 12 2.5V3H11V2.5C11 1.67157 10.3284 1 9.5 1H2.5C1.67157 1 1 1.67157 1 2.5V9.5C1 10.3284 1.67157 11 2.5 11H9.5C10.3284 11 11 10.3284 11 9.5V9H12V9.5C12 10.8807 10.8807 12 9.5 12H2.5C1.11929 12 0 10.8807 0 9.5V2.5C0 1.11929 1.11929 0 2.5 0H9.5Z";
const item3 = (x: number, y: number) => ({ x, y, w: 3, h: 3 });

/**
 * flex-direction: three items (accent, fading to 66% and 33% in the order
 * they run) and an arrow (contrast-high at 50%) along the main axis. Row and
 * column are designed; their reverses mirror them (items from the other end,
 * the arrow pointing back).
 */
type Box = { x: number; y: number; w: number; h: number };
const direction = (items: [Box, Box, Box], line: string, head: string) => ({
  size: 12,
  body: (
    <>
      {items.map(({ x, y, w, h }, i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill="var(--plt-color-accent)" opacity={[1, 0.66, 0.33][i]} />
      ))}
      <g opacity="0.5" stroke="var(--plt-color-contrast-high)" stroke-linecap="round" stroke-linejoin="round">
        <path d={line} />
        <path d={head} />
      </g>
    </>
  ),
});

/**
 * text-align: the rounded frame (a 1px line at 20%), and three lines of text (accent, 1px, round caps):
 * two full ones and a short one in the middle, placed by the alignment
 * (`middle`: its x from–to). Center and justify are designed; left and right
 * move the short line to that side.
 */
const textAlign = (middle: [number, number]) => ({
  size: 12,
  body: (
    <>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      <g stroke="var(--plt-color-accent)" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2.5 3.5H9.5" />
        <path d={`M${middle[0]} 6H${middle[1]}`} />
        <path d="M2.5 8.5H9.5" />
      </g>
    </>
  ),
});

/** justify-content: two items in a row, at `xs` (vertically centered). */
const justify = (xs: [number, number]) => rounded(xs.map((x) => ({ x, y: 5 })));

/** align-content: justify-content turned a quarter: two items in a column, at `ys` (horizontally centered). */
const alignContent = (ys: [number, number], h = 2) => rounded(ys.map((y) => ({ x: 5, y, h })));

/**
 * justify-items: align-items turned a quarter: a short item (2px) and a wide
 * one (4px) one above the other, at `x` (short) and `wideX` (wide).
 */
const justifyItems = (x: number, wideX: number, w = 2, wideW = 4) =>
  rounded([
    { x, y: 3.5, w },
    { x: wideX, y: 6.5, w: wideW },
  ]);

/** align-self: align-items' tall item alone, at `y` (`fill`: auto's is contrast-low). */
const alignSelf = (y: number, h = 4, fill?: string) => rounded([{ x: 5, y, h }], fill);

/** justify-self: justify-items' wide item alone, at `x` (`fill`: auto's is contrast-low). */
const justifySelf = (x: number, w = 4, fill?: string) => rounded([{ x, y: 5, w }], fill);

/** The self icons' auto: the centered item, in contrast-low (follows the parent). */
const AUTO_FILL = "var(--plt-color-contrast-low)";

/**
 * align-items: a short item (2px) and a tall one (4px) side by side, at `y`
 * (short) and `tallY` (tall). Stretch makes both full height.
 */
const align = (y: number, tallY: number, h = 2, tallH = 4) =>
  rounded([
    { x: 3.5, y, h },
    { x: 6.5, y: tallY, h: tallH },
  ]);

/**
 * object-position: a 2px box at `x`, `y` inside the frame (top left is the
 * designed icon: 1px in from the frame; the others are on the same 3×3 grid).
 */
const objectAt = (x: 2 | 5 | 8, y: 2 | 5 | 8) => rounded([{ x, y }]);

/**
 * border-radius's corners (the owner's, 2026-11-28): the mask types' rounded frame (a 1px line), and over it, in
 * the accent, the rounded line of each corner given. Every corner is the owner's; each alone is one of them.
 */
const CORNER_PATHS = {
  "top-left": "M5 0.5L2.5 0.5C1.39543 0.5 0.5 1.39543 0.5 2.5V5",
  "top-right": "M7 0.5L9.5 0.5C10.6046 0.5 11.5 1.39543 11.5 2.5V5",
  "bottom-right": "M7 11.5L9.5 11.5C10.6046 11.5 11.5 10.6046 11.5 9.5V7",
  "bottom-left": "M5 11.5L2.5 11.5C1.39543 11.5 0.5 10.6046 0.5 9.5V7",
} as const;
const corners = (which: Array<keyof typeof CORNER_PATHS>) => ({
  size: 12,
  body: (
    <>
      <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      {which.map((c) => (
        <path key={c} d={CORNER_PATHS[c]} stroke="var(--plt-color-accent)" />
      ))}
    </>
  ),
});

/**
 * text-transform's icons: their letters, set in Geist (Pilot's font), one size for all (the owner's call,
 * 2026-11-25; before, drawn paths, each its own size). 8.5px at 500 is the most "AG", the widest, takes in
 * the 12px: 11.6px. One baseline, the capitals' middle on the icon's: so "ag" sits as lower case does.
 */
const caseLetters = (text: string, color: string) => ({
  size: 12,
  body: (
    <text x="6" y="9.1" text-anchor="middle" style={{ fill: color, fontFamily: "var(--plt-font-main)", fontSize: "8.5px", fontWeight: 500 }}>
      {text}
    </text>
  ),
});

/**
 * Transform's type icon (the owner's, rounded 2026-11-29), in one color: custom's contrast-high, default's
 * accent. Three nested squares from the bottom left, each with its own rounded corners.
 */
function transformType(color: string) {
  return {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" width="12" height="12" rx="2.5" fill={color} />
        <rect opacity="0.6" y="4" width="8" height="8" rx="2" fill={color} />
        <rect y="8" width="4" height="4" rx="1.25" fill={color} />
      </>
    ),
  };
}

/**
 * Pilot's icons. Single-color ones are drawn in `currentColor`, so they take
 * the color of the text around them; multi-color ones (the layout icons)
 * use tokens. Each has its own size (its viewBox, in px). Add new ones here.
 */
export const ICONS = {
  "chevron-down": {
    size: 8,
    body: <path d="M2 3.5L4 5.5L6 3.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" />,
  },
  check: {
    size: 8,
    body: <path d="M1.5 4L3.25 6L6.5 1.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" />,
  },
  // Closing a panel (the DOM tree): an ×.
  close: {
    size: 8,
    body: (
      <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <path d="M7 7L1 1" />
        <path d="M1 7L7 1" />
      </g>
    ),
  },
  // A pill's remove button: a small ×.
  "close-small": {
    size: 8,
    body: (
      <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2 6L6 2" />
        <path d="M6 6L2 2" />
      </g>
    ),
  },
  // Show in DOM, on the selection: `< >`.
  code: {
    size: 12,
    body: (
      <g fill="currentColor">
        <path d="M7.81078 10.1891C7.61878 10.1891 7.42679 10.1161 7.28079 9.96908C6.98779 9.67608 6.98779 9.20108 7.28079 8.90808L10.1898 5.99908L7.28079 3.09008C6.98779 2.79708 6.98779 2.32208 7.28079 2.02908C7.57379 1.73608 8.04879 1.73608 8.34179 2.02908L11.7808 5.46808C12.0738 5.76108 12.0738 6.23608 11.7808 6.52908L8.34179 9.96808C8.19579 10.1141 8.00378 10.1881 7.81178 10.1881L7.81078 10.1891Z" />
        <path d="M4.18924 10.1891C3.99724 10.1891 3.80524 10.1161 3.65924 9.96905L0.220238 6.53005C-0.0727617 6.23705 -0.0727617 5.76205 0.220238 5.46905L3.65924 2.03005C3.95224 1.73705 4.42724 1.73705 4.72024 2.03005C5.01324 2.32305 5.01324 2.79805 4.72024 3.09105L1.81124 6.00005L4.72024 8.90905C5.01324 9.20205 5.01324 9.67705 4.72024 9.97005C4.57424 10.1161 4.38224 10.1901 4.19024 10.1901L4.18924 10.1891Z" />
      </g>
    ),
  },
  // Select similar, on the selection: a circle and its copy, with a plus (Nucleo UI circle-copy-plus).
  similar: {
    size: 12,
    body: (
      <g fill="currentColor">
        <path d="M0 4.5C0 2.01479 2.01479 0 4.5 0C5.3911 0 6.21114 0.267354 6.90137 0.704102C7.25124 0.925631 7.35523 1.38929 7.13379 1.73926C6.91227 2.08916 6.44861 2.19313 6.09863 1.97168C5.62893 1.67454 5.08478 1.5 4.5 1.5C2.84321 1.5 1.5 2.84321 1.5 4.5C1.5 5.08465 1.67434 5.63 1.97168 6.09863C2.19307 6.44816 2.08941 6.91088 1.74023 7.13281C1.39048 7.35473 0.926991 7.25112 0.705078 6.90137C0.266472 6.21003 0 5.38929 0 4.5Z" />
        <path d="M7.5 3C9.98528 3 12 5.01472 12 7.5C12 9.98528 9.98528 12 7.5 12C5.01472 12 3 9.98528 3 7.5C3 5.01472 5.01472 3 7.5 3ZM7.53906 5C7.12485 5 6.78906 5.33579 6.78906 5.75V6.75H5.78906C5.37502 6.7502 5.03906 7.08591 5.03906 7.5C5.03906 7.91409 5.37502 8.2498 5.78906 8.25H6.78906V9.25C6.78926 9.66404 7.12497 10 7.53906 10C7.95315 10 8.28886 9.66404 8.28906 9.25V8.25H9.28906C9.70328 8.25 10.0391 7.91421 10.0391 7.5C10.0391 7.08579 9.70328 6.75 9.28906 6.75H8.28906V5.75C8.28906 5.33579 7.95328 5 7.53906 5Z" />
      </g>
    ),
  },
  // Something's stuck, on an element's corner (in place of a job's loader): a triangle with an exclamation mark cut out (Nucleo UI triangle-warning).
  warning: {
    size: 12,
    body: (
      <path
        fill="currentColor"
        d="m11.704,7.687L7.915,1.11C7.516.417,6.8.003,6,.003s-1.516.414-1.914,1.107L.296,7.687c-.399.692-.398,1.518,0,2.209s1.115,1.104,1.914,1.104h7.578c.799,0,1.515-.413,1.914-1.104s.4-1.518,0-2.209ZM5.25,3.5c0-.414.336-.75.75-.75s.75.336.75.75v2.75c0,.414-.336.75-.75.75s-.75-.336-.75-.75v-2.75Zm.75,6c-.482,0-.875-.393-.875-.875s.393-.875.875-.875.875.393.875.875-.393.875-.875.875Z"
      />
    ),
  },
  // Make responsive, on the selection: a window with a two-way arrow below it.
  responsive: {
    size: 12,
    body: (
      <>
        <path d="M3.25 4.5C3.66421 4.5 4 4.16421 4 3.75C4 3.33579 3.66421 3 3.25 3C2.83579 3 2.5 3.33579 2.5 3.75C2.5 4.16421 2.83579 4.5 3.25 4.5Z" fill="currentColor" />
        <path d="M5.75 4.5C6.16421 4.5 6.5 4.16421 6.5 3.75C6.5 3.33579 6.16421 3 5.75 3C5.33579 3 5 3.33579 5 3.75C5 4.16421 5.33579 4.5 5.75 4.5Z" fill="currentColor" />
        <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M0.75 9.25H11.25" />
          <path d="M2.5 7.5L0.75 9.25L2.5 11" />
          <path d="M9.5 7.5L11.25 9.25L9.5 11" />
          <path d="M11.25 5.5V3.25C11.25 2.14543 10.3546 1.25 9.25 1.25H2.75C1.64543 1.25 0.75 2.14543 0.75 3.25V5.5" />
        </g>
      </>
    ),
  },
  // An unresolved comment thread, on the element's corner (SelectionActions): a speech bubble.
  thread: {
    size: 12,
    body: (
      <path
        d="M1 6V10C1 10.5523 1.44772 11 2 11H6C8.76142 11 11 8.76142 11 6C11 3.23858 8.76142 1 6 1C3.23858 1 1 3.23858 1 6Z"
        fill="currentColor"
        stroke="currentColor"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    ),
  },
  // Cancelling a job, on its loader's hover (Nucleo UI, xmark, outline, 12px). Not `close`: the thinner × stays where it is.
  xmark: {
    size: 12,
    body: (
      <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="2.25" y1="9.75" x2="9.75" y2="2.25" />
        <line x1="9.75" y1="9.75" x2="2.25" y2="2.25" />
      </g>
    ),
  },
  // A field's variables (the page's tokens), on its right edge (Nucleo UI, nut-2, filled, 12px, drawn at 8px).
  variable: {
    size: 8,
    body: (
      <path
        transform="scale(0.6666667)"
        d="M4.82227 0.316291C5.55065 -0.105404 6.44938 -0.105457 7.17773 0.316291L10.377 2.16883C11.0715 2.57118 11.499 3.31343 11.499 4.1161V7.88563C11.499 8.68827 11.0715 9.43057 10.377 9.83289L7.17773 11.6854C6.44941 12.1071 5.55062 12.1071 4.82227 11.6854L1.62305 9.83289C0.928242 9.43064 0.500041 8.68847 0.5 7.88563V4.1161C0.5 3.31323 0.928238 2.57111 1.62305 2.16883L4.82227 0.316291ZM6 4.00086C4.89543 4.00086 4 4.89629 4 6.00086C4.00006 7.10538 4.89547 8.00086 6 8.00086C7.10453 8.00086 7.99994 7.10538 8 6.00086C8 4.89629 7.10457 4.00086 6 4.00086Z"
        fill="currentColor"
      />
    ),
  },
  // A url field's images list button (image src, background-image's url): four rounded squares, the owner's.
  images: {
    size: 8,
    body: (
      <>
        <path d="M2.275 0H1.225C0.548451 0 0 0.548451 0 1.225V2.275C0 2.95155 0.548451 3.5 1.225 3.5H2.275C2.95155 3.5 3.5 2.95155 3.5 2.275V1.225C3.5 0.548451 2.95155 0 2.275 0Z" fill="currentColor" />
        <path d="M2.275 4.5H1.225C0.548451 4.5 0 5.04845 0 5.725V6.775C0 7.45155 0.548451 8 1.225 8H2.275C2.95155 8 3.5 7.45155 3.5 6.775V5.725C3.5 5.04845 2.95155 4.5 2.275 4.5Z" fill="currentColor" />
        <path d="M6.775 0H5.725C5.04845 0 4.5 0.548451 4.5 1.225V2.275C4.5 2.95155 5.04845 3.5 5.725 3.5H6.775C7.45155 3.5 8 2.95155 8 2.275V1.225C8 0.548451 7.45155 0 6.775 0Z" fill="currentColor" />
        <path d="M6.775 4.5H5.725C5.04845 4.5 4.5 5.04845 4.5 5.725V6.775C4.5 7.45155 5.04845 8 5.725 8H6.775C7.45155 8 8 7.45155 8 6.775V5.725C8 5.04845 7.45155 4.5 6.775 4.5Z" fill="currentColor" />
      </>
    ),
  },
  // Stopping the thread's job, next to send (Nucleo UI, media-stop, filled, 12px).
  stop: {
    size: 12,
    body: (
      <path
        d="M3.75 11C2.23122 11 1 9.76878 1 8.25V3.75C1 2.23122 2.23122 1 3.75 1L8.25 1C9.76878 1 11 2.23122 11 3.75V8.25C11 9.76878 9.76878 11 8.25 11H3.75Z"
        fill="currentColor"
      />
    ),
  },
  // The comment box (Nucleo UI, outline, 12px): attach (paperclip), send (arrow-up).
  attach: {
    size: 12,
    body: (
      <path
        d="m4.75,3.75v3.75c0,.69.56,1.25,1.25,1.25h0c.69,0,1.25-.56,1.25-1.25V3.25c0-1.381-1.119-2.5-2.5-2.5h0c-1.381,0-2.5,1.119-2.5,2.5v4.25c0,2.071,1.679,3.75,3.75,3.75h0c2.071,0,3.75-1.679,3.75-3.75v-3.75"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    ),
  },
  "arrow-up": {
    size: 12,
    body: (
      <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 11V1.25" />
        <path d="M9.25 4.25L6 1L2.75 4.25" />
      </g>
    ),
  },
  // Files dragged over the comment box (Nucleo UI paperclip-plus, outline, 18px): the clip in the text's color, the plus in the accent.
  "attach-add": {
    size: 18,
    body: (
      <g stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M13.75 1.75V6.75M16.25 4.25H11.25" stroke="var(--plt-color-accent)" />
        <path
          d="M5.75,5v6.75c0,.828,.672,1.5,1.5,1.5h0c.828,0,1.5-.672,1.5-1.5V4.75c0-1.657-1.343-3-3-3h0c-1.657,0-3,1.343-3,3v7c0,2.485,2.015,4.5,4.5,4.5h0c2.485,0,4.5-2.015,4.5-4.5v-3"
          stroke="currentColor"
        />
      </g>
    ),
  },
  // Mark as solved, in the comment box: a check (8px).
  solved: {
    size: 8,
    body: <path d="M1 4.8203L2.59198 7L7 1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />,
  },
  // Discard changes, in Send's right-click menu: an × beside `solved`'s check, at its size and stroke (8px, 1.5).
  // Drawn here, not the owner's: 1.5 in from each side, so it reads as large as the check (wider at its ends).
  "xmark-small": {
    size: 8,
    body: (
      <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <line x1="1.5" y1="1.5" x2="6.5" y2="6.5" />
        <line x1="6.5" y1="1.5" x2="1.5" y2="6.5" />
      </g>
    ),
  },
  // The dialog's drag strip: three dots in a row (10×2).
  grip: {
    size: [10, 2],
    body: (
      <>
        {[1, 5, 9].map((cx) => (
          <circle key={cx} cx={cx} cy={1} r={1} fill="currentColor" />
        ))}
      </>
    ),
  },
  // Toolbar (Nucleo UI, filled, 18px): Send (circle-arrow-up), jobs in progress (loader-4), quit (power-off).
  // Select: the owner's (2026-12-17), a frame's top and left edges with their corner dots, and the cursor.
  select: {
    size: 18,
    body: (
      <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="3.25" cy="14.75" r="1.5" fill="currentColor" />
        <circle cx="3.25" cy="3.25" r="1.5" fill="currentColor" />
        <circle cx="14.75" cy="3.25" r="1.5" fill="currentColor" />
        <path d="M3.25 3.75V14.25" fill="none" />
        <path d="M14.25 3.25H4.75" fill="none" />
        <path
          d="M10.1842 9.77022L17.0382 12.2742C17.3272 12.3802 17.3182 12.7912 17.0262 12.8852L13.8892 13.8892L12.8852 17.0262C12.7912 17.3192 12.3802 17.3272 12.2742 17.0382L9.77022 10.1842C9.67622 9.92622 9.92622 9.67622 10.1842 9.77022Z"
          fill="currentColor"
        />
      </g>
    ),
  },
  // Toolbar (Nucleo UI msg-2, filled, 18px): the Comment tool.
  comment: {
    size: 18,
    body: (
      <path
        d="m9.1875,1.502c-1.9824-.0537-3.8535.7026-5.3003,2.1143-1.5171,1.4805-2.3872,3.5483-2.3872,5.6729v4.9609c0,1.2407,1.0078,2.25,2.2471,2.25h4.4766c2.4365,0,4.6426-.8862,6.2129-2.4951,1.377-1.4111,2.1089-3.2554,2.0615-5.1929-.0991-4.0005-3.3101-7.2114-7.3105-7.3101Z"
        fill="currentColor"
      />
    ),
  },
  send: {
    size: 18,
    body: (
      <path
        d="M9,1C4.589,1,1,4.589,1,9s3.589,8,8,8,8-3.589,8-8S13.411,1,9,1Zm3.03,7.78c-.146,.146-.338,.22-.53,.22s-.384-.073-.53-.22l-1.22-1.22v4.689c0,.414-.336,.75-.75,.75s-.75-.336-.75-.75V7.561l-1.22,1.22c-.293,.293-.768,.293-1.061,0s-.293-.768,0-1.061l2.5-2.5c.293-.293,.768-.293,1.061,0l2.5,2.5c.293,.293,.293,.768,0,1.061Z"
        fill="currentColor"
      />
    ),
  },
  /** Nucleo UI loader-4, filled, 12px: a job on the selected element (SelectionActions). */
  busy: {
    size: 12,
    body: (
      <g fill="currentColor">
        <path d="M7.25 1.25C7.25 1.94036 6.69036 2.5 6 2.5C5.30964 2.5 4.75 1.94036 4.75 1.25C4.75 0.559644 5.30964 0 6 0C6.69036 0 7.25 0.559644 7.25 1.25Z" />
        <path opacity="0.5" d="M7.25 10.75C7.25 11.4404 6.69036 12 6 12C5.30964 12 4.75 11.4404 4.75 10.75C4.75 10.0596 5.30964 9.5 6 9.5C6.69036 9.5 7.25 10.0596 7.25 10.75Z" />
        <path opacity="0.75" d="M10.75 7.25C10.0596 7.25 9.5 6.69036 9.5 6C9.5 5.30964 10.0596 4.75 10.75 4.75C11.4404 4.75 12 5.30964 12 6C12 6.69036 11.4404 7.25 10.75 7.25Z" />
        <path opacity="0.25" d="M1.25 7.25C0.559644 7.25 0 6.69036 0 6C0 5.30964 0.559644 4.75 1.25 4.75C1.94036 4.75 2.5 5.30964 2.5 6C2.5 6.69036 1.94036 7.25 1.25 7.25Z" />
        <path opacity="0.13" d="M3.52519 1.75736C4.01334 2.24551 4.01334 3.03697 3.52519 3.52513C3.03703 4.01328 2.24557 4.01328 1.75742 3.52513C1.26926 3.03697 1.26926 2.24551 1.75742 1.75736C2.24557 1.2692 3.03703 1.2692 3.52519 1.75736Z" />
        <path opacity="0.63" d="M10.2425 8.47487C10.7306 8.96303 10.7306 9.75449 10.2425 10.2426C9.75432 10.7308 8.96286 10.7308 8.4747 10.2426C7.98655 9.75449 7.98655 8.96303 8.4747 8.47487C8.96286 7.98672 9.75432 7.98672 10.2425 8.47487Z" />
        <path opacity="0.88" d="M10.2428 3.52512C9.75461 4.01328 8.96316 4.01328 8.475 3.52512C7.98685 3.03697 7.98685 2.24551 8.475 1.75736C8.96316 1.2692 9.75461 1.2692 10.2428 1.75736C10.7309 2.24551 10.7309 3.03697 10.2428 3.52512Z" />
        <path opacity="0.38" d="M3.525 10.2426C3.03684 10.7308 2.24539 10.7308 1.75723 10.2426C1.26907 9.75448 1.26907 8.96303 1.75723 8.47487C2.24539 7.98672 3.03684 7.98672 3.525 8.47487C4.01315 8.96303 4.01315 9.75448 3.525 10.2426Z" />
      </g>
    ),
  },
  // The jobs button: an agent coding (Nucleo UI ai-developer, filled, 18px),
  // animated in Toolbar.css. The eyes are holes, drawn in a mask so they can move (they read
  // the screen, and blink); the laptop breathes, and sparkles twinkle around it.
  "ai-developer": {
    size: 18,
    body: (
      <>
        <mask id="plt-developer-eyes" maskUnits="userSpaceOnUse" x="0" y="0" width="18" height="18">
          <rect width="18" height="18" fill="white" />
          <g class="dev-eyes" fill="black">
            <circle cx="7" cy="6" r="1" />
            <circle cx="10.5" cy="6" r="1" />
          </g>
        </mask>
        <path
          d="m13.5,4.5h-.5v-.75c0-1.5166-1.2334-2.75-2.75-2.75h-4.5c-1.5166,0-2.75,1.2334-2.75,2.75v.75h-.5c-.4141,0-.75.3359-.75.75s.3359.75.75.75h.5v.25c0,1.5166,1.2334,2.75,2.75,2.75h4.5c1.5166,0,2.75-1.2334,2.75-2.75v-.25h.5c.4141,0,.75-.3359.75-.75s-.3359-.75-.75-.75Z"
          fill="currentColor"
          mask="url(#plt-developer-eyes)"
        />
        <path
          d="m1.9521,14.75c-.1426,0-.2861-.0405-.4141-.125-.3452-.2285-.4395-.6943-.2104-1.0396,1.4883-2.2451,3.9824-3.5854,6.6719-3.5854.4141,0,.75.3359.75.75s-.3359.75-.75.75c-2.1855,0-4.2119,1.0894-5.4219,2.9146-.144.2178-.3828.3354-.6255.3354Z"
          fill="currentColor"
        />
        <path
          class="dev-laptop"
          d="m17.5288,11.5688c-.2319-.3564-.6235-.5688-1.0483-.5688h-5.4058c-.4951,0-.9443.2925-1.1426.7422l-1.6702,3.7578h-2.5124c-.4141,0-.75.3359-.75.75s.3359.75.75.75h9.1748c.4941,0,.9429-.2915,1.1426-.7422l1.5562-3.5005c.1724-.3882.1372-.8325-.0942-1.1885Z"
          fill="currentColor"
        />
        {/* Sparkles (Nucleo UI sparkle's small one, centered on 4.5, 4.5) and a dot, each at its own pace; off the top-right corner (the pill). */}
        <g fill="currentColor">
          <g transform="translate(12.2 2.95) scale(.9)">
            <path class="dev-spark" style={{ animationDuration: "2.6s", animationDelay: "-0.4s" }} d="M2.342 4.974L3.605 5.395L4.026 6.658C4.094 6.862 4.286 7 4.501 7C4.716 7 4.907 6.862 4.976 6.658L5.397 5.395L6.66 4.974C6.864 4.906 7.002 4.715 7.002 4.5C7.002 4.285 6.864 4.094 6.66 4.026L5.397 3.605L4.976 2.342C4.839 1.934 4.164 1.934 4.027 2.342L3.606 3.605L2.343 4.026C2.139 4.094 2.001 4.285 2.001 4.5C2.001 4.715 2.138 4.906 2.342 4.974Z" />
          </g>
          <g transform="translate(-3.125 5.875) scale(.75)">
            <path class="dev-spark" style={{ animationDuration: "3.4s", animationDelay: "-1.9s" }} d="M2.342 4.974L3.605 5.395L4.026 6.658C4.094 6.862 4.286 7 4.501 7C4.716 7 4.907 6.862 4.976 6.658L5.397 5.395L6.66 4.974C6.864 4.906 7.002 4.715 7.002 4.5C7.002 4.285 6.864 4.094 6.66 4.026L5.397 3.605L4.976 2.342C4.839 1.934 4.164 1.934 4.027 2.342L3.606 3.605L2.343 4.026C2.139 4.094 2.001 4.285 2.001 4.5C2.001 4.715 2.138 4.906 2.342 4.974Z" />
          </g>
          <circle class="dev-spark" style={{ animationDuration: "1.9s", animationDelay: "-1.2s" }} cx="1.25" cy="1.75" r=".75" />
        </g>
      </>
    ),
  },
  loader: {
    size: 18,
    body: (
      <>
        <circle cx="9" cy="2.75" r="1.75" fill="currentColor" />
        <circle cx="15.25" cy="9" r="1.75" opacity=".75" fill="currentColor" />
        <circle cx="9" cy="15.25" r="1.75" opacity=".5" fill="currentColor" />
        <circle cx="2.75" cy="9" r="1.75" opacity=".25" fill="currentColor" />
        <path
          d="m13.4194,6.3296c.4482,0,.896-.1704,1.2373-.5117.6821-.6821.6821-1.7925,0-2.4746-.6826-.6826-1.792-.6826-2.4746,0-.6821.6821-.6821,1.7925,0,2.4746.3413.3413.7891.5117,1.2373.5117Z"
          opacity=".88"
          fill="currentColor"
        />
        <path
          d="m12.1821,12.1821c-.6821.6821-.6821,1.7925,0,2.4746.3413.3413.7891.5117,1.2373.5117s.896-.1704,1.2373-.5117c.6821-.6821.6821-1.7925,0-2.4746-.6826-.6826-1.792-.6826-2.4746,0Z"
          opacity=".63"
          fill="currentColor"
        />
        <path
          d="m3.3433,12.1821c-.6821.6821-.6821,1.7925,0,2.4746.3413.3413.7891.5117,1.2373.5117s.896-.1704,1.2373-.5117c.6821-.6821.6821-1.7925,0-2.4746-.6826-.6826-1.792-.6826-2.4746,0Z"
          opacity=".38"
          fill="currentColor"
        />
        <path
          d="m3.3433,3.3433c-.6821.6821-.6821,1.7925,0,2.4746.3413.3413.7891.5117,1.2373.5117s.896-.1704,1.2373-.5117c.6821-.6821.6821-1.7925,0-2.4746-.6826-.6826-1.792-.6826-2.4746,0Z"
          opacity=".13"
          fill="currentColor"
        />
      </>
    ),
  },
  // Hide Pilot (the toolbar): Nucleo UI eye, filled, 18px (the owner's pick, 2026-11-26).
  hide: {
    size: 18,
    body: (
      <path
        d="M16.6085 7.51709C15.547 5.64359 13.1476 3 9.00008 3C4.85258 3 2.45318 5.64359 1.39218 7.51709C0.865777 8.44579 0.865777 9.55421 1.39168 10.4829C2.45318 12.3564 4.85258 15 9.00008 15C13.1476 15 15.547 12.3564 16.608 10.4829C17.1344 9.55471 17.1344 8.44579 16.6085 7.51709ZM9.00008 12C7.34328 12 6.00008 10.6569 6.00008 9C6.00008 7.3431 7.34328 6 9.00008 6C10.6569 6 12.0001 7.3431 12.0001 9C12.0001 10.6569 10.657 12 9.00008 12Z"
        fill="currentColor"
      />
    ),
  },
  power: {
    size: 18,
    body: (
      <>
        <path
          d="M9,16.5c-4.136,0-7.5-3.364-7.5-7.5,0-2.634,1.35-5.028,3.61-6.404,.352-.215,.814-.103,1.03,.25,.216,.354,.104,.815-.251,1.031-1.81,1.102-2.89,3.017-2.89,5.123,0,3.309,2.691,6,6,6s6-2.691,6-6c0-2.106-1.08-4.021-2.89-5.123-.354-.215-.467-.677-.251-1.031,.216-.354,.678-.466,1.03-.25,2.261,1.376,3.61,3.77,3.61,6.404,0,4.136-3.364,7.5-7.5,7.5Z"
          fill="currentColor"
        />
        <path
          d="M9,9c-.414,0-.75-.336-.75-.75V1.75c0-.414,.336-.75,.75-.75s.75,.336,.75,.75v6.5c0,.414-.336,.75-.75,.75Z"
          fill="currentColor"
        />
      </>
    ),
  },
  // Unused since Copy prompt was removed (kept, the owner's icons). Was: Copy prompt (Nucleo UI clone-2, filled,
  // 18px), which morphs into copied (Nucleo UI check, outline, 12px) once
  // the prompt is on the clipboard. The check's path has pathLength 1, so
  // CSS can draw it in (Toolbar.css).
  copy: {
    size: 18,
    body: (
      <>
        <path
          d="M3.5 12.8828V7.75C3.5 5.4067 5.4067 3.5 7.75 3.5H12.8829C12.554 2.3494 11.5048 1.5 10.25 1.5H4.25C2.7334 1.5 1.5 2.7334 1.5 4.25V10.25C1.5 11.5049 2.3494 12.5542 3.5 12.8828Z"
          fill="currentColor"
          data-color="color-2"
        />
        <path
          d="M13.75 5H7.75C6.23122 5 5 6.23122 5 7.75V13.75C5 15.2688 6.23122 16.5 7.75 16.5H13.75C15.2688 16.5 16.5 15.2688 16.5 13.75V7.75C16.5 6.23122 15.2688 5 13.75 5Z"
          fill="currentColor"
        />
      </>
    ),
  },
  copied: {
    size: 12,
    body: (
      <path
        d="m1.76,7.004l2.25,3L10.24,1.746"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        pathLength={1}
      />
    ),
  },
  // Toolbar (the owner's, 18px): Discard changes.
  brush: {
    size: 18,
    body: (
      <>
        <path
          d="m15.835,15.0092l-.6263-4.5093h0s-12.4174.0001-12.4174.0001l-.6262,4.5088c-.0693.501.0811,1.0078.4131,1.3896.333.3823.8135.6016,1.3203.6016h1.3456l.6235-3.5781h.6948l.5374,3.5781h3.8003l.5374-3.5781h.6948l.6235,3.5781h1.3458c.5068,0,.9873-.2192,1.3203-.6016.332-.3818.4824-.8887.4131-1.3892Z"
          fill="currentColor"
        />
        <path
          d="m15.0698,9l-.1196-.8608c-.167-1.208-1.1279-2.1724-2.335-2.3447l-1.6514-.2358.2295-2.395c.0596-.6167-.1455-1.2339-.5625-1.6924-.834-.918-2.4277-.918-3.2617,0-.417.4585-.6221,1.0757-.5625,1.6924l.2295,2.395-1.6504.2358c-1.208.1724-2.1689,1.1367-2.3359,2.3442l-.1196.8613h12.1396Z"
          fill="currentColor"
        />
      </>
    ),
  },
  // Border styles, for border's style button and menu: solid, dashed and dotted are the owner's (one color, drawn
  // in currentColor: the style button shows them in the accent); double is derived from solid.
  "border-solid": {
    size: 12,
    body: <path d="M1 6H11" stroke-linecap="round" stroke="currentColor" />,
  },
  "border-dashed": {
    size: 12,
    body: (
      <g stroke="currentColor" stroke-linecap="round">
        <path d="M1 6H3" />
        <path d="M5 6H7" />
        <path d="M9 6H11" />
      </g>
    ),
  },
  "border-dotted": {
    size: 12,
    body: (
      <g fill="currentColor">
        <circle cx="1" cy="5.5" r="0.5" />
        <circle cx="3" cy="5.5" r="0.5" />
        <circle cx="5" cy="5.5" r="0.5" />
        <circle cx="7" cy="5.5" r="0.5" />
        <circle cx="9" cy="5.5" r="0.5" />
        <circle cx="11" cy="5.5" r="0.5" />
      </g>
    ),
  },
  "border-double": {
    size: 12,
    body: (
      <g stroke="currentColor" stroke-linecap="round">
        <path d="M1 4.5H11" />
        <path d="M1 7.5H11" />
      </g>
    ),
  },
  // Adding a value to a list (a mask): a plus.
  plus: {
    size: 8,
    body: (
      <g stroke="currentColor" stroke-linecap="round">
        <path d="M4 0.5V7.5" />
        <path d="M7.50488 3.99512L0.504883 3.99512" />
      </g>
    ),
  },
  // Mask types (the owner's): custom (a fade over the rounded frame) and none (the rounded frame, struck through in red).
  "mask-custom": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path
          d={ROUNDED_SQUARE}
          fill="url(#plt-mask-custom-fade)"
        />
        <defs>
          <linearGradient id="plt-mask-custom-fade" x1="6" y1="0" x2="6" y2="12" gradientUnits="userSpaceOnUse">
            <stop stop-color="var(--plt-color-contrast-high)" />
            <stop offset="1" stop-color="var(--plt-color-contrast-high)" stop-opacity="0" />
          </linearGradient>
        </defs>
      </>
    ),
  },
  "mask-none": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path d="M2.5 9.5L9.5 2.5" stroke="var(--plt-color-red)" stroke-linecap="round" stroke-linejoin="round" />
      </>
    ),
  },
  // The mask's types (the owner's, 2026-12-15): padding-only and border-only, the frame (the element's boxes); image,
  // a picture in the filled frame.
  "mask-box": {
    size: 12,
    body: (
      <>
        <path d={ROUNDED_FRAME} stroke="var(--plt-color-accent)" />
        <g opacity="0.2">
          <path d="M2.5 9.5L9.5 2.5" stroke-linecap="round" stroke="var(--plt-color-contrast-high)" />
          <path d="M9.5 9.5L2.5 2.5" stroke-linecap="round" stroke="var(--plt-color-contrast-high)" />
        </g>
      </>
    ),
  },
  "mask-image": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_SQUARE} fill="var(--plt-color-contrast-high)" />
        <path
          d="M8.14645 3.85355C8.46143 3.53857 9 3.76165 9 4.20711V8.5C9 8.77614 8.77614 9 8.5 9H4.20711C3.76165 9 3.53857 8.46143 3.85355 8.14645L8.14645 3.85355Z"
          fill="var(--plt-color-accent)"
        />
        <path d="M4 5C4.55228 5 5 4.55228 5 4C5 3.44772 4.55228 3 4 3C3.44772 3 3 3.44772 3 4C3 4.55228 3.44772 5 4 5Z" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  // background-image's types (the owner's, 2026-12-02): an image, a picture in the frame; custom, the same in the
  // light text color.
  "bg-image": {
    size: 12,
    body: (
      <>
        <path
          opacity="0.2"
          d="M9.5 0H2.5C1.11929 0 0 1.11929 0 2.5V9.5C0 10.8807 1.11929 12 2.5 12H9.5C10.8807 12 12 10.8807 12 9.5V2.5C12 1.11929 10.8807 0 9.5 0Z"
          fill="var(--plt-color-accent)"
        />
        <path
          d="M11.2676 0.732422C11.72 1.18483 12 1.80964 12 2.5V9.5C12 10.8807 10.8807 12 9.5 12H2.5C1.80964 12 1.18483 11.72 0.732422 11.2676L11.2676 0.732422Z"
          fill="var(--plt-color-accent)"
        />
        <path d="M3.5 5C4.32843 5 5 4.32843 5 3.5C5 2.67157 4.32843 2 3.5 2C2.67157 2 2 2.67157 2 3.5C2 4.32843 2.67157 5 3.5 5Z" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "bg-custom": {
    size: 12,
    body: (
      <>
        <path
          opacity="0.2"
          d="M9.5 0H2.5C1.11929 0 0 1.11929 0 2.5V9.5C0 10.8807 1.11929 12 2.5 12H9.5C10.8807 12 12 10.8807 12 9.5V2.5C12 1.11929 10.8807 0 9.5 0Z"
          fill="var(--plt-color-contrast-high)"
        />
        <path
          d="M11.2676 0.732422C11.72 1.18483 12 1.80964 12 2.5V9.5C12 10.8807 10.8807 12 9.5 12H2.5C1.80964 12 1.18483 11.72 0.732422 11.2676L11.2676 0.732422Z"
          fill="var(--plt-color-contrast-high)"
        />
        <path d="M3.5 5C4.32843 5 5 4.32843 5 3.5C5 2.67157 4.32843 2 3.5 2C2.67157 2 2 2.67157 2 3.5C2 4.32843 2.67157 5 3.5 5Z" fill="var(--plt-color-contrast-high)" />
      </>
    ),
  },
  // Mask directions: to right and to top right are the owner's; the others turn them.
  "mask-to-right": turned(0, SIDE_ARROW),
  "mask-to-bottom": turned(90, SIDE_ARROW),
  "mask-to-left": turned(180, SIDE_ARROW),
  "mask-to-top": turned(270, SIDE_ARROW),
  "mask-to-top-right": turned(0, CORNER_ARROW),
  "mask-to-bottom-right": turned(90, CORNER_ARROW),
  "mask-to-bottom-left": turned(180, CORNER_ARROW),
  "mask-to-top-left": turned(270, CORNER_ARROW),
  "mask-left-and-right": turned(0, AXIS_ARROWS),
  "mask-top-and-bottom": turned(90, AXIS_ARROWS),
  // Padding's own (the owner's): the rounded frame, the padded sides in the accent (see PADDING_ALL).
  "padding-all": {
    size: 12,
    body: (
      <>
        <path d={PADDING_ALL} fill="var(--plt-color-accent)" />
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      </>
    ),
  },
  "padding-top": paddingSide("top"),
  "padding-right": paddingSide("right"),
  "padding-bottom": paddingSide("bottom"),
  "padding-left": paddingSide("left"),
  // Border's own (the owner's, 2026-11-28): `border-all` is the rounded frame in the accent; `border-top` is
  // the owner's, right, bottom and left turn it (see borders()).
  "border-all": {
    size: 12,
    body: <path d={ROUNDED_FRAME} stroke="var(--plt-color-accent)" />,
  },
  "border-top": borders("top"),
  "border-right": borders("right"),
  "border-bottom": borders("bottom"),
  "border-left": borders("left"),
  // The owner's (2026-11-28): the box, and around it a 2px ring with the mask types' rounded corners (drawn as
  // the owner's file does: a 4px line along the rounded square, masked to its inside).
  "margin-all": {
    size: 12,
    body: (
      <>
        <path d={MARGIN_BOX} fill="var(--plt-color-contrast-high)" fill-opacity="0.2" />
        <mask id="plt-margin-all-ring" fill="white">
          <path d={ROUNDED_SQUARE} />
        </mask>
        <path d={ROUNDED_SQUARE} stroke-width="4" stroke="var(--plt-color-accent)" mask="url(#plt-margin-all-ring)" />
      </>
    ),
  },
  "margin-top": margins("top"),
  "margin-right": margins("right"),
  "margin-bottom": margins("bottom"),
  "margin-left": margins("left"),
  // Inset sides: top is designed; right, bottom, left and all four are derived.
  "inset-all": insets("top", "right", "bottom", "left"),
  "inset-top": insets("top"),
  "inset-right": insets("right"),
  "inset-bottom": insets("bottom"),
  "inset-left": insets("left"),
  // Gaps: both and the row gap (gap-y) are designed; the column gap (gap-x) rotates the row gap.
  "gap-all": gap("all"),
  "gap-row": gap("row"),
  "gap-column": gap("column"),
  // flex-direction: row and column are designed; the reverses mirror them.
  "flex-row": direction(
    [
      { x: 0, y: 3, w: 2, h: 2 },
      { x: 3, y: 3, w: 2, h: 2 },
      { x: 6, y: 3, w: 2, h: 2 },
    ],
    "M0.5 8H11.5",
    "M10 6.5L11.5 8L10 9.5",
  ),
  "flex-row-reverse": direction(
    [
      { x: 10, y: 3, w: 2, h: 2 },
      { x: 7, y: 3, w: 2, h: 2 },
      { x: 4, y: 3, w: 2, h: 2 },
    ],
    "M0.5 8H11.5",
    "M2 6.5L0.5 8L2 9.5",
  ),
  "flex-col": direction(
    [
      { x: 0, y: 1, w: 7, h: 2 },
      { x: 0, y: 4.5, w: 7, h: 2 },
      { x: 0, y: 8, w: 7, h: 2 },
    ],
    "M10 0.5L10 11.5",
    "M11.5 10L10 11.5L8.5 10",
  ),
  "flex-col-reverse": direction(
    [
      { x: 0, y: 9, w: 7, h: 2 },
      { x: 0, y: 5.5, w: 7, h: 2 },
      { x: 0, y: 2, w: 7, h: 2 },
    ],
    "M10 0.5L10 11.5",
    "M8.5 2L10 0.5L11.5 2",
  ),
  // flex-wrap: no-wrap and wrap are designed; wrap-reverse flips wrap.
  "flex-nowrap": {
    size: 12,
    body: (
      <>
        {[1, 5, 9].map((x) => (
          <rect key={x} x={x} y={4.5} width={3} height={3} fill="var(--plt-color-accent)" />
        ))}
        <path opacity="0.2" d={NOWRAP_FRAME} fill="var(--plt-color-contrast-high)" />
      </>
    ),
  },
  "flex-wrap": rounded([item3(1, 2.5), item3(5, 2.5), item3(1, 6.5)]),
  "flex-wrap-reverse": rounded([item3(1, 6.5), item3(5, 6.5), item3(1, 2.5)]),
  // text-transform: its letters in Geist (caseLetters). none is capitalize's "Ag" in contrast-low.
  "text-transform-uppercase": caseLetters("AG", "var(--plt-color-accent)"),
  "text-transform-lowercase": caseLetters("ag", "var(--plt-color-accent)"),
  "text-transform-capitalize": caseLetters("Ag", "var(--plt-color-accent)"),
  "text-transform-none": caseLetters("Ag", "var(--plt-color-contrast-low)"),
  // border-radius: every corner is the owner's; each corner alone is derived from it.
  "corners-all": corners(["top-left", "top-right", "bottom-right", "bottom-left"]),
  "corner-top-left": corners(["top-left"]),
  "corner-top-right": corners(["top-right"]),
  "corner-bottom-right": corners(["bottom-right"]),
  "corner-bottom-left": corners(["bottom-left"]),
  // An angle (mask-image's and background-image's direction select): rotate's first angle icon (the owner's, from its
  // select before the Transform panel), derived from the dial (ScrubHandle), its ring and tick at 12px.
  "rotate-angle": {
    size: 12,
    body: (
      <>
        <circle cx="6" cy="6" r="5.5" stroke="var(--plt-color-contrast-high)" stroke-opacity="0.2" />
        {/* The tick in the accent, always at the top, whatever the angle (the owner's calls, 2026-12-02; it was as dim
            as the circle, then pointed down, to bottom). */}
        <path d="M6 4V2.5" stroke="var(--plt-color-accent)" stroke-linecap="round" />
      </>
    ),
  },
  // rotate's split button: the owner's (rounded, 2026-11-29). One value (`rotate: 30deg`, a turn on the screen):
  // the square turned, over the square as it was. Split, each axis: the accent line (x, y) or dot (z, toward you)
  // it turns on, and the square as it turns on it, in perspective.
  "rotate-all": {
    size: 12,
    body: (
      <>
        <path
          opacity="0.2"
          d="M1 3C1 1.89543 1.89543 1 3 1H9C10.1046 1 11 1.89543 11 3V9C11 10.1046 10.1046 11 9 11H3C1.89543 11 1 10.1046 1 9V3Z"
          fill="var(--plt-color-accent)"
        />
        <path d={ROTATED_SQUARE} fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "rotate-x": {
    size: 12,
    body: (
      <>
        <path
          opacity="0.2"
          d="M8.4605 2C9.08576 2 9.64545 2.38786 9.86499 2.97331L11.74 7.97332C12.1077 8.95394 11.3828 10 10.3355 10H1.6645C0.617191 10 -0.107728 8.95394 0.260007 7.97332L2.13501 2.97331C2.35455 2.38786 2.91423 2 3.5395 2H8.4605Z"
          fill="var(--plt-color-contrast-high)"
        />
        <path d="M0.5 5.5H11.5" stroke-linecap="round" stroke="var(--plt-color-accent)" />
      </>
    ),
  },
  "rotate-y": {
    size: 12,
    body: (
      <>
        <path
          opacity="0.2"
          d="M2 3.5395C2 2.91424 2.38786 2.35455 2.97331 2.13501L7.97332 0.260008C8.95394 -0.107727 10 0.617192 10 1.6645L10 10.3355C10 11.3828 8.95394 12.1077 7.97332 11.74L2.97332 9.86499C2.38786 9.64545 2 9.08577 2 8.4605L2 3.5395Z"
          fill="var(--plt-color-contrast-high)"
        />
        <path d="M5.5 11.5L5.5 0.500001" stroke-linecap="round" stroke="var(--plt-color-accent)" />
      </>
    ),
  },
  "rotate-z": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROTATED_SQUARE} fill="var(--plt-color-contrast-high)" />
        <circle cx="6" cy="6" r="0.75" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  // Transform's types (the chip and its select), the owner's (2026-11-27): three nested squares, the largest at 20%,
  // the middle at 60%. Custom in contrast-high; default the same in the accent (the owner's call).
  "transform-custom": transformType("var(--plt-color-contrast-high)"),
  "transform-default": transformType("var(--plt-color-accent)"),
  // translate's and scale's split button. One value: the owner's (translate-all, scale-all; the shape at 20% in the
  // accent, as rotate-all's). translate's axes: the owner's (the shape behind in contrast-high, as rotate's axes),
  // translate-y derived from translate-x (moved up instead of right; all, x and z rounded, 2026-11-29). scale's axes: the owner's scale-x (a double arrow
  // across the shape; scale-all and scale-x rounded, 2026-11-29), scale-y derived from it (turned upright). scale has no Z field for now.
  // skew's split button (the Transform panel), the owner's (2026-11-27; rounded, 2026-11-29). One value: the frame at 20% in the accent and
  // the square skewed both ways; each axis: the square at 20% in contrast-high and it slanted along X or Y in the accent.
  "skew-all": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" x="1" y="1" width="10" height="10" rx="1.5" fill="var(--plt-color-accent)" />
        <path
          d="M2.88141 3.35576C2.95607 3.1318 3.1318 2.95607 3.35576 2.88141L10.577 0.474341C11.1633 0.278901 11.7211 0.836707 11.5257 1.42303L9.11859 8.64424C9.04393 8.8682 8.8682 9.04393 8.64424 9.11859L1.42302 11.5257C0.836704 11.7211 0.278902 11.1633 0.474342 10.577L2.88141 3.35576Z"
          fill="var(--plt-color-accent)"
        />
      </>
    ),
  },
  "skew-x": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" x="1" y="1" width="10" height="10" rx="1.5" fill="var(--plt-color-contrast-high)" />
        <path
          d="M3.74856 1.62861C3.90042 1.24895 4.26813 1 4.67703 1H10.523C11.2304 1 11.7142 1.71453 11.4514 2.37139L8.25144 10.3714C8.09958 10.751 7.73187 11 7.32297 11H1.47703C0.769569 11 0.285811 10.2855 0.548556 9.62861L3.74856 1.62861Z"
          fill="var(--plt-color-accent)"
        />
      </>
    ),
  },
  "skew-y": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" x="1" y="1" width="10" height="10" rx="1.5" fill="var(--plt-color-contrast-high)" />
        <path
          d="M10.3714 8.25144C10.751 8.09958 11 7.73187 11 7.32297L11 1.47703C11 0.769569 10.2855 0.285811 9.62861 0.548557L1.62861 3.74856C1.24895 3.90042 1 4.26813 1 4.67703L1 10.523C1 11.2304 1.71453 11.7142 2.37139 11.4514L10.3714 8.25144Z"
          fill="var(--plt-color-accent)"
        />
      </>
    ),
  },
  "translate-all": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" y="2" width="8" height="8" rx="1.67" fill="var(--plt-color-accent)" />
        <rect x="4" y="2" width="8" height="8" rx="1.67" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "translate-x": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" y="2" width="8" height="8" rx="1.67" fill="var(--plt-color-contrast-high)" />
        <rect x="4" y="2" width="8" height="8" rx="1.67" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "translate-y": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" x="2" y="4" width="8" height="8" rx="1.67" fill="var(--plt-color-contrast-high)" />
        <rect x="2" width="8" height="8" rx="1.67" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "translate-z": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" width="12" height="12" rx="2.5" fill="var(--plt-color-contrast-high)" />
        <rect x="3" y="3" width="6" height="6" rx="1.25" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "scale-all": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" width="12" height="12" rx="2.5" fill="var(--plt-color-accent)" />
        <rect x="3" y="3" width="6" height="6" rx="1.25" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  "scale-x": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" y="1" width="12" height="10" rx="2" fill="var(--plt-color-contrast-high)" />
        <path d="M2.5 6H9.5" stroke-linecap="round" stroke="var(--plt-color-accent)" />
        <path d="M8.25 4.25L10 6L8.25 7.75" stroke-linecap="round" stroke-linejoin="round" stroke="var(--plt-color-accent)" />
        <path d="M3.75 4.25L2 6L3.75 7.75" stroke-linecap="round" stroke-linejoin="round" stroke="var(--plt-color-accent)" />
      </>
    ),
  },
  "scale-y": {
    size: 12,
    body: (
      <>
        <rect opacity="0.2" x="1" width="10" height="12" rx="2" fill="var(--plt-color-contrast-high)" />
        <path d="M6 2.5V9.5" stroke-linecap="round" stroke="var(--plt-color-accent)" />
        <path d="M4.25 8.25L6 10L7.75 8.25" stroke-linecap="round" stroke-linejoin="round" stroke="var(--plt-color-accent)" />
        <path d="M4.25 3.75L6 2L7.75 3.75" stroke-linecap="round" stroke-linejoin="round" stroke="var(--plt-color-accent)" />
      </>
    ),
  },
  // box-shadow: the owner's (2026-11-28), on the rounded frame. Outer and custom are 12×13 (the shadow hangs
  // below the 12px frame, SHADOW_BELOW), the outer ring 14×14 (it rings the frame): BoxShadowEditor.css puts
  // the frame on the other icons'.
  "shadow-outer": {
    size: [12, 13],
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path d={SHADOW_BELOW} fill="var(--plt-color-accent)" fill-opacity="0.5" />
      </>
    ),
  },
  "shadow-outer-ring": {
    size: 14,
    body: (
      <>
        <path
          opacity="0.2"
          d="M3.5 12.5H10.5C11.6046 12.5 12.5 11.6046 12.5 10.5V3.5C12.5 2.39543 11.6046 1.5 10.5 1.5L3.5 1.5C2.39543 1.5 1.5 2.39543 1.5 3.5V10.5C1.5 11.6046 2.39543 12.5 3.5 12.5Z"
          stroke="var(--plt-color-contrast-high)"
        />
        <path
          opacity="0.5"
          d="M3.5 13.5H10.5C12.1569 13.5 13.5 12.1569 13.5 10.5V3.5C13.5 1.84315 12.1569 0.5 10.5 0.5L3.5 0.5C1.84315 0.5 0.5 1.84315 0.5 3.5V10.5C0.5 12.1569 1.84315 13.5 3.5 13.5Z"
          stroke="var(--plt-color-accent)"
        />
      </>
    ),
  },
  "shadow-inset": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path d="M9.5 1H2.5C1.67157 1 1 1.67157 1 2.5V3H11V2.5C11 1.67157 10.3284 1 9.5 1Z" fill="var(--plt-color-accent)" fill-opacity="0.5" />
      </>
    ),
  },
  "shadow-inset-ring": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path
          opacity="0.5"
          d="M2.5 10.5H9.5C10.0523 10.5 10.5 10.0523 10.5 9.5V2.5C10.5 1.94772 10.0523 1.5 9.5 1.5H2.5C1.94772 1.5 1.5 1.94772 1.5 2.5V9.5C1.5 10.0523 1.94772 10.5 2.5 10.5Z"
          stroke="var(--plt-color-accent)"
        />
      </>
    ),
  },
  "shadow-custom": {
    size: [12, 13],
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path d={SHADOW_BELOW} fill="var(--plt-color-contrast-high)" fill-opacity="0.5" />
      </>
    ),
  },
  // object-fit: the designed icons (fill stretches the picture, none shows it at its own size, cropped), in the
  // rounded frame (fitted()).
  // The owner's (2026-11-28): the picture filling the frame, its corner rounded as the frame's.
  "object-fit-cover": {
    size: 12,
    body: (
      <>
        <path
          d="M9.71967 2.28033C10.1921 1.80786 11 2.14248 11 2.81066V9.5C11 10.3284 10.3284 11 9.5 11H2.81066C2.14248 11 1.80786 10.1921 2.28033 9.71967L9.71967 2.28033Z"
          fill="var(--plt-color-accent)"
        />
        <circle cx="2.5" cy="2.5" r="1.5" fill="var(--plt-color-accent)" />
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
      </>
    ),
  },
  // The owner's (2026-11-28): the picture stretched to the whole box, cut to the frame's rounded shape (fitted(),
  // as the owner's file masks it).
  "object-fit-fill": fitted(
    <>
      <path d="M12 0V12H0L12 0Z" />
      <ellipse cx="2.75" cy="1.75" rx="2.5" ry="1.5" />
    </>,
  ),
  // The owner's (2026-11-28): the picture at its own size, a rounded corner of it inside the frame's top left.
  "object-fit-none": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path
          d="M6.14645 1.85355C6.46143 1.53857 7 1.76165 7 2.20711V6.5C7 6.77614 6.77614 7 6.5 7H2.20711C1.76165 7 1.53857 6.46143 1.85355 6.14645L6.14645 1.85355Z"
          fill="var(--plt-color-accent)"
        />
        <circle cx="2" cy="2" r="1" fill="var(--plt-color-accent)" />
      </>
    ),
  },
  // bg-size's custom (the owner's call, 2026-12-02): auto's icon, object-fit-none, in contrast-high.
  "bg-size-custom": {
    size: 12,
    body: (
      <>
        <path opacity="0.2" d={ROUNDED_FRAME} stroke="var(--plt-color-contrast-high)" />
        <path
          d="M6.14645 1.85355C6.46143 1.53857 7 1.76165 7 2.20711V6.5C7 6.77614 6.77614 7 6.5 7H2.20711C1.76165 7 1.53857 6.46143 1.85355 6.14645L6.14645 1.85355Z"
          fill="var(--plt-color-contrast-high)"
        />
        <circle cx="2" cy="2" r="1" fill="var(--plt-color-contrast-high)" />
      </>
    ),
  },
  "object-fit-scale-down": fitted(<path d="M3 3H9V9H3V3Z" />),
  "object-fit-contain": fitted(<path d="M3 1H9V11H3V1Z" />),
  // object-position: top left and custom are designed; the others move top left's box.
  "object-top-left": objectAt(2, 2),
  "object-top": objectAt(5, 2),
  "object-top-right": objectAt(8, 2),
  "object-left": objectAt(2, 5),
  "object-center": objectAt(5, 5),
  "object-right": objectAt(8, 5),
  "object-bottom-left": objectAt(2, 8),
  "object-bottom": objectAt(5, 8),
  "object-bottom-right": objectAt(8, 8),
  // Custom: two crossing lines, at any spot.
  "object-custom": rounded([
    { x: 3, y: 0, w: 1, h: 12 },
    { x: 0, y: 3, w: 12, h: 1 },
  ]),
  // justify-content: start is the designed icon; the others move its items.
  "justify-start": justify([0, 3]),
  "justify-end": justify([7, 10]),
  "justify-center": justify([3.5, 6.5]),
  "justify-between": justify([0, 10]),
  "justify-around": justify([2, 8]),
  // Equal space before, between and after: 8px free, a third each.
  "justify-evenly": justify([8 / 3, 2 + (2 * 8) / 3]),
  // align-items: the designed icons, a short and a tall item.
  "align-start": align(0, 0),
  "align-center": align(5, 4),
  "align-end": align(10, 8),
  "align-stretch": align(0, 0, 12, 12),
  // Bottoms on one line (y 7), the tall item rising above it.
  "align-baseline": align(5, 3),
  // Derived, not designed: align-content turns justify-content's icons a
  // quarter (stretch: the two items fill the height); justify-items turns
  // align-items'; align-self and justify-self show their tall or wide item
  // alone (baseline reuses align-items').
  "align-content-start": alignContent([0, 3]),
  "align-content-end": alignContent([7, 10]),
  "align-content-center": alignContent([3.5, 6.5]),
  "align-content-between": alignContent([0, 10]),
  "align-content-around": alignContent([2, 8]),
  "align-content-evenly": alignContent([8 / 3, 2 + (2 * 8) / 3]),
  "align-content-stretch": alignContent([0, 6.5], 5.5),
  "justify-items-start": justifyItems(0, 0),
  "justify-items-center": justifyItems(5, 4),
  "justify-items-end": justifyItems(10, 8),
  "justify-items-stretch": justifyItems(0, 0, 12, 12),
  // auto (the owner's call): the centered item in contrast-low.
  "align-self-auto": alignSelf(4, 4, AUTO_FILL),
  "justify-self-auto": justifySelf(4, 4, AUTO_FILL),
  "align-self-start": alignSelf(0),
  "align-self-center": alignSelf(4),
  "align-self-end": alignSelf(8),
  "align-self-stretch": alignSelf(0, 12),
  "justify-self-start": justifySelf(0),
  "justify-self-center": justifySelf(4),
  "justify-self-end": justifySelf(8),
  "justify-self-stretch": justifySelf(0, 12),
  // Nothing set (any layout property): the rounded container, crossed out (the owner's, 2026-11-28).
  // text-align: center and justify are designed; left and right are derived from center.
  "text-align-left": textAlign([2.5, 6]),
  "text-align-center": textAlign([4.05859, 7.55859]),
  "text-align-right": textAlign([6, 9.5]),
  "text-align-justify": textAlign([2.5, 9.5]),
  "layout-empty": {
    size: 12,
    body: (
      <path
        opacity="0.2"
        d="M9.5 0C10.8807 0 12 1.11929 12 2.5V9.5C12 10.8807 10.8807 12 9.5 12H2.5C1.11929 12 0 10.8807 0 9.5V2.5C0 1.11929 1.11929 0 2.5 0H9.5ZM1.85449 10.8516C2.05028 10.9452 2.26847 11 2.5 11H9.5C9.73122 11 9.94894 10.945 10.1445 10.8516L6 6.70703L1.85449 10.8516ZM1.14746 1.85449C1.0539 2.05019 1 2.26862 1 2.5V9.5C1 9.73107 1.05413 9.94904 1.14746 10.1445L5.29297 6L1.14746 1.85449ZM6.70703 6L10.8516 10.1445C10.945 9.94894 11 9.73122 11 9.5V2.5C11 2.26847 10.9452 2.05028 10.8516 1.85449L6.70703 6ZM2.5 1C2.26862 1 2.05019 1.0539 1.85449 1.14746L6 5.29297L10.1445 1.14746C9.94904 1.05413 9.73107 1 9.5 1H2.5Z"
        fill="var(--plt-color-contrast-high)"
      />
    ),
  },
} satisfies Record<string, { size: number | [number, number]; body: JSX.Element }>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  /** Extra class names, for positioning. */
  class?: string;
}

/**
 * An icon at its own size (`size`: one number for a square, or [width,
 * height]). Decorative: hidden from assistive tech.
 */
export function Icon({ name, class: className }: IconProps) {
  // A name not in the set (an icon removed while a hot reload kept an older editor asking for it): nothing, not a
  // thrown error, which stopped Pilot's whole UI from updating (scale-z, 2026-11-27).
  const icon = ICONS[name] as { size: number | [number, number]; body: JSX.Element } | undefined;
  if (!icon) return null;
  const { size, body } = icon;
  const [width, height] = typeof size === "number" ? [size, size] : size;
  return (
    <svg
      class={className ? `icon ${className}` : "icon"}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}
