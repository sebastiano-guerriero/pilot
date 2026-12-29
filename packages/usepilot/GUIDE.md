# Pilot guide

How to use Pilot, task by task. This guide is for **usepilot 0.38.0**: it ships with Pilot, so the copy in your project (`node_modules/usepilot/GUIDE.md`, or `npx usepilot guide`) always matches the version you have.

**Agents:** when someone asks how to do something with Pilot, answer from this file. If it isn't here, Pilot doesn't do it yet: say so rather than guessing.

## Contents

- [Setting up](#setting-up)
- [Opening, hiding and closing Pilot](#opening-hiding-and-closing-pilot)
- [The toolbar](#the-toolbar)
- [Selecting elements](#selecting-elements)
- [Editing properties](#editing-properties)
- [Variables and tokens](#variables-and-tokens)
- [Screen widths (breakpoints)](#screen-widths-breakpoints)
- [Hover, focus, dark mode and other states](#hover-focus-dark-mode-and-other-states)
- [Editing an image](#editing-an-image)
- [Editing text](#editing-text)
- [Undo and reloads](#undo-and-reloads)
- [Sending changes to your agent](#sending-changes-to-your-agent)
- [Comments](#comments)
- [Skills and Pilot's tasks (the / list)](#skills-and-pilots-tasks-the--list)
- [Mentions (@)](#mentions-)
- [When the agent asks you something](#when-the-agent-asks-you-something)
- [Measuring distances](#measuring-distances)
- [The DOM tree](#the-dom-tree)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [When something's wrong](#when-somethings-wrong)
- [What Pilot doesn't do (yet)](#what-pilot-doesnt-do-yet)
- [Commands and options](#commands-and-options)

## Setting up

1. **Add Pilot to the project**: ask your agent, in the project, to *run `npx usepilot@latest init` and follow what it prints*. It installs Pilot as a dev dependency, loads it in development only (Pilot never ships to your live site), and sets it to start with your dev server. Pilot runs your agent's command-line tool for each job, not its chat window: if that isn't installed, your agent installs it, after asking you.
2. **Restart your dev server** and open your app. Pilot opens on every page, and you can design right away. The dev server's terminal shows each job's progress (`[pilot]` lines).
3. **Sign in once, when Pilot asks.** The first time you send something (Send, or a comment), Pilot opens your agent's sign-in page in your browser; what you sent waits, and goes once you've signed in. Already signed in to your agent's command-line tool? Nothing to do. To sign in in a terminal instead: `claude auth login`, `codex login` or `cursor-agent login`.

**Your teammates:** the setup lives in the project's files, but Pilot starts with the dev server only on computers where it's set up (where `init` or `npx usepilot` ran). Teammates who haven't set it up see one line in their dev server's terminal and nothing else; to use Pilot, they ask their agent the same as in step 1 (or run `npx usepilot init` in the project once): it changes none of the project's files, and turns Pilot on for them.

**A dev server Pilot can't start with?** Run `npx usepilot` in the project's folder, in a terminal beside it, and keep it running.

**Choosing the agent:** Pilot uses the agent you set it up with. `npx usepilot init --agent codex` (or `claude`, `cursor`) switches, remembered for the project; then restart your dev server. (`npx usepilot --agent codex` does the same when you run Pilot that way.)

**What the agent may do:** edit the project's files, and whatever you've already set it to always allow. Anything it would normally ask permission for is refused, since no one is there to answer; the agent works around it, and says so in its reply when it mattered. An MCP server or a website it was refused is named under its reply. To allow it, run `npx usepilot allow` in a terminal (**Copy command** copies it), from any folder: it asks about each thing, yes or no, saves each yes in your agent's settings for this project, and the job goes on by itself on the page. The same command installs the small package that draws an effect (glass, a progressive blur) when the agent couldn't. For an MCP server or a website with Cursor or Codex, **Copy instructions** copies a request to paste into your agent's chat instead; once it's done, reply in the thread to try again. Commands are never allowed this way (the terminal running Pilot lists them).

**Updating:** run `npx usepilot@latest update` in the project's folder, then restart your dev server (and `npx usepilot`, if you run it).

## Opening, hiding and closing Pilot

- **Option+P** (Alt+P on Windows and Linux) opens Pilot on any page of your app. Pilot starting (with the dev server, or `npx usepilot`) also opens it in the app's open tabs.
- **Hide:** Option+P again, or the toolbar's eye button, hides Pilot in this tab and keeps everything as it was (the selection, the dialog, what you typed). The page is fully yours meanwhile: hover, click and focus work normally, your edits stay on it. Press Option+P again to come back. Use it to try a hover or a click for real.
- **Close:** the toolbar's last button closes Pilot in every tab of the site. Jobs keep running, and Option+P opens it again.
- Pilot remembers per browser tab whether it's open, so reloads don't open or close it. A new tab opens it by itself when you have changes or comments left.

## The toolbar

It starts with **Select**, **Hide** and **Close**; the other buttons show up while there's something for them. From left to right:

| Button | What it does |
| --- | --- |
| **Select** (cursor, Option+V) | Click an element to edit it (**Design**) or ask the agent about it (**Chat**): the panel you used last opens. |
| **Comments** (speech bubble) | Shows while threads are waiting for you, with how many. Clicking it opens the next one. It counts every page's; the count is yellow when none is on this page, and clicking it then lists the pages that have some. Right-click it to **mark them all as solved**, on this page or everywhere, or to go to another page's. |
| **Send** (arrow up) | Shows while you have changes not sent yet: sends them to the agent, as one job. Its count is how many it would send, from every page; hover it to see how many are on other pages, or on something that also changed in your code since. Once they're sent, it makes way for **Jobs**. Right-click it to **discard** the changes not sent yet, on this page or everywhere (Cmd/Ctrl+Z brings them back). |
| **Jobs** (a ring of dots turning) | Shows while jobs are running, with how many. Clicking it scrolls to the next job's elements. |
| **Hide** (eye) | Hides Pilot in this tab, everything kept. |
| **Close** | Closes Pilot on the whole site. |

Drag the toolbar by the strip along its top edge; it stays where you put it. From the keyboard, the menu key or Shift+F10 opens a button's right-click menu.

## Selecting elements

- **Select** (Option+V), then **hover** an element to see its name and size, and **click** to select it. The click doesn't reach the page, so links and buttons don't fire.
- **Design and Chat:** the panel beside the selection has two tabs at its top. **Design** edits its properties; **Chat** asks the agent about it. Switching keeps the selection and what you were writing in Chat (your words, files, the action you picked, mentions), and Select opens the tab you used last. **Option+V** goes to Design and **Option+C** to Chat, with Select off too.
- **Click where the page has nothing** (an empty page, or below the content) to select the page itself, its `body`, outlined around the window when it has no height of its own. In **Chat**, that's how you ask your agent to build something on an empty page.
- **Several elements:** Shift+click adds an element or takes it out. A plain click selects just one again.
- **What's under the pointer:** **Cmd+right-click** (Ctrl+right-click on Windows and Linux) lists every element there, the top one first, hidden ones and those a click goes through included, each as the [DOM tree](#the-dom-tree) shows it. A `::before` or `::after` there has its own row, with the element it belongs to: picking it selects the element with the `before:` or `after:` modifier on. Hover one to see it on the page, click it (or **↑/↓** and **Enter**) to select it. The check marks what's selected. Cmd+right-click somewhere else to list what's there instead. It works with Select off too: picking an element turns Select on.
- **Select similar** (a button above the selection's corner) adds every element like the selected one: in a React or Vue app, the same part of every instance of its component (every card's title, not every heading); elsewhere, the same part of every repeated copy.
- **Show in DOM** (`< >` on the selection's corner) opens the [DOM tree](#the-dom-tree) on it.
- **Esc** clears the selection, as does the **×** at the top right of the panel; with nothing selected, Esc turns the tool off. Clicking **Select** again turns it off at once, the selection cleared.
- Grid containers show their grid lines and numbers (on a grid with very small columns or rows, zoom in to see the numbers); hovering an element stripes its padding, margin and gaps.
- The selection survives your agent's reloads (hot reload and full reloads).
- **Zoom in on a detail**, as in Figma: **Cmd/Ctrl + scroll wheel** zooms toward the pointer (a trackpad pinch too), **Cmd/Ctrl + =** and **Cmd/Ctrl + −** zoom in and out, up to 800%. The page is magnified without changing its layout, so your edits go to the same screen width and breakpoint. Pilot's toolbar and panels keep their size, and the panel stays where it is on screen while you're zoomed, as you zoom and scroll around (drag it where you want it); outlines stay on their elements, and sizes and distances are still the page's. As you zoom, how much (*200%*) shows in the top-right corner for a moment; press **Cmd/Ctrl + 0** to go back to 100%. Hiding or closing Pilot goes back to 100% too; a reload keeps the zoom. While zoomed, the page's fixed parts (a sticky header) scroll with the page; your edits and Pilot's checks aren't affected.
- Hidden or closed, Cmd/Ctrl + = and the wheel are your browser's zoom again, which narrows the layout instead: your breakpoints change with it.

## Editing properties

Select an element and its **property dialog** opens beside it.

- **With nothing typed**, it lists every property the element sets, grouped (Image, for an image; Content, for a `::before` or `::after`; Layout, Position, Appearance, Effects, Transform, Transition, Typography, Interactivity, SVG, Visibility).
- **Search** by CSS name or Tailwind class: `p`, `pt`, `px`, `w`, `min-w`, `gap`, `display`, `items`, `aspect`, `bg`, `font`, `text`, `rounded`, `shadow`… Any word of a property's name, its CSS name or a Tailwind class finds it, values too (`colu` lists grid-columns, `around` justify-content, after the best matches); letters in the middle of a word don't, and a word deep in a Tailwind class, or what's set inside a property's panel, counts from three letters (`rot` finds filter by `hue-rotate` and transform by rotate, `ro` doesn't). Abbreviations work too (`mxw` is max-width). `col-span` brings col-start and col-end with it (`row-span` the same). A group's name lists all of its properties, from its first three letters: `eff` or `effects`, `typo`, `layout`, `appearance`…. The search finds properties only: type values in the editor (`pt-4` in the search isn't a value).
- **Tab** or **Enter** goes into the editor, **Enter** applies and goes back to the search for the next property: `pt` Tab `24` Enter.
- **Everything works from the keyboard:** a search that names a part lands on it (`py` on padding's top and bottom, `border-t` on the top border, `border-dashed` on its style). **Tab** moves through the editor's fields and buttons. **Enter** on a button (a +, a chip, the border's color) opens its panel with the focus inside; Tab stays in the panel. **Esc** closes it and takes you to an empty search, ready for the next property; Esc again closes the dialog.
- **Values:** type a number (`12` is 12px), any CSS unit, a keyword (`auto`), math (`100% - 20px`), or a [variable](#variables-and-tokens). **↑/↓** step by 1, **Shift** by 10; the scroll wheel does the same on a field being edited. Some fields have a **drag handle** to scrub the value. The handle moves `em` and `rem` by 0.1. Letter spacing steps finer, with the handle and the arrows alike: 0.1px, or 0.01em.
- **Do math on a value:** type after it, like `400px + 80`, and Pilot works it out: `480px`. A number without a unit takes the value's (`100% - 20` is `80%`); `*` and `/` scale it (`400px / 2` is `200px`). It works in every number field: sizes, opacity, durations, angles. Mixed units (`100% - 20px`) stay as CSS math.
- **Colors** show as hex in capitals, without the `#` (`0F172A`); type them with or without it. One digit is repeated: `f` is white (`FFFFFF`), `0` black. Click the swatch for the color picker.
- **Linked sides** work like Tailwind: `p` sets all four sides, `px` left and right, `py` top and bottom. The button beside padding, margin, inset, gap and radius switches between one value and each side.
- **Several selected:** each change goes to all of them. A field whose value differs between them says **Mixed**; typing a value sets it on all. If they'd take it at different screen widths (one card has a rule for large screens, the other doesn't), each follows its own, and the footer says so: "Widths differ: from 1024px on 1, Base on 1".
- **Clearing a field** (empty it and press Enter) means "this element doesn't set this property": Pilot takes the property off that element, not set to 0.
- **Rich properties** (background image, box shadow, filter, backdrop filter, mask) show their values as chips: click one to edit it in a panel beside the dialog, **+** to add one. The panel moves with the dialog; drag it by its top and it stays where you put it until you close it (if the window gets shorter, it stays above the toolbar).
- **Background image** (`bg-image`): **+** adds an image. In its panel, pick the type (an image, a linear or radial gradient, noise, custom CSS, or none). An image takes its url: type it, or hover the field and click the button on its right for the images on the page and in the project's `public` folder (it shows the first 20: type to search them all). A gradient has its **interpolation**, the color space it blends in (sRGB, HSL, OKLab, OKLCH; empty, the browser's), and for HSL and OKLCH which way round the **hue** goes (shorter, longer, increasing, decreasing; longer sweeps through the rainbow); then a row per color stop: its position (empty, the browser spreads them; the field shows where; type a percentage, or step it with the arrows and leave the field, and the stop moves to its place in the list), then its color: click it to pick one (and its opacity), or hover it and click the variables button for one of the page's color variables; **×** takes the stop off (a gradient keeps at least two, so there's no × at two). **+** under the stops adds one. Under them, its **easing** makes the gradient change softly between its stops, with no visible edge: **linear** (the usual) changes evenly; **eased** starts on a gentle curve, and you can drag its two handles, or type its numbers, to shape it. **Noise** (search `noise` to find bg-image) is a soft grain over the element's background: its **grain** (higher is finer), **opacity** and **saturation** (0% is gray), already set for a faint gray grain; for grain over everything on the page, put it on the body with the `::after` modifier. Each layer's panel ends with its own **size**, **position** and **repeat** (search `bg-cover`, `bg-center` or `bg-no-repeat` to find them; noise has none: it fills the element).
- **Corner shape** (`corner-shape`), right below the radius and shown with it when you search for the radius: the shape of the rounded corners. Pick **round** (the usual), **scoop**, **bevel**, **notch**, **square** or **squircle**; **superellipse** starts at 1.33 and shows just its number beside it, to type, step with **↑/↓** or drag by its handle (1 is round, 2 squircle, higher is squarer, below 0 scoops inwards); **custom** takes any other value, like a shape per corner (`round bevel`). It needs a radius to show, and browsers without it show plain rounded corners.
- **Background clip** (`bg-clip`): how far the background reaches: the border, the padding, the content, or the text (`text` shows the background through the letters).
- **Filter** (`filter`): changes how the element itself is drawn. **+** adds a blur; in its panel, pick another **function** (brightness, saturate, drop-shadow…) and its value. A blur has two types: **uniform** blurs the same every way; **motion** (search `motion`) blurs along one direction, like a photo of something moving, whether the element moves or not. Motion's **distance** is how long the streak is, its **angle** the way it goes (90° is across, 0° is up and down; drag the dial, which points along it). To have it come and go smoothly, on hover for example: with no state on, add a **transition** on **filter**, then turn on **hover** and set the motion blur there. Other filters (saturate, brightness) work beside it; it's always the last one. A `::before` or `::after` can only have a uniform blur. In Safari, a very large element can stutter while its motion blur changes. When you send a motion blur, your agent adds the small `usepilot-motion-blur` package to the project if it isn't there: it's what draws the blur on your site.
- **Backdrop filter** (search `backdrop-filter`, or `progressive`): filters on what's behind the element, seen through a see-through background. **+** adds a blur. In its panel, **uniform** blurs the same everywhere; **gradual** makes the blur grow along the element (a progressive blur), from sharp to blurred (a header the page scrolls under, the edge of a list). To blur a photo toward its caption, use it on the caption, or on an empty element over the photo: behind a photo or an opaque color nothing shows. Gradual has its own settings, like a linear mask's: **direction** is the way it goes (a side, a corner, your own **angle**, or **left and right** or **top and bottom** to blur both edges at once, sharp in the middle: from then starts at 50%, so 75% blurs the last quarter on each side), **from** and **to** are where along the element the blur starts and stops changing (0% and 100% when empty; a percentage, a length like `100px`, or math like `100% - 40px`), and **from-blur** and **to-blur** are how strong it is at each. With from at 50%, the first half stays as it is; make from-blur the larger to go from blurred to sharp. Switching between the two keeps the strength. To fade the blur out, add a **mask** to the same element, never to one around it: the blur disappears there. Other backdrop filters (saturate, brightness) work beside either. On an element with round corners, a strong progressive blur can pick up a little of the page's color at the corners. A `::before` or `::after` can only have a uniform one. When you send a progressive blur, your agent adds the small `usepilot-progressive-blur` package to the project if it isn't there: it's what draws the blur on your site.
- **Glass** (search `glass`): makes the element a slab of glass: what's behind it bends at its edges. What's inside it (its text, its icons) sits on top, unbent: to have shapes or colors bent, put them behind it. **+** makes it glass, with every setting at its default; click the **liquid** chip for its settings: **refraction** (how far the rim bends), **depth** (how wide the curved rim is), **lip**, **dispersion** (colors split at the rim), **blur** (frost), **saturation**, **angle** (where the light comes from: 0° is the top, 90° the right; the dial points at it), **highlight** (the light on the rim, on the edge facing the light), **backlight** (the light on the far edge: 1 is as bright as a highlight of 1; half the highlight by default), **shadow** (a shade on the rim where the light doesn't fall; off at 0) and **stroke** (how wide that line of light and shade is). Empty a field and the default applies. Step them with **↑/↓** or drag their handles. The element's background color tints the glass: make it translucent. The glass follows the element's corners, **border-radius** and **corner-shape**. **×** takes the glass off. To take glass off that the page sets (at a width, say), set the **type** at the top of its settings to **none**. When you send it, your agent adds the small `usepilot-glass` package to the project if it isn't there: it's what draws the glass on your site, in every browser.
- **Mask** (`mask`): **+** adds a fade. In its panel, pick the type:
  - **linear** or **radial**: a fade (its direction or center, where it starts and ends, and how visible each end is: **from-opacity** and **to-opacity**, 100% and 0% when empty). Its **easing** makes the fade softer at its ends, with no visible edge: **linear** (the usual) fades evenly; **eased** starts on a gentle curve, and you can drag its two handles, or type its numbers, to shape it;
  - **image**: an image or an SVG (a url or a data URI) as the mask, with its size, position and repeat. Over a background color, an SVG icon shows in that color. Nothing changes on the page until you give it a url;
  - **padding-only**: only the element's padding and border show, its content area cut out (a frame);
  - **border-only**: only the border shows, rounded corners too. Give the element a transparent border over a gradient background for a gradient border;
  - **custom** CSS, or **none**.

  Padding-only, border-only and none are the whole mask: nothing can be added to them.
- **Clip path** (`clip-path`): cuts the element to a shape. Pick **circle**, **ellipse**, **inset**, **polygon**, **triangle**, **diamond**, **hexagon**, or a box: **border-box** (the element's edge, its border-radius included, cutting off its shadow and outline), **padding-box** (the border cut off) or **content-box** (the padding too). Circle and ellipse have an **inset** field beside them: how far in from the element's edges to cut, in px (`1` trims a pixel around a round photo; step it with **↑/↓** or drag its handle; empty, the shape is the element's size). On a square element the circle follows its size; on a rectangle, Pilot measures it, so the circle stays that size if the element changes (an ellipse always follows it). **Inset** shows two rows under it: **clip-inset**, how much to cut off each side, and **clip-radius**, how round the corners are. Each takes one value, or one per side (or corner) with the split button beside it, and variables like any length field (type `--` or use its variables button). An empty field reads `0px`, dimmed: that side or corner isn't cut or rounded. Picked over another shape, inset takes it off, and nothing is cut until you type a value. A polygon (and triangle, diamond, hexagon) shows a square under the row with the element's box in it: **click** to add a corner (on the nearest edge; hold to drag it straight away), **drag** a corner to move it (it snaps to the box's edges and middle, and to the other corners), click a corner and press **Delete** to remove it, and **arrow keys** move the one you clicked by 1% (**Shift**: 10%). Picked over another shape (a circle, say), polygon takes that shape off and starts empty: the clip is applied from the third corner. Under the square, **clip-function** shows the polygon as CSS: type or paste one there (`polygon(50% 0, 100% 100%, 0 100%)`), or empty it to take the clip off. Corners can go outside the box, and they're written in % so the shape follows the element. **custom** takes any other shape as CSS (a polygon in px, `inset(10px) padding-box`); **none** takes off a clip your CSS sets.
- **Transform:** one row for everything that moves, turns, sizes or slants the element, its chip saying what's set (× takes it all off). Click it and pick its **type**: **default** has translate, rotate, scale and skew (each one value, or each axis on its own with the button at the right of its row; scale takes a factor, `1.5`, or a percentage), **custom** takes it all as CSS functions in one value (`translate(-50%, -50%) rotate(5deg)`), **none** turns them all off.
- **3D:** turning an element around X or Y, or moving it along Z, only looks 3D with a perspective on its parent; without one, the footer says "Add perspective to the parent". Select the parent and set its perspective.
- **Transition:** each transition is a chip (`opacity 300ms`); click it to pick what animates (**glass** animates every one of its settings, for one that changes on hover; **backdrop-filter** animates a progressive blur too, though going from uniform to gradual switches at once; **filter** animates a motion blur too; **custom** for any property, **none** for no transition) and its own duration, easing and delay. **+** adds one, with the same duration and easing as the last one. The **duration**, **easing** and **delay** rows under the chips apply to every transition at once, over the chips' own (like Tailwind's `duration-300 ease-out`); a chip's footer says when they do. A bare number is milliseconds. **Easing** shows its curve: drag its two handles to make your own (**Shift** snaps a handle to the top or bottom line), or pick **spring** and set its bounce (the duration is how long it feels; the footer says when it really settles), or **custom** for anything else, your project's easing variables included.
- **Copy and paste:** right-click a property's name for **Copy CSS**, **Copy properties** and **Paste properties** (onto the selected elements).
- **Fields show what your CSS declares**, not computed values; hover a field to see what math or a variable comes to.
- The dialog stays where it opened while you edit; drag it by the strip along its top edge. Moving it keeps its height: near the bottom of the window it stops rather than getting shorter. It still grows when a property shows more rows (polygon for clip-path, grid for display). Switching to Chat and back keeps it (and the comment box) where you dragged it, until you select another element. When a search lists many properties, it grows down, not up, and its list scrolls; it opens higher only when there's little room left below it. Design and Chat take the same place: switching between them never moves it. It opens clear of the toolbar, above it and shorter if it has to, and so do the panels beside it; dragged or resized by hand, they can go over it. Drag its bottom edge to make it shorter (its properties scroll) or taller; it stays that height for the next elements you select, until you close it. Chat has its own height: once it has a thread, drag its bottom edge the same way (it never gets so short that its thread or what you're writing doesn't show).

## Variables and tokens

Use your project's tokens anywhere a value goes:

- **Type `--`** in a field to list the page's CSS variables that fit (spacing for a padding, colors for a color…), filtered as you type, by name or value. It works inside math too: `calc(--sp`…
- **The variable button** on the right edge of a hovered field opens the same list to browse; type to narrow it (`brand`), and Enter picks the first match. From the keyboard, type `--`.
- **↑/↓** on a field holding a token move along its scale (`--space-3` → `--space-4`); Shift+drag on the handle does the same.
- Tokens kept in files rather than CSS (a W3C or Style Dictionary `tokens.json`, Sass `$variables`) are listed too while Pilot runs for the project. Tailwind v3 configs aren't read.

The agent writes the token the project's way, never a raw value.

## Screen widths (breakpoints)

**By default, an edit goes where your CSS already puts it at the current window width.** With `pt-2 md:pt-4 lg:pt-12` and the window between md and lg, padding-top shows and changes the `md:` value. Resize, and the field follows. Where nothing sets the property, the edit is the base value.

To choose the widths yourself, start the search with a **width modifier**:

- `from-768 ` (with a space): from 768px up. `to-767 `: up to 767px. Both make a range: `from-768 to-1199 `.
- `base `: the value with no media query (no breakpoint).
- `all-widths `: one value at every width; your breakpoint rules for that property are removed.
- After `from-` or `to-`, a list offers the window's width and the page's breakpoints; **Tab** takes the suggestion.
- **The width ruler:** hover the very top of the window to see the window's width and the page's breakpoints: the widths your CSS's media queries use, and your breakpoint tokens (`--breakpoint-lg: 1024px`), even before anything uses them. Click the width or a breakpoint to set `from` it; Shift+click for `to`. With nothing selected, the click also turns on Select: the next element you pick opens with that width.
- While a property is in use, the ruler shows bars for where its values apply: green where your edit goes.
- The ruler isn't there while the page is zoomed in: back at 100% (**Cmd/Ctrl + 0**), it is.

Modifiers stay set across selections until you remove them (the pill's ×, or Backspace at the start of the search). Click **default** in the pill row to go back to no modifiers without losing them. It keeps `before:`, `after:` and `placeholder:`, since they say which part you're editing: with `dark:before`, **default** is the `::before` without dark; with `after` alone, there's no **default**. Edits for widths other than the window's don't show on the page until you resize into them.

## Hover, focus, dark mode and other states

Start the search with a state, Tailwind style, or type `/` to pick one:

| Modifier | Edits |
| --- | --- |
| `hover:` `focus:` `focus-visible:` `active:` | the element in that state |
| `dark:` `light:` | the page in dark (or light-only) mode, the way your project does dark mode |
| `before:` `after:` `placeholder:` | the element's `::before`, `::after`, or a field's placeholder |

- They combine with each other and with widths: `hover:from-768 `, `dark:hover:`.
- **`before:` and `after:`** add `content: ""` with your first change when the element has no `::before` (`::after`) yet, so it's drawn; one Cmd+Z takes both back. Type its text in **content** (`Popular`, `✓`): Pilot adds the quotes.
- **To see a state while you edit, check force state** beside the pill: the selected elements show as if hovered (focused, pressed), with your code's values for that state and your edits, whatever the pointer does. Uncheck it for the page as it is. The fields show and edit what's set for that state either way. Without it, hover or focus the element (hide Pilot with Option+P if it's in the way). `before`, `after`, `placeholder`, widths, and dark and light have no force state: for dark mode, switch your system or site.
- **`/` at the start of the search** lists every modifier, and first the combinations this element already uses, with what each sets. Picking a single one adds it to those already on (`/` Hover, then `/` Before is `hover:before`); picking a combination sets exactly that combination.

## Any other condition, in words

For a condition no modifier lists, type `/` and describe it right there: "the parent .card has focus inside", "it has data-open", "the peer input is invalid and not focused". The menu offers **Create modifier using natural language**; press **Enter**. Your edits are then only for when it holds.

- The page can't tell when your condition holds until you've sent it to the agent and it has written it (hovering the card does nothing yet), as the menu says in green. Meanwhile, check **force state** beside the pill to see the selected elements as if the condition held, whatever the page is doing: your edits, and the values your code already has under that condition. Uncheck it for the page as it is. Once the job is done, the page follows the condition for real: try it.
- When the job comes back, the agent gives the condition a short name, which the pill and the `/` menu show from then on, and your edits show live when the condition holds.
- If the agent can't tell what you mean, it asks you in the thread. A modifier only stays in the menu once the agent has written it as CSS; if it doesn't say how it wrote it (even after Pilot asks again), the job's notes tell you, and the modifier isn't kept.
- CSS works too, with `&` for the element (`.card:hover &`): that one shows live right away.
- The pill is for your edits: a comment in the Chat tab isn't limited to it, even while it's on. Edits you made under a condition go with a comment under that condition, the comment itself about the element as a whole. To ask for something under a condition, say it in words.
- The `/` menu also lists the conditions your code already has on the element (`group-hover/hero`, `.card:hover &`, `motion-reduce`), even when they don't hold right now. Pick one to see and edit its values.
- It also offers the conditions your code uses on the elements around it, where they can apply, each "Also on" the element it's used on: once a card's title has "when the card is hovered", the card's other elements offer it too; a checkbox's "when it's checked" is offered on the elements after it; print or reduced motion, everywhere. Pick one and edit: the agent writes it for this element the same way.
- Backspace at the start of the search removes it, like the other modifiers.

## Editing an image

Select an image and its dialog starts with an **Image** section: **src**, the image it shows, and **alt**, what a screen reader says for it (search `src` or `alt` to jump there). Type a new address in **src**, or hover it and click the button on its right for the images on the page and in your project's `public` folder (type to narrow the list); the new image shows on the page at once. Type a short description in **alt**, or empty it to mark the image decorative (`alt=""`: screen readers skip it; the field then says *decorative*; type `""` for an image with no alt yet). Emptying **src** changes nothing: press Cmd/Ctrl+Z to take a new image back. Both are for every screen width and state, and are sent, undone and checked like any other change; your agent sets them where the image comes from in your code.

## Editing text

With **Select** on, **double-click** a text to edit it in place. **Enter** is done, **Esc** cancels. In an element with other elements inside, you edit the run of text under the pointer. Text edits are sent and undone like any other change.

## Undo and reloads

- **Cmd/Ctrl+Z** undoes, **Cmd/Ctrl+Shift+Z** (or Ctrl+Y) redoes. A whole drag is one step. They act on the page you're on: changes you made on other pages stay as they are.
- Your changes, comments and drafts survive reloads and closed tabs: open the site again in the same browser and they're there. Changes stay previewed on the page until they're really in your code. Several tabs of the site show the same work. (If your app clears the browser's local storage, they go with it.)

## Sending changes to your agent

- **Send** sends your unsent changes as one job. Keep designing: new changes go in the next job, and up to five jobs run at once.
- While a job is on an element, it shows a **loader** on its corner; its tooltip says where the job stands. Hover the loader and click the × to **stop** the job.
- A new change or comment on an element with a job on it **waits** ("Queued") and goes once that job is done, so two jobs never edit the same element at once.
- **Pilot checks the page** when the agent is done. What landed stops being previewed. What didn't goes back to the agent once, with what Pilot found wrong (where the page's value comes from, a class that doesn't exist); after that, Pilot accepts what the code gives. To insist on a value, edit it again and Send.
- **Changes on an element that's no longer on the page** (removed since, or hidden for now, like inside a closed dialog) still go with Send: the agent applies them if it finds the element's code, and drops them without a word if it's gone. To drop them yourself first, right-click Send and choose **Discard**.
- **If your code changes before you send** (you pull a teammate's work, switch branch, edit a file by hand), your changes stay, on top of the new code. If the code now has the same value you chose, **Send** stops counting that change. If the same property got another value, hovering **Send** says how many of your changes "also changed in the code": yours still win if you send them; to take the code's instead, undo or discard yours. A change follows its element when the list around it changes, and shows on no other element if its own was removed. If your change can't work anymore (you edited the gap of a grid that isn't a grid now, or a color that was removed), send it as usual: your agent is told, puts it where it still makes sense or leaves it out, and says which in its reply. The same goes for code that changes while an agent is working: the loader and your changes stay on their element, and if it was removed, the agent tells you.
- **Changes on several pages** can go together: move around the site, keep editing, and press **Send** once at the end. The agent is told which page each change was made on. Pilot checks each change on its own page: if you're elsewhere when the job is done, it keeps the change and checks it when you go back to that page. One that didn't reach your code goes back to your agent, or is counted by **Send** again.
- The agent writes your changes in the project's own way (Tailwind classes, CSS modules, tokens…), never as inline styles. It keeps the units you typed (`200px` stays px in a project written in rem), unless a token has the same value: then it uses the token.
- **Sounds**, if you want them: ask your agent to turn Pilot's sounds on, or add `sounds: true` where your app loads Pilot yourself ([options](#commands-and-options)). Pilot then plays a short sound when changes are sent, when a job is done, when the agent replies or asks you something, when something's stuck, and when you mark a comment as solved. Dragging a field's wheel clicks softly as it turns; dragged slowly, it clicks on every value. An angle's dial taps once as you start turning it. After a reload, they play right away if they already played in that tab; otherwise, once you've clicked or typed on the page.

## Comments

- **Select** an element (Shift+click for several), go to the **Chat** tab (Option+C), and write what you want in your own words. **Enter** sends, **Shift+Enter** is a new line, **Esc** closes (your draft is kept, and comes back as you left it, an open `@` or `/` list included).
- **About a `::before` or `::after`:** select it first (its row in the [DOM tree](#the-dom-tree), or in Cmd+right-click's list), then write in **Chat**: the agent is told which one you had selected.
- **Ask for an effect** in your own words ("make this liquid glass", "blur the bottom of the photo, under the caption", "add some grain"): for liquid glass, progressive blur, motion blur, noise, smooth shadows and eased gradients or fades, the agent builds Pilot's own, so you can fine-tune it afterwards in its panel. If your project already has its own, or you name another way, the agent follows that.
- **Attach** images, text files or PDFs with the attach button, or drop them on the box.
- **Unsent edits go along:** edits you made on those elements, or on what's inside them, show as a chip ("2 changes") and go with the comment; remove the chip to keep them for Send. Send with nothing typed sends just those edits, as the toolbar's Send would, and leaves your other edits for the toolbar; a version picked from the agent's (**pilot-variants**) goes in the thread instead, named. Where the comment and an edit disagree, the comment wins. With a skill or `pilot-make-responsive` picked, the edits go first, then the skill works on the result: both chips show, the edits' first.
- **Pilot reviews what you ask the agent to make:** when your comment has words, Pilot looks at the result on the page. If the agent left a careless mistake (lines too long to read, a heading with one word on its last line, edges almost aligned, a heading that doesn't stand out, too many font sizes, text against its box's edge, low contrast), Pilot sends it back once to fix, before the job finishes, with a picture of the result as your page shows it. When the agent made something new and didn't look at it during its work (below), it also looks at that picture once, as a designer would, even when Pilot found nothing wrong, and Pilot checks that the new part doesn't spill out at a phone width or your site's breakpoints. Its second reply in the thread says what it fixed, or what it kept on purpose and why. Only what the agent added: your own edits are never sent back. Edits sent on their own aren't reviewed, so they stay fast.
- **The agent looks at what it made before it finishes**, as it would checking in a browser: when your comment asks it to make or change something, it can ask Pilot for pictures of what it made as your page shows it (your data and unsent edits in), at a phone width or your site's breakpoints, hovered or focused, then fix what looks wrong and look again, up to three times. With **pilot-variants**, it looks at each version the same way; with **pilot-make-responsive**, at each width; with **pilot-make-accessible**, at its focus styles; with **pilot-break-and-fix**, with odd content put in. Pilot draws them in your tab from a copy of the page, so nothing on your screen moves. There's nothing to allow or set up. Keep the tab open while the agent works: if it's closed, the agent finishes without looking and says so.
- Each element has a **thread**: the agent replies in it, and you can reply to follow up ("a bit more"): the agent remembers the thread.
- A thread with a reply to read shows a **comment icon** on its element and counts on the toolbar's Comments button, while its element is on the page: a comment on an element that was removed, or is hidden right now (in a closed dialog), stops counting, and counts again once the element is back. Click the icon to open the thread; on the selected element, it opens and closes it. Opening a thread doesn't turn **Select** on: the page stays as it is, and a click anywhere on it just closes the thread (as does Esc). Press Select to pick other elements from there. When a reply or a question arrives, the comment icon on its element wiggles to catch your eye; if Pilot is still checking the agent's changes, it appears once the loader is gone. When two elements are the same size (a card and a layer that fills it), their icons are on the same spot: a loader is always on top, then the comment of the element on top. To see what's on each, open the [DOM tree](#the-dom-tree) or Cmd+right-click there: their rows show the icons too.
- **Edit manually**, under a reply that changed the element's look, switches to Design with those elements selected, to fine-tune what the agent chose. If you answered **All of them** to the agent's question, every look-alike on the page is selected with it, so your tweak goes to all of them. A reply with **Copy instructions** doesn't have it: allow what was refused and ask again first.
- **Show in DOM**, under a reply whose job added elements to the page, selects what was added and opens the DOM tree on it, with the comment box on it (switch to Design to edit it), even when it doesn't show on the page (empty, or only in a state, like a closed menu's items). The agent says in its reply what makes it show.
- **When the agent did just what you asked**, the comment ends like a Send: once the change is on the page, the loader goes and the thread closes on its own, with no reply to read and nothing to mark solved. Comment again on the element to follow up ("a bit more"): the agent picks up where it left off. You get a reply when there's something for you: an answer, a question, something the agent did differently or couldn't do, a change Pilot doesn't see on the page, or something it added that you can't see (empty, hidden, outside the window, or with no style yet), with **Show in DOM** to find it.
- **Mark as solved** (or Option+Enter) closes the thread; right-click the toolbar's Comments button to mark every thread waiting for you as solved at once, the ones on elements hidden right now (in a closed dialog) included. Sending your own edits on its element closes it too, once the agent has replied: your change comes after the agent's, so its reply is out of date. A thread with a question for you stays until you answer it or mark it solved.
- **Stop** (beside send) cancels the job while the agent works.

## Skills and Pilot's tasks (the / list)

Type `/` at the start of a word in the comment box. Pilot's own come first, then your agent's skills. On a component's instance, **pilot-props** is at the top, with **pilot-variants** right after it; elsewhere **pilot-variants** is at the top:

- **pilot-props** (`/props` finds it too), on a component's instance: lists the props that change how it looks. Reply with a line like `tone: dark` to change one.
- **pilot-variants** (`/versions` finds it too): asks for three versions of the element to try on the page, in the direction you write ("make it feel more premium"). Each version can restyle everything inside the element (its title, its price, its button), and the agent sees a picture of it and works from your design system. Before it replies, it looks at each version as Pilot draws it on your page, and fixes the ones that fall short. It doesn't touch your code: its reply lists the versions, by letter and name, under **Original**, the one on the page selected. It takes about a minute.
  - **How close to your design system**: under its chip in the reply box, pick **System** (only your tokens and what your components do), **Stretch** (your tokens first, a new value where the idea needs it) or **Explore** (new typefaces, colors and scales welcome). Pilot remembers it for this site. What you write wins over it ("try a new typeface").
  - **New typefaces** (with **Stretch** or **Explore**) come from Google Fonts: Pilot loads them in your browser only while their version is shown, and nothing goes into your code until you send a version. Then the agent adds that version's typeface to your project, the way it loads its fonts.
  - **Click a version** to see it on the page; click **Original** to go back. Each switch is one step for **Cmd/Ctrl+Z**. Resize your browser window to see it at other widths.
  - **In Select**, the property dialog shows the same switch (**Versions: Original A B C**) at its bottom, and its fields show the version's values: tweak one, then switch to compare.
  - Each version has a few words under its name: what it changes. The agent's reply says more (why, and the values it adds).
  - **New values**: when you send a version with values that aren't in your design system yet, the agent adds them as tokens and uses those, rather than writing one-off values (with **System**, it uses your nearest tokens instead).
  - **To use one**, show it, then press **Enter** in the reply box: its changes are on the box's chip, and they go with your words or without ("C, but warmer" works too). The agent writes it in your project's code, checked like any Send; Send in the toolbar sends it too.
  - Versions change styles and text only: no new elements. They can use Pilot's effects (liquid glass, progressive blur, motion blur, smooth shadows, eased gradients), but not noise.

- **pilot-make-responsive** (`/responsive` finds it too): makes the element work at every screen width. Before it finishes, the agent looks at it as Pilot draws it at a phone width, around your breakpoints and on a wide desktop, and fixes what looks wrong. Pilot checks the result at a phone width, each breakpoint and a wide desktop, and sends problems back to the agent once.
- **pilot-break-and-fix**: makes the element hold up with real-world content. Pilot first puts odd content into a copy of the page (very long text, long words like URLs, many more items, images that fail to load or come in odd shapes) and measures what breaks at each width; the agent fixes exactly that, without changing how it looks with its usual content. Before it finishes, it looks at its fixes with that odd content, as Pilot draws it from a copy of the page. Pilot tests again after.
- **pilot-make-accessible**: fixes what Pilot's audit finds: text contrast (in light and dark mode), names for icon buttons and fields, an `alt` for every image that has none (a short description, or empty for a decorative one; its reply lists each one so you can check the wording; an image you gave an alt in Pilot is left as you wrote it), a visible focus style, tap targets on phones, and animations for people who prefer reduced motion. The agent also reviews the code for what can't be measured, and looks at its focus styles, focused, before it finishes. It changes nothing of your layout: Pilot checks every element's size and position at every width before and after. Its reply lists what it changed.

Those three always end their reply with what Pilot measured itself ("**Pilot checked it:** 4 problems before, 0 now"), and send what's left back to the agent once.

- **pilot-find-element** (`/where` finds it too): say what you're looking for in your own words, like "the card's shadow" or "the element with the background image" (it can't be sent without them), from anything near it, even the wrong element. The agent says which element it is, and **Edit manually** under its reply selects it in Design, with the property you asked about already in the search (and **hover:** or **before:** on when that's where it's set). Nothing in your code changes.
- **pilot-name-elements** (`/layers` finds it too): the agent gives the element, and the elements inside it that don't say what they are (mostly plain `div`s and `span`s), a name in your code (`card-media`, `price-badge`), so the hover label and the DOM tree tell you what each one is, like layer names in a design tool. Run it on an SVG icon to name its paths and groups. It uses `data-name`, or the naming attribute your project already uses (`data-slot`, `data-testid`…). Its reply lists the names it added; **Show in DOM** under it opens the DOM tree on the element, to see them. Names already there stay: a name that no longer fits (the element's purpose changed) is suggested in the reply as `old → new`. Reply **do it** and the agent renames them, along with everything in your code that uses those names. To rename something right away, say so with the action (`/pilot-name-elements the badge is a discount tag now`). Not offered when the page itself (`<body>`) is selected: that would name the whole app.

- **Your agent's skills**, the ones its own `/` shows (the project's, then yours). A bare `/` lists the first few; type to see every match (`/emil`). Pick one and the agent uses it for this comment.

One per message: what you pick shows as a chip at the start of the box. To pick another, remove it first (its ×, or **Backspace** at the start of the box).

## Mentions (@)

Type `@` in a comment to name things instead of describing them: the page's **tokens** and **breakpoints** (`--color-brand`, `@768px`), its **components** (`@ProductCard`, also ones not on this page while Pilot runs for the project), and its **named elements** (`@section#features`). The agent gets exactly what you picked, and where it is in the code.

The list shows a few of each at first; type to narrow it, and it shows every match. Type a kind of token to list all of that kind, whatever their names: `@color` for every color, `@font` for every font, also `@shadow`, `@easing` and `@duration`. Type a group's name to list all of it: `@components`, `@elements`, `@variables` (the first three letters are enough).

## When the agent asks you something

When part of a job needs your decision, the agent asks in a thread instead of guessing. The thread is on the element it's about: if that's on another page, the toolbar's **Comments** button counts it and lists the page to go to. If you sent only edits, with no words, the thread starts with what you sent ("+ style changes"), then the question. The most common question: you changed one card, or commented on it, and there are other cards like it on the page (the ones **Select similar** would add). The agent changes only yours, then asks whether the others get it too ("Changed only this one: every **card** too?"), whether they come from one component or are written out one by one. It asks about this page only: in plain HTML, where each page has its own copy of the header, say so in a comment ("on every page") to change them all. With edits sent along with a Pilot task or a skill (`/pilot-make-responsive`), it asks once, about your edits: the task waits for your answer and follows it. A question about several elements gets a thread of its own. Answer with a button:

- **All of them** changes every one: the component itself, or, on a site without components, every copy on this page.
- **Only this** keeps it on this one. That's what the agent already did, so Pilot replies at once, "OK: only this one has it, nothing else changed", without running the agent again.
- **New variant** adds a named option to the component (or a modifier class) and uses it here.

Or write your own answer (only the buttons' exact words are read as "every copy" for the loaders). Selecting every instance of a component (Select similar) already says "all of them", so the agent changes the component without asking.

Once you answer, the loaders show where the agent works now: on the element it asked about, and with **All of them** on every instance like it on the page. The rest of the job's elements are done.

Don't want to answer? **Mark as solved**: the others stay as they are, and the question isn't asked again. Nothing more goes to the agent: any of your changes it hadn't written yet stay on the page, counted on **Send** again.

## Measuring distances

With an element selected, **hold Alt (Option)** and move the pointer: Pilot shows the distances from the selection to the element under the pointer (or to its parent), in red. Release Alt to go back.

## The DOM tree

**Alt+D** (or Show in DOM) opens a tree of the page's elements, starting at `<html>` and `<body>`, to select what's hard to click: overlapping, zero-size or hidden elements, or the page itself (its background, colors and fonts). Click a row to select it, **↑/↓** to move, **→/←** to open and close. Drag its bottom edge to make it shorter or taller, until you close it. Start typing to go on in the panel: the first letter goes to its search (or the comment box), so pick a row and type `pad`. Clicking the panel (its **Design** or **Chat** tab, or an empty spot in it) moves the focus there too, ready to type. Cmd/Ctrl+click adds a row, Shift+click selects a range. In a React or Vue app, **Components** at the top switches to the tree of component instances. A small square before each tag shows the element's own background: its color (over a checkerboard when it's see-through), or its gradient or image; an image shows its picture. A crossed-out square means no background of its own. It follows your edits, so it also shows which element a color change landed on. A green **comment icon** or **loader** at the right of a row means the element has an open comment, or a job running on it (a red warning: the job is stuck). When it's about the element's `::before` or `::after`, that row shows it too. `::before` and `::after` are listed too: hover one to see its box on the page, click it to edit it (its element is selected with the `before:` or `after:` modifier on). Clicking the element's own row takes that modifier off.

## Keyboard shortcuts

| Keys | Does |
| --- | --- |
| **Option+P** (Alt+P) | Open Pilot; once open, hide and show it |
| **Option+V** / **Option+C** | Select, with the Design tab / the Chat tab |
| **Alt+D** | DOM tree |
| hold **Alt** | Measure distances |
| **Esc** | One step back: an open panel (closes, back to the search, its text selected) → editor → search → clear search → close the dialog → turn the tool off |
| **Cmd/Ctrl+Z**, **Cmd/Ctrl+Shift+Z** | Undo, redo |
| **Cmd/Ctrl + scroll wheel**, **Cmd/Ctrl+=** / **Cmd/Ctrl+−** | Zoom the page in and out |
| **Cmd/Ctrl+0** | Back to 100% |
| **Tab** / **Enter** in the search | Into the editor |
| **Enter** in an editor | Apply, back to the search |
| **↑/↓**, **Shift+↑/↓** | Step a value by 1, by 10 (a token: along its scale) |
| **Tab** / **Shift+Tab** in an editor | Next / previous field |
| `/` at the start of the search | Modifiers (widths, states) |
| **Backspace** at the start of the search | Remove the last modifier |
| double-click a text | Edit it in place |
| **Shift+click** | Add to the selection |
| **Cmd+right-click** (Ctrl on Windows and Linux) | The elements under the pointer |
| **Enter** / **Option+Enter** in a comment | Send / mark as solved |

The shortcuts with Option work in Pilot's own fields too, but not while you're typing in the page's fields.

## When something's wrong

Pilot says when it's stuck: a red **!** on a toolbar button (hover it for what to do; on the comments button, click it to open the comment it's about), a red warning on an element's corner, or a red reply in a thread.

- **The toolbar doesn't appear.** Pilot only loads in development, in the browser. Press Option+P. If nothing happens, ask your agent to check where `usepilot/auto` is imported (Option+P is ignored while you type in the page's fields).
- **"Pilot isn't running for this site"**: restart your dev server, which starts Pilot (its terminal says why, if it doesn't). Without that setup, run `npx usepilot` in the project's folder and keep it running. Its terminal says why it skipped the page (another project's page, or a loader set up before 0.15: run `npx usepilot@latest update`).
- **"Sign in to …"**: your agent isn't signed in. Click Send to open its sign-in page; what you sent goes once you've signed in. If the page doesn't open, or the sign-in doesn't finish, sign in in a terminal (see [Setting up](#setting-up)).
- **Your agent's tool isn't installed**: ask your agent to install its command-line tool (or run the command Pilot shows, which needs no administrator password). What you sent waits, and goes once it's ready.
- **"… couldn't do this job"**: the dev server's terminal (or the one running `npx usepilot`) shows what the agent said.
- **"… needs an update"**: your agent's command-line tool is too old for Pilot; run the command it gives.
- **"… has gone quiet"**: no sign of work for 2 minutes. Click to stop the job, then send again.
- **A reply says an MCP server or a website was refused**: the agent wasn't allowed to use it in its settings. Do what the reply says: with Claude Code, run `npx usepilot allow` in a terminal and answer yes, and the job goes on; with Cursor or Codex, paste the instructions in its chat, then reply in the thread. See *What the agent may do* in [Setting up](#setting-up).
- **A reply says `usepilot-glass`, `usepilot-progressive-blur` or `usepilot-motion-blur` isn't installed yet**: the effect is in your code, but the package that draws it isn't there, so it doesn't show. Run `npx usepilot allow` in a terminal and answer yes: it installs it, and the job goes on. After a Send, this reply opens on the element.
- **A change shows on the page but not in the code yet**: it stays previewed until the agent's job lands. A change for another screen width or a state can't be checked on the page, so Pilot takes the agent's word for it.

## What Pilot doesn't do (yet)

- It never edits your code itself, and never runs on your live site: the agent writes the code.
- No adding, moving or deleting elements from Pilot: ask in a comment.
- No forcing hover or focus on the page while editing those states (hide Pilot to try them).
- No values typed in the search (`pt-4` + Enter): search for the property, then type the value.
- No Copy prompt: everything goes through Pilot running for the project (with the dev server, or `npx usepilot`).
- Components are read in React and Vue only (not Svelte or Angular). Tailwind v3 config tokens aren't read.
- Props work on one component instance at a time.

## Commands and options

| Command | Does |
| --- | --- |
| `usepilot dev -- <command>` | Run your dev server with Pilot in it, in a `package.json` script (`"dev": "usepilot dev -- vite"`); Vite and Next.js use their own way (`usepilot/vite`, `usepilot/next`), set up by `init` |
| `npx usepilot` | Run Pilot for this project, beside a dev server Pilot doesn't start with. `--agent claude\|codex\|cursor` picks the agent, `--url <address>` gives the app's address when Pilot can't tell |
| `npx usepilot@latest init` | Set Pilot up in a project (ask your agent to run it) |
| `npx usepilot@latest update` | Update Pilot in this project |
| `npx usepilot allow` | Allow what Pilot's runs were refused (an MCP server, a website, installing the package that draws an effect): asks about each, yes or no, and the job goes on |
| `npx usepilot guide` | Print this guide |
| `npx usepilot help` | List the commands |

Options, where your app loads Pilot:

```ts
import { mountPilot } from "usepilot";

mountPilot({
  shortcut: "alt+p",              // or "ctrl+shift+e", or false
  launch: false,                  // true: open on load
  nameAttributes: ["data-block"], // attributes your project names elements with
  project: "my-app",              // your package.json's name: npx usepilot runs for its own project's pages
  sounds: true,                   // sounds for sent, done, replies, stuck, solved, and dragging values. Default false
});
```

To change one, ask your agent ("turn Pilot's sounds on", "open Pilot on load"), or edit it yourself and reload the page.

**Agents**, to set an option: search the app's code for `usepilot` to find where it loads Pilot, a `mountPilot({ project: … })` call (in `import("usepilot").then(…)`, or a `<script type="module">` importing `…/node_modules/usepilot/dist/pilot.js`), and add the option beside `project`, keeping the development-only check around it. An import of `usepilot/auto` takes no options: replace it with `import("usepilot").then((p) => p.mountPilot({ project: "<the package.json name>", … }))`, under the same check. `usepilot/vite` and `usepilot/next`, in the build config, don't take these options. The page picks the change up on reload.
