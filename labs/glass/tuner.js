// Stands in for Pilot: sliders that change the glass's CSS variables by writing a stylesheet rule
// (never the element's `style`), as Pilot's preview stylesheet would. The glass only ever reads CSS.

const glass = window.liquidGlass;
const SETTINGS = glass.settings;

const query = new URLSearchParams(location.search).get('glass');
const other = glass.mode === 'live' ? 'clone' : 'live';
document.querySelector('#mode').innerHTML =
  `Mode: <b>${glass.mode === 'live' ? 'live bend (backdrop-filter)' : 'copy of the background'}</b>` +
  ` · <a href="?glass=${other}" style="color:inherit">try ${other === 'live' ? 'live bend' : 'the copy'}</a>` +
  (query ? ` · <a href="?" style="color:inherit">automatic</a>` : '');

const sheet = document.createElement('style');
sheet.id = 'tuning';
document.head.append(sheet);

/** What the tuner set, per element id: { '--glass-refraction': '30px', … } */
const rules = {};

const target = document.querySelector('#tuner-target');
const enabled = document.querySelector('#tuner-enabled');
const rows = document.querySelector('#tuner-rows');
const output = document.querySelector('#tuner-css');
const inputs = new Map();

const element = () => document.getElementById(target.value);
const ruleFor = (id) => (rules[id] ??= {});

function render() {
  const css = Object.entries(rules)
    .filter(([, declarations]) => Object.keys(declarations).length)
    .map(([id, declarations]) => {
      const lines = Object.entries(declarations).map(([property, value]) => `  ${property}: ${value};`);
      return `#${id} {\n${lines.join('\n')}\n}`;
    })
    .join('\n\n');
  sheet.textContent = css;
  output.textContent = css || '/* Nothing changed yet: move a slider. */';
}

function set(property, value) {
  const rule = ruleFor(target.value);
  if (value === undefined) delete rule[property];
  else rule[property] = value;
  render();
}

/** The sliders show what the element's CSS gives now. */
function refresh() {
  const style = getComputedStyle(element());
  const on = style.getPropertyValue('--glass').trim();
  enabled.checked = on !== '' && on !== 'none';
  for (const setting of SETTINGS) {
    const value = parseFloat(style.getPropertyValue(setting.name));
    const { range, number } = inputs.get(setting.name);
    range.value = number.value = Number.isFinite(value) ? value : setting.initial;
    range.closest('.tuner-row').classList.toggle('is-set', setting.name in ruleFor(target.value));
  }
}

for (const setting of SETTINGS) {
  const row = document.createElement('label');
  row.className = 'tuner-row';
  row.title = setting.label;
  row.innerHTML = `<span class="tuner-name">${setting.name.replace('--glass-', '')}</span>`;

  const range = Object.assign(document.createElement('input'), { type: 'range', min: setting.min, max: setting.max, step: setting.step });
  const number = Object.assign(document.createElement('input'), { type: 'number', min: setting.min, max: setting.max, step: setting.step });
  range.setAttribute('aria-label', setting.name);
  number.setAttribute('aria-label', setting.name);

  const change = (value) => {
    range.value = number.value = value;
    set(setting.name, `${value}${setting.unit ?? ''}`);
    row.classList.add('is-set');
  };
  range.addEventListener('input', () => change(range.value));
  number.addEventListener('change', () => number.value !== '' && change(number.value));

  row.append(range, number);
  rows.append(row);
  inputs.set(setting.name, { range, number });
}

enabled.addEventListener('change', () => set('--glass', enabled.checked ? undefined : 'none'));
target.addEventListener('change', refresh);
document.querySelector('#tuner-reset').addEventListener('click', () => {
  rules[target.value] = {};
  render();
  refresh();
});

render();
requestAnimationFrame(refresh);

// Dragging: each glass element moves over its scene, to see it bend what passes under it. Like the
// settings, its spot is a stylesheet rule (`translate`), never the element's `style`. Double-click puts it back.
const dragSheet = document.createElement('style');
dragSheet.id = 'dragging';
document.head.append(dragSheet);
const offsets = {};

