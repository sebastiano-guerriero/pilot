// Progressive blur, driven by CSS. An element whose CSS sets `--progressive-blur: background` blurs what's behind it,
// more and more along a direction; `content` blurs the element itself. Importing this file is all it takes:
//
//   .header { --progressive-blur: background; --progressive-blur-to-blur: 16px; --progressive-blur-direction: 0deg; }
//
// CSS has no such blur: `blur()` is the same everywhere, and one blur faded in by a mask shows the sharp text through
// the blurred one. So the script adds a few layers to the element, each a `backdrop-filter: blur()` that fades in over
// its own stretch and stays from there on. Blurs over each other add up (as squares: 3px then 4px is 5px), so each
// layer only adds what's missing to reach the blur its stretch ends with, and the whole follows a straight line from
// the first blur to the last. Bands that fade in and out, each its own blur (the usual recipe), need more of them and
// stay sharp for longer than their ends say.
//
// The layers' CSS reads the element's settings, so the browser does everything from there: a transition, a width, a
// hover change them with no script running. The script only puts the layers in, and takes them out.
(() => {
  if (typeof window === 'undefined' || window.progressiveBlur) return;

  const VERSION = '0.1.0';
  /** On every element the script adds. */
  const OWN = 'data-progressive-blur-own';
  /** On each element that has the blur: its number. */
  const HOST = 'data-progressive-blur';
  /** On an ancestor that clips an image with the blur (Blur.clip). */
  const CLIPS = 'data-progressive-blur-clips';
  const TYPES = ['background', 'content'];

  const SETTINGS = [
    { name: '--progressive-blur-direction', syntax: '<angle>', initial: '180deg', label: 'The way it goes, as a CSS gradient: 180deg from top to bottom' },
    { name: '--progressive-blur-from', syntax: '<length-percentage>', initial: '0%', label: 'Where the blur starts to change, along the direction' },
    { name: '--progressive-blur-from-blur', syntax: '<length>', initial: '0px', label: 'The blur there, and before it' },
    { name: '--progressive-blur-to', syntax: '<length-percentage>', initial: '100%', label: 'Where it stops changing' },
    { name: '--progressive-blur-to-blur', syntax: '<length>', initial: '16px', label: 'The blur there, and after it' },
  ];

  // Where each layer's stretch ends, along the way (0 to 1): short ones first, where a small step in blur shows most.
  // Six are within a few levels of a true progressive blur (each line of pixels blurred on its own), 3 aren't, and
  // more look the same.
  const LAYERS = 6;
  const stops = Array.from({ length: LAYERS + 1 }, (_, i) => (i / LAYERS) ** 2);

  // What the layers work with, from the settings (`px`: a length as a number, which CSS has no other way to give in
  // every browser). `flip` is 1 when the blur gets weaker along the way: the same as a stronger one the other way.
  const WORKED_OUT = [
    ['--_pb-low', '<number>', '0'],
    ['--_pb-high', '<number>', '0'],
    ['--_pb-flip', '<number>', '0'],
    ['--_pb-direction', '<angle>', '0deg'],
    ['--_pb-start', '<length-percentage>', '0%'],
    ['--_pb-end', '<length-percentage>', '100%'],
  ];

  function registerProperties() {
    const register = (definition) => {
      try {
        CSS.registerProperty(definition);
      } catch {
        // already registered, by the page's own @property
      }
    };
    register({ name: '--progressive-blur', syntax: '*', inherits: false });
    // inherited, for the layers to read them: Safari gave an `inherit` of one that isn't the value of whichever
    // element asked first, and every blur on the page was the same (each element with the blur starts from the
    // defaults all the same: cssText)
    for (const { name, syntax, initial } of SETTINGS) register({ name, syntax, inherits: true, initialValue: initial });
    for (const [name, syntax, initialValue] of WORKED_OUT) register({ name, syntax, inherits: true, initialValue });
  }

  const px = (length) => `tan(atan2(max(0px, ${length}), 1px))`;
  const FROM = px('var(--progressive-blur-from-blur)');
  const TO = px('var(--progressive-blur-to-blur)');
  const along = (t) => `calc(var(--_pb-start) + ${t} * (var(--_pb-end) - var(--_pb-start)))`;
  const START = 'var(--progressive-blur-from)';
  const END = 'max(var(--progressive-blur-from), var(--progressive-blur-to))';

  function layerCSS(i) {
    const before = stops[i - 1];
    const at = stops[i];
    // the blur still missing: the square root of (blur at its end)² − (blur at its start)²
    const missing = `(var(--_pb-high) - var(--_pb-low)) * ${at - before} * (2 * var(--_pb-low) + (var(--_pb-high) - var(--_pb-low)) * ${at + before})`;
    const blur = `blur(calc(1px * sqrt(max(0, ${missing}))))`;
    const mask = `linear-gradient(var(--_pb-direction), transparent ${along(before)}, #000 ${along(at)})`;
    return `progressive-blur-layer:nth-of-type(${i + 1}) { -webkit-backdrop-filter: ${blur}; backdrop-filter: ${blur}; -webkit-mask-image: ${mask}; mask-image: ${mask}; }`;
  }

  /** Elements that hold no others: their layers go right after them. */
  const HOLDS_NONE = new Set(['img', 'video', 'canvas', 'iframe', 'embed', 'object', 'input', 'textarea', 'select', 'svg', 'hr']);

  // The layers are placed from the element, so it has to hold them, and its position is never touched: `position:
  // relative` on one with none could win over the page's (a sticky header stopped sticking, a dialog left its place).
  // `will-change: position` holds them just the same and moves nothing, not even what's fixed inside (a transform or
  // containment would). In a CSS layer declared before the page's (its sheet goes first in the head), so a page's own
  // `will-change` is kept. Where that one holds nothing (`auto`, `opacity`: animation libraries write them) and the
  // element has no position, it's marked `HELD` (hold) and ours wins.
  const HELD = 'data-progressive-blur-held';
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

  // The element's own part is in a layer, before every other (the sheet goes first in the head): whatever the page says
  // of the settings and of `will-change` wins, utilities in a layer too. The script's elements' are
  // important: a page's `.card > * { position: relative }` isn't about them.
  const cssText = () => `
/* the types again, for a copy of the page that doesn't run the script (registerProperties) */
${[...SETTINGS.map(({ name, syntax, initial }) => [name, syntax, initial]), ...WORKED_OUT].map(([name, syntax, initial]) => `@property ${name} { syntax: "${syntax}"; inherits: true; initial-value: ${initial}; }`).join('\n')}
@layer progressive-blur {
  [${HOST}] { ${SETTINGS.map(({ name }) => `${name}: initial;`).join(' ')} }
  [${HOST}]:not(${[...HOLDS_NONE].join(', ')}) { isolation: isolate; }
  ${
    holdsByWillChange
      ? `[${HOST}]:not(${[...HOLDS_NONE].join(', ')}), [${CLIPS}] { will-change: position; }
  /* and in a glass's copy of the page, which takes will-change off in Safari */
  [${HELD}], .glass-backdrop [${HOST}], .glass-backdrop [${CLIPS}] { will-change: position !important; }`
      : `[${HOST}]:not(${[...HOLDS_NONE].join(', ')}, ${PLACED}), [${CLIPS}] { position: relative; }`
  }
}
progressive-blur, progressive-blur-layer, progressive-blur > img {
  all: initial !important;
  display: block !important;
  position: absolute !important;
  inset: 0 !important;
  border-radius: inherit !important;
  corner-shape: inherit !important;
  pointer-events: none !important;
}
progressive-blur {
  z-index: 2147483647 !important;
  --_pb-low: min(${FROM}, ${TO});
  --_pb-high: max(${FROM}, ${TO});
  --_pb-flip: clamp(0, (${FROM} - ${TO}) * 1000, 1);
  --_pb-direction: calc(var(--progressive-blur-direction) + var(--_pb-flip) * 180deg);
  --_pb-start: calc(${START} + var(--_pb-flip) * (100% - ${END} - ${START}));
  --_pb-end: calc(${END} + var(--_pb-flip) * (100% - ${START} - ${END}));
}
progressive-blur > img { width: 100% !important; height: 100% !important; border-radius: 0 !important; }
/* over the element's background, under its content */
progressive-blur[type=background] { z-index: -1 !important; }
progressive-blur-layer:nth-of-type(1) { -webkit-backdrop-filter: blur(calc(1px * var(--_pb-low))); backdrop-filter: blur(calc(1px * var(--_pb-low))); }
${stops.slice(1).map((_, i) => layerCSS(i + 1)).join('\n')}
`;
  // `all: initial` leaves custom properties alone; what the layers set themselves comes after it, important too.
  const sheetText = () => cssText().replace(/((?:-webkit-)?(?:backdrop-filter|mask-image): [^;]+);/g, '$1 !important;');

  let count = 0;
  let sheet;

  class Blur {
    constructor(element, type) {
      this.element = element;
      this.beside = HOLDS_NONE.has(element.localName);
      this.clips = new Set();
      element.setAttribute(HOST, String(++count));
      this.box = document.createElement('progressive-blur');
      this.box.setAttribute(OWN, '');
      this.box.setAttribute('aria-hidden', 'true');
      // not one of the element's children to the page's CSS that spaces them (`space-y`: `:not([hidden]) ~ …`)
      this.box.setAttribute('hidden', '');
      for (let i = 0; i <= LAYERS; i++) {
        const layer = document.createElement('progressive-blur-layer');
        layer.setAttribute(OWN, '');
        this.box.append(layer);
      }
      this.setType(type);
      this.place();
    }

    /** First in the element: a page's `:last-child` still finds its own. Beside one that holds none, right after it. */
    place() {
      if (this.beside) {
        if (this.element.nextSibling !== this.box) this.element.after(this.box);
      } else if (this.element.firstChild !== this.box) this.element.prepend(this.box);
    }

    setType(type) {
      // nothing sits on top of an image's own content, and what's behind it doesn't show: always over it
      const to = this.beside ? 'content' : type;
      if (this.box.getAttribute('type') !== to) this.box.setAttribute('type', to);
    }

    /**
     * Beside its element, what clips it (a card with `overflow: hidden`, a carousel) has to clip the layers too: they're
     * placed (`position: absolute`), and one that isn't positioned lets them out. It's made to hold them, unless
     * something else in it is placed from further out, and would move. Notes whether round corners cut the element (`square`).
     */
    clip() {
      this.cut = false;
      if (!this.beside || /absolute|fixed/.test(getComputedStyle(this.element).position)) return;
      for (let up = this.element.parentElement; up && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        if (/[1-9]/.test(style.borderRadius)) this.cut = true;
        if (up.hasAttribute(CLIPS)) this.clips.add(up);
        else if (style.position === 'static' && !this.placedFurther(up)) {
          up.setAttribute(CLIPS, '');
          this.clips.add(up);
        }
        if (this.clips.has(up)) hold(up);
      }
    }

    /** Whether something of the page's in `up` is placed from outside it. */
    placedFurther(up) {
      return [...up.querySelectorAll('*')].some(
        (inside) => !isOwn(inside) && getComputedStyle(inside).position === 'absolute' && inside.offsetParent && !up.contains(inside.offsetParent),
      );
    }

    /** Beside its element: its box, shape, moves and settings, which it doesn't inherit. */
    follow() {
      const style = getComputedStyle(this.element);
      const own = {
        ...Object.fromEntries(SETTINGS.map(({ name }) => [name, style.getPropertyValue(name)])),
        'border-radius': style.borderRadius,
        'corner-shape': style.getPropertyValue('corner-shape'),
        'z-index': style.zIndex,
        position: style.position === 'fixed' ? 'fixed' : 'absolute',
        visibility: style.visibility,
        transform: style.transform,
        translate: style.translate,
        rotate: style.rotate,
        scale: style.scale,
        'transform-origin': style.transformOrigin,
      };
      own['clip-path'] = this.square(style);
      const target = this.element.getBoundingClientRect();
      const width = this.element.offsetWidth ?? target.width;
      const height = this.element.offsetHeight ?? target.height;
      if (!target.width || !target.height) own.visibility = 'hidden';
      this.write(own);
      if (!target.width || !target.height) return;
      // Where it is: off by how much, in the page's own px (it may be scaled), and moved by that. No need to know what
      // it's placed from. Turned or scaled, the element's box in whole px; otherwise as it is on screen.
      const plain = style.transform === 'none' && (style.rotate || 'none') === 'none' && (style.scale || 'none') === 'none';
      const scale = plain ? target.width / width || 1 : 1;
      this.write({ width: `${plain ? target.width / scale : width}px`, height: `${plain ? target.height / scale : height}px`, right: 'auto', bottom: 'auto', left: `${this.left ?? 0}px`, top: `${this.top ?? 0}px` });
      const box = this.box.getBoundingClientRect();
      const x = (target.left - box.left) / scale;
      const y = (target.top - box.top) / scale;
      if (Math.abs(x) < 0.05 && Math.abs(y) < 0.05) return;
      this.left = (this.left ?? 0) + x;
      this.top = (this.top ?? 0) + y;
      this.write({ left: `${this.left}px`, top: `${this.top}px` });
    }

    /**
     * An image with round corners, its own or of what clips it: a square copy of it under the layers, the whole cut to its corners. The layers blur
     * what they see in their box, and past a round corner that's the page: it came in as a pale glow. Cut by a
     * clip-path, they see only what's in the box. Not a see-through image (the sharp copy would show under the blur), nor
     * corners a clip-path can't draw. Returns the clip-path.
     */
    square(style) {
      const shape = style.getPropertyValue('corner-shape');
      // (Chrome says `round` as `superellipse(1)`)
      const round = shape.split(' ').every((corner) => ['', 'round', 'superellipse(1)'].includes(corner));
      const wanted = this.element.localName === 'img' && (this.cut || /[1-9]/.test(style.borderRadius)) && style.opacity === '1' && round;
      if (!wanted) {
        this.copy?.remove();
        this.copy = null;
        return 'none';
      }
      if (!this.copy) {
        this.copy = document.createElement('img');
        this.copy.setAttribute(OWN, '');
        this.copy.alt = '';
        this.copy.decoding = 'sync';
        this.box.prepend(this.copy);
      }
      const src = this.element.currentSrc || this.element.src;
      if (this.copy.src !== src) this.copy.src = src;
      for (const name of ['object-fit', 'object-position', 'filter', 'background-color']) {
        const value = style.getPropertyValue(name);
        if (this.copy.style.getPropertyValue(name) !== value) this.copy.style.setProperty(name, value, 'important');
      }
      return `inset(0 round ${style.borderRadius})`;
    }

    write(values) {
      this.written ??= {};
      for (const [name, value] of Object.entries(values)) {
        if (this.written[name] === value) continue;
        this.written[name] = value;
        this.box.style.setProperty(name, value, name.startsWith('--') ? '' : 'important');
      }
    }

    dispose() {
      this.box.remove();
      this.element.removeAttribute(HOST);
      if (!this.element.hasAttribute(CLIPS)) this.element.removeAttribute(HELD);
      for (const up of this.clips) if (![...blurs.values()].some((blur) => blur !== this && blur.clips.has(up))) {
        up.removeAttribute(CLIPS);
        if (!up.hasAttribute(HOST)) up.removeAttribute(HELD);
      }
    }
  }

  const blurs = new Map();

  function prepare() {
    if (sheet) return;
    tryWillChange();
    sheet = document.createElement('style');
    sheet.setAttribute(OWN, '');
    sheet.textContent = sheetText();
    document.head.prepend(sheet);
  }

  /** First in the head still: layers in a stylesheet put before it later would lose to it (the glass script's may). */
  function keepFirst() {
    for (let node = sheet?.previousElementSibling; node; node = node.previousElementSibling) {
      if (/^(style|link)$/.test(node.localName) && !node.hasAttribute('data-glass-own')) return document.head.prepend(sheet);
    }
  }

  const typeOf = (element) => {
    const value = getComputedStyle(element).getPropertyValue('--progressive-blur').trim();
    return TYPES.includes(value) ? value : null;
  };

  /** Which elements have the blur now: layers for the new ones, none for those that lost it. */
  function scan() {
    const wanted = new Map();
    // the page's elements: not the script's own, nor the glass script's copies of the page (their layers are copied)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (node.hasAttribute(OWN) || node.hasAttribute('data-glass-own') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let element = walker.nextNode(); element; element = walker.nextNode()) {
      const type = typeOf(element);
      if (type) wanted.set(element, type);
    }
    for (const [element, blur] of blurs) {
      if (wanted.has(element)) continue;
      blur.dispose();
      blurs.delete(element);
    }
    for (const [element, type] of wanted) {
      const blur = blurs.get(element);
      if (blur) {
        blur.setType(type);
        blur.place();
      } else {
        prepare();
        blurs.set(element, new Blur(element, type));
      }
    }
    keepFirst();
    for (const blur of blurs.values()) {
      if (!blur.beside) hold(blur.element);
      blur.clip();
    }
    followAll();
  }

  // Beside their element (an image), every frame while there are some: nothing tells when a box moves.
  let following = false;
  function followAll() {
    if (following) return;
    const tick = () => {
      const beside = [...blurs.values()].filter((blur) => blur.beside);
      following = beside.length > 0;
      if (!following) return;
      for (const blur of beside) blur.follow();
      requestAnimationFrame(tick);
    };
    tick();
  }

  // The page looked at again at the next frame, then at most every SCAN_EVERY ms: a page that changes all the time
  // (a counter, a chart) isn't looked through at every change.
  const SCAN_EVERY = 100;
  let scannedAt = -Infinity;
  let queued = false;
  function queueScan() {
    if (queued) return;
    queued = true;
    const run = () =>
      requestAnimationFrame(() => {
        queued = false;
        scannedAt = performance.now();
        scan();
      });
    const wait = scannedAt + SCAN_EVERY - performance.now();
    if (wait > 0) setTimeout(run, wait);
    else run();
  }

  const isOwn = (node) => node.nodeType === 1 && node.hasAttribute(OWN);

  function start() {
    new MutationObserver((records) => {
      for (const record of records) {
        if (isOwn(record.target) || [HOST, CLIPS, HELD].includes(record.attributeName)) continue;
        // a text changes nothing, unless it's a stylesheet's
        if (record.type === 'characterData' && record.target.parentElement?.localName !== 'style') continue;
        if (record.type === 'childList' && [...record.addedNodes].every(isOwn) && record.removedNodes.length === 0) continue;
        return queueScan();
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    window.addEventListener('resize', queueScan);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', queueScan);
    // a stylesheet that just loaded
    document.addEventListener('load', (event) => event.target?.localName === 'link' && queueScan(), true);
    queueScan();
  }

  registerProperties();

  /** Tools (Pilot) find the script here. */
  window.progressiveBlur = {
    version: VERSION,
    types: [...TYPES],
    settings: SETTINGS.map((setting) => ({ ...setting })),
    /** Looks at the page again, after a change the script can't see. */
    refresh: queueScan,
  };

  // Once the browser has nothing else to do: an app that takes over the server's HTML (hydration) expects to find it as
  // it was sent.
  const whenIdle = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 500 }) : setTimeout(start, 50));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenIdle, { once: true });
  else whenIdle();
})();
