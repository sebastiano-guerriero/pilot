// Progressive blur, driven by CSS. An element whose CSS sets `--progressive-blur: background` blurs what's behind it,
// more and more along a direction: a `backdrop-filter: blur()` that grows. Importing this file is all it takes:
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

  const VERSION = '0.2.0';
  /** On every element the script adds. */
  const OWN = 'data-progressive-blur-own';
  /** On each element that has the blur: its number. */
  const HOST = 'data-progressive-blur';
  /** On an ancestor that clips layers outside their element (Blur.clip). */
  const CLIPS = 'data-progressive-blur-clips';
  const TYPES = ['background'];

  const SETTINGS = [
    { name: '--progressive-blur-direction', syntax: '<angle> | left-and-right | top-and-bottom', initial: '180deg', label: 'The way it goes, as a CSS gradient: 180deg from top to bottom; or to both edges, from the middle' },
    { name: '--progressive-blur-from', syntax: '<length-percentage>', initial: '0%', label: 'Where the blur starts to change, along the direction' },
    { name: '--progressive-blur-from-blur', syntax: '<length>', initial: '0px', label: 'The blur there, and before it' },
    { name: '--progressive-blur-to', syntax: '<length-percentage>', initial: '100%', label: 'Where it stops changing' },
    { name: '--progressive-blur-to-blur', syntax: '<length>', initial: '16px', label: 'The blur there, and after it' },
  ];

  const DIRECTION = SETTINGS[0].name;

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

  // To both edges of an axis, on one set of layers: the way to the right (or the bottom), and the same mirrored. Its
  // places are that way's, no nearer than the middle, where the two meet. A blur that gets weaker along the way can't
  // just turn around here: each layer shows in the middle instead of at the edges (`flip` swaps the two ends).
  const BOTH = { 'left-and-right': '90deg', 'top-and-bottom': '180deg' };
  const MIDDLE = `max(50%, ${START})`;
  const EDGE = `max(${MIDDLE}, var(--progressive-blur-to))`;

  function bothStretch(before, at) {
    const place = (t, u) => `(${MIDDLE} + (${EDGE} - ${MIDDLE}) * (${t} + var(--_pb-flip) * ${u - t}))`;
    const near = place(before, 1 - at);
    const far = place(at, 1 - before);
    const inner = 'rgb(0 0 0 / var(--_pb-flip))';
    const outer = 'rgb(0 0 0 / calc(1 - var(--_pb-flip)))';
    return `linear-gradient(var(--_pb-direction), ${outer} calc(100% - ${far}), ${inner} calc(100% - ${near}), ${inner} calc(${near}), ${outer} calc(${far}))`;
  }

  function layerCSS(i) {
    const before = stops[i - 1];
    const at = stops[i];
    // the blur still missing: the square root of (blur at its end)² − (blur at its start)²
    const missing = `(var(--_pb-high) - var(--_pb-low)) * ${at - before} * (2 * var(--_pb-low) + (var(--_pb-high) - var(--_pb-low)) * ${at + before})`;
    const blur = `blur(calc(1px * sqrt(max(0, ${missing}))))`;
    const stretch = `linear-gradient(var(--_pb-direction), transparent ${along(before)}, #000 ${along(at)})`;
    return `progressive-blur-layer:nth-of-type(${i + 1}) { --_pb-stretch: ${stretch}; -webkit-backdrop-filter: ${blur}; backdrop-filter: ${blur}; -webkit-mask-image: var(--_pb-stretch); mask-image: var(--_pb-stretch); }
progressive-blur[both] > progressive-blur-layer:nth-of-type(${i + 1}) { --_pb-stretch: ${bothStretch(before, at)}; }`;
  }

  // An element that can't have its layers in it. One with a mask or a `backdrop-filter` of its own: browsers draw such an
  // element and what's in it on its own, so layers inside have nothing behind them to blur. One that holds no others (a
  // logo, a field). They go right before it instead (under it), each with the element's mask and its own stretch; its
  // `backdrop-filter` (`saturate()`) then works on what they blurred. (An ancestor's mask still hides it all: it would
  // have to come off the ancestor.)
  const UNDER = 'under';
  const MASK = ['image', 'position', 'size', 'repeat', 'composite', 'mode'];
  const FIRST = { position: '0% 0%', size: 'auto', repeat: 'repeat', composite: 'intersect', mode: 'match-source' };

  /** A CSS list's items: the commas outside parentheses and quotes. */
  function listOf(value) {
    const items = [''];
    let depth = 0;
    let quote = '';
    for (let i = 0; i < value.length; i++) {
      const c = value[i];
      if (c === '\\') {
        items[items.length - 1] += c + (value[++i] ?? '');
        continue;
      }
      if (quote) quote = c === quote ? '' : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && depth === 0) {
        items.push('');
        continue;
      }
      items[items.length - 1] += c;
    }
    return items.map((item) => item.trim());
  }

  /** The element's mask, for its layers: every list as long as the images', since theirs have one more. */
  function maskOf(style) {
    const masked = (style.maskImage || 'none') !== 'none';
    const images = masked ? listOf(style.maskImage) : ['linear-gradient(#000, #000)'];
    const lists = MASK.map((name) => {
      const items = name === 'image' ? images : masked ? listOf(style.getPropertyValue(`mask-${name}`)) : [];
      return [`--_pb-mask-${name}`, images.map((_, i) => items[i % items.length] ?? FIRST[name]).join(', ')];
    });
    return { ...Object.fromEntries(lists), '--_pb-opacity': style.opacity, '--_pb-clip': style.clipPath };
  }

  /** Elements that hold no others: their layers go under them. */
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
progressive-blur, progressive-blur-layer {
  all: initial !important;
  display: block !important;
  position: absolute !important;
  inset: 0 !important;
  border-radius: inherit !important;
  corner-shape: inherit !important;
  pointer-events: none !important;
}
progressive-blur {
  /* over the element's background, under its content */
  z-index: -1 !important;
  --_pb-low: min(${FROM}, ${TO});
  --_pb-high: max(${FROM}, ${TO});
  --_pb-flip: clamp(0, (${FROM} - ${TO}) * 1000, 1);
  --_pb-direction: calc(var(--progressive-blur-direction) + var(--_pb-flip) * 180deg);
  --_pb-start: calc(${START} + var(--_pb-flip) * (100% - ${END} - ${START}));
  --_pb-end: calc(${END} + var(--_pb-flip) * (100% - ${START} - ${END}));
}
${Object.entries(BOTH).map(([name, angle]) => `progressive-blur[both=${name}] { --_pb-direction: ${angle}; }`).join('\n')}
/* right after the layers: they're under it only if it's drawn at once, over what's before it (an image isn't) */
@layer progressive-blur { progressive-blur[${UNDER}] + [${HOST}] { isolation: isolate; } }
progressive-blur-layer:nth-of-type(1) { --_pb-stretch: linear-gradient(#000, #000); -webkit-backdrop-filter: blur(calc(1px * var(--_pb-low))); backdrop-filter: blur(calc(1px * var(--_pb-low))); }
${stops.slice(1).map((_, i) => layerCSS(i + 1)).join('\n')}
progressive-blur[${UNDER}] > progressive-blur-layer {
  ${MASK.slice(1).map((name) => `mask-${name}: ${FIRST[name]}, var(--_pb-mask-${name}) !important;`).join(' ')}
  opacity: var(--_pb-opacity) !important;
  clip-path: var(--_pb-clip) !important;
}
progressive-blur[${UNDER}] > progressive-blur-layer { -webkit-mask-image: var(--_pb-stretch), var(--_pb-mask-image); mask-image: var(--_pb-stretch), var(--_pb-mask-image); }
`;
  // `all: initial` leaves custom properties alone; what the layers set themselves comes after it, important too.
  const sheetText = () => cssText().replace(/((?:-webkit-)?(?:backdrop-filter|mask-image): [^;]+);/g, '$1 !important;');

  let count = 0;
  let sheet;
  /** The transition each box of layers has now (Blur.setTransition). */
  const timings = new WeakMap();

  class Blur {
    constructor(element) {
      this.element = element;
      this.holdsNone = HOLDS_NONE.has(element.localName);
      this.clips = new Set();
      element.setAttribute(HOST, String(++count));
      this.box = this.layers();
      this.place();
    }

    layers() {
      const box = document.createElement('progressive-blur');
      box.setAttribute(OWN, '');
      box.setAttribute('aria-hidden', 'true');
      // not one of the element's children to the page's CSS that spaces them (`space-y`: `:not([hidden]) ~ …`)
      box.setAttribute('hidden', '');
      for (let i = 0; i <= LAYERS; i++) {
        const layer = document.createElement('progressive-blur-layer');
        layer.setAttribute(OWN, '');
        box.append(layer);
      }
      return box;
    }

    /**
     * First in the element: a page's `:last-child` still finds its own. Right before one whose background can't be
     * blurred from inside (UNDER).
     */
    place() {
      const style = getComputedStyle(this.element);
      this.putUnder(this.goesUnder(style), style);
      if (this.under) {
        if (this.element.previousSibling !== this.box) this.element.before(this.box);
      } else if (this.element.firstChild !== this.box) this.element.prepend(this.box);
      this.setDirection(style.getPropertyValue(DIRECTION).trim());
      this.setTransition(style);
    }

    goesUnder(style) {
      return this.holdsNone || (style.maskImage || 'none') !== 'none' || backdropOf(style) !== 'none';
    }

    putUnder(under, style) {
      if (under !== Boolean(this.under)) {
        this.under = under;
        this.box.toggleAttribute(UNDER, under);
        this.box.removeAttribute('style');
        timings.delete(this.box);
        this.written = {};
        this.left = this.top = 0;
        this.fixed = this.placed = false;
      }
      // its own background picture is blurred too, in it, as without a mask: from outside it would be over the blur
      if (under && !this.holdsNone && style.backgroundImage.includes('url(')) {
        this.inner ??= this.layers();
        if (this.element.firstChild !== this.inner) this.element.prepend(this.inner);
      } else {
        this.inner?.remove();
        this.inner = null;
      }
    }

    /** To both edges, or one way: its layers' masks (bothStretch). */
    setDirection(direction) {
      for (const box of [this.box, this.inner]) {
        if (!box || box.getAttribute('both') === (direction in BOTH ? direction : null)) continue;
        if (direction in BOTH) box.setAttribute('both', direction);
        else box.removeAttribute('both');
      }
    }

    /**
     * The element's transition on `backdrop-filter`, its layers' too: a `blur()` there transitions, so this one does,
     * with the same timing, without the page naming each setting. It's on the layers' box, which inherits the settings.
     * Not when the page transitions them itself (by name, or `all`): one after the other, they'd lag.
     */
    setTransition(style) {
      const names = listOf(style.transitionProperty);
      const at = names.findLastIndex((name) => /^(-webkit-)?backdrop-filter$/.test(name));
      const itself = names.some((name) => name === 'all' || name.startsWith('--progressive-blur-'));
      const of = (list) => {
        const items = listOf(list);
        return items[at % items.length];
      };
      const timing = at < 0 || itself ? '' : `${of(style.transitionDuration)} ${of(style.transitionTimingFunction)} ${of(style.transitionDelay)}`;
      for (const box of [this.box, this.inner]) {
        if (!box || (timings.get(box) ?? '') === timing) continue;
        timings.set(box, timing);
        box.style.setProperty('transition', timing && SETTINGS.map(({ name }) => `${name} ${timing}`).join(', '), 'important');
      }
    }

    /**
     * Under its element, what clips it (a card with `overflow: hidden`, a carousel) has to clip the layers too: they're
     * placed (`position: absolute`), and one that isn't positioned lets them out. It's made to hold them, unless
     * something else in it is placed from further out, and would move.
     */
    clip() {
      if (!this.under || /absolute|fixed/.test(getComputedStyle(this.element).position)) return;
      for (let up = this.element.parentElement; up && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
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

    /** Outside its element: its box, shape, moves and settings, which it doesn't inherit. */
    follow(again = false) {
      const style = getComputedStyle(this.element);
      // the mask or the `backdrop-filter` just went (a hover's, a width's): back in the element at the next look
      if (!this.goesUnder(style)) queueScan();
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
      Object.assign(own, maskOf(style));
      // under the element, whose z-index says nothing where it doesn't count
      if (style.position === 'static' && !/flex|grid/.test(getComputedStyle(this.element.parentElement).display)) own['z-index'] = 'auto';
      // stuck, it stays on screen while the page scrolls: so do its layers, or they'd shake
      const sticky = style.position === 'sticky';
      if (sticky && this.fixed) own.position = 'fixed';
      const target = this.element.getBoundingClientRect();
      const width = this.element.offsetWidth ?? target.width;
      const height = this.element.offsetHeight ?? target.height;
      if (!target.width || !target.height) own.visibility = 'hidden';
      this.write(own);
      this.setDirection(own[DIRECTION].trim());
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
      if (sticky && !again && this.placed) {
        // it moved from where they are: it just stuck, or came loose
        this.fixed = !this.fixed;
        return this.follow(true);
      }
      this.placed = true;
      this.left = (this.left ?? 0) + x;
      this.top = (this.top ?? 0) + y;
      this.write({ left: `${this.left}px`, top: `${this.top}px` });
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
      this.inner?.remove();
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

  const isOn = (element) => TYPES.includes(getComputedStyle(element).getPropertyValue('--progressive-blur').trim());
  const backdropOf = (style) => style.backdropFilter || style.webkitBackdropFilter || 'none';

  /** Which elements have the blur now: layers for the new ones, none for those that lost it. */
  function scan() {
    const wanted = new Set();
    // the page's elements: not the script's own, nor the glass script's copies of the page (their layers are copied)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (node.hasAttribute(OWN) || node.hasAttribute('data-glass-own') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let element = walker.nextNode(); element; element = walker.nextNode()) {
      if (isOn(element)) wanted.add(element);
    }
    for (const [element, blur] of blurs) {
      if (wanted.has(element)) continue;
      blur.dispose();
      blurs.delete(element);
    }
    for (const element of wanted) {
      const blur = blurs.get(element);
      if (blur) blur.place();
      else {
        prepare();
        blurs.set(element, new Blur(element));
      }
    }
    keepFirst();
    for (const blur of blurs.values()) {
      if (!blur.holdsNone && (!blur.under || blur.inner)) hold(blur.element);
      blur.clip();
    }
    followAll();
  }

  // Under their element, every frame while there are some: nothing tells when a box moves.
  let following = false;
  function followAll() {
    if (following) return;
    const tick = () => {
      const under = [...blurs.values()].filter((blur) => blur.under);
      following = under.length > 0;
      if (!following) return;
      for (const blur of under) blur.follow();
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

  // A state's rule (`:hover { --progressive-blur: background }`) changes nothing in the page's nodes: the elements that
  // could get the blur, or lose it, from one are looked at again when the pointer or the focus moves. Found by the
  // selectors that set it, their states taken off; read again when a stylesheet changes. Not in a sheet of another
  // origin, which can't be read.
  const STATE = /(?<!\\):(hover|active|focus-visible|focus-within|focus|checked|target)(?![\w-])/;
  const STATES = new RegExp(STATE, 'g');
  let stated = null;
  function statedSelectors() {
    const out = new Set();
    const read = (rules, parent) => {
      for (const rule of rules) {
        const own = rule.selectorText;
        const selector = own && parent ? (own.includes('&') ? own.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${own}`) : (own ?? parent);
        // (a rule nested in a media query has its declarations in one with no selector)
        if (selector && STATE.test(selector) && rule.style?.getPropertyValue('--progressive-blur')) out.add(selector.replace(STATES, '') || '*');
        if (rule.cssRules?.length) read(rule.cssRules, selector);
      }
    };
    for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
      try {
        read(sheet.cssRules, undefined);
      } catch {
        // another origin's
      }
    }
    return [...out];
  }

  const isSheet = (node) => /^(style|link)$/i.test((node.nodeType === 3 ? node.parentNode : node)?.localName ?? '');

  let looked = false;
  function lookAtStates() {
    if (looked) return;
    looked = true;
    requestAnimationFrame(() => {
      looked = false;
      stated ??= statedSelectors();
      const may = new Set(blurs.keys());
      for (const selector of stated) {
        try {
          for (const element of document.querySelectorAll(selector)) may.add(element);
        } catch {
          // a selector that's nothing without its states
        }
      }
      for (const element of may) {
        const blur = blurs.get(element);
        if (isOn(element) !== Boolean(blur)) return queueScan();
        if (!blur) continue;
        const style = getComputedStyle(element);
        if (blur.goesUnder(style) !== Boolean(blur.under)) return queueScan();
        blur.setTransition(style);
      }
    });
  }

  const isOwn = (node) => node.nodeType === 1 && node.hasAttribute(OWN);

  function start() {
    new MutationObserver((records) => {
      let changed = false;
      for (const record of records) {
        if (isOwn(record.target) || [HOST, CLIPS, HELD].includes(record.attributeName)) continue;
        // a text changes nothing, unless it's a stylesheet's
        if (record.type === 'characterData' && record.target.parentElement?.localName !== 'style') continue;
        if (record.type === 'childList' && [...record.addedNodes].every(isOwn) && record.removedNodes.length === 0) continue;
        if (isSheet(record.target) || [...record.addedNodes, ...record.removedNodes].some(isSheet)) stated = null;
        changed = true;
      }
      if (changed) queueScan();
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    window.addEventListener('resize', queueScan);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', queueScan);
    // a stylesheet that just loaded
    document.addEventListener('load', (event) => {
      if (event.target?.localName !== 'link') return;
      stated = null;
      queueScan();
    }, true);
    for (const type of ['pointerover', 'pointerdown', 'pointerup', 'focusin', 'focusout', 'change']) document.addEventListener(type, lookAtStates, { capture: true, passive: true });
    // out of the page: nothing is hovered
    document.documentElement.addEventListener('pointerleave', lookAtStates, { passive: true });
    queueScan();
  }

  registerProperties();

  /** Tools (Pilot) find the script here. */
  window.progressiveBlur = {
    version: VERSION,
    types: [...TYPES],
    settings: SETTINGS.map((setting) => ({ ...setting })),
    /** Looks at the page again, after a change the script can't see. */
    refresh: () => {
      stated = null;
      queueScan();
    },
  };

  // Once the browser has nothing else to do: an app that takes over the server's HTML (hydration) expects to find it as
  // it was sent.
  const whenIdle = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 500 }) : setTimeout(start, 50));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenIdle, { once: true });
  else whenIdle();
})();
