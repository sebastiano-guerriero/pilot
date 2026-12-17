# Roadmap

One line per item. Tick it when it ships; the details go in the doc for its area.

## Next

- [ ] **The toolbar, simpler** (the owner's design, 2026-12-17; [page.md](page.md), *The toolbar*):
  - [x] One Select tool; the panel beside the selection has **Design** and **Chat** tabs, Select opening the one used last; the toolbar starts with Select, Hide and Close, the threads, Send and Discard showing only while there's something for them
  - [ ] Which tab a fresh page starts with (Design for now), and whether to remember it across reloads
  - [ ] The rest of the toolbar's changes, from the owner's next designs
- [x] **One description of what Pilot is, everywhere:** "Design in the browser. Your agents code it, Pilot checks it." (2026-12-15, the owner's: "running app" didn't mean much; before, "Design on your running app", "Design in your codebase" and "in your running app", with "Your agents write the code.") in both READMEs, `usepilot help`, product.md and the loop diagram.
- [x] **A user guide that ships with Pilot** ([GUIDE.md](../packages/usepilot/GUIDE.md)): every feature task by task, in the package and printed by `npx usepilot guide`, so a user's agent answers how-to questions from it; kept in line with each release ([development.md](development.md), *The user guide*)
- [x] **Pilot runs the agent for each Send** (0.14.0), instead of a chat parked in `pilot_wait_for_edits` ([handoff.md](handoff.md), *Agent runs*). **Windows decided it** (it had to work there, or this was a dead end): Claude Code, Codex and Cursor pass on Windows, Linux and macOS.
  - [x] Tested on macOS with Claude Code, Codex and Cursor (jobs, follow-ups, two jobs at once, file and network limits); `scripts/agent-runs-check.mjs` and the Agent runs workflow
  - [x] Codex on Windows and Linux (Windows needs `windows.sandbox="unelevated"`)
  - [x] Claude Code and Cursor on Windows and Linux: Claude Code passes as is; Cursor in its allowlist mode (its sandbox isn't on Windows and fails on Ubuntu's AppArmor)
  - [x] `npx usepilot`: the runner (agent picked and saved per project, up to 5 jobs at once, Stop kills the run, errors said on the page); threads keep their agent session; Close only closes
  - [x] `init` and `update` for it (check the agent's tool, remove the old chat setup), both READMEs; the MCP loop, `setup` and the `/pilot` skill removed (`usepilot mcp` only says what to do instead)
- [ ] **After agent runs, before the release:**
  - [x] Copy prompt removed: it handed over edits only, while comments, tasks, questions and props need Pilot running; without it, Send and Comment say "Pilot isn't running for this site". The prompt has one form, the run's, and names none of Pilot's old MCP tools
  - [ ] Width checks during a run: a run has none of Pilot's tools, so Make responsive and Break and fix work widths out from the code and Pilot measures after (one follow-up); giving runs Pilot's check (an MCP server per run, or a command) would bring back the check mid-job. The hub's check route (`/agents/check`, `/checks/:id`) waits unused until then
  - [x] Choosing the agent: `init` saves the agent whose chat runs it; otherwise the only one signed in, or asked once in the terminal (`--agent` changes it)
  - [x] The page names its project (`mountPilot({ project })`, written by `init`): `npx usepilot` runs for its own project's pages only, and says why it leaves the others (found on nucleo-2: it took the playground's page)
  - [ ] The same project open on two addresses at once (a proxy's and the server's): `npx usepilot` runs for the first it finds
  - [x] Starting Pilot with the dev server, so there's no second terminal: `usepilot/vite`, `usepilot/next` (`withPilot`), and `usepilot dev -- <command>` for any other; `init` sets up the one that fits, `update` points to it; sites without an npm dev server keep `npx usepilot` ([handoff.md](handoff.md), *Starting with the dev server*)
  - [x] Pilot before the agent is ready: it opens on the page with the agent not installed or signed in, what's sent waits, the page says what to do, and the jobs run once it's ready, with no restart; sending starts the agent's sign-in in the browser ([handoff.md](handoff.md), *Before the agent is ready*). Bridge 9
  - [x] `init` has the setup chat's agent install its own command-line tool (after asking the user), with the platform's command (PowerShell's on Windows); signing in is no longer a step before Pilot works
  - [x] Checked on Windows, Linux and macOS with a stand-in agent, in real Vite, Next.js 16 and plain projects with the packed package (`scripts/dev-server-check.mjs`, the Tests workflow); the unit tests run on Windows and Linux too
  - [x] Each real agent's sign-in, started as Pilot starts it from the page, prints its page's address and waits for the browser: Claude Code, Codex and Cursor on macOS, Windows and Linux (the Sign-in workflow)
  - [ ] Signing in from the page with a real account, to the end (a person, once per agent)
  - [ ] Cursor's resumed follow-up in the Agent runs check: since 2026-11-26 Cursor's model sometimes asks what "a bit more" means instead of applying it, on `main` too (its session is resumed; the check's prompt, or Cursor, to look at)
  - [ ] The Vite plugin in SvelteKit, Astro and Nuxt projects, and `usepilot dev` with Angular's `ng serve`
  - [ ] Where the setup shows: a checklist in the toolbar (app, Pilot, agent installed, signed in), each with its fix; the owner's design (it's in the stuck messages now)
  - [ ] More agents with the same three abilities (one task and exit, a session id, resume by id): Gemini (`gemini -p`), Copilot (`copilot -p`), opencode (`opencode run`)
  - [x] Released in 0.14.0 (bridge 7)
  - [x] Runs have the agent's own permissions, as in its chat: what the designer allowed runs, what it would ask about is refused, never skipped (until then Pilot's own limits: the project's files only, no shell, no internet) ([handoff.md](handoff.md), *Agent runs*)
  - [x] An agent's tool older than Pilot's flags is named, with how to update it (its help read at start); a failed run shows the agent's own error, not just "printed nothing" ([handoff.md](handoff.md), *Agent runs*)
  - [ ] The agent's permission requests asked in the thread (Allow, Deny), for the agents that have a way (Claude Code's `--permission-prompt-tool`)
- [ ] **Speed, after agent runs:** the goal is 10s for an edit, 15s at most. A comment took 15–17s with the right code location and 21–34s with Pilot's real prompt on nucleo-2, where the search found the wrong file; an edit 14–17s from the toolbar (Cursor, nav gap), 7s with the right file and the project's facts. Each agent step costs 3–4s; faster models gave wrong answers.
  - [x] The code search finds each element by many details together, and says nothing (or two places) rather than a wrong one: measured on labeled copies of nucleo-2 and four static sites, no wrong answers ([handoff.md](handoff.md), *Finding the code, and the time*). The nav gap edit: 10–12.5s, 2 tool calls (read, edit), with Cursor
  - [ ] The same measure on a React project (labeled JSX), and following a page's own file and what it includes or imports (copies of a module the page doesn't use)
  - [x] The project's facts in the prompt: the Tailwind 4 class for each value in the project's theme, and its CSS rebuilt on save, so the agent doesn't work them out ([handoff.md](handoff.md), *Finding the code, and the time*)
  - [x] Facts for every project: where each changed value is set in its own stylesheets (Sass, Less, CSS modules, `<style>` blocks), the page's tokens and single-purpose classes that give the new value, how changes reach the page on save (measured on CodyHouse's Sass: 92.8% found, none wrong)
  - [ ] Still to read: Tailwind 3 (its config is code), CSS-in-JS (styled-components, Emotion: their classes carry no rule in a stylesheet), and the same measures on a CSS-modules or React project
  - [x] Editor jobs resume a session kept for them per project (more only for jobs at once), the guidelines in one line ([handoff.md](handoff.md), *Agent runs*)
  - [x] Comments and tasks get their elements' style now (where each value is set) and the theme's scales or the page's tokens: a comment 10–35s → about 10s with Cursor, one round of tool calls ([handoff.md](handoff.md), *Finding the code, and the time*)
  - [x] Measured with Claude Code and Codex too (2026-11-23): every edit right; resumed edits 6.5–7.4s (Claude Code), 8.7–9.6s (Codex), comments about 10–16s. Codex checked its own edits (`git diff`, a script): the prompt now says Pilot checks the page, and its first edits went from 18–21s to 11–13s
  - [x] A run that has gone quiet (no output from the agent for 2 minutes) is stuck, said on its loader, the toolbar and the thread; and Pilot not running is no longer hidden by an earlier failed run ([handoff.md](handoff.md), *When something's stuck*)
  - [x] A comment that's unclear, or asks for what the element already is, gets a question at once instead of a search (one took 17 model rounds, 127s), and a refused command isn't retried another way; the benchmark list left the bench lab, whose agent read it for clues ([handoff.md](handoff.md), *The agent asks*; [benchmark.md](benchmark.md))
  - [x] Up to five jobs at once, not three: a burst of six comments left two waiting about 10s each, and jobs at once ran no slower ([benchmark.md](benchmark.md), B1)
  - [ ] Send the look-alikes' locations (the agent still greps for them before "only this or all?"), and which parent an inherited value comes from

## Foundation

- [x] pnpm monorepo, TypeScript, Vite, Vitest
- [x] Overlay mounts in Shadow DOM, dormant until launched
- [x] Launch / Close, running state kept per tab
- [x] Close for the whole site: every tab of it closes, jobs go on; Option+P hides in this tab. (Until agent runs it was Quit, which also made the agents' chats stop listening.)
- [x] Toolbar: comment, select, Send with its count, jobs with their count, close (designed)
- [x] `ChangeSet` model and `formatPrompt()`
- [x] Property search ranking
- [ ] Visual design: property search, selection highlight

## Editing

- [x] Element selection: hover highlight and label, click to select (page clicks blocked), Esc to clear
- [x] Distances (Alt held, as in Figma): red lines and values from the selection to the hovered element, or to its parent
- [x] Zooming in, as in Figma: Cmd/Ctrl + the wheel, a pinch, Cmd/Ctrl + = / − / 0, 100% to 800%; the page magnified without being laid out again, Pilot's toolbar, panels and outlines at their size, never measured by Pilot's checks ([page.md](page.md), *Zooming in*)
- [x] Hover label: name (id, naming data attributes, form field name, tag; never classes or text) and size; none on the selection
- [x] Component names in the label (React, Vue), before the id: a component's top-level element by its name
- [x] Several elements: Shift+click on the page, Cmd/Ctrl+click and Shift+click ranges in the DOM tree; the dialog edits them all (one undo step, one job), Mixed for differing values
- [x] Comments and tasks on several elements: one job, the thread on the first one, loaders on all
- [ ] The width check of a task on several elements measures each one, not only the first
- [x] Select similar: a corner action that selects the same part in every copy of the repeated unit (a look-alike ancestor, from the page's structure), with the count in its tooltip
- [x] Select similar by component instance (React, Vue), whatever the instances' props
- [ ] Svelte and Angular components (Svelte 5's `__svelte_meta`, Angular's `ng.getOwningComponent`)
- [x] The agent asks "all of them or only this one?" in a comment when the code is shared and only some copies were changed (Pilot counts each element's look-alikes); the answer sends the job back
- [ ] Selection actions: select parent / first child. (No scope control: Select similar says "all of them" up front, and the agent asks when only some copies of shared code were changed.)
- [ ] Parent/child navigation for the selection (picking the wrapper instead of the text inside it)
- [x] Property dialog next to the selection: spot picked once, fixed while editing, moves with scroll, stays on screen, draggable
- [x] Dialog = search + the matching editors: best matches plus their family, Tab across all of them
- [x] Footer with a contextual key hint
- [x] Keyboard loop: Tab/Enter into the editor (focus picked from the alias), Enter back to the search, Esc one level at a time
- [ ] Typing a letter in a fully selected value jumps back to the search (experiment)
- [x] `describeElement()`: unique selector, DOM path, text snippet
- [x] Declared values: fields show the CSS that applies from any source
- [x] The empty search lists the editors of the properties the element sets, grouped, in `LIST_ORDER`
- [x] Viewport widths: the ruler, the width chip, widths per change in the history and the prompt
- [x] Element states: `hover:`, `focus:`, `focus-visible:`, `active:` pills, the element shown in those states, states per change
- [x] The `/` menu of modifiers
- [x] DOM tree (plumbing; design pending)
- [x] Base edits build on the page's CSS: without the width chip or a state, an edit is the element's base value, previewed beside the page's own declaration (its stylesheet, CSSOM), so the project's breakpoints, states and conditions keep winning; the fields show the base value; the agent changes the base and keeps the rest ([edits.md](edits.md), *Widths*)
- [x] Edits follow the project's width rules (the owner's design, 2026-11-26): with no width chip, a change goes to the rule that applies at the window's width; bars under the ruler while a property is in use (green where the change goes, grey its other rules); Base and All widths chips. [property-dialog.md](property-dialog.md), *Viewport widths*.
- [x] States as a `default` / states pair of pills, a combination as one pill (`hover:focus`). [property-dialog.md](property-dialog.md), *States*.
- [x] The `/` menu lists the modifiers (and combinations) used on the element first, marked, each with what it sets. [property-dialog.md](property-dialog.md), *The `/` menu*.
- [x] Dark and light modifiers (the project's media query or root class), and pseudo-elements: before, after, placeholder. [property-dialog.md](property-dialog.md), *States*.
- [x] A content field for `::before` / `::after`, and `content: ""` added with a pseudo-element's first change. [editors.md](editors.md), [property-dialog.md](property-dialog.md), *States*.
- [x] Conditions in words: Create modifier in the `/` menu; the agent names each when it writes it (a label and its CSS), and from then on the code holds it; force state shows its changes meanwhile. [property-dialog.md](property-dialog.md), *Conditions*.
- [x] Words Pilot can't read are set as they are: no live preview, force state shows them, the agent works from the words.
- [x] The project's own conditions: listed in the `/` menu by their Tailwind name or CSS, fields showing their values, edits sent as changes to their rule. [property-dialog.md](property-dialog.md), *Conditions*.
- [x] Edits under the project's condition beside its rule; clearing removing its value; conditions with the element's own states listed.
- [x] Comments under a condition; several selected elements (the conditions they share, Mixed values); conditions inside a width following the width chip.
- [x] Several selected going to different widths: the footer says where on how many.
- [x] Container queries checked after done: the browser asked through a probe whether one holds for the element.
- [ ] Conditions, next: the owner's design of the pill and the force state spot
- [x] Changes for widths and states in the page's CSS too: beside the project's rule for them, else placed among its breakpoints or after the base (a state); no state forced on the element while its pill is set ([edits.md](edits.md), *The preview*)
  - [x] DOM / Components switch: the page's component instances as a tree (React, Server Components, Vue 3)
- [x] Preview from a stylesheet Pilot adds (`@layer` + `!important`, `@media` per width range)
- [x] The page's breakpoints on the ruler, clickable
- [ ] `from-md` in the search (breakpoint names, where the page exposes them)
- [x] Undo/redo for every change, drags as one step
- [x] Change set from the history (`buildChangeSet()`); Copy prompt, until 0.14
- [x] Edits survive reloads
- [x] Inline text editing: a text-only element whole, or the text run under the pointer
- [ ] Change list in the panel (review and undo before handoff)
- [ ] Designer note field
- [x] `@` in the comment box: the page's tokens (its CSS variables), components and named elements, sent as exact references ([handoff.md](handoff.md), *Mentions*)
- [x] `@` lists the project's components too (read by Pilot's process in the project, kept current), and typed `@names` count; each mention tells the agent where it is
- [ ] `@` component preview (2026-12-04): a still image of a component's first instance on the page beside its highlighted row, so the designer sees what they're naming. Taken when the row is first highlighted and kept, with the picture code on the variants branch (`dom/picture.ts`, the review's picture: computed styles, fonts and images inlined), once it's on main. A still: no hover states, and an instance that's empty or hidden now shows as such. Only for components on the page: one that isn't has no instance, and rendering it outside the app was rejected (*`/variants`*, below). Where it goes and its size: the owner's call. Possibly with the instance outlined on the page too.
- [x] `/props`: the agent lists a component's props (a light list in its reply), the designer replies with `name: value` lines, the agent sets them on that instance, Pilot checks them on the page
- [x] Props: each component's list remembered (shown at once, refreshed by the agent behind)
- [ ] Props: several instances at once
- [ ] A component's variants (2026-11-25, not for now; `/variants` is now `pilot-variants`, versions as CSS): on a component's instance, one job where the agent reads its variants (as for `/props`) and writes a temporary page rendering each, labeled, inside the app's own providers (theme, fonts), readable where combinations multiply (every variant at the current size, then every size at the current variant); each variant marked with its props on the page. Pilot shows the page in a frame, in a panel beside the selection (Pilot kept off inside it), and the designer clicks one: that sends the usual props job (`variant: ghost` on that instance; with every instance in the job, the component itself, *Every copy in the job* in [handoff.md](handoff.md)). The page lives in Pilot's folder (below), so it can stay as a cache. Not instant: one agent job (~30-60s), with the usual loader and stuck cases. Rejected as too complex: showing variants live, one at a time in place (needs the props preview below) or side by side next to the instance (Pilot rendering copies with the page's React outside the app: no theme, router or data, and some components crash).
- [ ] Live props preview (2026-11-25, not for now): props are code, so today a value shows once the agent wrote it. Options looked at: re-render the instance in place with new props through React's development hook, as React DevTools does (`overrideProps`; Pilot must load before React, `init`'s loading step changes; an override lasts until the parent re-renders, so Pilot applies it again; React only); the agent wiring the instance to a Pilot hook, DialKit's way (a job before tuning, temporary code to clean up; DialKit keeps its `useDialKit` hooks in the code, hidden in production, and the tuned values are copied back); rendering the component alone beside the page (loses the app's context). With it, the props list could get fields again: a wheel for a number's range, a color input for a color, and `/variants` could preview in place.
- [x] Variables in the property fields: the page's tokens that fit, by `--` at the caret or the variable button ([property-dialog.md](property-dialog.md), *Variables*)
- [x] Design tokens: a token-bound field steps along its scale (↑/↓, the wheel), else from the computed value; the list and the button approved
- [x] The wheel steps a field being edited, like ↑/↓
- [x] A property's menu (right-click its name): Copy CSS, Copy properties, Paste properties, for that row ([property-dialog.md](property-dialog.md), *Copy and paste*)
- [ ] Design tokens: a plain number stepping to the scale's values, scrubbing along it ([design-tokens.md](design-tokens.md))

### Property editors

- [x] Layout: display (with its grid and flex rows), float, width, height and their min/max, size, aspect-ratio, box-sizing, padding, margin, overflow, overscroll-behavior, order, flex-grow, flex-shrink, flex-basis, align-self, justify-self, col-span, col-start, col-end, row-span, row-start, row-end, object-fit, object-position
- [x] Grid and flex rows: grid-columns, grid-rows, gap, justify-content, justify-items, align-items, align-content, flex-direction, flex-wrap
- [x] Position: position (with inset), inset, z-index, isolation
- [x] Appearance: background color, border radius (one value or each corner), corner-shape (shown with the radius; superellipse by its number), opacity
- [ ] Transform: translate, rotate and scale (one value or X, Y, Z; prototypes to try), one Transform row and panel (default, custom, none: translate, rotate, scale and skew in one place), transform-origin, transform-style, backface-visibility, perspective, perspective-origin
- [ ] Transition: the properties as chips with their own timing in a panel, and shared duration, easing and delay rows ; easing with a cubic-bezier curve to drag, springs (the duration as felt) and variables (to review; the graph's look is the owner's)
- [x] Effects: box-shadow (outer and inset shadows, a panel per shadow; manual or smooth, a layered stack from distance, direction, elevation, layers and color), mix-blend-mode, background-blend-mode, filter (chips and a panel per function, like mask-image), backdrop-filter (the same editor)
- [x] Typography: color, font-family, font-size, font-style, font-weight, font-variant-numeric, line-height, letter-spacing, text-align, text-decoration-line, text-decoration-color, text-decoration-style, text-decoration-thickness, text-underline-offset, text-transform, text-indent, vertical-align, text-wrap, white-space, text-overflow, line-clamp, list-style-type, list-style-position
- [x] Interactivity: cursor, pointer-events, user-select, appearance, will-change
- [x] SVG: fill, stroke, stroke-width
- [x] Visibility: visibility
- [ ] Border: a new component is being designed
- [ ] Inset areas on the page (none designed)
- [x] mask-composite
- [ ] background-image: chips and + in the row, a panel per layer: image (its url), linear and radial gradients with a row per color stop (position and a color chip, the owner's design), custom and none. Size, position and repeat per layer, in its panel only, written as the longhands, and bg-clip. Not yet: icons for repeat and clip (the owner's), conic gradients
- [x] An image's url picked from a list: the images the page loaded, then the project's served folder's (`public/`), behind the variables button ([property-dialog.md](property-dialog.md), *Images*)
- [x] An image's Image section: its `src` (with that list) and `alt`, not CSS, shown through the preview stylesheet and checked by what the image shows ([edits.md](edits.md), *Image attributes*). Not yet: an empty `alt` on purpose, Firefox tried
- [x] mask-image: chips and + in the row, a panel per mask (PropertyPanel), linear (sides, corners, axes, angle) and radial (nine positions) fades, custom and none; mask-composite: intersect with them
- [ ] Clip-path and other properties about what's drawn
- [ ] **Glass** (2026-12-13, prototyped): Liquid Glass's look in Chrome, Firefox and Safari, from any framework ([labs/glass](../labs/glass/README.md)). A script, installed in the project by an agent job, bends what's behind the elements whose CSS sets `--glass: liquid`; Pilot edits its `--glass-*` variables like any CSS, with no Chrome-only preview
  - [x] The lab: kube.io's refraction (a squircle rim, a lip, the light on the rim), through a copy of the background kept in step with the page in every browser (its changes, scrolls, animations, videos, canvases and form fields)
  - [x] The Pilot side, first part: the glass row in Effects (the owner's design: +, a chip, a panel of the settings), Pilot's own copy of the script for the preview, the prompt asking for the `usepilot-glass` package, Pilot's page reads clear of the script's elements
  - [ ] A glass's copy of what's behind matches the page's selectors too (the copy of a card inside it is a `.card`): Pilot's selectors still come out unique (they climb past it), but what counts a rule's elements (a removal's "matches 3 elements") would count the copies; leave out what's inside the script's elements there
  - [ ] The Pilot side, then: the package published (as `usepilot-glass`: the owner's call, 2026-12-15, beside `usepilot`), the check after a job that the project runs its own copy (not Pilot's), its stuck cases
  - [ ] Iframes behind the glass (later): the copy can't show one from another site (browsers don't let a page read its pixels), so it's left out and the iframe disappears behind the glass. Planned: the real iframe through a hole in the copy, unbent (frosted and saturated with `backdrop-filter`, every browser), and bent in Chrome's live mode. Rejected: loading it a second time in the copy (not in step with it, and a second visit to its site)
  - [ ] Not shown in the copy: the caret, a selection and the focus ring (it can't take the focus), and a file field's file
  - [x] Glass in Safari over animations: the copy takes the page's animated values each frame instead of animating (Safari dropped the filter over any animation), and each glass is a layer of its own (a change anywhere on the page filtered every glass again)
  - [ ] Dispersion over a strong bend in Safari: with dispersion on, a bend near the glass's size (the lab's ball, 240px with its rim the radius: from 96px, worse at 144) draws in the wrong place in Safari (its engine on a Mac), what's behind shifted down and right, streaks across it; without dispersion the same bend is right, and Chrome and Firefox are right either way. Not the window around the glass (a larger one was worse) nor the bend steps' area (the whole filter changed nothing). Next: the ball's filter on its own in the Mac's WebKit, narrowed down step by step
  - [ ] Many glasses in Safari over moving content: its filter runs on the processor, each time what's behind changes (10 glasses all over moving content: 13 fps, Chrome 30; each step limited to the glass took it from 8, the look unchanged). To try: what's behind followed at half the frame rate, or a cheaper look in Safari
  - [x] Safari's size ceiling for a filter: never reached, since only the window around a glass is filtered (a page 2 million px long, the same to the pixel in every browser)
  - [x] A list behind a glass in step with its copy in Safari: the script scrolls it by the wheel's and the trackpad's moves (Safari's own scrolling ran ahead of the copy)
  - [x] On phones: a list behind a glass in step with a touch scroll, in Safari as it was, in Chrome by scroll-driven animations moving the copy (Android's fling ran ahead of it)
  - [ ] A list behind a glass in step for a scroll bar dragged or the keyboard in Safari
  - [ ] A line along the rim on an Android phone, from the far side of the glass's surroundings (a lime line from the row below a glass near a list's top edge): not seen on a Mac, in Chrome's software or GPU drawing; an invisible fill around the glass didn't fix it
  - [x] A glass near a scrolling box's edge no longer makes it scroll sideways
  - [x] Glass in a scaled page (Pilot's zoom, a page scaling an ancestor): the copy measured on screen is placed and sized in the page's own px (`scaleOf()`), so it looks the same at any zoom. Placed with the screen's numbers, it landed that many times too far and too large
  - [x] No grain where the bend moves a soft gradient (a light's edge behind a small button) in Chrome and Firefox, at 100% and zoomed in: moved points smoothed by half a pixel after the bend, and the map drawn as fine as the zoomed glass shows

## Handoff

Items marked *(chat loop)* were for an agent's chat running Pilot over MCP, up to 0.13; agent runs replaced it ([handoff.md](handoff.md), *Agent runs*).

- [x] **Say when something's stuck** (the owner's design: red pills, the corner's warning, a red reply): now Pilot not running for the site, a run that failed (with what to do), an older Pilot in the way; until agent runs, also the agent not listening. A job whose runner left goes back to the queue.
- [x] *(chat loop)* Work from the project, not the agent's start folder (`pilot_launch`'s `folder`, MCP roots): a run now starts in the project's folder.
- [x] *(chat loop)* Restarting the server, per client, after an update: now `update` says to restart `npx usepilot`.
- [x] **What each agent does that Pilot relies on:** a checklist and a smoke test per agent in [development.md](development.md), run before each release, `run.test.ts` with a stand-in agent, and `scripts/agent-runs-check.mjs` on every platform. (Until agent runs, per MCP client, with `stdio.test.ts`.)

- [x] Copy prompt (removed before 0.14: Pilot needs `npx usepilot` running)
- [x] Launch shortcut (Option+P / Alt+P)
- [x] The localhost hub, one per machine and version, shared by every project's process, with takeover (in `npx usepilot` now; `usepilot mcp` until agent runs)
- [x] Versions that can't meet say so: the page, when an older Pilot's hub answers on its port. *(chat loop)* Agents always started the latest Pilot (`npx -y usepilot@latest mcp`), and `pilot_launch` compared the server with the project's Pilot
- [x] *(chat loop)* `pilot_launch`, `pilot_wait_for_edits`, `pilot_done` and the `/pilot` skill, replaced by agent runs (`npx usepilot`)
- [x] Send as jobs: queued while the agent works, routed by page origin
- [x] The check after done: what landed settles, what didn't goes back once, then Pilot accepts the code
- [x] Make responsive: a task job with its own prompt
- [x] Actions in the comment box's `/` menu (Make responsive first), off the selection's corner; the reply comes back in the thread
- [x] Break and fix: the agent stress-tests an element with odd content and fixes what breaks
- [x] Break and fix checked by Pilot itself: its stress test (long text, long words, many items, failing and odd images) in its copy of the page before the job (the agent's list) and after (one follow-up), ellipses counted as fixes; back in the `/` list as `pilot-break-and-fix` ([handoff.md](handoff.md), *Tasks: Break and fix*)
- [x] `pilot-make-accessible`: Pilot's audit (contrast in light and dark, names, focus, tap targets, motion) before and after, the layout checked unchanged at every width, the agent's reply a comment of what it changed ([handoff.md](handoff.md), *Tasks: Make accessible*)
- [x] Pilot's line at the end of its tasks' replies: what it measured, before and now
- [x] `pilot-variants`: the agent proposes three versions as plain CSS and texts, Pilot shows them on the page (switched from the thread and the dialog, one undo step), checks each against the original (widths, audit, stress test; no longer shown in the thread, 2026-12-10), and the one shown goes from the reply box as edits ([handoff.md](handoff.md), *Tasks: Variants*)
- [x] Variants, better designs: the elements inside restyled each on its own, a picture of the element for the agent, a brief, the design system and a review in the prompt
- [x] Variants: Pilot checks each version's values against the project's tokens and the values its CSS uses ("1 value off the design system")
- [x] Variants: how close to the design system, the designer's choice (System, Stretch, Explore), remembered per site; a sent version's new values become the project's tokens
- [x] Variants: new typefaces from Google Fonts (Stretch, Explore), loaded in the browser only while their version is shown; the sent one's added to the project
- [x] Pilot's review of what a comment asks the agent to make: craft checks measured in the browser (long lines, a lonely last word, near-aligned edges, weak headings, too many font sizes, cramped text, contrast), only what the agent added, one follow-up; versions get them too. Never for the designer's own edits
- [x] The review at other widths: what a comment makes holds up on a phone (said in the prompt), and Make responsive's width check measures it at a phone width and the page's breakpoints, only what it adds going back
- [x] The review's picture: the result as the designer's page shows it goes with the follow-up, and something new a comment made is looked at once even with nothing measured wrong
- [x] Looks: during its run, a comment's agent asks to see what it made (an element at a window width, hovered or focused) and Pilot draws it on the designer's page, up to three times; no permission or setup
- [x] Looks for pilot-variants: the agent sees each version drawn from Pilot's copy of the page before it replies
- [x] Looks for Make responsive: the agent sees it at a phone, around the breakpoints it changed and on a wide desktop
- [x] Looks for Make accessible (its focus styles, focused) and Break and fix (Pilot's odd content put into its copy of the page)
- [ ] Looks in dark or light, and at an animation's steps
- [ ] Design notes the project keeps: after a version or comment is sent, the agent notes what the designer picked and corrected in the project's design doc, read by every later job
- [ ] Variants: skills the designer picks for taste (several), with the prompt's brief and review
- [ ] **Pilot suggests fonts to the agent** (2026-12-10, planned, not for now): a curated registry of great free fonts, so "use a nice sans-serif" gets a considered pick and pairing instead of the agent's usual few (Inter, Poppins, Roboto, Playfair). Reverses the rejected "list of fonts in the prompt" ([handoff.md](handoff.md), *Tasks: Variants*): agents know the catalog, the registry adds taste. Colors (curated palettes) could follow the same way
  - [ ] The registry: a JSON file shipped in the package (`packages/protocol`), no network at job time; about 100–150 families, each with its category and class (grotesque, humanist, geometric, editorial serif, mono…), a few words of character, the roles it's good at (UI text, long reading, display, code), weights, axes and italics, and proven pairings (headings and body). Descriptions and pairings are the owner's to curate; a first draft from the owner's sources, each pick's and rejection's reason listed
  - [ ] Where each font installs from, as an ordered list (`install`): Google Fonts (family), an npm package (Fontsource or the foundry's own, exact version), a GitHub repo (release tag and its commit, the path to its webfonts), other sources as they come. The agent tries them in order and says so in its reply if none works
  - [ ] A preview source per font (`preview`), apart from install: a woff2 the browser may load cross-origin (CORS), pinned (GitHub files through jsDelivr at the commit), so Pilot shows the font on the page before the code has it (`WebFonts`, as pilot-variants does)
  - [ ] Free to use, checked per font: SIL OFL 1.1, Apache 2.0, MIT/BSD-style, CC0 or public domain only; never demos, personal-use-only, trial cuts with a limited character set, or freeware with conditions. Each entry keeps its license id, a link to the license file at the pinned version, and who checked it, when, and what the file says
  - [ ] How it reaches the agent, the same for every agent: the agent recognizes the need (a language task: "more editorial", any language), not Pilot's keyword matching nor a `pilot-fonts` skill (users wouldn't find it, and fonts come up inside other asks). Where Pilot knows type is in play (pilot-variants at Stretch or Explore, a change set touching `font-family`), a shortlist goes in the prompt, filtered by the page's fonts; every other job gets one line, and the agent asks Pilot for the list by category and role in its reply's `pilot` block, answered when it resumes (as looks are). The agent says which font it picked and why
  - [ ] Showing it: a comment's pick shows on the page once the code has it, named in the reply; to choose before any code, pilot-variants with versions from the registry (a type-only option of pilot-variants later, if "show me 3 pairings" becomes common). Pilot can check a weight the family lacks (faux bold), an off-list pick with no reason, and add fallback metrics (`size-adjust`) against layout shift
  - [ ] Keeping it clean when a font is discontinued: everything pinned (npm versions can't be unpublished after a few days, only deprecated; GitHub by commit), several sources per font where possible, and `scripts/fonts-check.mjs` run weekly, on every registry change and before each release (a workflow): the preview answers 200 as a font with CORS, the npm version exists and isn't deprecated, the repo exists, its tag is the same commit, archived noted, Google Fonts still serves it, the license unchanged. Failures open an issue, never remove an entry (a dead link may be temporary). Each entry has a status: `ok`; `fragile` (archived, one source left: listed after the others); `gone` (never suggested, kept with the date and why, so it isn't added again). Older Pilot versions keep their older list: a preview that fails is said on the page, an install that fails in the reply
  - [ ] Maybe: Pilot's own copy of fonts found only in one GitHub repo (the licenses allow redistribution), e.g. in an npm package of its own, so they can't disappear. Pilot becomes their distributor (their license shipped with them, the OFL's reserved font names kept): only for a font worth it
- [ ] Variants that change structure (new elements, other markup), which CSS and texts can't say: the agent writing them as code on a branch, or a canvas, then switched like CSS ones
- [ ] `pilot-use-tokens`: replace the element's hard-coded values (`#6d28d9`, `13px`) with the project's tokens, checked by Pilot as exactly: the element looks identical at every width (computed values unchanged), and its declared values now use the tokens. One of Pilot's own actions to add next (the owner, 2026-11-30: one to suggest if asked what to add next); for projects with a design system
- [ ] Make accessible: the accessible name as screen readers compute it in full, and checks in the element's states (hover, open menus)
- [ ] More `/` actions, and the menu's design (placeholder look now)
- [x] Pilot's width check: a copy of the page in one hidden frame, the designer's width compared before and after, one follow-up after done (during the job too, with `pilot_check_widths`, in the chat loop: see *After agent runs*)
- [x] Basic and advanced jobs: edits go fast, advanced tasks to a more capable model where the agent can
- [x] Comments, phase 1: the Comment tool and widget, a thread per element, the agent's notes as replies, unresolved threads marked on their elements
- [x] Design the comment widget
- [x] Selection kept across tools, Option+C / Option+V
- [x] Elements being worked on: outline and loader, Send holds their changes, comments wait
- [x] Threads that need you: the corner icon, the Comment button's count goes to the next one
- [x] The jobs button goes to the next job; jobs cancelled from their loader; the job list hidden
- [ ] Preferences panel: change or remove Pilot's shortcuts
- [ ] Send in the property dialog for the element's changes
- [x] A comment carries the element's unsent changes (a chip in the box; applied and checked with it)
- [x] Comment attachments (images, text files, PDFs): picked, previewed, sent with the comment or alone, saved by the hub in the OS temp folder, shown to the agent with the job
- [ ] Design the file tile for attachments that aren't images (placeholder now)
- Dropped (2026-11-24, the owner's call; Break and fix came back on 2026-11-30 with Pilot's own stress test): the `/` actions listed as previews, and Break and fix left the menu: `/` is the designer's skills, after Pilot's own two (Props, Make responsive), each row with its author ([handoff.md](handoff.md), *The `/` menu*)
- [x] Skills in the `/` menu: the agent's own skills (its project and home folders), picked as a chip, and the run starts with it as the agent's chat does (`/name`, `$name`) ([handoff.md](handoff.md), *Skills*)
  - [x] Replies: concise for comments (no longer one sentence), as the skill says with a skill; the skills group in the `@` list's design, the chip an action's
  - [ ] A Claude Code plugin's skills (`plugin:skill`), if designers ask
- Comment screenshots: tried and shelved (branch `comment-screenshot`: capture the tab, drag an area, draw on it, attach). Browsers ask for screen-capture permission on every capture and never remember it, which makes it unusable as is. Ways without the prompt, each with a cost: keep one capture running while the comment box is open (the sharing bar stays up), a browser extension (`captureVisibleTab`), or the hub grabbing the screen (an OS permission, and mapping the page to the screen).
- [ ] Element markers for unsent changes
- [x] Comments, phase 2: the agent asks the designer a question in a thread, without waiting (in its reply's `pilot` block; `pilot_done`'s `question` in the chat loop), and the answer sends the job back to the same session
- [x] Faster jobs: Pilot finds each element's code in the project for the agent, each job's step times recorded (*(chat loop)*: the edit guidelines read once)
- [x] *(chat loop)* Jobs queued for a page came in one wait, so several Sends cost one round trip; with agent runs, up to three jobs run at once instead
- [x] Source hints (`target.source`): the component and its file from React (line too in React 18 and earlier) and Vue in development, so agents open the right file without searching
- [x] Source hints under Turbopack and for Server Components, and lines for React 19: the CLI finds the component's declaration by name in the project, then the element's line in it
- [x] Next.js App Router (Server Components, Turbopack): components from React's records of them, never the framework's own components
- [ ] A history of the session's jobs (what changed, how it landed, files touched, a summary to copy), in place of the job list
- [ ] **A reminder to commit** (2026-12-10, planned): agents' jobs pile up uncommitted, and a landed job leaves Pilot's history, so git is the only way back. After a number of jobs since the last commit (or right after a big one: a version sent, Make responsive), Pilot nudges once, in words like "8 jobs since your last commit", with **Copy request**: a ready message for the agent's chat to commit them (on a new branch when on the default one), as Copy instructions does for allowing. Counted in jobs, not changes (changes are the unsent edits); reset by git itself (the runner reads `git rev-parse HEAD` and `git status --porcelain` after each job, read-only), however the designer commits; nothing in a folder that isn't a git repository. Dismissed, it waits for the next threshold; it can be turned off per project. Where and how it shows is the owner's design. Rejected for now (the owner's call: too complicated, out of focus): Pilot committing, or branching, pushing and opening the pull request, from a button (it would run git itself, as the designer); asking the agent in a comment (git is refused in runs unless the designer allowed it, and the agent can't tell the jobs' changes from the designer's own)
- [ ] Design the Send states and the job status (placeholder look now)
- [x] Token files that only live in code (`tokens.json`, Style Dictionary, Sass variables), read by Pilot's process in the project, in the fields' variables and `@` ([property-dialog.md](property-dialog.md), *Variables*)
- [ ] Tailwind v3 configs' tokens (JavaScript: they'd have to run)
- [x] *(chat loop)* `/pilot` in any agent with skills: `init` wrote the skill for Codex and Cursor (`.agents/skills`), Claude Code and Copilot
- [x] Comment threads keep the agent's session: each reply resumes it, so the agent remembers the thread (agent runs)
- [x] Sounds, opt-in (`mountPilot({ sounds: true })`): sent, done, reply, stuck ([handoff.md](handoff.md), *Sounds*)
- [x] The drag handles' sounds: the wheel clicks soft detents while dragged, the dial taps once as it starts

## Distribution

- [x] The name: `usepilot` on npm (package and organization), `usepilot.design` for the site
- [x] `usepilot` published, installable in Vite and Next.js apps, with the CLI
- [x] `npx usepilot init`: one prompt for any agent; installs Pilot, checks the agent's command-line tool, removes the old chat setup, and tells the agent where to load Pilot (until agent runs: registered the MCP server and the skill per agent)
- [x] `init` knows Angular, Gatsby, Rsbuild, Parcel, Vue CLI and Rspack too, each with a development check its build removes (checked by building samples); `usepilot` has a `main`, for Parcel ([handoff.md](handoff.md), *Installing*)
- [x] `npx usepilot update`: the latest package, the old chat setup removed, and what to restart
- [x] `npx usepilot`: Pilot for the project, running the agent for each job (Claude Code, Codex, Cursor)
- [ ] Pilot's folder in the project (2026-11-25, not for now): a scratch place for jobs that need a temporary page (`/variants`, a state machine skill's playground, other experiments). Created by `init` (and `update` for existing projects), not by the agent, so it's the same for every agent, and added to `.gitignore`: a deploy built from git never sees it, so Pilot still never reaches production and a forgotten file isn't a risk (cleanup can wait; a page can stay as a cache). The prompts just say to put temporary pages there. Where it goes depends on the framework, as the dev server must serve its pages: Vite and the like, a folder at the root (`.pilot/`: the dev server serves any HTML file in the project, and a build includes only what the app's entry imports); Next.js, inside `app/` (`app/__pilot/`: pages exist only there), every page there also guarded to development (`notFound()` in production), since a build on the designer's own machine would include it. `init` already knows the framework (its loading step); where there's no fit, those jobs say so. Cost: the project's own type check and linter may read the folder locally (CI doesn't).

## Open questions

- Which property editors ship in v1, and how should related properties be grouped?
- Values typed in the search (`pt-4` + Enter, Tailwind-style) are left out for now: the search only finds properties. Revisit once more editors exist.
- After a click selects an element, should select mode stay on (current behavior) or switch off so the page is interactive again?