function writeOffsets() {
  dragSheet.textContent = Object.entries(offsets)
    .map(([id, { x, y }]) => `#${id} { translate: ${x}px ${y}px; }`)
    .join('\n');
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

for (const glassElement of document.querySelectorAll('.glass')) {
  glassElement.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    glassElement.setPointerCapture(event.pointerId);
    target.value = glassElement.id;
    refresh();

    const from = offsets[glassElement.id] ?? { x: 0, y: 0 };
    const scene = glassElement.closest('.scene').getBoundingClientRect();
    const box = glassElement.getBoundingClientRect();
    // as far as it can go and stay inside its scene
    const range = {
      x: [from.x + scene.left - box.left, from.x + scene.right - box.right],
      y: [from.y + scene.top - box.top, from.y + scene.bottom - box.bottom],
    };
    const start = { x: event.clientX, y: event.clientY };

    const move = (moveEvent) => {
      offsets[glassElement.id] = {
        x: Math.round(clamp(from.x + moveEvent.clientX - start.x, ...range.x)),
        y: Math.round(clamp(from.y + moveEvent.clientY - start.y, ...range.y)),
      };
      writeOffsets();
    };
    const stop = () => {
      glassElement.removeEventListener('pointermove', move);
      glassElement.removeEventListener('pointerup', stop);
      glassElement.removeEventListener('pointercancel', stop);
    };
    glassElement.addEventListener('pointermove', move);
    glassElement.addEventListener('pointerup', stop);
    glassElement.addEventListener('pointercancel', stop);
  });
  glassElement.addEventListener('dblclick', () => {
    delete offsets[glassElement.id];
    writeOffsets();
  });
}

// A canvas drawn every frame, as a page's own script would: colored dots circling, a white bar sweeping.
const drawing = document.querySelector('#drawing');
const pen = drawing.getContext('2d');
function draw(time) {
  const { width, height } = drawing;
  pen.fillStyle = '#101820';
  pen.fillRect(0, 0, width, height);
  for (let i = 0; i < 10; i++) {
    const angle = time / 1600 + (i * Math.PI) / 5;
    pen.fillStyle = `hsl(${i * 36} 90% 60%)`;
    pen.beginPath();
    pen.arc(width / 2 + Math.cos(angle) * 190, height / 2 + Math.sin(angle * 1.3) * 170, 46, 0, Math.PI * 2);
    pen.fill();
  }
  pen.fillStyle = 'white';
  pen.fillRect(((time / 6) % (width + 80)) - 40, 0, 24, height);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

// Form fields a script changes, as a page's would (no event, no change to the page's HTML): a field
// typed into, a box ticked, a slider moved. The others are for typing and clicking.
const typed = document.querySelector('#typed');
const ticked = document.querySelector('#ticked');
const slid = document.querySelector('#slid');
const sentence = 'Filled by a script…';
let letters = 0;
setInterval(() => {
  letters = (letters + 1) % (sentence.length + 8);
  typed.value = sentence.slice(0, letters);
}, 140);
setInterval(() => (ticked.checked = !ticked.checked), 1200);
setInterval(() => (slid.value = String((Number(slid.value) + 2) % 101)), 50);

// The changing content: a counter behind the chip, and the list scrolling by itself.
const count = document.querySelector('#count');
let n = 0;
setInterval(() => (count.textContent = String(++n % 100)), 1000);

const scroller = document.querySelector('#scroller');
let direction = 1;
// Held while someone scrolls it, and for a while after: a scroll set by a script in the middle of a trackpad's
// takes the list back to where the script put it (Safari, Firefox), and the list jumps.
let heldUntil = 0;
const hold = () => (heldUntil = performance.now() + 2000);
for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) scroller.addEventListener(type, hold, { passive: true });
setInterval(() => {
  if (performance.now() < heldUntil) return;
  scroller.scrollTop += direction;
  if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) direction = -1;
  if (scroller.scrollTop <= 0) direction = 1;
}, 30);
