// Liquid glass, driven by CSS. One file, no dependencies: a <script src>, or an import, in any framework.
//
// Any element whose CSS sets `--glass: liquid` becomes glass: what's behind it bends at its edges, frosts,
// and catches a highlight on its rim. Its `--glass-*` variables are the settings (SETTINGS, below): set them
// in any rule, for any width or state, and the glass follows, transitions included. The element's own
// `background-color` is the tint (make it translucent), its border and shadow stay its own. Take `--glass`
// away (or set it to `none`) and the element is back as it was.
//
// How it bends what's behind, in every browser: a copy of what's behind (the nearest ancestor that paints a
// background, cloned), laid inside the element under its content and bent with `filter: url()`, an SVG filter
// and a displacement map made here for each element's size and corners. The copy follows the page, in step:
// its changes, scrolls, animations, videos, canvases and form fields' values. Iframes are left out; the caret
// and the focus ring don't show in it. Chromium could bend the live page itself (`backdrop-filter: url()`;
// Safari and Firefox can't), but that also bends what the glass paints (its background, ring and shadow), and
// the glass would look different per browser: kept to compare, with `?glass=live` (LIVE, below).

(() => {
  if (typeof window === 'undefined' || window.liquidGlass) return;

  const VERSION = '0.2.6';
  /** On every node this script adds to the page, so its own changes don't count as the page changing. */
  const OWN = 'data-glass-own';
  /** On each glass element: its number, for its filter and rules. */
  const HOST = 'data-glass';
  /** On what, in a glass's copy, paints over that glass: hidden there. */
  const OVER = 'data-glass-over';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const SETTINGS = [
    { name: '--glass-refraction', syntax: '<length>', initial: 24, unit: 'px', min: 0, max: 200, step: 1, label: 'How far the rim bends what is behind it' },
    { name: '--glass-depth', syntax: '<length>', initial: 16, unit: 'px', min: 1, max: 200, step: 1, label: 'How wide the curved rim is' },
    { name: '--glass-lip', syntax: '<number>', initial: 0, min: 0, max: 1, step: 0.01, label: 'A raised lip at the edge, the rim dipping behind it: what it shows looks smaller' },
    { name: '--glass-dispersion', syntax: '<number>', initial: 0, min: 0, max: 1, step: 0.01, label: 'Color split at the rim' },
    { name: '--glass-blur', syntax: '<length>', initial: 0, unit: 'px', min: 0, max: 30, step: 0.5, label: 'Frost' },
    { name: '--glass-saturation', syntax: '<number>', initial: 1, min: 0, max: 3, step: 0.05, label: 'How vivid what is behind looks' },
    { name: '--glass-angle', syntax: '<angle>', initial: 0, unit: 'deg', min: -180, max: 180, step: 1, label: 'Where the light comes from: 0deg from the top, 90deg from the right' },
    { name: '--glass-highlight', syntax: '<number>', initial: 0.3, min: 0, max: 1, step: 0.01, label: 'The light on the rim, on the edge facing the light' },
    { name: '--glass-backlight', syntax: '<number>', initial: 0.15, min: 0, max: 1, step: 0.01, label: 'The light on the far edge, light that crossed the glass and bounced back: as strong as the highlight at the same number' },
    { name: '--glass-shadow', syntax: '<number>', initial: 0, min: 0, max: 1, step: 0.01, label: 'A shade on the rim where the light doesn\'t fall, in the deep colors behind it' },
    { name: '--glass-stroke', syntax: '<length>', initial: 1, unit: 'px', min: 0.5, max: 4, step: 0.5, label: 'How wide the line of light and shade along the edge is' },
  ];
  const cssValue = (setting, value) => `${value}${setting.unit ?? ''}`;

  /** Chromium bends the live page; the others need a copy. `?glass=clone` in the URL forces the copy, to compare. */
  const forced = new URLSearchParams(location.search).get('glass');
  const BLINK = Boolean(navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium'));
  // The copy in every browser, so glass looks the same in each. The live bend (Chromium's backdrop-filter)
  // stays to compare, with ?glass=live: it also bends what the glass element paints itself (its background,
  // ring and shadow), which CSS can't keep out of its backdrop.
  const LIVE = forced === 'live' && BLINK;
  const SCROLL_IN_STEP = new URLSearchParams(location.search).get('glass-scroll') !== 'async';
  /** Safari (and every browser on iOS): its filter coordinates need the box it measures (see the filter). */
  const WEBKIT = !BLINK && !/Firefox\//.test(navigator.userAgent);

  // Registered, the variables are typed (a bad value is ignored), animatable, and not inherited:
  // a child of a glass element isn't glass too.
  function registerProperties() {
    if (!window.CSS?.registerProperty) return;
    const register = (definition) => {
      try {
        CSS.registerProperty(definition);
      } catch {
        // already registered, by the page's own @property or another copy of this file
      }
    };
    register({ name: '--glass', syntax: '*', inherits: false });
    for (const setting of SETTINGS) {
      register({ name: setting.name, syntax: setting.syntax, inherits: false, initialValue: cssValue(setting, setting.initial) });
    }
  }

  // The glass's layers are placed from the element, so it has to hold them, and its position is never touched: `position:
  // relative` on one with none could win over the page's (a sticky header stopped sticking, a dialog left its place).
  // `will-change: position` holds them just the same and moves nothing, not even what's fixed inside (a transform or
  // containment would). In a CSS layer declared before the page's (its sheet goes first in the head), so a page's own
  // `will-change` is kept. Where that one holds nothing (`auto`, `opacity`: animation libraries write them) and the
  // element has no position, it's marked `HELD` (hold) and ours wins.
  const HELD = 'data-glass-held';
  const HOLDS = /(^|[\s,])(position|transform|translate|rotate|scale|perspective|filter)\b/;
  /** A browser that doesn't know it: `relative`, never for dialogs and popovers (the browser's own position loses to it). */
  const PLACED = 'popover' in HTMLElement.prototype ? 'dialog, [popover]' : 'dialog';
  let holdsByWillChange = true;

  /** Whether `will-change: position` holds what's placed in an element, here. */
  function tryWillChange() {
    const box = document.createElement('div');
    box.setAttribute(OWN, '');
    box.style.cssText = 'all:initial;display:block;visibility:hidden;width:9px;height:0;will-change:position';
    const inside = document.createElement('div');
    inside.setAttribute(OWN, '');
    inside.style.cssText = 'all:initial;display:block;position:absolute;left:0;right:0';
    box.append(inside);
    document.body.append(box);
    // no width at all: the page isn't shown, nothing to tell by
    holdsByWillChange = box.offsetWidth === 0 || inside.offsetWidth === box.offsetWidth;
    box.remove();
  }

  /** Marks an element whose own `will-change` would let the layers out. */
  function hold(element) {
    if (!holdsByWillChange || element.hasAttribute(HELD)) return;
    const style = getComputedStyle(element);
    if (style.position === 'static' && !HOLDS.test(style.willChange)) element.setAttribute(HELD, '');
  }

  const hostCSS = () =>
    holdsByWillChange
      ? `@layer usepilot-glass { :where([${HOST}]) { will-change: position; } [${HELD}] { will-change: position !important; } }`
      : `@layer usepilot-glass { :where([${HOST}]:not(${PLACED})) { position: relative; } }`;

  const BASE_CSS = `
:where([${HOST}]) { isolation: isolate; }
.glass-layer, .glass-tint { position: absolute; inset: 0; z-index: -1; border-radius: inherit; corner-shape: inherit; pointer-events: none; }
/* The window reaches past the glass, and a glass near the edge of a box that scrolls made it scroll sideways.
   Layout containment has what reaches out count as drawn, not as content to scroll to (Chrome, Safari), and
   clips nothing: Safari feeds a filter only what a clip shows (an overflow clip here darkened the rim).
   Firefox still counts it: there the layer clips (a clip margin, to keep the frost's edge, counts again). */
.glass-layer { contain: layout; }
${!BLINK && !WEBKIT ? '.glass-layer { overflow: clip; }' : ''}
/* Clipped to the glass by clip-path, set by the script: Safari feeds a filter only the part of the copy an
   overflow clip shows, and the frost reaches just beyond it. */
/* The window: the glass and as far around it as the bend and the frost reach, filtered. It's clipped, so the
   browser paints and filters only that part of the copy: a whole page per glass, painted and filtered whole on
   every change in it, froze with many glasses (in Safari from about 10). Chrome and Firefox clip the window
   itself (a clip inside it was slower with many glasses). Safari is the other way round: the window clipping
   was a third as fast as a clip inside it, with its content contained.*/
.glass-window { position: absolute; ${WEBKIT ? '' : 'overflow: hidden; contain: strict;'} }
.glass-clip { position: absolute; inset: 0; ${WEBKIT ? 'overflow: hidden; contain: strict;' : ''} }
/* The copy, placed with left and top, never a transform (Safari drops a filter on a transformed element). */
.glass-backdrop { position: absolute; left: 0; top: 0; }
/* In a copy: the glass elements themselves (they'd show their own content twice), and what can't be copied. */
.glass-backdrop [${HOST}], .glass-backdrop [data-glass-hidden] { visibility: hidden !important; }
/* In a glass's copy: what paints over that glass (paintedOver), whole: it's in front, not behind. */
.glass-backdrop [${OVER}] { opacity: 0 !important; }
/* Safari: nothing in a copy animates or gets a layer of its own. Safari runs those on its compositor and
   then drops the glass's filter altogether (even with the animations paused); the copy takes the page's
   animated values every frame instead (mirrorStylesOf). */
${WEBKIT ? '.glass-backdrop *, .glass-backdrop *::before, .glass-backdrop *::after { animation: none !important; transition: none !important; will-change: auto !important; }' : ''}
/* Safari: each glass on a layer of its own. Otherwise any change on the page (a field typed into, far from
   every glass) had Safari filter every glass again: 10 glasses ran at 9 fps, 60 with this. Not the window
   itself, nor will-change: those changed nothing. */
${WEBKIT ? '.glass-layer { transform: translateZ(0); }' : ''}
.glass-live { position: absolute; z-index: -1; pointer-events: none; }
.glass-svg { position: fixed; width: 0; height: 0; overflow: hidden; pointer-events: none; }
`;

  // ── The displacement map ───────────────────────────────────────────────────────────────────────────
  // The glass is a slab with a curved rim, `depth` wide, its surface rising as a squircle from the edge to
  // the flat middle. A ray coming straight down bends where it enters the rim (Snell's law, glass's index
  // 1.5) and lands further in: each point of the rim shows what's behind a point toward the middle, most at
  // the very edge. So what's behind curves and squeezes into the rim, and the middle stays as it is.
  //
  // Red and green: where each pixel takes its color from, 128 being right here. Blue: the light, a thin
  // line just inside the edge, brightest where the edge faces the light (and the opposite edge).
  //
  // They're numbers, but a color to Chrome, which turns the map into the screen's own colors before it bends by it:
  // on a wide-gamut screen (P3, a Mac's) a strong green gained red, and what bent up or down leaned sideways too.
  // There the map is written in the screen's colors (a P3 canvas), and nothing's left to turn. (In grey, an image
  // for each of the three, Chrome still leaned: it's the bend itself that turns the map, once red and green are
  // back together.) Safari and Firefox take the map as it is.
  const wideScreen = BLINK ? window.matchMedia('(color-gamut: p3)') : null;
  /** The colors the map is written in: the screen's. */
  const mapSpace = () => (wideScreen?.matches ? 'display-p3' : 'srgb');
  const mapCanvases = {};
  const MAX_MAP = 1024;
  /** The map's pixels per px of the glass, at most: a screen's 2, times a zoom. */
  const MAX_DENSITY = 8;
  /** The screen's pixels per px, up to 2: a phone's 3 cost more than it showed. */
  const screenDensity = () => Math.min(2, window.devicePixelRatio || 1);
  const INDEX = 1.5;
  const SAMPLES = 128;
  // The rim's surface: its height at a point across it (0 at the edge, 1 where the flat middle starts).
  /** Rounded: rises steeply from the edge and levels off (a squircle) */
  const rounded = (t) => Math.pow(1 - Math.pow(1 - t, 4), 0.25);
  /** A lip: rises as `rounded` does, twice as fast, then dips back down toward the middle */
  const lipped = (t) => {
    const dip = 1.1 - Math.sqrt(Math.max(0, 1 - (1 - t) ** 2));
    const blend = t * t * t * (t * (6 * t - 15) + 10);
    return rounded(Math.min(1, 2 * t)) * (1 - blend) + dip * blend;
  };

  /**
   * How far a ray lands from where it entered, across the rim (SAMPLES points, edge first), for a slab as
   * thick as half its rim is wide; as a share of the farthest. Toward the middle where the surface rises,
   * outward where it dips (behind a lip). `lip` mixes the two surfaces, 0 rounded, 1 lipped.
   */
  const bendsByLip = new Map();
  function bendsFor(lip) {
    const key = Math.round(lip * 100) / 100;
    if (bendsByLip.has(key)) return bendsByLip.get(key);
    const surface = (t) => (1 - key) * rounded(t) + key * lipped(t);
    const eta = 1 / INDEX;
    const thickness = 0.5;
    const out = new Float32Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      const t = i / SAMPLES;
      const height = surface(t);
      const slope = (surface(t + 1e-4) - height) / 1e-4;
      const length = Math.hypot(slope, 1);
      // the surface's normal, and the ray refracted through it
      const nx = -slope / length;
      const ny = -1 / length;
      const k = 1 - eta * eta * (1 - ny * ny);
      if (k < 0) continue; // reflected back: no light through
      const c = eta * ny + Math.sqrt(k);
      const rx = -c * nx;
      const ry = eta - c * ny;
      out[i] = rx * ((height + thickness) / ry);
    }
    // The outermost samples, where the rim thins to nothing, bend less: held at the strongest instead, or the
    // spot sampled leaps across a fraction of a pixel there and the edge breaks into dots.
    const peak = out.reduce((best, v, i) => (Math.abs(v) > Math.abs(out[best]) ? i : best), 0);
    for (let i = 0; i < peak; i++) out[i] = out[peak];
    const most = Math.max(...out.map(Math.abs)) || 1;
    const bends = out.map((v) => v / most);
    bendsByLip.set(key, bends);
    return bends;
  }

  /** A color matrix that saturates by `saturation` and darkens to `brightness`: the shade's colors. */
  function deepen(saturation, brightness) {
    const s = saturation;
    const rows = [
      [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
      [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
      [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
    ];
    return `${rows.map((row) => `${row.map((v) => +(v * brightness).toFixed(4)).join(' ')} 0 0`).join('  ')}  0 0 0 1 0`;
  }

  // How often a map is drawn again: every frame when its last one took at most CHEAP_MAP ms and the frame's
  // maps so far, every glass's, leave room (MAP_BUDGET ms), else at most every MAP_EVERY ms.
  const CHEAP_MAP = 4;
  const MAP_BUDGET = 6;
  const MAP_EVERY = 50;
  /** This frame's maps so far, in ms. */
  let mapSpent = 0;

  // ── The corners ────────────────────────────────────────────────────────────────────────────────────
  // Each has its radius and its shape (`corner-shape`, Chrome only for now): the number of its superellipse, 1
  // round, 2 a squircle, 0 a bevel, below 0 cut in, from which every keyword comes.
  const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  const CORNER_SHAPES = { round: 1, squircle: 2, square: Infinity, bevel: 0, scoop: -1, notch: -Infinity };
  /** From here on a corner is as good as square (or, below 0, a notch). */
  const SQUARE = 7;

  /** A corner's shape as CSS computes it (`superellipse(1.33)`, a keyword), as its number; round without one. */
  function cornerShape(value) {
    const text = String(value ?? '').trim();
    if (text in CORNER_SHAPES) return CORNER_SHAPES[text];
    const inner = text.match(/^superellipse\((.+)\)$/)?.[1].trim();
    if (inner === undefined) return 1;
    if (/^[+-]?infinity$/i.test(inner)) return inner.startsWith('-') ? -Infinity : Infinity;
    const number = parseFloat(inner);
    return Number.isNaN(number) ? 1 : number;
  }

  /**
   * The glass's corners, clockwise from the top left: radii in px (a percentage is of the glass's size, `50%` on a
   * circle), all smaller by the same share when two don't fit on a side, as CSS does.
   */
  function cornersOf(style, width, height) {
    const corners = CORNERS.map((name) => {
      const first = style.getPropertyValue(`border-${name}-radius`).trim().split(/\s+/)[0];
      const number = parseFloat(first) || 0;
      const shape = cornerShape(style.getPropertyValue(`corner-${name}-shape`));
      return { radius: first.endsWith('%') ? (number / 100) * Math.min(width, height) : number, shape };
    });
    const [a, b, c, d] = corners.map((corner) => corner.radius);
    const fit = Math.min(1, width / (a + b || 1), height / (b + c || 1), width / (c + d || 1), height / (d + a || 1));
    return corners.map((corner) => ({ radius: corner.radius * fit, shape: corner.shape }));
  }

  /**
   * A corner that isn't round, as a line of points with the way out at each, from its side to its top: measured
   * from `radius` in on both sides (a round corner's center), outward.
   */
  function cornerLine(radius, shape) {
    const steps = 48;
    const inward = shape < 0;
    const power = 2 ** Math.min(SQUARE, Math.abs(shape));
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const turn = (i / steps) * (Math.PI / 2);
      const x = i === steps ? 0 : Math.cos(turn) ** (2 / power);
      const y = i === 0 ? 0 : Math.sin(turn) ** (2 / power);
      const nx = x ** (power - 1);
      const ny = y ** (power - 1);
      const length = Math.hypot(nx, ny) || 1;
      points.push({ x: radius * (inward ? 1 - x : x), y: radius * (inward ? 1 - y : y), nx: nx / length, ny: ny / length });
    }
    return points;
  }

  /**
   * How far in from the edge a point is, and the way out from it, near one corner: `ax`, `ay` from the glass's
   * middle toward that corner, `hw`, `hh` its half sizes. Written into `out`, called for every pixel of the map.
   */
  function edgeNear(corner, hw, hh, reach) {
    const { shape } = corner;
    const r = shape >= SQUARE ? 0 : corner.radius;
    if (r === 0 || shape === 1) {
      return (ax, ay, out) => {
        const qx = ax - hw + r;
        const qy = ay - hh + r;
        out.nx = 0;
        out.ny = 0;
        if (qx > 0 && qy > 0) {
          const d = Math.hypot(qx, qy);
          out.inside = r - d;
          out.nx = qx / d;
          out.ny = qy / d;
        } else {
          out.inside = -(Math.max(qx, qy) - r);
          if (qx > qy) out.nx = 1;
          else out.ny = 1;
        }
      };
    }
    const line = cornerLine(r, shape);
    const power = 2 ** Math.min(SQUARE, Math.abs(shape));
    const beyond = (x, y) => (shape < 0 ? (1 - x) ** power + (1 - y) ** power < 1 : x ** power + y ** power > 1);
    return (ax, ay, out) => {
      const qx = ax - hw + r;
      const qy = ay - hh + r;
      // the straight sides, each as far as the corner starts
      const side = qy <= 0 ? hw - ax : Infinity;
      const top = qx <= 0 ? hh - ay : Infinity;
      out.inside = Math.min(side, top);
      out.nx = side < top ? 1 : 0;
      out.ny = side < top ? 0 : 1;
      // the corner's line, unless a side is nearer (one that bulges out is nearest only from its own square)
      const within = qx > 0 && qy > 0;
      if (!within && (shape >= 1 || Math.hypot(Math.max(0, -qx), Math.max(0, -qy)) >= Math.min(out.inside, reach))) return;
      let best = within ? Infinity : out.inside * out.inside;
      let at = -1;
      let share = 0;
      for (let i = 0; i < line.length - 1; i++) {
        const from = line[i];
        const dx = line[i + 1].x - from.x;
        const dy = line[i + 1].y - from.y;
        const t = Math.max(0, Math.min(1, ((qx - from.x) * dx + (qy - from.y) * dy) / (dx * dx + dy * dy || 1)));
        const ex = from.x + t * dx - qx;
        const ey = from.y + t * dy - qy;
        const d = ex * ex + ey * ey;
        if (d < best) {
          best = d;
          at = i;
          share = t;
        }
      }
      if (at < 0) return;
      const from = line[at];
      const to = line[at + 1];
      const distance = Math.sqrt(best);
      const outside = within && beyond(qx / r, qy / r);
      out.inside = outside ? -distance : distance;
      if (!outside && distance > 0.5 && (share === 0 || share === 1)) {
        // nearest a point of the line (a corner cut in): straight at it
        const point = share ? to : from;
        out.nx = (point.x - qx) / distance;
        out.ny = (point.y - qy) / distance;
        return;
      }
      // the way out, turning along the line, not in steps
      const nx = from.nx + share * (to.nx - from.nx);
      const ny = from.ny + share * (to.ny - from.ny);
      const length = Math.hypot(nx, ny) || 1;
      out.nx = nx / length;
      out.ny = ny / length;
    };
  }

  /**
   * The lens map, at the screen's pixel density: the rim's bend (red, green) and its light and shade (blue, above 128
   * and below it), as an image. Four corners alike: one is worked out, the other three mirror it. (Grey around it, drawn
   * in, made Chrome slower: it draws the image again every frame, and that was the whole region instead of the
   * glass.)
   */
  function makeMap(width, height, o) {
    // as many map pixels as the screen shows of the glass: its own px times the screen's density and the
    // page's scale (Pilot's zoom). Drawn for the page at 100%, a glass zoomed in showed each as a block, and a
    // steep rim broke into grain
    const density = Math.min(MAX_DENSITY, screenDensity() * (o.scale || 1));
    const fit = Math.min(density, MAX_MAP / Math.max(width, height));
    const mw = Math.max(2, Math.round(width * fit));
    const mh = Math.max(2, Math.round(height * fit));
    const canvas = (mapCanvases[o.space] ??= document.createElement('canvas'));
    // Chrome: a px of grey (no bend) around it, for the last smoothing to blend the edge with (filterMarkup)
    const margin = BLINK ? Math.ceil(mw / width) : 0;
    const across = mw + 2 * margin;
    canvas.width = across;
    canvas.height = mh + 2 * margin;
    // read back as a PNG each time: kept in memory (Chrome's canvas on the GPU took 4 to 14 ms to read and
    // encode a card's map, 0.6 ms so; an angle transitioned redrew it at a few frames a second)
    const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: o.space });
    const image = ctx.createImageData(canvas.width, canvas.height);

    const hw = width / 2;
    const hh = height / 2;
    const depth = Math.max(0.5, Math.min(o.depth, hw, hh));
    // the way to the light, on screen (y down): the angle as CSS counts one (rotate, linear-gradient), 0deg
    // up and clockwise, so 90deg is light from the right (counted from the right and the other way round,
    // Pilot's dial, CSS's, pointed elsewhere than the light)
    const angle = (o.angle * Math.PI) / 180;
    const lx = Math.sin(angle);
    const ly = -Math.cos(angle);
    const qw = Math.ceil(mw / 2);
    const qh = Math.ceil(mh / 2);
    const bends = bendsFor(o.lip);
    const line = Math.max(0.25, o.lineWidth);
    // a map pixel's size, in the element's px: the line's inner edge is smoothed over one
    const pixel = width / mw;

    const pixels = new Uint32Array(image.data.buffer);
    // grey: no bend and no light, all of the middle
    pixels.fill(0xff808080);

    // the corners alike: one, for all four quarters; else each for its own (left or right, top or bottom)
    const quarters = [{ sx: -1, sy: -1 }, { sx: 1, sy: -1 }, { sx: 1, sy: 1 }, { sx: -1, sy: 1 }];
    const { highlight, backlight, shadow } = o;
    const alike = o.corners.every((c) => c.radius === o.corners[0].radius && c.shape === o.corners[0].shape);
    const parts = alike ? [{ corner: o.corners[0], quarters }] : o.corners.map((corner, i) => ({ corner, quarters: [quarters[i]] }));
    const edge = { inside: 0, nx: 0, ny: 0 };

    for (const { corner, quarters: sides } of parts) {
      const reach = Math.max(depth, line + pixel);
      const edgeAt = edgeNear(corner, hw, hh, reach);
      const { radius } = corner;
      for (let y = 0; y < qh; y++) {
        const ay = hh - ((y + 0.5) / mh) * height; // from the middle, toward the corner's top (or bottom) edge
        for (let x = 0; x < qw; x++) {
          const ax = hw - ((x + 0.5) / mw) * width; // from the middle, toward its left (or right) edge
          // far from the sides and the corner, as most of a large glass is: nothing
          if (hw - ax >= reach + radius && hh - ay >= reach + radius) break;
          // how far in from the edge, and the way out
          edgeAt(ax, ay, edge);
          const nx = edge.nx;
          const ny = edge.ny;
          // just outside the edge, the edge's bend: the browser blends neighbouring pixels of the map, and a
          // blend of the edge's bend with none lands anywhere in between (dots along the edge)
          const inside = edge.inside <= 0 ? 0.01 : edge.inside;
          if (inside >= depth && inside - pixel / 2 >= line) continue;
          const bend = inside < depth ? bends[Math.min(SAMPLES - 1, Math.floor((inside / depth) * SAMPLES))] : 0;
          // toward the middle: the left and top take from the right and below, higher values
          const dx = Math.round(127 * nx * bend);
          const dy = Math.round(127 * ny * bend);
          // the light: a line `line` wide from the edge, as bright across all of it (a sharp line at any width:
          // brightest halfway and fading to its sides, a 2px line looked blurred), its inner edge smoothed over a
          // pixel; as strong as the edge faces the light, at the `highlight`'s strength, the far edge at the
          // `backlight`'s (light that crossed the glass and bounced off its inside; half the highlight by default:
          // equal, the glass looked lit from both sides, its light's way unreadable). Each its own: the backlight
          // was a share of the highlight, and a backlight of 1 wasn't as bright as a highlight of 1.
          // The shade (`--glass-shadow`) on the same line, as the edge turns from the light: the light less it,
          // as blue above 128, the shade below (the filter splits them), 128 neither
          const lit = Math.min(1, Math.max(0, (line - (inside - pixel / 2)) / pixel));
          for (let i = 0; i < sides.length; i++) {
            const { sx, sy } = sides[i];
            // the way out on screen (y down): (sx × nx, sy × ny)
            const facing = sx * nx * lx + sy * ny * ly;
            const light = facing * facing * (facing < 0 ? backlight : highlight);
            const net = (light - shadow * (1 - facing * facing)) * lit;
            const blue = 128 + Math.round(net > 0 ? 127 * net : 128 * net);
            const at = ((sy < 0 ? y : mh - 1 - y) + margin) * across + (sx < 0 ? x : mw - 1 - x) + margin;
            pixels[at] = (255 << 24) | (blue << 16) | ((128 - sy * dy) << 8) | (128 - sx * dx);
          }
        }
      }
    }
    ctx.putImageData(image, 0, 0);
    // the image, and how far it reaches past the glass on each side
    return { image: canvas.toDataURL(), x: (margin * width) / mw, y: (margin * height) / mh };
  }

  // ── The filter ─────────────────────────────────────────────────────────────────────────────────────
  // Lengths are given in px from the filtered element's box (`box`: its size) and written in
  // the units the browser places right:
  // - Chrome, Firefox: px from the element's corner (userSpaceOnUse).
  // - Safari: fractions of the element's box (objectBoundingBox): its px are the page's, not the element's.
  // The region starts at the box's corner (Safari misplaces one that doesn't) and ends past the lens. The
  // lens map sits at the glass's spot, on a neutral grey: everything else stays put.

  /** Where the lens and the region sit, in the box's units: what changes when the glass only moves. */
  function placement(box, lens, region) {
    const fraction = box.units === 'objectBoundingBox';
    const fx = (v) => (fraction ? v / box.width : v);
    const fy = (v) => (fraction ? v / box.height : v);
    return {
      lens: { x: fx(lens.x), y: fy(lens.y), width: fx(lens.width), height: fy(lens.height) },
      filter: { filterUnits: box.units, primitiveUnits: box.units, x: 0, y: 0, width: fx(region.width), height: fy(region.height) },
    };
  }

  function filterMarkup(box, lens, region, map, o) {
    const place = placement(box, lens, region);
    const fraction = box.units === 'objectBoundingBox';
    const fx = (v) => (fraction ? v / box.width : v);
    const fy = (v) => (fraction ? v / box.height : v);
    // one scale for both axes: in fractions it's of the width across and of the height down, so the map's
    // red and green are evened out to the shorter side first
    const short = fraction ? Math.min(box.width, box.height) : 1;
    const scale = fraction ? (2 * o.refraction) / short : 2 * o.refraction;
    const ax = fraction ? short / box.width : 1;
    const ay = fraction ? short / box.height : 1;
    const keep = (channel) => {
      const rows = ['0 0 0 0 0', '0 0 0 0 0', '0 0 0 0 0'];
      rows[channel] = ['1 0 0 0 0', '0 1 0 0 0', '0 0 1 0 0'][channel];
      return `${rows.join('  ')}  0 0 0 1 0`;
    };
    // The rim squeezes what's behind it into a few pixels: taken from a softened copy there, so its
    // lines don't break into steps; the middle, barely moved, from the sharp one.
    const sharp = o.blur > 0 ? 'frosted' : 'SourceGraphic';
    const softness = Math.hypot(o.blur, 1);
    const displace = (input, amount, result) =>
      `<feDisplacementMap in="${input}" in2="map" scale="${amount}" xChannelSelector="R" yChannelSelector="G" result="${result}"/>`;

    const parts = [];
    if (o.blur > 0) parts.push(`<feGaussianBlur in="SourceGraphic" stdDeviation="${fx(o.blur)} ${fy(o.blur)}" result="frosted"/>`);
    parts.push(
      `<feGaussianBlur in="SourceGraphic" stdDeviation="${fx(softness)} ${fy(softness)}" result="soft"/>`,
      `<feImage href="${map.image}" x="${place.lens.x - fx(map.x)}" y="${place.lens.y - fy(map.y)}" width="${place.lens.width + 2 * fx(map.x)}" height="${place.lens.height + 2 * fy(map.y)}" preserveAspectRatio="none" result="lens"/>`,
      // grey around it: no bend. In Chrome the map has its own: a composite turns its colors once more (mapSpace)
      ...(BLINK ? [] : ['<feFlood flood-color="rgb(128,128,128)" result="neutral"/>', '<feComposite in="lens" in2="neutral" operator="over" result="full"/>']),
      `<feColorMatrix in="${BLINK ? 'lens' : 'full'}" type="matrix" values="${ax} 0 0 0 ${0.5 * (1 - ax)}  0 ${ay} 0 0 ${0.5 * (1 - ay)}  0 0 1 0 0  0 0 0 1 0" result="map"/>`,
      // whether a point is moved, as an alpha: 0 where nothing moves (the map's 128, or 127 rounded the other
      // way: a step of 1/255 from the middle each), 1 from about 3 steps, a fraction of a px. Every moved point
      // is taken from the softened copy: Chrome and Firefox pick the nearest pixel of what's behind, never a
      // blend, and over a steep gradient (a light's soft edge) a point moved by a little broke into grain.
      // Safari blends them: there, as before, only what's moved by a quarter of the most (6% faster)
      `<feComponentTransfer in="${BLINK ? 'lens' : 'full'}" result="away"><feFuncR type="table" tableValues="1 0 1"/><feFuncG type="table" tableValues="1 0 1"/></feComponentTransfer>`,
      `<feColorMatrix in="away" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${WEBKIT ? '4 4 0 0 0' : '40 40 0 0 -0.32'}" result="rim"/>`,
      displace(sharp, scale, 'still'),
    );
    if (o.dispersion > 0) {
      parts.push(
        displace('soft', scale * (1 + 0.25 * o.dispersion), 'd0'),
        `<feColorMatrix in="d0" type="matrix" values="${keep(0)}" result="r"/>`,
        displace('soft', scale * (1 + 0.125 * o.dispersion), 'd1'),
        `<feColorMatrix in="d1" type="matrix" values="${keep(1)}" result="g"/>`,
        displace('soft', scale, 'd2'),
        `<feColorMatrix in="d2" type="matrix" values="${keep(2)}" result="b"/>`,
        `<feComposite in="r" in2="g" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rg"/>`,
        `<feComposite in="rg" in2="b" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="flowing"/>`,
      );
    } else {
      parts.push(displace('soft', scale, 'flowing'));
    }
    parts.push(
      // and smoothed after the bend, by half a px: the spots it picks jump by a px from one point to the next
      // (smoothing the copy before the bend, even by 5px, left it).
      // Not in Safari, which blends them already (and filters on the processor: the lab ran 5% slower)
      ...(WEBKIT ? [] : [`<feGaussianBlur in="flowing" stdDeviation="${fx(0.5)} ${fy(0.5)}" result="smoothed"/>`]),
      `<feComposite in="${WEBKIT ? 'flowing' : 'smoothed'}" in2="rim" operator="in" result="edge"/>`,
      // the rim over the middle: the same as rim plus what the rim leaves of the middle, in one step less
      `<feComposite in="edge" in2="still" operator="over" result="bent"/>`,
    );
    // The light on the rim: what's behind, made far more vivid along the line (so the rim glints in the
    // colors behind it, twice as strongly as the light, at most whole), and white over it. The map's blue
    // holds it above a half (2 × blue − 1, at its strength already: the highlight's or the backlight's; its
    // alpha stands for the 1, so nothing outside the lens), and the shade below (1 − 2 × blue): what's
    // behind, deeper and darker, there.
    const base = o.saturation === 1 ? 'bent' : 'vivid';
    parts.push(
      // a saturation of 1 changes nothing: no step for it
      ...(o.saturation === 1 ? [] : [`<feColorMatrix in="bent" type="saturate" values="${o.saturation}" result="vivid"/>`]),
      `<feColorMatrix in="bent" type="saturate" values="6" result="glowing"/>`,
      `<feColorMatrix in="lens" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 4 -2 0" result="line"/>`,
      `<feComposite in="glowing" in2="line" operator="in" result="glint"/>`,
      `<feComposite in="glint" in2="${base}" operator="over" result="glinting"/>`,
    );
    if (o.shadow > 0) {
      parts.push(
        `<feColorMatrix in="bent" type="matrix" values="${deepen(2, 0.35)}" result="deep"/>`,
        `<feColorMatrix in="lens" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 -2 1 0" result="shaded"/>`,
        `<feComposite in="deep" in2="shaded" operator="in" result="shade"/>`,
        `<feComposite in="shade" in2="glinting" operator="over" result="shading"/>`,
      );
    }
    parts.push(
      `<feColorMatrix in="lens" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 2 -1 0" result="shine"/>`,
      `<feComposite in="shine" in2="${o.shadow > 0 ? 'shading' : 'glinting'}" operator="over"/>`,
    );
    // Each step works out only what's needed (a subregion), not the whole region: what shows is the glass
    // alone (the layer's clip-path), as little as a third of the region, which reaches out for the frost and
    // the bend. Safari reads a step's input only inside the step's own subregion, so a bend (behind a lip,
    // it reads from outside the glass) covers as far as it moves a point; the blurs it reads keep the whole
    // region; the rest is the glass and a pixel around it.
    const area = (margin) => {
      const x = Math.max(0, lens.x - margin);
      const y = Math.max(0, lens.y - margin);
      const right = Math.min(region.width, lens.x + lens.width + margin);
      const bottom = Math.min(region.height, lens.y + lens.height + margin);
      return ` x="${fx(x)}" y="${fy(y)}" width="${fx(right - x)}" height="${fy(bottom - y)}"`;
    };
    const glass = area(1);
    const moved = area(Math.ceil(o.refraction * (1 + 0.25 * o.dispersion)) + 2);
    const markup = parts
      .map((part) => {
        if (part.startsWith('<feImage') || part.startsWith('<feGaussianBlur')) return part;
        return part.replace(/^<(fe\w+)/, (tag, name) => `${tag}${name === 'feDisplacementMap' ? moved : glass}`);
      })
      .join('');
    return { attributes: place.filter, markup };
  }

  // ── What's behind, for the copy ────────────────────────────────────────────────────────────────────

  const isTransparent = (color) => !color || color === 'transparent' || /^rgba\(.*,\s*0\)$/.test(color) || /\/\s*0\)$/.test(color);

  /** The nearest ancestor that paints a background: what the copy is made of. */
  function backdropSourceOf(element) {
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (node === document.body || node === document.documentElement) return document.body;
      const style = getComputedStyle(node);
      if (!isTransparent(style.backgroundColor) || style.backgroundImage !== 'none') return node;
    }
    return document.body;
  }

  // ── What paints over a glass ───────────────────────────────────────────────────────────────────────
  // The copy is all of what's behind's ancestor, and some of it is in front of the glass: a pill over it, a
  // menu, a sticky header. A backdrop shows only what's painted under the element: those are hidden in the
  // copy (they showed twice, the real one and its copy bent).

  /**
   * The page's positioned elements, with their z-index (auto or a number), kept up to date where the page
   * changes: the elements a change touched, and what's in them, are looked at again; the whole page only for
   * a change to its CSS (a `<style>`, a `<link>`), to `<html>` or `<body>`, or a resize. Reading every
   * element's position at each change made a page changing a counter's text 4 times a second (the stress
   * page) an eighth slower in Chrome.
   */
  const positionedMap = new Map();
  let positioned = []; // in the page's order
  let positionsVersion = 0;
  let positionsAll = true; // the whole page to look at
  const positionsTouched = new Set();
  /** Each glass's copy is to be marked again (markOver), at the next frame. */
  let overDirty = false;
  const positionedBySource = new WeakMap();

  /** Looks at `root` and what's in it again: positioned or not, and its z-index (read only if positioned). */
  function lookAtPositions(root) {
    if (!root.isConnected || root.closest(`[${OWN}]`)) return;
    const look = (element) => {
      const style = getComputedStyle(element);
      // one with no position that's isolated (a glass) stacks as a positioned one does, at 0: its z-index does nothing
      if (style.position === 'static' && style.isolation === 'isolate') positionedMap.set(element, 0);
      else if (style.position === 'static') positionedMap.delete(element);
      else positionedMap.set(element, style.zIndex === 'auto' ? 'auto' : Number(style.zIndex) || 0);
    };
    if (root !== document.body) look(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (node.hasAttribute(OWN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let element = walker.nextNode(); element; element = walker.nextNode()) look(element);
  }

  /** The positions, again where the page changed: the list in the page's order. */
  function updatePositions() {
    if (positionsAll) {
      positionedMap.clear();
      lookAtPositions(document.body);
    } else {
      // an element inside another touched is looked at with it
      for (const root of positionsTouched) {
        let inside = false;
        for (let node = root.parentElement; node && !inside; node = node.parentElement) inside = positionsTouched.has(node);
        if (!inside) lookAtPositions(root);
      }
    }
    positionsAll = false;
    positionsTouched.clear();
    for (const element of positionedMap.keys()) if (!element.isConnected) positionedMap.delete(element);
    positioned = [...positionedMap].sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    positionsVersion++;
  }

  /** What a change to the page may have changed of the positions (MutationObserver records, the page's). */
  function touchPositions(record) {
    const target = record.target;
    const element = target.nodeType === 1 ? target : target.parentElement;
    if (!element || positionsAll) return;
    if (element === document.body || element === document.documentElement || !document.body.contains(element) || element.closest('style, link')) {
      positionsAll = true; // its CSS, or everything
      return;
    }
    if (record.type === 'attributes') positionsTouched.add(element);
    else if (record.type === 'childList') {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'STYLE' || node.tagName === 'LINK') positionsAll = true;
        else positionsTouched.add(node);
      }
      for (const node of record.removedNodes) if (node.nodeType === 1 && (node.tagName === 'STYLE' || node.tagName === 'LINK')) positionsAll = true;
    }
  }

  /** The positioned elements in `source`. */
  function positionedIn(source) {
    const cached = positionedBySource.get(source);
    if (cached?.version === positionsVersion) return cached.list;
    const list = source === document.body ? positioned : positioned.filter(([element]) => source.contains(element));
    positionedBySource.set(source, { version: positionsVersion, list });
    return list;
  }

  /**
   * What in `source` paints over `glass`, as CSS stacks them (in one stacking context, the usual case): a
   * positioned element with a higher z-index than the glass's (its own, or its outermost positioned
   * ancestor's with one; the glass stacks as positioned: it's isolated), or the same and later in the page. What's
   * inside a stacking context under the glass is under it too, whatever its own z-index. Not the glass's
   * ancestors, nor what's in it.
   */
  function paintedOver(glass, source) {
    let level = 0;
    for (let node = glass; node && node !== source; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.position !== 'static' && style.zIndex !== 'auto') level = Number(style.zIndex) || 0;
    }
    const over = [];
    const under = []; // stacking contexts under the glass, the innermost last
    for (const [element, z] of positionedIn(source)) {
      while (under.length && !under[under.length - 1].contains(element)) under.pop();
      if (under.length || element.contains(glass) || glass.contains(element)) continue;
      if (over.length && over[over.length - 1].contains(element)) continue; // hidden with it
      const value = z === 'auto' ? 0 : z;
      const later = glass.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (value > level || (value === level && later)) over.push(element);
      else if (z !== 'auto') under.push(element);
    }
    return over;
  }

  /** The page's own background, under a copy of the body (it may paint none of its own). */
  function pageBackground() {
    for (const node of [document.body, document.documentElement]) {
      const color = getComputedStyle(node).backgroundColor;
      if (!isTransparent(color)) return color;
    }
    return 'white';
  }

  /**
   * A copy of `source` with what can't be copied hidden, ids taken off (the page's scripts look them up),
   * and pairs of scrolled elements. `twins` gets each original node's copy (elements and text), so a change
   * to the page can be made to the copy too, and animations followed. A video or a canvas is copied as a
   * canvas of its own (`painted`), drawn from the original every frame: a clone would only show its first
   * frame, or nothing.
   */
  /**
   * How much the page is scaled at `element`, on screen (`rect`, its box there) against its own px: Pilot's zoom
   * scales the body, a page may scale an ancestor. What's measured on screen is divided by it before it's written
   * inside: the copy placed with the screen's numbers landed that many times too far, and too large.
   */
  function scaleOf(element, rect) {
    // whole px: off by less than one, it isn't scaled (a box 40.4px wide isn't 1% larger)
    const rounded = element.offsetWidth;
    if (!(rounded > 0) || !(rect.width > 0) || Math.abs(rect.width - rounded) < 1) return 1;
    // its exact width, border box, for the exact scale
    const style = getComputedStyle(element);
    let own = parseFloat(style.width);
    if (!Number.isFinite(own)) own = rounded;
    else if (style.boxSizing !== 'border-box') {
      own += parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    }
    return own > 0 ? rect.width / own : 1;
  }

  /** The text styles an element takes from what it's in. */
  const INHERITED = [
    'color', 'direction', 'font-family', 'font-feature-settings', 'font-kerning', 'font-size', 'font-stretch', 'font-style',
    'font-variant', 'font-variation-settings', 'font-weight', 'hyphens', 'letter-spacing', 'line-height', 'list-style-position',
    'list-style-type', 'overflow-wrap', 'tab-size', 'text-align', 'text-indent', 'text-shadow', 'text-transform', 'text-wrap',
    'white-space-collapse', 'word-break', 'word-spacing', 'writing-mode',
  ];

  /**
   * What a copy of `source` has to be given to inherit what `source` does, and not the glass's own: the copy is
   * inside the glass, and a glass set in bold had the text behind it bold too, wrapping elsewhere and moving what
   * came after. Only what differs, so what's the same keeps following the page.
   */
  function inheritedBy(source, glass) {
    if (!source.parentElement) return [];
    const theirs = getComputedStyle(source.parentElement);
    const ours = getComputedStyle(glass);
    const line = parseFloat(theirs.lineHeight) / parseFloat(theirs.fontSize);
    return INHERITED.filter((name) => theirs.getPropertyValue(name) !== ours.getPropertyValue(name) || (name === 'line-height' && theirs.fontSize !== ours.fontSize)).map((name) => [
      name,
      // as a number, as pages set it: read in px, text of another size would take the same
      name === 'line-height' && Number.isFinite(line) ? String(line) : theirs.getPropertyValue(name),
    ]);
  }

  function copyOf(source, twins = new WeakMap()) {
    const scrolled = [];
    const media = [];
    const fields = [];
    // Built node by node from the page, the script's own elements skipped whole (other glasses' layers, with
    // their copies): a clone of the whole would clone every other glass's copy too, and many glasses over one
    // background grew with their square.
    const twinOf = (original) => {
      const twin = original.cloneNode(false);
      twins.set(original, twin);
      if (original.nodeType !== 1) return twin;
      if (twin.id) twin.removeAttribute('id');
      const tag = original.tagName;
      if (/^(SCRIPT|IFRAME|OBJECT|EMBED)$/.test(tag)) twin.setAttribute('data-glass-hidden', '');
      if (tag === 'VIDEO' || tag === 'CANVAS') media.push([original, twin]);
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') fields.push([original, twin]);
      if (original.scrollTop || original.scrollLeft || original.scrollHeight > original.clientHeight + 1 || original.scrollWidth > original.clientWidth + 1) {
        scrolled.push([original, twin]);
        // The copy is scrolled, never scrolled by hand: `hidden` keeps it a plain box that clips (no
        // scrollbar twice, and Safari doesn't give it a scrolling layer of its own, which moves what its
        // filter measures)
        const style = getComputedStyle(original);
        if (/auto|scroll/.test(style.overflowX)) twin.style.overflowX = 'hidden';
        if (/auto|scroll/.test(style.overflowY)) twin.style.overflowY = 'hidden';
      }
      return twin;
    };
    const copy = twinOf(source);
    const pending = [[source, copy]];
    while (pending.length) {
      const [original, twin] = pending.pop();
      for (let child = original.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 1 && child.hasAttribute(OWN)) continue;
        const childTwin = twinOf(child);
        twin.appendChild(childTwin);
        if (child.firstChild) pending.push([child, childTwin]);
      }
    }
    let root = copy;
    const painted = [];
    for (const [original, twin] of media) {
      const canvas = paintedTwinOf(original, twin);
      if (twin === copy) root = canvas;
      twins.set(original, canvas);
      painted.push([original, canvas]);
    }
    root.setAttribute('inert', '');
    root.setAttribute('aria-hidden', 'true');
    return { copy: root, scrolled, twins, painted, fields };
  }

  /**
   * Gives a copied form field what the designer typed, ticked or picked, or a script set: none of it is in
   * the page's HTML, nor tells when it changes, so it's compared every frame. A file field shows its own
   * (a browser never lets a page set one). Only read here: what differs is added to `writes`, done once
   * every glass has read (a field's scroll read after another's value was written had the browser lay out
   * the page and all its copies again, for each field of each glass).
   */
  function planField(original, twin, writes) {
    if (original.tagName === 'SELECT') {
      const options = original.options;
      if (twin.options.length === options.length) {
        for (let i = 0; i < options.length; i++) {
          const selected = options[i].selected;
          if (twin.options[i].selected !== selected) writes.push(() => (twin.options[i].selected = selected));
        }
      }
    } else if (original.type === 'checkbox' || original.type === 'radio') {
      const { checked, indeterminate } = original;
      if (twin.checked !== checked) writes.push(() => (twin.checked = checked));
      if (twin.indeterminate !== indeterminate) writes.push(() => (twin.indeterminate = indeterminate));
    } else if (original.type !== 'file' && twin.value !== original.value) {
      const value = original.value;
      writes.push(() => (twin.value = value));
    }
    // a long value scrolls inside its field
    const { scrollLeft, scrollTop } = original;
    if (twin.scrollLeft !== scrollLeft || twin.scrollTop !== scrollTop) {
      writes.push(() => {
        twin.scrollLeft = scrollLeft;
        twin.scrollTop = scrollTop;
      });
    }
  }

  /**
   * The canvas standing in for a copied video or canvas: the same attributes (its class, its style), laid
   * out the same. A video's picture sits in its box by `object-fit` (browsers contain it by default): the
   * canvas, drawn at the video's own size, gets the original's.
   */
  function paintedTwinOf(original, twin) {
    if (original.tagName === 'CANVAS') return twin; // a cloned canvas is blank, the same size: drawn into
    const canvas = document.createElement('canvas');
    for (const { name, value } of twin.attributes) {
      if (!/^(src|poster|autoplay|controls|width|height|preload|loop|muted|playsinline)$/i.test(name)) canvas.setAttribute(name, value);
    }
    const style = getComputedStyle(original);
    canvas.style.objectFit = style.objectFit;
    canvas.style.objectPosition = style.objectPosition;
    canvas.width = original.videoWidth || 0;
    canvas.height = original.videoHeight || 0;
    twin.replaceWith(canvas);
    return canvas;
  }

  // ── A glass element ────────────────────────────────────────────────────────────────────────────────

  let count = 0;
  let svgRoot;

  // The page's boxes, read once per frame for every glass that asks.
  const rects = new Map();
  let rectsAt = -1;
  function rectOf(element, now) {
    if (now !== rectsAt) {
      rects.clear();
      rectsAt = now;
    }
    let rect = rects.get(element);
    if (!rect) rects.set(element, (rect = element.getBoundingClientRect()));
    return rect;
  }

  // The page's animations, read once for every glass every few frames: each glass reading its own
  // background's would read every other glass's copy too. The script's own (the copies') are left out.
  let pageAnimations = [];
  let animationsReadAt = -Infinity;
  const ownTargets = new WeakMap();
  // Whether each of the page's animations runs on the page's clock, read once for all glasses: Safari took
  // half a millisecond to give an animation's timeline (it brings the page's styles up to date first), for
  // every animation of every glass, every few frames
  const onPageClock = new WeakMap();
  const runsOnPageClock = (animation) => {
    let on = onPageClock.get(animation);
    if (on === undefined) onPageClock.set(animation, (on = animation.timeline === document.timeline));
    return on;
  };

  function animationsOfPage(now = performance.now()) {
    if (now - animationsReadAt < 100) return pageAnimations;
    animationsReadAt = now;
    pageAnimations = document.getAnimations().filter((animation) => {
      const target = animation.effect?.target;
      if (!target) return false;
      let own = ownTargets.get(target);
      if (own === undefined) ownTargets.set(target, (own = isOwn(target)));
      return !own;
    });
    return pageAnimations;
  }
  const glasses = new Map();

  /**
   * Safari: a box scrolled behind a glass is scrolled by the script, by the wheel's (the trackpad's) moves, so
   * it moves in the same frame as its copy. Safari scrolls it on a thread of its own, frames ahead of the page,
   * and the copy, moved in the page's next frame, trailed it while it scrolled. The trackpad's momentum comes
   * as wheel events too; at the box's end the wheel is Safari's again (the page scrolls on, no bounce in the
   * box). Rejected: a background fixed to the window inside the box, meant to have Safari scroll it with the
   * page's frames: it still trailed. `?glass-scroll=async` leaves Safari's own scrolling, to compare.
   */
  /**
   * Chrome: a scrolled box's copy follows it through scroll-driven animations, which Chrome runs on the
   * thread that scrolls, in the same frame. Moved in the page's next frame, the copy trailed a fling on
   * Android (a row already gone by still showed in the glass). The copy stays unscrolled, and each of its
   * children moves by the box's scroll; its range is set again when the box's grows. Not Safari, whose filter
   * goes with any animation in the copy, nor Firefox, which has no scroll-driven animations yet. A sticky
   * element in the copy doesn't stick then (the copy isn't scrolled). Text right in the box can't be moved
   * apart: such a box's copy is scrolled as before. The moves are added to the children's own `translate`: they
   * replaced it at first, and a child centered with `translate: -50%` was off center in the copy.
   */
  const SCROLL_TIMELINE = BLINK && SCROLL_IN_STEP && typeof ScrollTimeline === 'function';
  const followers = new WeakMap();
  const followable = new WeakMap();

  /**
   * Whether a scrolled box's copy can follow it by moving its children (`followScroll`), asked once per copy.
   * Not a box with text right in it (it can't be moved apart from the box), nor a box no one can scroll by
   * hand (`overflow: hidden`, a box that only clips what sticks out): a script's scroll is in the page's
   * frame anyway. Nor a box a child of which has its `translate` transitioned: Chrome doesn't transition a
   * value an animation already moves, so the child's copy jumped to where the transition goes (a hover's
   * lift showed whole for a frame or two, then went back to the start and glided).
   */
  function canFollow(original, twin) {
    if ([...twin.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim())) return false;
    const { overflowX, overflowY } = getComputedStyle(original);
    if (!/auto|scroll/.test(overflowX + overflowY)) return false;
    return ![...original.children].some((child) => {
      const style = getComputedStyle(child);
      const properties = style.transitionProperty.split(',');
      const durations = style.transitionDuration.split(',');
      return properties.some((property, i) => /^\s*(all|translate)\s*$/.test(property) && parseFloat(durations[i % durations.length]) > 0);
    });
  }
  function followScroll(original, twin) {
    if (!followable.has(twin)) followable.set(twin, canFollow(original, twin));
    if (!followable.get(twin)) return false;
    if (twin.scrollTop) twin.scrollTop = 0;
    if (twin.scrollLeft) twin.scrollLeft = 0;
    const y = original.scrollHeight - original.clientHeight;
    const x = original.scrollWidth - original.clientWidth;
    for (const child of twin.children) {
      const known = followers.get(child);
      if (known && known.x === x && known.y === y && known.source === original) continue;
      known?.animations.forEach((animation) => animation.cancel());
      const animations = [];
      // added to the child's own translate (a blob centered with `translate: -50%`), never in its place
      if (y > 0) animations.push(child.animate([{ translate: '0 0' }, { translate: `0 ${-y}px` }], { timeline: new ScrollTimeline({ source: original, axis: 'y' }), fill: 'both', composite: 'add' }));
      if (x > 0) animations.push(child.animate([{ translate: '0 0' }, { translate: `${-x}px 0` }], { timeline: new ScrollTimeline({ source: original, axis: 'x' }), fill: 'both', composite: 'add' }));
      followers.set(child, { animations, x, y, source: original });
    }
    return true;
  }

  const inStep = new WeakSet();
  function scrollInStep(box) {
    if (inStep.has(box)) return;
    inStep.add(box);
    box.addEventListener('wheel', (event) => {
      if (event.defaultPrevented || event.ctrlKey) return; // a box inside took it, or a pinch
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.clientHeight : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      const can = (element) =>
        (dy < 0 && element.scrollTop > 0) || (dy > 0 && element.scrollTop + element.clientHeight < element.scrollHeight - 1) ||
        (dx < 0 && element.scrollLeft > 0) || (dx > 0 && element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
      // a box inside that scrolls that way scrolls itself
      for (let node = event.target; node instanceof Element && node !== box; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1) {
          const { overflowX, overflowY } = getComputedStyle(node);
          if (/auto|scroll/.test(overflowX + overflowY) && can(node)) return;
        }
      }
      if (!can(box)) return;
      event.preventDefault();
      box.scrollLeft += dx;
      box.scrollTop += dy;
      glasses.forEach((glass) => glass.syncScroll());
    }, { passive: false });
  }

  function readSettings(style) {
    const settings = {};
    for (const setting of SETTINGS) {
      const value = parseFloat(style.getPropertyValue(setting.name));
      settings[setting.name.slice('--glass-'.length)] = Number.isFinite(value) ? value : setting.initial;
    }
    return settings;
  }

  class Glass {
    constructor(element) {
      this.element = element;
      this.number = ++count;
      this.version = 0;
      this.mapKey = '';
      this.filterKey = '';
      this.mapAt = 0;
      this.mapCost = 0;
      element.setAttribute(HOST, String(this.number));

      this.filter = document.createElementNS(SVG_NS, 'filter');
      this.filter.setAttribute('color-interpolation-filters', 'sRGB');
      svgRoot.append(this.filter);

      if (LIVE) {
        // a layer larger than the glass by as far as the rim reaches, its backdrop bent, clipped to the glass:
        // backdrop-filter sees only what's behind its own element, and the frost reaches beyond the glass
        this.live = this.ownDiv('glass-live');
        element.prepend(this.live);
      } else {
        // layer (the glass's shape, clipping) > window (around the glass, filtered) > backdrop (the copy),
        // then the tint over it
        this.layer = this.ownDiv('glass-layer');
        this.window = this.ownDiv('glass-window');
        const clip = this.ownDiv('glass-clip');
        this.backdrop = this.ownDiv('glass-backdrop');
        this.tint = this.ownDiv('glass-tint');
        clip.append(this.backdrop);
        this.window.append(clip);
        this.layer.append(this.window);
        element.prepend(this.layer, this.tint);
        // its copy is taken by `recopyAll`, with the other glasses made at the same time
      }
    }

    /**
     * An element of the script's own, named by its class (`<glass-layer>`): not a `div`, so the page's
     * elements keep their places among their siblings of a type (`div:nth-of-type(2)`, a selector a tool like
     * Pilot finds an element by), though the layer goes first inside the glass.
     */
    ownDiv(className) {
      const div = document.createElement(className);
      div.className = className;
      div.setAttribute(OWN, '');
      div.setAttribute('aria-hidden', 'true');
      return div;
    }

    /** Takes a new copy of what's behind (the page changed there). */
    recopy() {
      if (LIVE) return;
      this.putCopy(this.takeCopy());
      this.settle();
    }

    /**
     * The copy, made from the page: it only reads the page. Glasses made together read first, all of them,
     * then put their copies in: putting one in before the next reads had the page laid out again for each.
     */
    takeCopy() {
      const source = backdropSourceOf(this.element);
      const made = copyOf(source);
      const rect = source.getBoundingClientRect();
      // the copy's size in the page's own px, not the screen's: a page scaled (a zoom, a scaled ancestor) scales it
      const scale = scaleOf(source, rect);
      const isBody = source === document.body;
      // the body may be shorter than what it holds: the copy is as tall as the page
      const height = isBody ? Math.max(rect.height, document.documentElement.scrollHeight) / scale : rect.height / scale;
      return { source, made, width: rect.width / scale, height, background: isBody ? pageBackground() : '', inherited: inheritedBy(source, this.element) };
    }

    putCopy({ source, made, width, height, background, inherited }) {
      const { copy, scrolled, twins, painted, fields } = made;
      this.source = source;
      copy.style.cssText += `;margin:0;position:relative;inset:auto;transform:none;max-width:none;min-width:0;box-sizing:border-box;width:${width}px;height:${height}px;`;
      this.backdrop.style.background = background;
      for (const name of INHERITED) this.backdrop.style.removeProperty(name);
      for (const [name, value] of inherited) this.backdrop.style.setProperty(name, value);
      this.backdrop.replaceChildren(copy);
      this.scrolled = scrolled;
      this.twins = twins;
      this.painted = painted;
      this.fields = [];
      this.adopt(fields);
      this.nearAt = -Infinity;
      this.followed = new Map();
      this.held = new WeakSet();
      // what paints over the glass, hidden in it: at the next frame, with every glass's (markOver)
      overDirty = true;
    }

    /** What in the copy paints over the glass (paintedOver): only reads the page. */
    planOver() {
      const next = new Set();
      if (LIVE || !this.source || !this.twins) return next;
      for (const element of paintedOver(this.element, this.source)) {
        const twin = this.twins.get(element);
        if (twin?.nodeType === 1) next.add(twin);
      }
      return next;
    }

    /** Hides it in the copy, and shows again what no longer does. */
    markOver(next) {
      // only what changed: an attribute set again, the same, still has the browser restyle the copy
      const before = this.over ?? new Set();
      for (const twin of before) if (!next.has(twin)) twin.removeAttribute(OVER);
      for (const twin of next) if (!before.has(twin) || !twin.hasAttribute(OVER)) twin.setAttribute(OVER, '');
      this.over = next;
    }

    /** The copy's scroll and animations, once it's in. */
    settle() {
      this.syncScroll();
      this.syncAnimations();
    }

    /**
     * Makes the page's changes behind the glass to the copy, as they happen (before the next frame): a text
     * changed, an attribute, children added or removed (that element copied again). What can't be matched
     * to the copy (a change to the copied element itself) takes a whole new copy.
     */
    mirror(records) {
      let again = false;
      let moved = false; // what may move boxes: an element copied again, a style or a class
      for (const record of records) {
        const target = record.target;
        if (!target.isConnected) continue; // inside something since removed: the change that removed it does
        const twin = this.twins?.get(target);
        if (!twin || target === this.source) {
          again = true;
          break;
        }
        if (record.type === 'characterData') {
          twin.data = target.data;
        } else if (record.type === 'attributes') {
          const name = record.attributeName;
          if (name === 'id') continue;
          const value = target.getAttribute(name);
          if (value === null) twin.removeAttribute(name);
          else twin.setAttribute(name, value);
          // what copyOf sets on a copied element (scrolled boxes, videos) depends on its attributes
          if (name === 'style' || name === 'class' || name === 'autoplay') {
            this.copyAgain(target);
            moved = true;
          }
        } else if (twin.parentNode) {
          this.copyAgain(target);
          // only text put in (a number changed): no new boxes to scroll or animate
          if ([...record.addedNodes].some((node) => node.nodeType === 1)) moved = true;
        }
      }
      if (again) return this.recopy();
      // a text or an attribute changed in place is all: elements copied again need their scroll, their
      // and animations (each reads the page's layout, for every glass)
      if (!moved) return;
      this.syncScroll();
      this.syncAnimations();
    }

    /** Copies one element of the page again, in place in the copy. */
    copyAgain(original) {
      const twin = this.twins.get(original);
      if (!twin?.parentNode) return;
      const { copy, scrolled, painted, fields } = copyOf(original, this.twins);
      copy.removeAttribute('inert');
      copy.removeAttribute('aria-hidden');
      twin.replaceWith(copy);
      this.scrolled = [...this.scrolled.filter(([, old]) => old.isConnected), ...scrolled];
      this.painted = [...this.painted.filter(([, old]) => old.isConnected), ...painted];
      this.fields = this.fields.filter(([, old]) => old.isConnected);
      this.adopt(fields);
      this.nearAt = -Infinity;
      overDirty = true;
    }

    /**
     * Takes the copy's form fields in. A radio button, and a field tied to a form by `form="…"`, belongs to
     * a form of the script's own, one per form of the page's: a copied radio button is otherwise in its
     * original's group (same name, same form, or none, in the same document), and checking it would uncheck
     * the page's; and a field tied to the page's form would be sent with it. Other fields are in the copy's
     * own form, or none: never sent. The fields keep their names and classes, so the page's CSS still
     * matches them. `autofocus` is taken off: the copy never takes the focus.
     */
    adopt(fields) {
      for (const [original, twin] of fields) {
        twin.removeAttribute('autofocus');
        if (original.type === 'radio' || original.hasAttribute('form')) twin.setAttribute('form', this.formFor(original.form));
        // the clone has its value, ticked and picked; the rest follows once it's near the glass
        this.fields.push([original, twin]);
      }
    }

    /** The script's own form standing for `form` (null: fields in no form) in this glass's copy. */
    formFor(form) {
      this.forms ??= new Map();
      let own = this.forms.get(form);
      if (!own) {
        own = document.createElement('form');
        own.id = `glass-form-${this.number}-${this.forms.size}`;
        own.setAttribute(OWN, '');
        own.setAttribute('aria-hidden', 'true');
        own.hidden = true;
        own.addEventListener('submit', (event) => event.preventDefault());
        svgRoot.after(own);
        this.forms.set(form, own);
      }
      return own.id;
    }

    /** Adds to `writes` what the copy's near fields need to show what the page's do (see `planField`). */
    planFields(writes) {
      for (const [original, twin] of this.nearFields ?? this.fields ?? []) if (twin.isConnected) planField(original, twin, writes);
    }

    /**
     * Draws each video and canvas behind the glass into its copy. Called once the page's own frame
     * callbacks have run, before the browser paints: a canvas the page drew this frame (WebGL too, whose
     * picture is gone once shown) is copied in the same frame, never one behind. A video from another site
     * draws too: the copy can't be read back, only shown, which is all it's for.
     */
    paint() {
      for (const [original, twin] of this.nearPainted ?? this.painted ?? []) {
        if (!twin.isConnected) continue;
        const video = original.tagName === 'VIDEO';
        const width = video ? original.videoWidth : original.width;
        const height = video ? original.videoHeight : original.height;
        if (!width || !height || (video && original.readyState < 2)) continue;
        // a video that hasn't moved on keeps its frame; a canvas may have been drawn any time
        if (video && twin.width === width && twin.height === height && twin.glassFrame === original.currentTime) continue;
        if (twin.width !== width) twin.width = width;
        if (twin.height !== height) twin.height = height;
        const pen = twin.getContext('2d');
        pen.clearRect(0, 0, width, height);
        try {
          pen.drawImage(original, 0, 0, width, height);
          twin.glassFrame = video ? original.currentTime : undefined;
        } catch {
          // a canvas that can't be drawn from (an offscreen one's placeholder, mid-resize): next frame
        }
      }
    }


    /**
     * Keeps the copy's animations in step with the page's: each runs on the original's clock (its start
     * time, speed and pause). A copied CSS animation is the copy's own, restarted when it was copied; what
     * the copy can't get from CSS (an animation a script started, a transition under way) is made again on
     * it from the original's keyframes. Checked every few frames: animations start and stop without the
     * page changing. Safari's copies have no animations: their values are copied instead (`planMirrors`).
     */
    syncAnimations() {
      for (const write of this.planAnimations()) write();
    }

    /**
     * What `syncAnimations` would change, without changing it yet: reading an animation after one was changed
     * had Safari bring the whole page's styles up to date first, a few milliseconds each time, so all the
     * glasses read first and write after (`syncAnimationsOf`). Making a copy's animation, or dropping one
     * whose element was copied again, is done at once: it's rare.
     */
    planAnimations() {
      const writes = [];
      if (!this.twins) return writes;
      if (WEBKIT) return this.planMirrors();
      const followed = new Map();
      const taken = new Set();
      // the copy's own CSS animations, by element, asked for once: asking each element restyled the whole
      // page each time (the browser brings styles up to date first, and setting a start time outdates them)
      let ownByTarget;
      const ownOf = (twin) => {
        if (!ownByTarget) {
          ownByTarget = new Map();
          for (const own of this.backdrop.getAnimations({ subtree: true })) {
            const target = own.effect?.target;
            if (!target || !own.animationName) continue;
            if (!ownByTarget.has(target)) ownByTarget.set(target, []);
            ownByTarget.get(target).push(own);
          }
        }
        return ownByTarget.get(twin) ?? [];
      };
      for (const animation of animationsOfPage()) {
        // cancelled since the page's animations were read (they're read at most every 100ms): it plays no more,
        // and has no time to copy; its copy is let go below, as one the page no longer plays
        if (animation.playState === 'idle') continue;
        const effect = animation.effect;
        const twin = effect?.target && this.twins.get(effect.target);
        if (!twin) continue;
        const pseudo = effect.pseudoElement ?? null;
        let copy = this.followed.get(animation);
        // its element copied again since (a change to it): the new copy's animation is found again
        if (copy && !copy.effect?.target?.isConnected) {
          if (!copy.animationName) copy.cancel();
          copy = undefined;
        }
        if (!copy) {
          if (animation.animationName) {
            copy = ownOf(twin).find((own) => own.animationName === animation.animationName && (own.effect.pseudoElement ?? null) === pseudo && !taken.has(own));
          }
          if (!copy) {
            try {
              copy = twin.animate(effect.getKeyframes(), { ...effect.getTiming(), ...(pseudo ? { pseudoElement: pseudo } : {}) });
            } catch {
              continue; // keyframes this browser can't play back
            }
          }
        }
        taken.add(copy);
        followed.set(animation, copy);
        // far from the glass: held still (it would only make the filter run again), caught up once near. One
        // held isn't asked again: asking an animation anything has Safari bring the page's styles up to date
        // first, for each of every glass's
        if (this.far?.has(effect.target)) {
          if (!this.held.has(copy)) {
            writes.push(() => copy.pause());
            this.held.add(copy);
          }
          continue;
        }
        this.held.delete(copy);
        // a timeline of its own (scroll-driven) follows the copy's scroll; the page's clock is shared
        if (!runsOnPageClock(animation)) continue;
        const rate = animation.playbackRate;
        if (copy.playbackRate !== rate) writes.push(() => (copy.playbackRate = rate));
        const start = animation.startTime;
        if (animation.playState === 'running' && start === null) {
          // just started (a transition the page began this frame): no start time yet, read again next frame.
          // Held at its first frame until the next look, 100ms on, the copy stood still while the page moved.
          animationsReadAt = -Infinity;
          this.animationsDue = true;
        } else if (animation.playState === 'paused' || start === null) {
          const time = animation.currentTime;
          if (copy.playState !== 'paused') writes.push(() => copy.pause());
          // no time (not started yet): nothing to hold the copy at. Setting none on a copy that has one throws.
          if (time !== null && copy.currentTime !== time) writes.push(() => (copy.currentTime = time));
        } else if (copy.startTime !== start) {
          writes.push(() => (copy.startTime = start));
        }
      }
      // what the page no longer plays, the copy doesn't either
      for (const [animation, copy] of this.followed) {
        if (!followed.has(animation) && !copy.animationName) writes.push(() => copy.cancel());
      }
      this.followed = followed;
      return writes;
    }

    /**
     * Safari: which animated values the copy takes from the page, every frame (`mirrorStylesOf`): each near
     * animation's properties, on its element's copy (or its pseudo-element's). What stopped being animated
     * gets the copy's own value back (the original's inline one, if any); what's far keeps its last value.
     * Returns those writes, done after every glass has read.
     */
    planMirrors() {
      const writes = [];
      const mirrors = new Map();
      for (const animation of animationsOfPage()) {
        const effect = animation.effect;
        const target = effect?.target;
        const twin = target && this.twins.get(target);
        if (!twin) continue;
        const pseudo = effect.pseudoElement ?? null;
        const key = mirrorKey(twin, pseudo);
        let mirror = mirrors.get(key);
        if (!mirror) {
          const old = this.mirrors?.get(key);
          mirror = { target, twin, pseudo, props: new Set(), far: this.far?.has(target) ?? false, style: old?.style ?? getComputedStyle(target, pseudo) };
          mirrors.set(key, mirror);
        }
        for (const prop of animatedProperties(animation)) mirror.props.add(prop);
      }
      for (const [key, old] of this.mirrors ?? []) {
        const now = mirrors.get(key);
        const gone = [...old.props].filter((prop) => !now?.props.has(prop));
        if (gone.length) writes.push(() => unmirror(old, gone));
      }
      for (const mirror of mirrors.values()) mirror.props = [...mirror.props];
      this.mirrors = mirrors;
      return writes;
    }

    /**
     * What of the page is near enough to show through the glass: the window around it, and a margin for what
     * moves in before the next look (every few frames, and as soon as the glass moves). Only the fields,
     * videos, canvases and animations there are kept in step, every frame; the rest of the copy is held
     * still. Each costs, and a change far from the glass made its filter run again for nothing: many glasses
     * over a busy page didn't keep up.
     */
    refreshNear(now, view) {
      const moved = !this.view || Math.abs(view.left - this.view.left) > 16 || Math.abs(view.top - this.view.top) > 16;
      if (!moved && now - this.nearAt < 100) return;
      this.view = view;
      this.nearAt = now;
      const near = (element) => {
        const rect = rectOf(element, now);
        return rect.right > view.left && rect.left < view.right && rect.bottom > view.top && rect.top < view.bottom;
      };
      this.nearFields = this.fields.filter(([original]) => near(original));
      this.nearPainted = this.painted.filter(([original]) => near(original));
      const far = new WeakSet();
      for (const animation of animationsOfPage(now)) {
        const target = animation.effect?.target;
        if (target && this.twins.has(target) && !near(target)) far.add(target);
      }
      this.far = far;
      // followed with the other glasses', after the frame's updates (`syncAnimationsOf`)
      this.animationsDue = true;
    }

    syncScroll() {
      for (const [original, twin] of this.scrolled ?? []) {
        if (WEBKIT && SCROLL_IN_STEP) scrollInStep(original);
        if (SCROLL_TIMELINE && followScroll(original, twin)) continue;
        twin.scrollTop = original.scrollTop;
        twin.scrollLeft = original.scrollLeft;
      }
    }

    /** Every frame: the settings, the size and where the copy goes. Cheap when nothing changed. */
    update(now) {
      const style = getComputedStyle(this.element);
      const settings = readSettings(style);
      // the glass's size: the element's border box (live), or the layer inside its border (copy)
      const own = this.element.getBoundingClientRect();
      const layerBox = LIVE ? own : this.layer.getBoundingClientRect();
      const width = LIVE ? own.width / scaleOf(this.element, own) : this.layer.clientWidth;
      const height = LIVE ? own.height / scaleOf(this.element, own) : this.layer.clientHeight;
      if (!width || !height) return;
      const shaped = cornersOf(style, width, height);
      const corners = shaped.map((corner) => `${corner.radius}px`).join(' ');
      const shapes = shaped.map((corner) => corner.shape).join(' ');
      // the bend, at most 60% of the shorter side: a small chip bends gently, a large card fully, a ball whose
      // rim is its radius stretches its middle to the edge. Past that the edge breaks up (rings, a doubled
      // outline): it reads further than the middle, then past the other side
      settings.refraction = Math.min(settings.refraction, 0.6 * Math.min(width, height));
      const reach = Math.ceil(settings.refraction * 1.3 + settings.blur * 3 + 4);

      // Copy: the window around the glass is filtered, the copy in it placed where the original is; the lens
      // is the glass's spot in the window. A move only moves the copy in it.
      let lens = { x: 0, y: 0, width, height };
      // how much the page is scaled at the glass (Pilot's zoom): what's measured on screen is divided by it, and
      // the map is drawn that much finer
      let scale = LIVE ? scaleOf(this.element, own) : 1;
      if (!LIVE) {
        const frame = [reach, width, height].join('|');
        if (frame !== this.frame) {
          this.frame = frame;
          Object.assign(this.window.style, { left: `${-reach}px`, top: `${-reach}px`, width: `${width + 2 * reach}px`, height: `${height + 2 * reach}px` });
        }
        // measured on screen, placed in the glass's own px: divided by how much the page is scaled there
        scale = scaleOf(this.layer, layerBox);
        const sourceBox = this.source.getBoundingClientRect();
        const left = Math.round((sourceBox.left - layerBox.left) / scale) + reach;
        const top = Math.round((sourceBox.top - layerBox.top) / scale) + reach;
        if (left !== this.left || top !== this.top) {
          this.left = left;
          this.top = top;
          this.backdrop.style.left = `${left}px`;
          this.backdrop.style.top = `${top}px`;
        }
        lens = { x: reach, y: reach, width, height };
        const margin = reach + 80;
        this.refreshNear(now, { left: layerBox.left - margin, top: layerBox.top - margin, right: layerBox.left + width + margin, bottom: layerBox.top + height + margin });
        // corners that aren't round: the layer's own (it takes the glass's radius and shape), which inset() can't make
        const clip = shaped.every((corner) => corner.shape === 1) ? `inset(0 round ${corners})` : 'border-box';
        if (clip !== this.clip) {
          this.clip = clip;
          this.layer.style.clipPath = clip;
        }
        this.tint.style.backgroundColor = style.backgroundColor;
        this.tint.style.backgroundImage = style.backgroundImage;
      }
      if (LIVE) {
        const place = [reach, this.element.clientLeft, this.element.clientTop, width, height, corners].join('|');
        if (place !== this.place) {
          this.place = place;
          Object.assign(this.live.style, {
            left: `${-reach - this.element.clientLeft}px`,
            top: `${-reach - this.element.clientTop}px`,
            width: `${width + 2 * reach}px`,
            height: `${height + 2 * reach}px`,
            clipPath: `inset(${reach}px round ${corners})`,
          });
        }
        lens = { x: reach, y: reach, width, height };
      }
      // the box the filter is measured in: the filtered window's, in fractions for Safari, px for the others
      const box = !LIVE && WEBKIT
        ? { units: 'objectBoundingBox', width: width + 2 * reach, height: height + 2 * reach }
        : { units: 'userSpaceOnUse', width: 1, height: 1 };
      // from the box's corner to past the lens, by as far as the filter reaches
      const region = { width: lens.x + width + reach, height: lens.y + height + reach };

      // the map's density in steps (a zoom's steps, a screen's): redrawn when it changes by a quarter, not on every
      // frame of a zoom gesture
      const density = Math.round(Math.min(MAX_DENSITY, screenDensity() * scale) * 4) / 4;
      const space = mapSpace();
      const mapKey = [space, Math.round(width), Math.round(height), corners, shapes, settings.depth, settings.lip, settings.stroke, settings.angle, settings.shadow, settings.highlight, settings.backlight, density].join('|');
      // The map again (a setting it holds changed: a field dragged, a transition): every frame while it's cheap
      // (a button, a card: an angle or a stroke transitioned glides), else at most every MAP_EVERY ms (a large
      // panel's took a frame's worth; drawn every frame, the page stuttered). Its cost is timed each time.
      const cheap = this.mapCost <= CHEAP_MAP && mapSpent + this.mapCost <= MAP_BUDGET;
      if (mapKey !== this.mapKey && (cheap || now - this.mapAt > MAP_EVERY)) {
        const start = performance.now();
        this.mapKey = mapKey;
        this.mapAt = now;
        this.map = makeMap(width, height, { space, corners: shaped, depth: settings.depth, lip: settings.lip, lineWidth: settings.stroke, angle: settings.angle, shadow: settings.shadow, highlight: settings.highlight, backlight: settings.backlight, scale: density / screenDensity() });
        this.filterKey = '';
        this.mapCost = performance.now() - start;
        mapSpent += this.mapCost;
      }
      // The filter is rebuilt when the glass changes shape or settings, never when it only moves (dragged,
      // scrolled, the page reflowed): the window moves with it, and the lens stays where it is in it.
      if (!this.map) return;
      const filterKey = [mapKey, box.width, box.height, settings.refraction, settings.dispersion, settings.blur, settings.saturation, settings.highlight].join('|');
      const placeKey = [lens.x, lens.y, region.width, region.height].join('|');
      if (filterKey === this.filterKey && placeKey === this.placeKey) return;
      this.filterKey = filterKey;
      this.placeKey = placeKey;
      const { attributes, markup } = filterMarkup(box, lens, region, this.map, settings);
      for (const [name, value] of Object.entries(attributes)) this.filter.setAttribute(name, String(value));
      this.filter.innerHTML = markup;
      // a new id each time: Safari caches a filter's output by its id
      this.filter.id = `glass-${this.number}-${++this.version}`;
      const bend = `url(#${this.filter.id})`;
      if (LIVE) {
        this.live.style.backdropFilter = bend;
        this.live.style.webkitBackdropFilter = bend;
      } else this.window.style.filter = bend;
      this.element.setAttribute('data-glass-ready', '');
    }

    dispose() {
      this.filter.remove();
      this.layer?.remove();
      this.tint?.remove();
      this.live?.remove();
      this.forms?.forEach((form) => form.remove());
      this.element.removeAttribute(HOST);
      this.element.removeAttribute(HELD);
      this.element.removeAttribute('data-glass-ready');
    }
  }

  // ── Which elements are glass ───────────────────────────────────────────────────────────────────────

  const isOwn = (node) => Boolean((node.nodeType === 1 ? node : node.parentElement)?.closest(`[${OWN}]`));
  const wantsGlass = (element) => {
    const value = getComputedStyle(element).getPropertyValue('--glass').trim();
    return value !== '' && value !== 'none';
  };

  /** Takes new copies for `list`: all read the page, then all put theirs in, so it's laid out once. */
  // ── Safari: animated values copied ───────────────────────────────────────────────────────────────
  const keyframeProps = new WeakMap();
  /** The CSS properties an animation changes, from its keyframes (asked once). */
  function animatedProperties(animation) {
    let props = keyframeProps.get(animation);
    if (!props) {
      props = new Set();
      try {
        for (const frame of animation.effect.getKeyframes()) {
          for (const name of Object.keys(frame)) {
            if (name === 'offset' || name === 'computedOffset' || name === 'easing' || name === 'composite') continue;
            props.add(name === 'cssFloat' ? 'float' : name === 'cssOffset' ? 'offset' : name.startsWith('--') ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
          }
        }
      } catch {
        // keyframes this browser can't give
      }
      keyframeProps.set(animation, props);
    }
    return props;
  }

  // a pseudo-element's values go in a stylesheet of the script's own, by an attribute on its element's copy
  let mirrorSheet;
  let mirrorIds = new WeakMap();
  let mirrorCount = 0;
  const pseudoRules = new Map();
  function mirrorKey(twin, pseudo) {
    let id = mirrorIds.get(twin);
    if (!id) mirrorIds.set(twin, (id = String(++mirrorCount)));
    return pseudo ? `${id}${pseudo}` : id;
  }
  function writePseudo(mirror, values) {
    const id = mirrorKey(mirror.twin, null);
    if (mirror.twin.getAttribute('data-glass-mirror') !== id) mirror.twin.setAttribute('data-glass-mirror', id);
    const key = `${id}${mirror.pseudo}`;
    if (values) pseudoRules.set(key, `[data-glass-mirror="${id}"]${mirror.pseudo} { ${mirror.props.map((prop, i) => `${prop}: ${values[i]} !important;`).join(' ')} }`);
    else pseudoRules.delete(key);
    if (!mirrorSheet) {
      mirrorSheet = document.createElement('style');
      mirrorSheet.setAttribute(OWN, '');
      document.head.append(mirrorSheet);
    }
    mirrorSheet.textContent = [...pseudoRules.values()].join('\n');
  }
  /** Gives the copy back its own values for properties no longer animated. */
  function unmirror(mirror, props) {
    if (mirror.pseudo) {
      mirror.props = mirror.props.filter((prop) => !props.includes(prop));
      writePseudo(mirror, mirror.props.length ? mirror.values : null);
      return;
    }
    for (const prop of props) {
      const own = mirror.target.style?.getPropertyValue(prop);
      if (own) mirror.twin.style.setProperty(prop, own, mirror.target.style.getPropertyPriority(prop));
      else mirror.twin.style.removeProperty(prop);
    }
  }

  /**
   * Every frame, in Safari: each near animated value of the page onto the copy. All the glasses read first
   * and write after: a read after a write had Safari restyle the page each time.
   */
  function mirrorStylesOf(list) {
    const changed = [];
    for (const glass of list) {
      for (const mirror of glass.mirrors?.values() ?? []) {
        if (mirror.far) continue;
        const values = mirror.props.map((prop) => mirror.style.getPropertyValue(prop));
        if (mirror.pseudo) {
          if (!mirror.values || values.some((value, i) => value !== mirror.values[i])) changed.push([mirror, values]);
        } else if (values.some((value, i) => mirror.twin.style.getPropertyValue(mirror.props[i]) !== value)) {
          changed.push([mirror, values]);
        }
      }
    }
    for (const [mirror, values] of changed) {
      mirror.values = values;
      if (mirror.pseudo) writePseudo(mirror, values);
      else mirror.props.forEach((prop, i) => mirror.twin.style.setProperty(prop, values[i], 'important'));
    }
  }

  /** The glasses' animations followed, all read first, then all written (see `planAnimations`). */
  function syncAnimationsOf(list) {
    const writes = list.flatMap((glass) => glass.planAnimations());
    for (const write of writes) {
      // an animation the page changed between the read and the write (it ended, it was cancelled) can refuse
      // one: the next sync catches up. A write that throws stopped the glass for good (the frame loop with it).
      try {
        write();
      } catch {}
    }
  }

  function recopyAll(list) {
    if (LIVE || !list.length) return;
    const taken = list.map((glass) => glass.takeCopy());
    list.forEach((glass, i) => glass.putCopy(taken[i]));
    list.forEach((glass) => glass.syncScroll());
    syncAnimationsOf(list);
  }

  function scan() {
    const wanted = new Set();
    // the page's elements, the script's own skipped whole (each glass's copy is a page of its own)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (node.hasAttribute(OWN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let element = walker.nextNode(); element; element = walker.nextNode()) {
      if (wantsGlass(element)) wanted.add(element);
    }
    for (const [element, glass] of glasses) {
      if (!wanted.has(element) || !element.isConnected) {
        glass.dispose();
        glasses.delete(element);
      }
    }
    const made = [];
    for (const element of wanted) {
      if (glasses.has(element)) continue;
      prepare();
      const glass = new Glass(element);
      glasses.set(element, glass);
      made.push(glass);
    }
    for (const element of glasses.keys()) hold(element);
    recopyAll(made);
  }

  /**
   * What the script adds to the page, added with the first glass, not before: a page without glass (or not yet)
   * is left as it is. Its stylesheets, the element its filters go in, and (copy only) the probe that has videos
   * and canvases drawn into the copies, an element of its own out of the page's tree (in a shadow root, so
   * changing it isn't a change to the page) that changes width every frame while there's something to draw,
   * to have a resize observer run after the page's frame callbacks (where it draws its canvases) and before
   * the paint.
   */
  let prepared = false;
  let probe;
  function prepare() {
    if (prepared) return;
    prepared = true;
    tryWillChange();
    const sheet = (css, own) => {
      const style = document.createElement('style');
      style.setAttribute(OWN, own);
      style.textContent = css;
      return style;
    };
    svgRoot = document.createElementNS(SVG_NS, 'svg');
    svgRoot.setAttribute(OWN, '');
    svgRoot.setAttribute('class', 'glass-svg');
    svgRoot.setAttribute('aria-hidden', 'true');
    // `first`: a tool that copies the page (Pilot) puts this one first there too
    document.head.prepend(sheet(hostCSS(), 'first'));
    document.head.append(sheet(BASE_CSS, ''));
    document.body.append(svgRoot);
    if (!LIVE) {
      const host = document.createElement('div');
      host.setAttribute(OWN, '');
      host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict;';
      probe = host.attachShadow({ mode: 'closed' }).appendChild(document.createElement('div'));
      probe.style.height = '1px';
      new ResizeObserver(() => {
        const writes = [];
        glasses.forEach((glass) => glass.planFields(writes));
        for (const write of writes) write();
        glasses.forEach((glass) => glass.paint());
      }).observe(probe);
      document.body.append(host);
    }
  }

  function start() {
    // the settings' types first, so their transitions and values work before anything is glass
    registerProperties();

    let scanQueued = true;
    const queueScan = () => (scanQueued = true);

    // Stylesheets can't be watched, but their <style> and <link> elements can: an edit to a rule (a tool like
    // Pilot, hot reload) changes one of them, and that's when `--glass` may have changed. A change behind a
    // glass element (copy only) is made to its copy too, before the next frame.
    new MutationObserver((records) => {
      let pageChanged = false;
      const behind = new Map();
      for (const record of records) {
        if (isOwn(record.target)) continue;
        if (record.type === 'attributes' && [HOST, HELD, 'data-glass-ready'].includes(record.attributeName)) continue;
        // the script's own elements put in or taken out (a glass's layer, the forms for its fields)
        if (record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].every((node) => node.nodeType === 1 && node.hasAttribute(OWN))) continue;
        // a text can't change which elements are glass, nor what's positioned
        if (record.type !== 'characterData') {
          pageChanged = true;
          touchPositions(record);
        } else if (record.target.parentElement?.tagName === 'STYLE') positionsAll = true; // a stylesheet's text
        if (!LIVE) {
          for (const glass of glasses.values()) {
            if (!glass.source?.contains(record.target) || glass.element.contains(record.target)) continue;
            if (!behind.has(glass)) behind.set(glass, []);
            behind.get(glass).push(record);
          }
        }
      }
      if (pageChanged) queueScan();
      behind.forEach((changes, glass) => glasses.has(glass.element) && glass.mirror(changes));
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });

    window.addEventListener('resize', () => {
      queueScan();
      positionsAll = true;
      recopyAll([...glasses.values()]);
    });
    // a scrolled container behind the glass scrolls its copy too
    if (!LIVE) document.addEventListener('scroll', () => glasses.forEach((glass) => glass.syncScroll()), { capture: true, passive: true });

    // Safari: a state the page's CSS follows changed (the pointer over an element or off it, a press, focus).
    // Its copies have no transitions, and match the new state at once: a hover's light behind the glass jumped
    // to where the hover puts it, and back on leaving, for the few frames until the page's animations were read
    // again (every 100ms). They're read in this frame instead (`tick`), the transition found and its first value
    // written on the copy before Safari paints (a hover's lift blinked, 2026-12-15).
    let statesChanged = false;
    if (WEBKIT && !LIVE) {
      for (const type of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'focusin', 'focusout']) {
        document.addEventListener(type, () => (statesChanged = true), { capture: true, passive: true });
      }
    }

    // videos and canvases into the copies: the probe (prepare) changes width every frame there's something to draw
    let flip = false;

    const tick = (now) => {
      // the next frame asked first: whatever throws in this one (reported as usual), the glass keeps drawing.
      // Asked last, an error froze every glass on the page until a reload.
      requestAnimationFrame(tick);
      mapSpent = 0;
      if (scanQueued) {
        scanQueued = false;
        scan();
      }
      // a copy put in, the page or its CSS changed: what's in front of each glass, again; every glass reads,
      // then every glass marks (cheap: what's positioned is looked for once per change, for all glasses over
      // the same background)
      if (!LIVE && glasses.size && (positionsAll || positionsTouched.size)) {
        updatePositions();
        overDirty = true;
      }
      if (overDirty) {
        overDirty = false;
        const plans = [...glasses.values()].map((glass) => [glass, glass.planOver()]);
        plans.forEach(([glass, next]) => glass.markOver(next));
      }
      glasses.forEach((glass) => glass.update(now));
      if (statesChanged) {
        statesChanged = false;
        animationsReadAt = -Infinity;
        glasses.forEach((glass) => (glass.animationsDue = true));
      }
      const due = [...glasses.values()].filter((glass) => glass.animationsDue);
      if (due.length) {
        due.forEach((glass) => (glass.animationsDue = false));
        syncAnimationsOf(due);
      }
      if (WEBKIT) mirrorStylesOf(glasses.values());
      if (probe && [...glasses.values()].some((glass) => glass.painted?.length || glass.fields?.length)) probe.style.width = (flip = !flip) ? '1px' : '2px';
    };
    requestAnimationFrame(tick);
  }

  /** Tools (Pilot) find the script here: that it's installed, its settings, and a nudge after a change it can't see. */
  window.liquidGlass = {
    version: VERSION,
    mode: LIVE ? 'live' : 'copy',
    settings: SETTINGS.map((setting) => ({ ...setting })),
    refresh: () => recopyAll([...glasses.values()]),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
