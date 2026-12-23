# usepilot-progressive-blur

Progressive blur, driven by CSS. Any element whose CSS sets `--progressive-blur` blurs what's behind it, or itself, more and more along a direction, from any framework. One file, no dependencies.

```bash
npm install usepilot-progressive-blur
```

Import it once, in code that runs in the browser (the app's entry):

```js
import "usepilot-progressive-blur";
```

Or, with no bundler, one tag in the layout every page shares:

```html
<script src="/node_modules/usepilot-progressive-blur/src/progressive-blur.js"></script>
```

Then style any element:

```css
/* A header the page blurs under as it scrolls, most at the top */
.header {
  position: sticky;
  top: 0;
  --progressive-blur: background;
  --progressive-blur-to-blur: 16px;
  --progressive-blur-direction: 0deg;
}

/* A photo that blurs toward its caption */
.card img {
  --progressive-blur: content;
  --progressive-blur-from: 50%;
}
```

`--progressive-blur` is `background` (what's behind the element, and its own background: its content stays sharp), `content` (the element, its content included, and what shows through it) or `none`. An image, a video or a field blurs itself either way.

| Variable | Default | What it does |
| --- | --- | --- |
| `--progressive-blur-direction` | `180deg` | The way it goes, as a CSS gradient's angle: `180deg` is top to bottom, `90deg` left to right |
| `--progressive-blur-from` | `0%` | Where the blur starts to change, along the direction (a percentage or a length) |
| `--progressive-blur-from-blur` | `0px` | The blur there, and before it (a length) |
| `--progressive-blur-to` | `100%` | Where it stops changing (a percentage or a length) |
| `--progressive-blur-to-blur` | `16px` | The blur there, and after it (a length; less than `from-blur` is fine) |

The settings are registered with their types, so they transition like any CSS property: `.card { transition: --progressive-blur-to-blur 0.3s; } .card:hover { --progressive-blur-to-blur: 0px; }`. `--progressive-blur` itself switches at once. Set them in any rule, for any width or state.

How it works: the script puts a few layers in the element, each a `backdrop-filter: blur()` faded in by a mask over its own stretch. Blurs over each other add up, so each only adds what's missing, and the whole is within a few shades of a true progressive blur. The browser does all the drawing; the script only adds the layers.

Good to know: `background` can't see past an ancestor that has `opacity`, `filter` or a mask of its own (browsers draw those on their own first). On an element with round corners that isn't an image, a strong blur picks up a little of the page's color at the corners: smaller corners, or a direction away from them, hide it. Each blur is seven layers for the browser to draw: a few on a page are fine, dozens of large ones aren't.

Made for [Pilot](https://www.npmjs.com/package/usepilot), which sets these variables from its Progressive blur editor; it works on its own too.
