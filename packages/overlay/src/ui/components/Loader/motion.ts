/**
 * The loader's motion (Loader.tsx): Nucleo UI loader-3's six dots, a ring that spins on one axle leaning toward the
 * viewer, so in the same turn it tips back and comes flat again (the owner's pick, 2026-12-17, from a single-axle
 * tuner: one rotation, not a spin plus a wobble, which read as two movements). Fake 3D: each dot is a flat disc that
 * narrows as it tips away (a little: `SHAPE`), grows as it comes near (`DEPTH`), and is drawn over the farther ones,
 * so they overlap as they pass. Worked out here once, as keyframes the browser plays.
 */

/** The dots' centers in the icon's 18px box, each 2 in radius (loader-3, top first, clockwise). */
const DOTS: readonly (readonly [number, number])[] = [
  [9, 3],
  [14.1962, 6],
  [14.1962, 12],
  [9, 15],
  [3.8038, 12],
  [3.8038, 6],
];

/** One turn, in ms. */
export const LOOP_MS = 1600;
/** How far the axle leans from facing the viewer, and toward where on the screen (0: right, 90: down), in degrees. */
const LEAN = 32;
const DIRECTION = 60;
/** How much the turn's speed varies around the loop, never stopping (0: even). */
const EASING = 0.35;
/** How much a disc narrows as it tips away (1: as a real disc, to a line). */
const SHAPE = 0.4;
/** How much bigger a dot gets at its nearest (and smaller at its farthest), and nearer dots spread out by half that. */
const DEPTH = 0.3;
/** The dots' size, against the icon's (a little bigger, so they overlap as they pass). */
const DOT_SIZE = 1.15;
/** Keyframes per turn: the browser goes in a straight line between them. */
const STEPS = 96;

export const DOT_COUNT = DOTS.length;

type Vec = readonly [number, number, number];
type Mat = readonly [Vec, Vec, Vec];

/** Turning by `angle` (radians) around the unit `axis`. */
function rotation([x, y, z]: Vec, angle: number): Mat {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    [c + x * x * t, x * y * t - z * s, x * z * t + y * s],
    [y * x * t + z * s, c + y * y * t, y * z * t - x * s],
    [z * x * t - y * s, z * y * t + x * s, c + z * z * t],
  ];
}

const apply = (m: Mat, v: Vec): Vec => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** A dot's place and shape at `u` of the turn (0 to 1), for a 4em dot at the icon's top left (an 18em box). */
function pose(dot: number, u: number, previousAngle: number | null): { transform: string; zIndex: string; angle: number } {
  const lean = radians(LEAN);
  const direction = radians(DIRECTION);
  const axis: Vec = [Math.sin(lean) * Math.cos(direction), Math.sin(lean) * Math.sin(direction), Math.cos(lean)];
  // Eased: a full turn per loop, faster and slower in turn, with no stop anywhere (and none where the loop restarts).
  const turn = rotation(axis, 2 * Math.PI * u + EASING * Math.sin(2 * Math.PI * u));
  const [cx, cy] = DOTS[dot]!;
  const [x, y, z] = apply(turn, [cx - 9, cy - 9, 0]);
  const [nx, ny, nz] = apply(turn, [0, 0, 1]);
  // From -1 (farthest) to 1 (nearest).
  const near = z / 6;
  const grow = 1 + DEPTH * near;
  const spread = 1 + (DEPTH / 2) * near;
  const narrow = 1 - SHAPE * (1 - Math.abs(nz));
  // The disc narrows across the way it tips; an ellipse is the same turned half round, so the angle that changes least.
  let angle = Math.hypot(nx, ny) < 1e-6 ? (previousAngle ?? 0) : (Math.atan2(ny, nx) * 180) / Math.PI;
  if (previousAngle !== null) {
    while (angle - previousAngle > 90) angle -= 180;
    while (angle - previousAngle < -90) angle += 180;
  }
  const at = (v: number): string => `${+v.toFixed(3)}em`;
  return {
    transform: `translate(${at(x * spread + 7)}, ${at(y * spread + 7)}) rotate(${+angle.toFixed(2)}deg) scale(${+(narrow * grow * DOT_SIZE).toFixed(3)}, ${+(grow * DOT_SIZE).toFixed(3)})`,
    zIndex: String(Math.round(near * 50) + 60),
    angle,
  };
}

/** Each dot's keyframes for one turn. */
export function loaderFrames(): Keyframe[][] {
  return DOTS.map((_, dot) => {
    const frames: Keyframe[] = [];
    let angle: number | null = null;
    for (let step = 0; step <= STEPS; step++) {
      const p = pose(dot, step / STEPS, angle);
      angle = p.angle;
      frames.push({ offset: step / STEPS, transform: p.transform, zIndex: p.zIndex });
    }
    return frames;
  });
}

/** Each dot at rest: the icon as drawn, flat (reduced motion, and before the animation starts). */
export function restTransforms(): string[] {
  return DOTS.map((_, dot) => pose(dot, 0, null).transform);
}
