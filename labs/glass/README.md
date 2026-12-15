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
| `--glass-refraction` | 24px | How far the rim bends what's behind it, at the very edge (at most 60% of the element's shorter side: a small chip bends gently, a ball whose rim is its radius stretches its middle to the edge; past that the edge breaks into rings and doubled outlines) |
| `--glass-depth` | 16px | How wide the curved rim is (as wide as half the shorter side, all of it curves: a ball) |
| `--glass-lip` | 0 | A raised lip at the edge, the rim dipping behind it (0 rounded, 1 a full lip, as kube.io's switch): what the dip shows looks smaller. Strongest with a wide rim |
| `--glass-dispersion` | 0 | Color split at the rim (0 to 1) |
| `--glass-blur` | 0px | Frost |
| `--glass-saturation` | 1 | How vivid what's behind looks |
| `--glass-angle` | 0deg | Where the light comes from, as CSS counts an angle: 0deg from the top, 90deg from the right. It lights that edge, and the opposite one as much as `--glass-backlight` says; the shadow falls on the edges between |
| `--glass-highlight` | 0.3 | The light on the rim, on the edge facing the light: a thin line, in the vivid colors behind it with white over them (0 to 1) |
| `--glass-backlight` | 0.15 | The light on the far edge (0 to 1): light that crossed the glass and bounced off its inside. A light of its own, as strong as the highlight at the same number: it was a share of the highlight, and a backlight of 1 wasn't as bright as a highlight of 1 (the owner, 2026-12-15). Half the highlight by default: equal, the glass looks lit from both sides and the light's way is unreadable |
| `--glass-shadow` | 0 | A shade on the rim where the light doesn't fall (the edges turned from it), in the deep colors behind it: what's behind, more saturated and darker (0 to 1; off at 0) |
| `--glass-stroke` | 1px | How wide the line of light and shade along the edge is, from the edge in: as bright across, sharp at any width (a stroke, as design tools call a line along a shape's edge) |

The element's own `background-color` is the tint, its border, radius and shadow stay its own. It needs no ring of its own: the rim light is the edge.

## How it bends what's behind

Both ways use the same SVG filter and the same map, drawn on a canvas for each element's size and corners, at the screen's pixel density (one corner worked out, mirrored to the other three).

- **The map** (as kube.io's article works it out): the glass is a slab with a curved rim, `--glass-depth` wide, its surface rising as a squircle from the edge to the flat middle; or, with `--glass-lip`, rising twice as fast to a lip and dipping back down behind it. A ray coming straight down bends where it enters the rim (Snell's law, glass's index 1.5) and lands further in, most at the very edge. So red and green say each point of the rim takes its pixel from a point toward the middle: what's behind curves and squeezes into the rim, flipping right at the edge, and the middle stays as it is. Where the surface dips behind a lip, the ray bends the other way: that part shows what's further out, smaller. The bend across the rim is worked out once, as a share of the farthest; `--glass-refraction` is the farthest, in px. Blue is the light: a line `--glass-stroke` wide from the edge in, as bright across all of it (sharp at any width; it was brightest halfway, and a 2px line looked blurred), its inner edge smoothed over one pixel of the map, as strong as the edge faces the light; the opposite edge gets half (light that crossed the glass and bounced off its inside: as strong, the glass looked lit from both sides). `--glass-shadow` takes from it as the edge turns from the light: blue holds the light above 128 and the shade below, and the filter draws the shade from what's behind, saturated and darkened, as the light is from what's behind, saturated and brightened.
- **Moving:** the map and the filter are made again only when the glass changes shape or settings. When it only moves (dragged, scrolled, the page reflowing), just the map's spot in the filter changes, and the filter gets a new id for Safari.
- **The filter:** the rim squeezes what's behind it into a few pixels, so it's taken from a copy softened by 1px there (in three passes for the color split; at 0.5px a stripe pattern broke into grain) and the middle, barely moved, from the sharp one, mixed by how far each point moves: lines bend without breaking into steps. Then saturation, then the light: along the line, what's behind made six times as vivid (the rim glints in the colors behind it), and white over it. The map sits at the glass's spot on a neutral grey, so nothing else moves. Two things keep the edge from breaking into dots: the bend is held at its strongest to the very edge (where the rim thins to nothing it bends less, and the spot sampled leaped across a fraction of a pixel), and the map's pixels just outside the edge carry the edge's bend, not none (the browser blends neighbouring pixels of the map, and a blend of the two landed anywhere in between).
- **Every browser:** a copy of the nearest ancestor that paints a background, laid inside the element under its content, placed where the original is; the glass's shape is a `clip-path` on the layer holding it. A change to the page there is made to the copy before the next frame (a text, an attribute; an element whose children changed is copied again, and a change to the copied element itself takes a new copy): taking a whole new copy later showed the old content for a moment, and restarted its animations. Its scrolled containers follow the originals, as plain clipping boxes (`overflow: hidden`): no second scrollbar, and Safari doesn't give them a scrolling layer of their own. A video or a canvas is copied as a canvas, drawn from the original every frame after the page's own frame callbacks and before the paint (a resize observer on an element of the script's own, which changes width every frame while there's one to draw): a canvas the page drew this frame is in the copy this frame, WebGL's too (its picture is gone once shown), and a video from another site draws as well (the copy can't be read back, only shown). Form fields show what's typed, ticked and picked, by the designer or a script (none of it is in the HTML, nor says when it changes: compared every frame, at the same moment); the copy's fields belong to forms of the script's own, one per form of the page's, since a copied radio button would otherwise be in its original's group (checking it unchecks the page's) and a field tied to the page's form by `form="…"` would be sent with it. The caret, a selection and the focus ring don't show in the copy (it can't take the focus), nor a file field's file. Iframes are left out. Animations stay in step: each of the copy's runs on its original's clock (start, speed, pause), and what the copy can't get from CSS (an animation a script started, a transition under way) is made again on it from the original's keyframes, checked every few frames (one that just started has no start time yet: read again the next frame, it was held at its first frame until the next look, and the copy stood still for 100ms while the page moved); ids are taken off (the page's scripts look them up).
- **The live bend, Chrome only (`?glass=live`):** `backdrop-filter: url(#filter)` on a layer of the script's own, larger than the glass by as far as the rim reaches (`backdrop-filter` sees only what's behind its own element, and the frost reaches beyond the glass), clipped to the glass's shape. It bends the live page, video and animations included, but also what the glass element paints itself (its background, ring and shadow, a second frame inside the glass), and CSS can't keep that out of its backdrop: not the default. Safari and Firefox don't take SVG filters in `backdrop-filter` at all.

### Safari's rules, each found the hard way

- A filter's px (`userSpaceOnUse`) are measured from the page, not the element, so Safari gets fractions of the filtered element's box (`objectBoundingBox`): the window's own, from its corner. Playwright's WebKit took fractions of the copy inside it instead (all the copy holds, from the copy's corner), and a lab that followed it showed narrow, shifted lenses in Safari. Its open-source build doesn't place filters as Safari does, nor draws them as Safari does, so Safari is checked in the Mac's own WebKit (`safari.swift`: a `WKWebView`, the engine Safari runs on), never Playwright's, and from what the window shows: a snapshot of the page draws it all in one go and hides what Safari's compositor draws apart (the next rule).
- **What paints over the glass isn't in its copy.** The copy is all of what's behind's ancestor, and some of it is in front of the glass: a pill over it, a menu, a sticky header. Those showed twice, the real one and its copy, bent. As CSS stacks them: a positioned element with a higher z-index than the glass's, or the same and later in the page, is hidden in the copy (`opacity: 0`, with what's in it); what's inside a stacking context under the glass stays. The page's positioned elements are kept up to date where it changes (an element touched, and what's in it), the whole page only for a change to its CSS, `<html>` or `<body>`, or a resize: a whole walk at each change made the stress page an eighth slower in Chrome.
- Nothing in a copy may animate or be a layer of its own. Safari runs animations on its compositor, and then drops the glass's filter altogether, even with the animations paused: the glass over the animated blobs showed nothing, while every snapshot looked right. Safari's copies have no animations, transitions or `will-change`; every frame, each near animated value of the page (transform, opacity, whatever the keyframes change) is written on its element's copy instead, read for all glasses first.
- Each glass is a layer of its own (`translateZ(0)` on the glass's layer, not on the filtered window). Otherwise any change on the page, a field typed into far from every glass, had Safari filter every glass again: 10 glasses ran at 9 fps, and at 60 with it.
- A box scrolled behind a glass is scrolled by the script in Safari, by the wheel's and the trackpad's moves (their momentum comes as wheel events too), so it moves in the same frame as its copy. Safari scrolls it on a thread of its own, frames ahead of the page, and the copy trailed while it scrolled (Firefox, at the page's full frame rate, barely). At the box's end the wheel is Safari's again: the page scrolls on, with no bounce in the box. Dragging its scroll bar or the keyboard still trails, and phones scroll by touch, which this doesn't reach. A background fixed to the window inside the box, to have Safari scroll it with the page's frames, changed nothing. `?glass-scroll=async` leaves Safari's own scrolling, to compare. Checked with Safari's engine on a screen (under the desktop picture, unseen): offscreen, it doesn't draw a scroll until it ends.
- In Chrome a scrolled box's copy follows it through scroll-driven animations: the copy stays unscrolled and each of its children is moved by the box's scroll, which Chrome does on the thread that scrolls, in the same frame. Moved in the page's next frame, the copy trailed a touch fling on Android (a row already gone by still showed in the glass, up to 37px behind; on the desktop the wheel's 25px went too); measured over a recorded fling, the glass now always shows the row that's under it. A sticky element inside such a box doesn't stick in the copy. Scrolled as before: a box with text right in it (not in an element); a box no one scrolls by hand (`overflow: hidden`, one that only clips what sticks out), where a script's scroll is in the page's frame anyway; and a box a child of which transitions its `translate`, since Chrome doesn't transition a value an animation already moves: the child's copy jumped to where the transition ends, then back to its start once the glass replayed the page's (a hover's lift blinked, 2026-12-15). Safari isn't given these (an animation in the copy took its filter away before), nor Firefox (no scroll-driven animations yet). `?glass-scroll=async` turns it off too.
- The filter region starts at the box's corner: Safari misplaces one that doesn't.
- The window doesn't clip the copy itself: a clip inside it does, with its content contained (`contain: strict`). With 10 glasses, Safari ran three times as fast with the clip inside.
- An `overflow` clip around the glass's shape cuts the filter's input to what it shows, and the frost reaches just beyond it: the shape is a `clip-path` instead, and the window reaches past the glass by as far as the bend and the frost do.
- The copy is placed with `left` and `top`, never a transform: Safari drops a filter on a transformed element.
- Safari keeps a filter's output by its id: every change gets a new id, and each glass has its own filter.
- Asking an animation its play state or its timeline has Safari bring the whole page's styles up to date first, when something changed since: a few milliseconds each time on a long page. All the glasses ask first and change their copies' animations after; an animation's timeline is asked once.
- Safari has a ceiling on how big a filter can be (past it the effect breaks into blocks or disappears), but a glass never reaches it: what's filtered is the window around the glass, however long the copy in it. A glass over a page 2 million px long, its copy the whole page, looks the same to the pixel as on a short page, at the top, the middle and the bottom, in Safari's engine, Chrome and Firefox (`long.html`).

## How the script notices a change

**Grain on a soft edge.** Chrome and Firefox take each point the bend moves from the nearest pixel of what's behind, never a blend of two, so over a steep gradient (a light's soft edge behind a small button) the spots picked jumped by a pixel from one point to the next, and the edge broke into grain. Every moved point is taken from the softened copy, and smoothed by half a pixel after the bend; the unmoved middle stays sharp. Smoothing the copy before the bend, even by 5px, left the grain. Safari blends the pixels itself and keeps its filter as it was (it runs on the processor: the extra steps cost it 5%). Zoomed in (Pilot's zoom), the map is drawn as fine as the glass shows on screen: drawn for 100%, each of its pixels covered several of the screen's, and a steep rim broke into blocks.

**A scaled page.** What the script measures on screen (where the glass is, where its background's box is, how large that box is) is divided by how much the page is scaled there (`scaleOf()`: the box's size on screen against its own) before it's written into the glass, which is scaled with the page: Pilot's zoom scales the body, a page may scale an ancestor. Written as measured, the copy landed that many times too far and too large, and the glass showed the wrong part of what's behind.

Loaded on a page without glass, the script adds nothing to it: its stylesheet, the element that holds its filters and the probe that draws videos and canvases into the copies come with the first glass (`prepare()`). Only the settings' types are registered at once, so a transition on them works from the start. Before, a page that loaded the script carried its elements from the start, and Pilot's DOM tree listed them.

As the shaders lab: `--glass` turned on or off is a change to a `<style>` element (Pilot adds a declaration), so a `MutationObserver` on the page has it look again; the settings are read from each glass element's computed style every frame, so Pilot's value changes (written through the CSSOM) and CSS transitions show at once: the settings are registered with their types (`CSS.registerProperty`, as `@property` does), so a `transition` on them interpolates (`transition: --glass-highlight 0.3s` with a `:hover`), in Chrome, Safari and Firefox. `--glass` itself switches at once. What the map holds (depth, lip, stroke, angle, shadow) is a new map, drawn again every frame while the last one took at most 4 ms (and the frame's maps leave room), else at most every 50 ms: a card's takes about 1 ms, so an angle transitioned glides; a large panel's stays at 20 a second (every frame, the page stuttered). The map's canvas is kept in memory (`willReadFrequently`): Chrome's, on the GPU, took 4 to 14 ms to read back as a PNG.

## Many glasses

`stress.html` puts many glasses over one busy page (`?glasses=30&fields=300&videos=2&canvases=2&blobs=40&rows=200`, `glass=off` for the page alone): a counter, a field a script types into, canvases drawn every frame, animations. Performance comes first, so each of these is a rule:

- **Only what's near a glass is kept in step.** Fields, videos, canvases and animations more than the glass's reach (and a margin) away are left alone, and the copy's far animations paused: a change far off made every glass's filter run again, every frame. What's near is worked out every few frames, and at once when the glass moves.
- **A window is filtered, not the copy:** a box around the glass, as far as the bend and the frost reach, clipping the copy, so only that part of it is painted and filtered. A whole page per glass, painted and filtered whole on every change in it, froze at 30 glasses in Chrome and from 10 in Safari. Chrome and Firefox clip the window itself (a clip inside it was slower there); Safari a clip inside it, three times as fast there (*Safari's rules*). The window reaches past the glass, and a glass near the edge of a list made the list scroll sideways: the glass's layer has layout containment, so what reaches out counts as drawn, not as content to scroll to (Chrome, Safari; a clip there darkened Safari's rim), and in Firefox, which counts it still, it clips (the rounded edge's outermost pixels blend a little differently).
- **Copying is in two passes for all glasses:** every glass reads the page, then every glass writes its copy, then each follows the scrolls and the animations. Reading and writing glass by glass had the browser lay the page out again for each.
- **The page's animations are asked for once a few frames, for all glasses**, and the copy's own once per copy: asking an element for its animations has the browser restyle the page first. Then all the glasses read their animations, and only after that change their copies' (Safari restyled the page between each change and the next read: 6 seconds to set up 30 glasses), and a copy held still while far isn't asked again.
- **A copy is built element by element, the script's own left out**, so 30 glasses don't each copy the 29 others' copies; looking for new glasses skips them too, and a change to the script's own elements, or to a text alone, doesn't send it looking.
- **A text that changed is changed in the copy, nothing else**: the copy's scrolls and animations are followed again only when elements were added.
- **An error never stops the glass.** The frame loop asks for its next frame first, and the copies' animations are written one at a time, each allowed to fail: the page's animations are read at most every 100ms, so one cancelled in between has no time any more, and copying that onto its copy threw; the loop asked for its next frame last, so every glass on the page froze until a reload (the owner hit it, 2026-12-15). A cancelled animation is let go, as one the page no longer plays; one with no time yet holds its copy where it is.
- Only radio buttons and fields tied to a form by `form="…"` get a form of the script's own: giving every copied field one was slow with hundreds.
- **Each step of the filter works out only what shows:** the glass and a pixel around it, though the filter's region reaches out for the bend and the frost. A bend covers as far as it moves a point (Safari reads a step's input only inside the step's own area, and behind a lip the bend reads from outside the glass), and the blurs keep the whole region (limiting them too gained nothing). A saturation of 1 gets no step. The look is the same to the pixel in Chrome and Safari's engine, and Safari went from 19 to 33 fps in the lab. Rejected: the grey drawn into the map's image instead of filled by the filter, a few steps fewer: Chrome draws the image again every frame, and at the region's size instead of the glass's 30 glasses went from 26 to 12 fps.

Measured on a Mac (30 glasses and 300 fields, 2 videos, 2 canvases, 40 animated blobs): Chrome and Firefox headless, Safari's engine in the Mac's own WebKit, offscreen:

| Glasses | Chrome | Firefox | Safari's engine |
| --- | --- | --- | --- |
| 1 | 30 fps (its most, headless) | 60 fps | 60 fps |
| 10 | 30 fps | 58 fps | 13 fps (8 with the whole region filtered) |
| 30 | 30 fps (26) | 36 fps | 6 fps (3) |

Measured with other apps busy on the same Mac, each next to the version before, the same way (30 glasses in Chrome had given 25 fps on a quieter machine).

Safari is what's left. Its filter runs on the processor, each time what's behind a glass changes, and here 8 of 10 glasses are over something moving every frame. Over a still page, 10 glasses run at 60 fps; the lab runs at 33 fps. Left to try: what's behind a glass followed at half the frame rate in Safari (27 fps in the lab, before the steps were limited), or a cheaper look there (one bend instead of two, no light: 30 fps, the stripes' rim grainy).

## For Pilot

`window.liquidGlass` is there once the script is installed: `version`, `mode` (`live` or `copy`), `settings` (name, default, range, label), and `refresh()`.

## Files

- `glass/glass.js`: the script. Written here, from how the techniques work (Aave's article, kube.io), not copied from a library. In Pilot's repo it's the `usepilot-glass` package's file ([packages/glass](../../packages/glass)), and this copy is the same (a test checks it). Its elements are tags of its own (`<glass-layer>`, `<glass-tint>`), not `div`s: the layer goes first inside the glass, and a `div` there moved the page's `div:nth-of-type()` along, which tools like Pilot find elements by.
- `serve.py`: the server, never cached.
- `stress.html`: many glasses over one busy page, for measuring.
- `long.html`: glasses far down a long page (`?length=2000000`, `#middle`, `#bottom`), over the page and over a section of its own.
- `safari.swift`: renders a page with the Mac's own WebKit, offscreen, as its window shows it, and runs a script in it (a frame rate, say): Safari's look and speed, without opening Safari.
- `backgrounds/`: each scene without its glass, at 2x, to try in Figma.
- `index.html`, `demo.css`, `tuner.js`: the demo; the panel stands in for Pilot, writing a stylesheet rule, never the element's `style`. Dragging is a stylesheet rule too (`translate`). The list scrolls by itself, held while someone scrolls it and for 2 seconds after: a script's scroll in the middle of a trackpad's cancels it in Safari and Firefox, and the list jumped back.
