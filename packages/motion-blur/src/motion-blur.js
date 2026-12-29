// Motion blur, driven by CSS. An element whose CSS sets `--motion-blur` is blurred along one direction, as a photo of
// something moving is. Importing this file is all it takes:
//
//   .photo { --motion-blur: 24px; --motion-blur-angle: 120deg; }
//
// CSS has no such blur: `blur()` is the same every way. An SVG filter has one, but only straight across or down, and
// Safari takes no filter written in the CSS itself (`url("data:…")`, 2026-12-29), only one that's in the page. So the
// script keeps an SVG filter in the page for each blurred element: the element averaged with itself, moved by half the
// way, then a quarter, an eighth…, which adds up to an even streak at any angle.
//
// The filter goes after the element's own ones (a `saturate()`), through an animation that never plays: nothing is
// written on the element's style. (Added to them with `composite: add`, they were gone in Chrome and Safari's engine:
// a `url()` replaces the list. So the script reads them, and gives the whole list.)
//
// A transition on `filter` is the blur's too: the browser can't blend two of these filters, so the script does, with
// that transition's own timing.
(() => {
  if (typeof window === 'undefined' || window.motionBlur) return;

  const VERSION = '0.1.0';
  /** On what the script adds. */
  const OWN = 'data-motion-blur-own';
  /** On each element that has the blur: its number. */
  const HOST = 'data-motion-blur';
  const BLUR = '--motion-blur';
  const ANGLE = '--motion-blur-angle';
  const SETTINGS = [
    { name: BLUR, syntax: '<length>', initial: '0px', label: 'How long the streak is: 0px is no blur' },
    { name: ANGLE, syntax: '<angle>', initial: '90deg', label: 'The way it goes, as a CSS gradient\'s angle: 90deg is across, 0deg is up and down' },
  ];
  const NS = 'http://www.w3.org/2000/svg';

  const near = (a, b) => Math.abs(a - b) < 0.01;
  const same = (a, b) => near(a.blur, b.blur) && near(a.angle, b.angle);
  /** Where an angle points, as a CSS gradient's: 0deg is up, 90deg is right. */
  const toward = (angle) => [Math.sin((angle * Math.PI) / 180), -Math.cos((angle * Math.PI) / 180)];
  const number = (value) => Number.parseFloat(value) || 0;

  /** What the element's CSS asks for, in px and degrees (registered, the browser works out `1rem` and `0.25turn`). */
  function read(style) {
    return { blur: Math.max(0, number(style.getPropertyValue(BLUR))), angle: number(style.getPropertyValue(ANGLE)) };
  }

  /** A list as CSS writes it, split at its commas (not those in `cubic-bezier(…)`). */
  const list = (value) => value.split(/,(?![^(]*\))/).map((part) => part.trim());
  const ms = (time) => number(time) * (/[^m]s$/.test(time) ? 1000 : 1);

  /**
   * The element's transition on `filter` (or `all`), for the script to play; null when it has none. One on the
   * settings by their names is the browser's own: it moves them, and the script follows. So is `all` in Safari; Chrome
   * and Firefox leave a page's variables out of it.
   */
  function timingOf(element, style) {
    if (element.getAnimations().some((a) => a.transitionProperty?.startsWith(BLUR))) return null;
    const properties = list(style.transitionProperty);
    const at = properties.findLastIndex((p) => p === 'filter' || p === '-webkit-filter' || p === 'all' || p === BLUR);
    if (at < 0 || properties[at] === BLUR) return null;
    const nth = (value) => {
      const all = list(value);
      return all[at % all.length];
    };
    const duration = ms(nth(style.transitionDuration));
    const delay = ms(nth(style.transitionDelay));
    return duration + delay > 0 ? { duration, delay, easing: nth(style.transitionTimingFunction), fill: 'both' } : null;
  }

  /** How far past its own box an element paints: its shadows and outline. */
  function paintedPast(style) {
    let most = style.outlineStyle === 'none' ? 0 : number(style.outlineWidth) + Math.max(0, number(style.outlineOffset));
    if (style.boxShadow !== 'none')
      for (const shadow of list(style.boxShadow)) {
        if (/\binset\b/.test(shadow)) continue;
        const [x = 0, y = 0, blur = 0, spread = 0] = (shadow.match(/-?[\d.]+px/g) ?? []).map(number);
        most = Math.max(most, Math.max(Math.abs(x), Math.abs(y)) + blur + spread);
      }
    return most;
  }

  // What's in the element may stick out of it (a badge on its corner): the filter cuts what's past its region, so the
  // region reaches as far. At most this many are looked at, and none inside one that clips.
  const LOOKED_AT = 300;
  const MARGIN = 8;
  function reachOf(element) {
    const box = element.getBoundingClientRect();
    const own = getComputedStyle(element);
    const width = element.offsetWidth || box.width;
    const height = element.offsetHeight || box.height;
    // turned or scaled on screen, the filter works in the element's own px
    const scale = box.width / width || 1;
    let past = paintedPast(own);
    let left = LOOKED_AT;
    const walk = (parent, style) => {
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') return;
      for (const child of parent.children) {
        if (left-- <= 0) return;
        const its = getComputedStyle(child);
        if (its.display === 'none') continue;
        const at = child.getBoundingClientRect();
        const out = Math.max(box.left - at.left, at.right - box.right, box.top - at.top, at.bottom - box.bottom) / scale;
        if (at.width && at.height) past = Math.max(past, out + paintedPast(its));
        walk(child, its);
      }
    };
    walk(element, own);
    return { width, height, past: past + MARGIN };
  }

  let svg = null;
  let ids = 0;
  let hosts = 0;
  /** Where the filters are: put back when the page replaced its whole body. */
  function drawer() {
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute(OWN, '');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none';
    }
    if (!svg.isConnected) document.body.append(svg);
    return svg;
  }

  const round = (n) => Math.round(n * 1000) / 1000;

  /** The filter's steps for a streak `blur` px long at `angle`. */
  function steps(blur, angle) {
    const dpr = window.devicePixelRatio || 1;
    // in whole pixels of the screen: browsers don't agree on a picture moved by a part of one
    const whole = (n) => Math.round(n * dpr) / dpr;
    const [x, y] = toward(angle).map((part) => blur * part);
    // a copy for about every pixel of the screen along the way, or the streak shows its copies; 64 at most: with a
    // seventh step Safari draws the whole element out of place, by up to 20px (2026-12-29)
    const passes = Math.min(6, Math.max(1, Math.ceil(Math.log2(blur * dpr))));
    const moves = Array.from({ length: passes }, (_, i) => [whole(x / 2 ** (i + 1)), whole(y / 2 ** (i + 1))]).filter(([dx, dy]) => dx || dy);
    // the copies all go one way: half of it back first, so the element's middle stays where it is
    const back = (axis) => whole(-moves.reduce((sum, move) => sum + move[axis], 0) / 2);
    let last = 'start';
    let text = `<feOffset in="SourceGraphic" dx="${back(0)}" dy="${back(1)}" result="start"/>`;
    moves.forEach(([dx, dy], i) => {
      text += `<feOffset in="${last}" dx="${dx}" dy="${dy}" result="o${i}"/><feComposite in="${last}" in2="o${i}" operator="arithmetic" k1="0" k2=".5" k3=".5" k4="0" result="a${i}"/>`;
      last = `a${i}`;
    });
    return text;
  }

  // The element's own filters between two states: with the script's on it, the browser plays no transition of them.
  const NEUTRAL = { blur: '0px', brightness: '1', contrast: '1', saturate: '1', opacity: '1', grayscale: '0', sepia: '0', invert: '0', 'hue-rotate': '0deg', 'drop-shadow': 'rgba(0, 0, 0, 0) 0px 0px 0px' };
  const functions = (value) => [...value.matchAll(/([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/g)].map(([, name, args]) => ({ name, args }));
  const NUMBER = /-?\d*\.?\d+/g;
  function between(from, to, t) {
    const a = functions(from);
    const b = functions(to);
    const all = a.length > b.length ? a : b;
    const mixed = all.map(({ name }, i) => {
      const one = a[i] ?? { name, args: NEUTRAL[name] };
      const other = b[i] ?? { name, args: NEUTRAL[name] };
      if (one.name !== other.name || one.args === undefined || other.args === undefined) return null;
      const start = one.args.match(NUMBER) ?? [];
      if (one.args.replace(NUMBER, '') !== other.args.replace(NUMBER, '')) return null;
      let n = 0;
      return `${name}(${other.args.replace(NUMBER, (end) => String(round(Number(start[n]) + (Number(end) - Number(start[n++])) * t)))})`;
    });
    // two that don't match one by one: the browser wouldn't blend them either
    return mixed.includes(null) ? to : mixed.join(' ') || 'none';
  }

  /** One element's blur: the filter it has now, and what it's on its way to. */
  class Blur {
    constructor(element, from) {
      this.element = element;
      this.want = from;
      this.shown = { blur: 0, angle: from.angle };
      /** Its own filters: the ones it shows now, and the ones its CSS asks for. */
      this.own = this.wantOwn = getComputedStyle(element).filter;
      this.filter = document.createElementNS(NS, 'filter');
      // the element's colors as they are: averaged as the browser blurs them
      this.filter.setAttribute('color-interpolation-filters', 'sRGB');
      element.setAttribute(HOST, String(++hosts));
      sizes.observe(element);
    }

    /**
     * Its CSS as it is now: there at once, or along its transition (`moves`: not one the page just put in). `each`:
     * a frame of one the browser plays, whose filters are only read again when they're what moves.
     */
    update(style, moves, each = false) {
      const want = read(style);
      const plays = this.element.getAnimations().some((a) => a.transitionProperty === 'filter' && a.playState === 'running');
      const own = each && !plays ? this.wantOwn : this.ownFilters(style);
      const streak = !same(want, this.want);
      if (!streak && own === this.wantOwn) return;
      const was = this.own;
      this.want = want;
      this.wantOwn = own;
      if (plays) follow(this.element);
      const timing = moves ? timingOf(this.element, style) : null;
      // only its filters, which the browser moves (or moved: their last frame), under a streak that has its own clock
      if (this.clock && !streak && (plays || !timing)) return void (this.own = own);
      if (!timing || (plays && !streak)) {
        this.clock?.cancel();
        this.clock = null;
        this.own = own;
        return this.draw(want, true);
      }
      // from none, or to none: a streak that grows or shrinks where it lies, without turning
      this.from = { blur: this.shown.blur, angle: this.shown.blur ? this.shown.angle : want.angle };
      this.to = { blur: want.blur, angle: want.blur ? want.angle : this.from.angle };
      // (its own filters' transition is the browser's when it started before the script's filter was there)
      this.fromOwn = plays ? null : was;
      if (plays) this.own = own;
      this.clock?.cancel();
      // an animation of nothing: the browser's own clock, delay and easing
      this.clock = new Animation(new KeyframeEffect(null, null, timing));
      this.clock.play();
      this.draw(this.from, true);
      run();
    }

    /** The element's own filters, without the script's. */
    ownFilters(style) {
      if (!this.held) return style.filter;
      const { effect } = this.held;
      this.held.effect = null;
      const own = style.filter;
      this.held.effect = effect;
      return own;
    }

    /** One frame of its transition. */
    step() {
      if (!this.clock) return;
      const t = this.clock.effect.getComputedTiming().progress ?? 1;
      const at = (key) => this.from[key] + (this.to[key] - this.from[key]) * t;
      const done = this.clock.playState === 'finished';
      if (done) this.own = this.wantOwn;
      else if (this.fromOwn !== null) this.own = between(this.fromOwn, this.wantOwn, t);
      this.draw(done ? this.want : { blur: Math.max(0, at('blur')), angle: at('angle') }, true);
      if (done) this.clock = null;
    }

    draw(to, again = false) {
      if (!again && same(to, this.shown) && this.held) return;
      this.shown = to;
      if (to.blur < 0.1) return this.release();
      this.reach ??= reachOf(this.element);
      const { width, height, past } = this.reach;
      if (!width || !height) return this.release();
      const [x, y] = toward(to.angle).map((part) => Math.ceil(Math.abs(to.blur * part) / 2 + past));
      const { filter } = this;
      // Safari keeps a filter's picture by its id, and places a region in px wrong: a new id for each change, and the
      // region in parts of the box
      filter.id = `motion-blur-${++ids}`;
      for (const [name, value] of [['x', -x / width], ['y', -y / height], ['width', 1 + (2 * x) / width], ['height', 1 + (2 * y) / height]]) filter.setAttribute(name, String(value));
      filter.innerHTML = steps(to.blur, to.angle);
      if (filter.parentNode !== drawer()) drawer().append(filter);
      const frame = { filter: `${this.own === 'none' ? '' : this.own} url("#${filter.id}")` };
      if (this.held) this.held.effect.setKeyframes([frame, frame]);
      else {
        this.held = this.element.animate([frame, frame], { duration: 1, fill: 'both' });
        this.held.pause();
      }
    }

    release() {
      this.held?.cancel();
      this.held = null;
      this.filter.remove();
    }

    /** Whether it's gone, and nothing is on its way. */
    get over() {
      return !this.clock && this.want.blur === 0;
    }

    dispose() {
      this.clock?.cancel();
      this.release();
      sizes.unobserve(this.element);
      this.element.removeAttribute(HOST);
    }
  }

  const blurs = new Map();
  /** The elements that were on the page at the last look: a transition is for them, not for one just put in. */
  let known = new WeakSet();

  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const blur = blurs.get(target);
      if (!blur?.reach) continue;
      const { width, height } = blur.reach;
      if (near(target.offsetWidth || width, width) && near(target.offsetHeight || height, height)) continue;
      blur.reach = null;
      blur.draw(blur.shown, true);
    }
  });

  /** One element looked at: its blur given, changed or taken away. */
  function look(element, moves, each = false) {
    const style = getComputedStyle(element);
    let blur = blurs.get(element);
    if (!blur) {
      const want = read(style);
      if (!want.blur) return;
      blur = new Blur(element, { blur: 0, angle: want.angle });
      blurs.set(element, blur);
    }
    blur.update(style, moves, each);
    if (blur.over) drop(element, blur);
  }

  function drop(element, blur) {
    blur.dispose();
    blurs.delete(element);
  }

  // Every frame, only while something is on its way: a transition of the script's, or an animation of the page's on an
  // element that has the blur (it may be moving the settings).
  const followed = new Set();
  let running = false;
  function run() {
    if (running) return;
    running = true;
    const tick = () => {
      for (const element of followed) {
        const moving = element.isConnected && element.getAnimations().some((a) => a !== blurs.get(element)?.held && a.playState === 'running');
        // the last time, its CSS as it ended: not one more transition, for the little left
        look(element, moving, moving);
        if (!moving) followed.delete(element);
      }
      for (const [element, blur] of blurs) {
        blur.step();
        if (blur.over) drop(element, blur);
      }
      running = followed.size > 0 || [...blurs.values()].some((blur) => blur.clock);
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function follow(element) {
    followed.add(element);
    run();
  }

  /** The page's own animation or transition of the settings, or of a blurred element's filters: followed as it goes. */
  function onAnimation(event) {
    const element = event.target;
    if (element?.nodeType !== 1 || event.pseudoElement) return;
    const { propertyName, animationName } = event;
    if (animationName) {
      stated ??= readSheets();
      if (!blurs.has(element) && !stated.keyframes.has(animationName)) return;
    } else if (!propertyName?.startsWith(BLUR) && !(propertyName === 'filter' && blurs.has(element))) return;
    follow(element);
  }

  /** The whole page looked at: the blur for the elements that have it now, and no more for those that lost it. */
  function scan() {
    const seen = new WeakSet();
    // not the script's own, nor the glass script's copies of the page
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (node.hasAttribute(OWN) || node.hasAttribute('data-glass-own') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const all = [];
    for (let element = walker.nextNode(); element; element = walker.nextNode()) all.push(element);
    for (const element of all) {
      seen.add(element);
      if (!followed.has(element)) look(element, known.has(element));
    }
    for (const [element, blur] of blurs) {
      if (!seen.has(element)) drop(element, blur);
      else if (blur.reach && !blur.clock) {
        // what sticks out of it may have changed with the page
        const { width, height, past } = blur.reach;
        blur.reach = reachOf(element);
        if (!near(blur.reach.past, past) || !near(blur.reach.width, width) || !near(blur.reach.height, height)) blur.draw(blur.shown, true);
      }
    }
    known = seen;
  }

  // The page looked at again at the next frame, then at most every SCAN_EVERY ms: a page that changes all the time
  // (a counter, a chart) isn't looked through at every change.
  const SCAN_EVERY = 100;
  let scannedAt = -Infinity;
  let queued = false;
  function queueScan() {
    if (queued) return;
    queued = true;
    const go = () =>
      requestAnimationFrame(() => {
        queued = false;
        scannedAt = performance.now();
        scan();
      });
    const wait = scannedAt + SCAN_EVERY - performance.now();
    if (wait > 0) setTimeout(go, wait);
    else go();
  }

  // A state's rule (`:hover { --motion-blur: 24px }`) changes nothing in the page's nodes: the elements it may be about
  // are looked at again when the pointer or the focus moves. Found by the selectors that set it, their states taken
  // off; read again when a stylesheet changes. Not in a sheet of another origin, which can't be read.
  const STATE = /(?<!\\):(hover|active|focus-visible|focus-within|focus|checked|target)(?![\w-])/;
  const STATES = new RegExp(STATE, 'g');
  let stated = null;
  /** The selectors, and the names of the `@keyframes` that set it. */
  function readSheets() {
    const out = new Set();
    const keyframes = new Set();
    const sets = (rule) => rule.style?.getPropertyValue(BLUR) || rule.style?.getPropertyValue(ANGLE);
    const readRules = (rules, parent) => {
      for (const rule of rules) {
        if (rule.name && rule.cssRules && [...rule.cssRules].some((frame) => frame.keyText && sets(frame))) keyframes.add(rule.name);
        const own = rule.selectorText;
        const selector = own && parent ? (own.includes('&') ? own.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${own}`) : (own ?? parent);
        // (a rule nested in a media query has its declarations in one with no selector)
        if (selector && STATE.test(selector) && sets(rule)) out.add(selector.replace(STATES, '') || '*');
        if (rule.cssRules?.length) readRules(rule.cssRules, selector);
      }
    };
    for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
      try {
        readRules(sheet.cssRules, undefined);
      } catch {
        // another origin's
      }
    }
    return { selectors: [...out], keyframes };
  }

  let looked = false;
  function lookAtStates() {
    if (looked) return;
    looked = true;
    requestAnimationFrame(() => {
      looked = false;
      stated ??= readSheets();
      const may = new Set(blurs.keys());
      for (const selector of stated.selectors) {
        try {
          for (const element of document.querySelectorAll(selector)) if (!element.closest('[data-glass-own]')) may.add(element);
        } catch {
          // a selector that's nothing without its states
        }
      }
      for (const element of may) if (!followed.has(element)) look(element, true);
    });
  }

  const isOwn = (node) => node.nodeType === 1 && node.closest(`[${OWN}]`) !== null;
  const isSheet = (node) => /^(style|link)$/i.test((node.nodeType === 3 ? node.parentNode : node)?.localName ?? '');

  function start() {
    new MutationObserver((records) => {
      let changed = false;
      for (const record of records) {
        if (record.attributeName === HOST || isOwn(record.target)) continue;
        // a text changes nothing, unless it's a stylesheet's
        if (record.type === 'characterData' && record.target.parentElement?.localName !== 'style') continue;
        if (record.type === 'childList' && record.addedNodes.length && [...record.addedNodes].every(isOwn) && record.removedNodes.length === 0) continue;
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
    for (const type of ['transitionrun', 'animationstart']) document.addEventListener(type, onAnimation, { capture: true, passive: true });
    queueScan();
  }

  for (const { name, syntax, initial } of SETTINGS) {
    try {
      // not inherited: a card's blur is the card's, with all that's in it
      CSS.registerProperty({ name, syntax, inherits: false, initialValue: initial });
    } catch {
      // already registered, by the page's own @property
    }
  }

  /** Tools (Pilot) find the script here. */
  window.motionBlur = {
    version: VERSION,
    settings: SETTINGS.map((setting) => ({ ...setting })),
    /** Looks at the page again, after a change the script can't see: the blurred elements at the next frame. */
    refresh: () => {
      stated = null;
      lookAtStates();
      queueScan();
    },
  };

  // Once the browser has nothing else to do: an app that takes over the server's HTML (hydration) expects to find it as
  // it was sent.
  const whenIdle = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 500 }) : setTimeout(start, 50));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenIdle, { once: true });
  else whenIdle();
})();
