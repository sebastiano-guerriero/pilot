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
| `--glass-highlight` | `0.5` | The light on the rim (0–1) |
| `--glass-highlight-width` | `1px` | How wide the light on the rim is |
| `--glass-highlight-angle` | `-60deg` | Where the light comes from |

Set them in any rule, for any width or state; the glass follows. `--glass: none` (or no `--glass`) and the element is as it was.

Made for [Pilot](https://www.npmjs.com/package/usepilot), which sets these variables from its Glass editor; it works on its own too.
