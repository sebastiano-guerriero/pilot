# usepilot-progressive-blur

Progressive blur, driven by CSS. Any element whose CSS sets `--progressive-blur` blurs what's behind it, more and more along a direction: a `backdrop-filter: blur()` that grows, from any framework. One file, no dependencies.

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

/* A photo that blurs toward its caption: the caption's box is over it */
.card figcaption {
  position: absolute;
  inset: 50% 0 0;
  --progressive-blur: background;
}
```

`--progressive-blur` is `background` (what's behind the element, and its own background: its content stays sharp) or `none`. An opaque background or photo hides what's behind it: put the blur on an element over it.

| Variable | Default | What it does |
| --- | --- | --- |
| `--progressive-blur-direction` | `180deg` | The way it goes, as a CSS gradient's angle: `180deg` is top to bottom, `90deg` left to right. Or `left-and-right`, `top-and-bottom`: both edges at once |
| `--progressive-blur-from` | `0%` | Where the blur starts to change, along the direction (a percentage or a length) |
| `--progressive-blur-from-blur` | `0px` | The blur there, and before it (a length) |
| `--progressive-blur-to` | `100%` | Where it stops changing (a percentage or a length) |
| `--progressive-blur-to-blur` | `16px` | The blur there, and after it (a length; less than `from-blur` is fine) |

Both edges, on one element (a ticker's ends):

```css
/* Empty, over the words: sharp in the middle, blurred over the last quarter on each side */
.ticker-blur {
  position: absolute;
  inset: 0;
  pointer-events: none;
  --progressive-blur: background;
  --progressive-blur-direction: left-and-right;
  --progressive-blur-from: 75%;
}
```

`from` and `to` read as they do going to the right (or the bottom), and the other side mirrors them: they start from the middle, so a `from` under `50%` is `50%`. It takes no more layers than one way.

A transition on `backdrop-filter` is the blur's too: `.card { transition: backdrop-filter 0.3s; } .card:hover { --progressive-blur-to-blur: 0px; }`. (The settings are registered with their types, so you can also transition one by its name.) `--progressive-blur` itself switches at once, and so do the two words for both edges. Set them in any rule, for any width or state.

How it works: the script puts a few layers in the element, each a `backdrop-filter: blur()` faded in by a mask over its own stretch. Blurs over each other add up, so each only adds what's missing, and the whole is within a few shades of a true progressive blur. The browser does all the drawing; the script only adds the layers.

With a mask, or other backdrop filters (`backdrop-filter: saturate(1.5)`): put them on the same element, and the blur fades with the mask. (The layers then go right before the element, as they do for an image or a field, so `:first-child` and `+` rules about it no longer match.) Leave `blur()` out of its `backdrop-filter`.

Good to know: the blur can't see past an ancestor that has a mask, `opacity`, `filter` or `clip-path` (browsers draw those on their own first), nor past the last three on the element itself. On an element with round corners, a strong blur picks up a little of the page's color at the corners: smaller corners, or a direction away from them, hide it. Each blur is seven layers for the browser to draw: a few on a page are fine, dozens of large ones aren't.

Made for [Pilot](https://www.npmjs.com/package/usepilot), which sets these variables from its Backdrop filter editor; it works on its own too.
