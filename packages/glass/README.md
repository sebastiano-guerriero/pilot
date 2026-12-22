# usepilot-glass

Liquid glass, driven by CSS. Any element whose CSS sets `--glass: liquid` bends what's behind it at its edges, frosts it, and catches a light on its rim, in Chrome, Safari and Firefox, from any framework. One file, no dependencies.

```bash
npm install usepilot-glass
```

Import it once, in code that runs in the browser (the app's entry):

```js
import "usepilot-glass";
```

Or, with no bundler, one tag in the layout every page shares:

```html
<script src="/node_modules/usepilot-glass/src/glass.js"></script>
```

Then style any element:

```css
.card {
  --glass: liquid;
  --glass-refraction: 24px;
  background-color: rgb(255 255 255 / 0.08); /* the tint */
}
```

| Variable | Default | What it does |
| --- | --- | --- |
| `--glass-refraction` | `24px` | How far the rim bends what's behind it |
| `--glass-depth` | `16px` | How wide the curved rim is |
| `--glass-lip` | `0` | A raised lip at the edge (0–1): what the rim shows looks smaller |
| `--glass-dispersion` | `0` | Color split at the rim (0–1) |
| `--glass-blur` | `0px` | Frost |
| `--glass-saturation` | `1` | How vivid what's behind looks |
| `--glass-angle` | `0deg` | Where the light comes from: `0deg` from the top, `90deg` from the right (the shadow falls on the edges turned from it) |
| `--glass-highlight` | `0.3` | The light on the rim, on the edge facing the light (0–1) |
| `--glass-backlight` | `0.15` | The light on the far edge (0–1), as strong as the highlight at the same number: light that crossed the glass and bounced back |
| `--glass-shadow` | `0` | A shade on the rim where the light doesn't fall, in the deep colors behind it (0 to 1) |
| `--glass-stroke` | `1px` | How wide the line of light and shade along the edge is |

The settings are registered with their types, so they transition like any CSS property: `.card { transition: --glass-highlight 0.3s, --glass-angle 0.6s; } .card:hover { --glass-highlight: 1; --glass-angle: 120deg; }`. `--glass` itself switches at once.

The glass takes the element's corners: `border-radius`, each corner its own, and `corner-shape` where the browser has it (Chrome).

Set them in any rule, for any width or state; the glass follows. `--glass: none` (or no `--glass`) and the element is as it was.

Made for [Pilot](https://www.npmjs.com/package/usepilot), which sets these variables from its Glass editor; it works on its own too.
