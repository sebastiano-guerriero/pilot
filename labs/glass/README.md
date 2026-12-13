# Liquid glass, driven by CSS

A glass effect for Pilot's "install the script first" idea: one file a project adds (`glass/glass.js`), then glass is CSS like any other property.

Open it with the `lab-glass` entry in Pilot's `.claude/launch.json`, or run this and open http://127.0.0.1:5196:

```bash
python3 /Users/sebastiano/Github/pilot-lab-glass/serve.py
```

`serve.py` is Python's file server that tells the browser never to keep a copy (`Cache-Control: no-store`): the files change often, and a browser holding an older `glass.js` shows an older glass.

Drag any glass element over its scene to see it bend what passes under it; double-click puts it back. Every browser uses the copy, so the glass looks the same in each. In Chrome, `?glass=live` shows the live bend instead, to compare.

## Using it on an element

```html
<script src="glass/glass.js"></script>
```

```css
.card {
  --glass: liquid;                        /* on; take it away (or `none`) and the element is back as it was */
  background-color: rgb(255 255 255 / 0.06); /* the tint: keep it translucent */
  --glass-refraction: 30px;               /* any setting below, in any rule: widths, :hover, dark mode */
}
```

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `--glass-refraction` | 24px | How far the rim bends what's behind it, at the very edge (at most 40% of the element's shorter side: a small chip bends gently) |
| `--glass-depth` | 16px | How wide the curved rim is |
| `--glass-lip` | 0 | A raised lip at the edge, the rim dipping behind it (0 rounded, 1 a full lip, as kube.io's switch): what the dip shows looks smaller. Strongest with a wide rim |
| `--glass-dispersion` | 0 | Color split at the rim (0 to 1) |
| `--glass-blur` | 0px | Frost |
| `--glass-saturation` | 1 | How vivid what's behind looks |
| `--glass-highlight` | 0.5 | The light on the rim: a thin line, in the vivid colors behind it with white over them (0 to 1) |
| `--glass-highlight-width` | 1px | How wide that line is, from the edge in (brightest halfway) |
| `--glass-highlight-angle` | -60deg | Where the light comes from (it lights that edge and the opposite one) |

The element's own `background-color` is the tint, its border, radius and shadow stay its own. It needs no ring of its own: the rim light is the edge.

## How it bends what's behind

Both ways use the same SVG filter and the same map, drawn on a canvas for each element's size and corners, at the screen's pixel density (one corner worked out, mirrored to the other three).

- **The map** (as kube.io's article works it out): the glass is a slab with a curved rim, `--glass-depth` wide, its surface rising as a squircle from the edge to the flat middle; or, with `--glass-lip`, rising twice as fast to a lip and dipping back down behind it. A ray coming straight down bends where it enters the rim (Snell's law, glass's index 1.5) and lands further in, most at the very edge. So red and green say each point of the rim takes its pixel from a point toward the middle: what's behind curves and squeezes into the rim, flipping right at the edge, and the middle stays as it is. Where the surface dips behind a lip, the ray bends the other way: that part shows what's further out, smaller. The bend across the rim is worked out once, as a share of the farthest; `--glass-refraction` is the farthest, in px. Blue is the light: a line `--glass-highlight-width` wide from the edge in, brightest halfway, as strong as the edge faces the light (and the opposite edge).
- **Moving:** the map and the filter are made again only when the glass changes shape or settings. When it only moves (dragged, scrolled, the page reflowing), just the map's spot in the filter changes, and the filter gets a new id for Safari.
- **The filter:** the rim squeezes what's behind it into a few pixels, so it's taken from a copy softened by 1px there (in three passes for the color split; at 0.5px a stripe pattern broke into grain) and the middle, barely moved, from the sharp one, mixed by how far each point moves: lines bend without breaking into steps. Then saturation, then the light: along the line, what's behind made six times as vivid (the rim glints in the colors behind it), and white over it. The map sits at the glass's spot on a neutral grey, so nothing else moves. Two things keep the edge from breaking into dots: the bend is held at its strongest to the very edge (where the rim thins to nothing it bends less, and the spot sampled leaped across a fraction of a pixel), and the map's pixels just outside the edge carry the edge's bend, not none (the browser blends neighbouring pixels of the map, and a blend of the two landed anywhere in between).
- **Every browser:** a copy of the nearest ancestor that paints a background, laid inside the element under its content, placed where the original is, and filtered whole; the glass's shape is a `clip-path` on the layer holding it. A change to the page there is made to the copy before the next frame (a text, an attribute; an element whose children changed is copied again, and a change to the copied element itself takes a new copy): taking a whole new copy later showed the old content for a moment, and restarted its animations. Its scrolled containers follow the originals, as plain clipping boxes (`overflow: hidden`): no second scrollbar, and Safari doesn't give them a scrolling layer of their own. A video or a canvas is copied as a canvas, drawn from the original every frame after the page's own frame callbacks and before the paint (a resize observer on an element of the script's own, which changes width every frame while there's one to draw): a canvas the page drew this frame is in the copy this frame, WebGL's too (its picture is gone once shown), and a video from another site draws as well (the copy can't be read back, only shown). Form fields show what's typed, ticked and picked, by the designer or a script (none of it is in the HTML, nor says when it changes: compared every frame, at the same moment); the copy's fields belong to forms of the script's own, one per form of the page's, since a copied radio button would otherwise be in its original's group (checking it unchecks the page's) and a field tied to the page's form by `form="…"` would be sent with it. The caret, a selection and the focus ring don't show in the copy (it can't take the focus), nor a file field's file. Iframes are left out. Animations stay in step: each of the copy's runs on its original's clock (start, speed, pause), and what the copy can't get from CSS (an animation a script started, a transition under way) is made again on it from the original's keyframes, checked every few frames; ids are taken off (the page's scripts look them up).
- **The live bend, Chrome only (`?glass=live`):** `backdrop-filter: url(#filter)` on a layer of the script's own, larger than the glass by as far as the rim reaches (`backdrop-filter` sees only what's behind its own element, and the frost reaches beyond the glass), clipped to the glass's shape. It bends the live page, video and animations included, but also what the glass element paints itself (its background, ring and shadow, a second frame inside the glass), and CSS can't keep that out of its backdrop: not the default. Safari and Firefox don't take SVG filters in `backdrop-filter` at all.

### Safari's rules, each found the hard way

- A filter's px (`userSpaceOnUse`) are measured from the page, not the element, so Safari gets fractions of the element's box (`objectBoundingBox`). That box is the element and what it holds, except what an element inside clips with `overflow: hidden`, `auto` or `scroll` (a scrolled list's rows out of view don't count; what `overflow: clip` clips does), so the script measures it itself. Counting a scrolled list's rows put the bend in the wrong place, or off the glass altogether.
- The filter region starts at the box's corner: Safari misplaces one that doesn't.
- An `overflow` clip around the filtered copy cuts the filter's input to what it shows, and the frost reaches just beyond it: the shape is a `clip-path` instead.
- The copy is placed with `left` and `top`, never a transform: Safari drops a filter on a transformed element.
- Safari keeps a filter's output by its id: every change gets a new id.
- Safari has a ceiling on how big a filtered element can be. Past it the effect breaks into blocks or disappears. The copy is the whole ancestor that paints the background, so a glass element over a very long page (its copy is the whole `body`) may reach it. Not handled yet: the copy would have to be cut down to the glass's surroundings.

## How the script notices a change

As the shaders lab: `--glass` turned on or off is a change to a `<style>` element (Pilot adds a declaration), so a `MutationObserver` on the page has it look again; the settings are read from each glass element's computed style every frame, so Pilot's value changes (written through the CSSOM) and CSS transitions show at once.

## For Pilot

`window.liquidGlass` is there once the script is installed: `version`, `mode` (`live` or `copy`), `settings` (name, default, range, label), and `refresh()`.

## Files

- `glass/glass.js`: the script. Written here, from how the techniques work (Aave's article, kube.io), not copied from a library.
- `serve.py`: the server, never cached.
- `backgrounds/`: each scene without its glass, at 2x, to try in Figma.
- `index.html`, `demo.css`, `tuner.js`: the demo; the panel stands in for Pilot, writing a stylesheet rule, never the element's `style`. Dragging is a stylesheet rule too (`translate`).
