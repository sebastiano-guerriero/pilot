# usepilot-motion-blur

Motion blur, driven by CSS. Any element whose CSS sets `--motion-blur` is blurred along one direction, at any angle, as a photo of something moving is: the blur `filter: blur()` can't do, from any framework, on elements that move or don't. One file, no dependencies.

```bash
npm install usepilot-motion-blur
```

Import it once, in code that runs in the browser (the app's entry):

```js
import "usepilot-motion-blur";
```

Or, with no bundler, one tag in the layout every page shares:

```html
<script src="/node_modules/usepilot-motion-blur/src/motion-blur.js"></script>
```

Then style any element:

```css
/* A photo with a streak across it */
.photo {
  --motion-blur: 24px;
  --motion-blur-angle: 120deg;
}

/* A card that streaks while it's hovered */
.card {
  transition: filter 0.3s ease-out;
}
.card:hover {
  --motion-blur: 32px;
}

/* Something thrown across the page, blurred only while it's fast */
@keyframes throw {
  0% { translate: 0; --motion-blur: 0px; }
  40% { --motion-blur: 60px; }
  100% { translate: 400px; --motion-blur: 0px; }
}
```

| Variable | Default | What it does |
| --- | --- | --- |
| `--motion-blur` | `0px` | How long the streak is (a length). `0px` is no blur |
| `--motion-blur-angle` | `90deg` | The way it goes, as a CSS gradient's angle: `90deg` is across, `0deg` is up and down, `120deg` tilts down to the right |

**Transitions:** a transition on `filter` (or `all`) is the blur's too, with its duration, delay and easing. (The variables are registered with their types, so you can also transition one by its name, or set them in `@keyframes`.) Set them in any rule, for any width or state.

**Other filters:** the element's own `filter` still applies, before the streak: `filter: saturate(1.5)` beside `--motion-blur: 24px`.

How it works: for each blurred element the script keeps an SVG filter in the page, the element averaged with itself moved by half the way, then a quarter, an eighth… up to 64 copies. It goes on the element through an animation that never plays, so nothing is written in its `style`. At rest it costs what any filter does; the script works only while a blur is changing.

Good to know:

- As with any `filter`, a blurred element is the containing block of the `position: fixed` ones inside it, and a `backdrop-filter` inside it sees only as far as it.
- Safari draws these filters slowly while something moves or changes: fine for a card or an icon, not for a full-width photo animated for long. At rest it makes no difference.
- Very long streaks (over about 100px) may show their copies on sharp details.
- It isn't drawn on a `::before` or `::after`, nor in a shadow root.

Made for [Pilot](https://www.npmjs.com/package/usepilot), which sets these variables from its Filter editor; it works on its own too.
