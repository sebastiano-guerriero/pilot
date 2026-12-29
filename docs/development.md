# Developing Pilot

Requirements: Node 22+, pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

| Script | What it does |
| --- | --- |
| `pnpm dev` | The playground at http://localhost:5180, with the overlay loaded from source (HMR) |
| `pnpm build` | Builds `packages/*` (`overlay` with Vite, `cli` with tsup) |
| `pnpm test` | Vitest across packages, plus the docs' links |
| `pnpm typecheck` | `tsc` in every workspace package |
| `.githooks/pre-push` | Runs `pnpm typecheck` and `pnpm test` before every push, and stops it if either fails: what the **Tests** workflow checks first, so a push doesn't turn CI red (the owner got its failure emails, 2026-12-08). `pnpm install` turns it on (`prepare`: [scripts/install-hooks.mjs](../scripts/install-hooks.mjs) sets `core.hooksPath`). Skip once with `git push --no-verify`. The workflow runs for branch pushes only: a release tag's commit was just tested on main (it ran twice per release) |
| `pnpm dev:experiments` | The overlay's source on :5199 and the CLI rebuilt on change, for linked projects (below) |
| `pnpm link-experiment <folder>` | Links another project to this checkout (below) |
| `node scripts/keyboard-audit.mjs` | Checks that every property can be edited from the keyboard alone, in the playground (`pnpm dev` first): *Keyboard audit*, below |
| `node scripts/agent-runs-check.mjs` | Checks that Pilot can run each agent's command-line tool here: a job, a resumed follow-up, what its chat would ask about (a file written outside the project) refused without the run hanging, and a skill picked from the `/` list used; the internet and shell commands shown, as the agent's settings say. `--agents claude,codex,cursor` picks them. The **Agent runs** workflow (`.github/workflows/agent-runs.yml`) runs it on Windows and Linux, with the repo secrets `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `CURSOR_API_KEY`, each run billed to them: on branch pushes that change how agents are run, or by hand. Never on tags (`branches` set): GitHub ignores `paths` for a tag push, so every release tag ran it, with real Codex runs billed to the OpenAI key (found 2026-12-03) |

Before finishing a change, run `pnpm typecheck` and `pnpm test`.

**Stack:** TypeScript (strict, ESM), Preact (small, bundled into the overlay, so it never conflicts with the host app's framework), Vite, Vitest, tsup for the CLI.

## Packages

| Package | Path | Role |
| --- | --- | --- |
| `@pilot/overlay` | [packages/overlay](../packages/overlay) | The in-page editor: Shadow DOM mount, launch/close, toolbar, property search, editors, the bridge client. Builds `pilot.js` (API) and `pilot-auto.js` (self-mounting). |
| `@pilot/protocol` | [packages/protocol](../packages/protocol) | Shared `ChangeSet` types, `formatPrompt()`, `BRIDGE_VERSION`. |
| `@pilot/cli` | [packages/cli](../packages/cli) | The `usepilot` command: with no command, Pilot for the project in its folder, running the agent's command-line tool for each job (`--agent`, `--url`: [run.ts](../packages/cli/src/run.ts), [agents.ts](../packages/cli/src/agents.ts); [handoff.md](handoff.md), *Agent runs*), `init` (sets Pilot up in a project, checks the agent's tool, removes the old chat setup: [init.ts](../packages/cli/src/init.ts), [legacy.ts](../packages/cli/src/legacy.ts)), `update` (brings it up to date: [update.ts](../packages/cli/src/update.ts)), `dev -- <command>` (runs the app's dev server with Pilot in it: [dev.ts](../packages/cli/src/dev.ts)) and `guide` (prints the user guide, bundled in as text, so it's always the installed version's); `mcp` only tells an old chat setup what to do instead. Also `usepilot/vite` and `usepilot/next`, which start Pilot with Vite's and Next.js's dev servers ([vite.ts](../packages/cli/src/vite.ts), [next.ts](../packages/cli/src/next.ts); [handoff.md](handoff.md), *Starting with the dev server*). Bundled by tsup, dependencies included: three entries and the chunk they share. |
| `usepilot-glass` | [packages/glass](../packages/glass) | The glass script: any element whose CSS sets `--glass: liquid` is glass ([editors.md](editors.md), *Glass*). Plain JavaScript, one file, published on its own (projects install it: it runs on their site); the overlay loads it for the preview. Its lab, [labs/glass](../labs/glass/README.md), keeps a copy, the same file (`glass.test.ts`). |
| `usepilot-progressive-blur` | [packages/progressive-blur](../packages/progressive-blur) | The progressive blur script: any element whose CSS sets `--progressive-blur` blurs what's behind it, growing along it ([editors.md](editors.md), *Progressive blur*). As glass's: plain JavaScript, one file, published on its own, loaded by the overlay for the preview. |
| `usepilot-motion-blur` | [packages/motion-blur](../packages/motion-blur) | The motion blur script: any element whose CSS sets `--motion-blur` is blurred along one direction ([editors.md](editors.md), *Motion blur*). As glass's: plain JavaScript, one file, published on its own, loaded by the overlay for the preview. |
| `usepilot` | [packages/usepilot](../packages/usepilot) | The one published package: the overlay's build (`dist/`) and the CLI's (`cli/`), copied in by its `build` script (which `prepack` runs), hand-written types (`types/`), npm's README, and the user guide ([GUIDE.md](../packages/usepilot/GUIDE.md), *The user guide* below). Exports `usepilot` (`mountPilot`), `usepilot/auto` (mounts with defaults), `usepilot/vite` (`pilot()`) and `usepilot/next` (`withPilot`). |
| `playground` | [apps/playground](../apps/playground) | A plain Vite page for developing Pilot. |

The workspace packages (`@pilot/overlay`, `@pilot/protocol`, `@pilot/cli`) are internal and never published under those names: `usepilot` bundles them.

## The playground

`pnpm dev` starts it at http://localhost:5180 (not Vite's default 5173, which other projects may use). Launch Pilot with Option+P or the dashed **Launch Pilot** button (it opens Pilot as `npx usepilot` starting for the site does). To send jobs, run Pilot for it: `node packages/cli/dist/index.js --url http://localhost:5180` in `apps/playground`, after `pnpm --filter @pilot/cli build` (the agent edits the playground's files: put them back with git after).

**The modifiers demo**, http://localhost:5180/modifiers.html ([modifiers.html](../apps/playground/modifiers.html)): components whose CSS changes at a breakpoint, in a state or under a condition, each with its rules shown under it, and the window's width live at the top: a padding at two breakpoints (768px, 1200px), a button with hover, focus-visible and active, a toggle whose dot changes under the parent's `data-checked`, a breakpoint nested in its rule, Tailwind-style utilities in a layer (`p-4 md:p-8`), a hover that changes at 768px and 1200px, inside `(hover: hover)` as Tailwind v4 writes `hover:` (`?select=.demo-chip`, then the hover pill), a card with a dark mode (`prefers-color-scheme`: `?select=.demo-theme`, then `dark:`), a quote mark drawn with `::before` (`?select=.demo-quote`, then `before:`) and a field's placeholder (`?select=.demo-input`, then `placeholder:`). To try how Pilot edits on top of the project's modifiers (base edits, the width chip, state pills, and the cue to come). The dialog opens on the padding card (`?select=` picks another).

**The dark demo**, http://localhost:5180/dark.html ([dark.html](../apps/playground/dark.html)): a made-up dashboard on a dark background (its colors and spacing as tokens on `:root`, two breakpoint tokens, grids, a form, a featured plan), to see Pilot's selection, dots, grid lines, dialog and tooltips against dark. The dialog opens on the stats grid (`?select=` picks another).

**The glass demo**, http://localhost:5180/glass.html ([glass.html](../apps/playground/glass.html)): a translucent card over a picture (a dusk landscape drawn as an SVG, [glass-scene.svg](../apps/playground/public/glass-scene.svg)), and a pill over stripes and big type, with no glass set: search `glass` and press + to see Pilot's preview of it; and a **Hover me** button that's glass in the page's CSS, its light turning and brightening on hover (the settings transition). The page imports `usepilot-glass`, as a project does after its first glass job, so Pilot's preview uses the page's script ([editors.md](editors.md), *Glass*). The dialog opens on the card (`?select=.pill` for the pill).

**The progressive blur demo**, http://localhost:5180/progressive-blur.html ([progressive-blur.html](../apps/playground/progressive-blur.html)): a caption over a photo and a card with no blur set (search `backdrop-filter`, press + and pick gradual), a sticky header the text blurs under and a **Hover me** card whose blur goes on hover, both in the page's CSS. The page imports `usepilot-progressive-blur`. The dialog opens on the caption (`?select=.card` for the card).

**The motion blur demo**, http://localhost:5180/motion-blur.html ([motion-blur.html](../apps/playground/motion-blur.html)): a still photo with a streak, a card with no blur set (search `filter`, press + and pick motion), a **Hover me** card that streaks on hover through `filter`'s transition, and a ball whose `@keyframes` blur it while it's fast (click it, with Select off). The page imports `usepilot-motion-blur`. The dialog opens on the photo (`?select=.card` for the card).

**The icon gallery**, http://localhost:5180/icons.html ([icons.html](../apps/playground/icons.html)): every icon in `ICONS` (`ui/components/Icon/Icon.tsx`), at 4× and at its own size, on Pilot's background, filtered by name, each with a **Copy SVG** button: as hex (the tokens' values, `currentColor` as contrast-high: what a design tool takes) or as written in `Icon.tsx` (tokens and `currentColor`). For redrawing icons; new ones go back into `ICONS` as usual.

**The Tailwind colors page**, http://localhost:5180/tailwind.html?select=.tw-text ([tailwind.html](../apps/playground/tailwind.html)): a card on Tailwind v4's default colors as its theme writes them (oklch), a few long names among them (`--color-background-lightest`), for how the variables list shows colors and how wide it gets: type `color`, then the field's variable button.

**The sounds page**, http://localhost:5180/sounds.html ([sounds.html](../apps/playground/sounds.html)): each of Pilot's sounds (`mountPilot({ sounds: true })`, [handoff.md](handoff.md), *Sounds*) with a button to play it, for tuning them in `sounds/synth.ts`, Pilot's wheel on a field from 0 to 100, and its dial on an angle, to drag for theirs. The playground plays them with `?sounds` in its address.

**Designing the dialog.** Saving a CSS file reloads the page, which normally closes everything. To keep the dialog on screen while styling it, the playground mounts Pilot with a `dev` option ([apps/playground/src/main.ts](../apps/playground/src/main.ts)):

```ts
mountPilot({ dev: { select: ".button--primary" } });
```

On every load this launches Pilot (even after a Close), turns on select mode, and selects the first element matching `select`. Add `query: "padding"` to pre-fill the search and open that editor. Remove `dev` for the real flow. In the playground, `?select=<selector>` in the URL selects another element instead (`/?select=.review-props`), and stays across reloads.

**A hub of its own.** `?bridge=http://127.0.0.1:4790` points the playground at a hub on another port, for a runner of this branch's code (`startRunner({ port: 4790 })`) beside an installed Pilot that holds the usual one (another project's `npx usepilot`). Runner options for trying states by hand: `bin`, a stand-in for the agent's command-line tool (as in `run.test.ts`: one that never answers shows a run going quiet after 2 minutes, one that fails a failed run), and `configFile`, so the editor's sessions aren't saved in your own settings.

## Trying Pilot in your own projects, unreleased

To use the Pilot you're working on in another project without publishing a version:

1. **Link the project, once:** `pnpm link-experiment <project folder>` ([scripts/link-experiment.mjs](../scripts/link-experiment.mjs)). It prints the loader line for the app, and the command that runs Pilot for the project from this repo's build (`node <this repo>/packages/cli/dist/index.js`, in place of `npx usepilot`). It also removes the project's links to the old chat setup, if any.

   ```js
   if (import.meta.env.DEV) {
     import(/* @vite-ignore */ "http://localhost:5199/src/auto.ts").catch(() => import("usepilot/auto"));
   }
   ```

   The app loads the overlay from this repo when its dev server runs, the npm package when it doesn't, so the line can stay. Keep a single Pilot loader in the app: two would mount whichever loads first.
2. **While you work:** `pnpm dev:experiments` here. It serves the overlay's source on port 5199 (the overlay's own Vite config, with CORS) and rebuilds the CLI on every change (`tsup --watch`).
   - Page changes (toolbar, editors, dialog) show in the project on save, with hot reload.
   - Changes to Pilot's process (the runner, the hub, the prompts) need that command restarted. The watcher only sees the CLI's own files: after a change in `packages/protocol` (the prompts), run `pnpm --filter @pilot/cli build`.
3. **Back to the published package:** `pnpm link-experiment <project folder> --unlink`, drop the `5199` import from the loader, and run `npx usepilot`.

**The responsive lab.** `../pilot-lab-responsive`, next to this repo (its own git repository, linked as above): a small Vite + Tailwind marketing page designed for a 1280px desktop only, to try **Make responsive**. Only its Features grid is responsive (`sm:` / `lg:`), the pattern an agent should find and follow; the header, hero, stats, pricing, dashboard (fixed sidebar, wide table), team, call to action and footer break below desktop widths. Start it with the `lab-responsive` entry in `.claude/launch.json` (port 5183) or `npm run dev` there; `npm run reset` there puts the page back after a test. Run Pilot for it from that folder (`npx usepilot`, or this repo's build as above).

**The sandbox.** `../pilot-lab-sandbox`, next to this repo (its own git repository): a big page in React 19 and Tailwind 4 (Lumen, a made-up product: a hero, feature cards, stats, a dashboard with a table, a kanban board, tabs, settings and a dialog, pricing, testimonials, an FAQ, a signup form), made of reusable components with props, to try the Pilot you're working on with a real agent, and time it. It loads Pilot only from this repo (port 5199), never the published package, and `npm run pilot` there runs this repo's runner with Claude Code. Start it with the `lab-sandbox` entry in `.claude/launch.json` (port 5188) or `npm run dev` there, with `pnpm dev:experiments` running here; `npm run reset` there puts the page back after a test. Its README says the rest.

**The modes lab.** `../pilot-lab-modes`, next to this repo (its own git repository): **Orbit**, a made-up scheduling app's site in React 19 and Tailwind 4, to try the modifiers with real jobs: a dark/light toggle putting `dark` or `light` on `<html>` (Tailwind's class strategy, `@custom-variant dark` and `light`), `dark:` classes almost everywhere and a `light:` one in the header, sizes and spacing at `sm`/`md`/`lg`, hover at breakpoints (`md:hover:`, `lg:hover:`), pseudo-elements (a badge's dot, eyebrow lines, card edges, a Popular ribbon, checkmarks, quote marks, the FAQ's +/–, the hero's glow, placeholders), `focus-visible:`/`active:`/`disabled:`/`open:`/`group-hover:`, and components with props (`Button`, `Badge`, `Card`, `Field`, `PlanCard`, `FeatureCard`). Like the sandbox, it loads Pilot only from this repo (port 5199), and `npm run pilot` there runs this repo's runner with Claude Code. Start it with the `lab-modes` entry in `.claude/launch.json` (port 5192) or `npm run dev` there; `npm run reset` there puts the site back after a test.

**The React lab.** `../pilot-lab-react`, next to this repo (its own git repository, linked as above): a studio dashboard made of reusable React 19 components with props, most used several times (`ProjectCard`, `PlanCard`, `StatCard`, `Button`, `Badge`, `NavItem`…). Use it to try what depends on components: the component label, Select similar, `/props`, look-alikes and source hints in jobs. It also has design tokens as CSS variables on scales (spacing, radii, type, colors) and a W3C token file (`tokens/brand.tokens.json`), grid and flex layouts, hover states and text to edit. Pilot's toolbar shows as soon as the page loads (`mountPilot({ launch: true })`), so you can start designing before Pilot runs for it. Start it with the `lab-react` entry in `.claude/launch.json` (port 5187) or `npm run dev` there. `npm run reset` there puts the app back after a test. Run Pilot for it from that folder (`npx usepilot`, or this repo's build as above).

**The bench lab.** `../pilot-lab-bench`, next to this repo (its own git repository): **Trailhead**, a made-up outdoor-gear shop for measuring how long jobs take on a project that isn't a toy. React 19, React Router, Tailwind 4 with its tokens in `@theme`, and two components styled with CSS modules, so both styling paths are measured; five pages and about 40 components, most used several times (`ProductCard` 8 times on the home page). The jobs to time and their results are in [benchmark.md](benchmark.md), not in the lab: the lab holds only the app, since an agent reads whatever the project holds. `npm run reset` there puts the code back between runs. Its loader takes the overlay from this repo's `pnpm dev:experiments` when it runs, else the installed `usepilot`. Start it with the `lab-bench` entry in `.claude/launch.json` (port 5188) or `npm run dev` there, and run Pilot for it from that folder (this repo's build as above, or `npx usepilot`).

## What each agent does that Pilot relies on

Pilot runs other people's command-line tools, and an update of one can change how it behaves. These checks keep that in view:

- **Pilot's side, automatically:** [run.test.ts](../packages/cli/src/run.test.ts) (part of `pnpm test`) drives the runner with a stand-in agent through a real hub and a page: a job and its reply, a thread's session resumed, a question from the `pilot` block, a retry, a sign-in error, Stop, two jobs at once. [agents.test.ts](../packages/cli/src/agents.test.ts) reads output recorded from the real tools.
- **The agents' side, on every platform:** `node scripts/agent-runs-check.mjs` here, and the **Agent runs** workflow on Windows and Linux: a job, a resumed follow-up, and what its chat would ask about refused without hanging. The workflow runs only when started by hand (Actions → Agent runs → Run workflow), since each run is billed to the API keys in the repo's secrets: it ran on pushes that changed `agents.ts`, and before that on every release tag, and the OpenAI account kept being topped up for changes that didn't need it (2026-12-18). When a change needs a Windows check, an agent says so and reminds the owner of the charge, and starts it only on their yes. A tool that behaves differently gets its entry in `AGENTS` ([agents.ts](../packages/cli/src/agents.ts)) changed.
- **Pilot with dev servers, on every platform:** `node scripts/dev-server-check.mjs` here, and the **Tests** workflow on Windows and Linux (with the typecheck and `pnpm test`, on every push). It packs `usepilot`, installs it with npm into a Vite, a Next.js and a plain project, and runs each as its dev server would be (the Vite plugin, `withPilot`, `usepilot dev`), with a stand-in for Claude Code's tool, a home folder and a PATH of its own (no account, nothing of this machine's touched): Pilot starts before any agent is installed and the page hears why, a job waits, the stand-in installed and signed in from the page, the job runs; one Pilot per Next.js dev server, none in `next build`; the dev server stopping stops Pilot; `usepilot dev`'s exit code, a command line of several commands (a `.cmd` on Windows), never in production. Needs the network (npm). About a minute.
- **Each agent's sign-in, started from the page:** the **Sign-in** workflow on macOS, Windows and Linux (`scripts/sign-in-check.mjs`): each agent installed and never signed in, its sign-in run as Pilot runs it (no terminal, nothing typed), stopped after 20s. It passes when the sign-in prints its page's address and waits for the browser, which is what the page needs. Never run it on a machine you use: it starts a real sign-in there.

| What the tool does | Agent | What depends on it |
| --- | --- | --- |
| One task and exit, the prompt on stdin, JSON lines out | `claude -p --output-format stream-json --verbose`; `codex exec --json -`; `cursor-agent -p --output-format stream-json` | `args` and `parse` per agent |
| A session id in its output, resumed by id | `session_id`; `thread.started`'s `thread_id`, `codex exec resume <id>` (pictures after the id, with resume's own `-i`: before it, Codex starts a new session, 2026-12-18); `session_id` | thread sessions (`sessionToResume`) |
| The agent's own permissions; what would ask is refused, never skipped | `--permission-mode acceptEdits` (`-p` refuses what would prompt); `-s workspace-write`, on Windows `windows.sandbox="unelevated"`; `--sandbox disabled` (allowlist mode, never `--force`: its sandbox isn't on Windows) | the README's promise |
| Allowing what a run was refused, for the designer (`npx usepilot allow`, `allowRules`) | `.claude/settings.local.json` in the folder it runs in, `permissions.allow`: `mcp__<server>__*`, `WebFetch(domain:<host>)`; not yet (a project's `.codex/config.toml` is read only when trusted, no per-site allow); not yet (`.cursor/cli.json`'s `allow` replaces the global one, a server also needs `cursor-agent mcp enable`) | `allow.ts`, the thread's Copy button |
| Its sign-in check | `claude auth status` (`loggedIn`); `codex login status` (exit code); `cursor-agent status` | `detectAgents`, `init` |
| Runs outside a git repository | yes; only with `--skip-git-repo-check`; yes | Codex's flags |
| Its last message is the reply | the last `assistant` message; the last `agent_message`; the last `assistant` message (its `result` joins them all) | the notes |

**The smoke test, about 5 minutes per agent,** in a project with Pilot (the playground, or a lab), with the version about to be released (`pnpm link-experiment`, or the packed tarball):

1. Set up or update: `npx usepilot init` (or `update`), then do what it prints.
2. Run Pilot for the project (`npx usepilot --agent <agent>`): the toolbar opens in the page.
3. Select, edit, Send: the terminal shows the job, the agent applies it, and the change's preview goes once the code has it.
4. Two Sends on different elements: both run at once.
5. A comment, then "a bit more" in its thread: the second resumes the first's session (same id), and the agent knows what "more" means.
6. Stop a job from its loader: the terminal says it stopped.
7. Sign the agent out (or pass an agent that isn't installed): the toolbar says what to run.
8. With Pilot started by the dev server (the Vite plugin, `withPilot` or `usepilot dev`) and the agent signed out: Pilot opens anyway, Send opens the agent's sign-in page, and the job runs once you've signed in.

## Keyboard audit

Adding styles in Pilot should feel as fast as writing Tailwind classes, from the keyboard alone. `node scripts/keyboard-audit.mjs` checks it on the playground (`pnpm dev`, :5180; `--page` for another address or page), in a headless Chrome driven over the DevTools protocol, so its key presses are real ones and Tab moves the focus as it does for the designer (Chrome is found where it's installed; `--chrome <path>` otherwise). For every editor in the registry:

- **landing**: each search term (its label, CSS properties, Tailwind's class names: `py`, `rounded-tl`, `border-t`), then Tab, and Enter: the focus must land in that editor, or a panel it opened.
- **walk**: Tab from its first control on, until the focus leaves it: never stuck, never out of Pilot to the page.
- **popovers**: Enter on each control that isn't a text field: a select opens on its trigger, a panel takes the focus; Esc closes it and gives the focus back.
- **panels**: in each panel a control opens (a +, a color), Tab stays in it, and Enter on its controls likewise.

`all` runs them all (about 20 minutes: it reloads the page for each popover), or name one. It prints each problem on a line and exits with 1 if there's any; everything it saw goes to a JSON file (`--out`). Editors shown only for some elements need one selected: `/keyboard.html?select=.kbd-image` (an image's), `.kbd-circle` (SVG), `.kbd-item` (a list's). Not in `pnpm test`: it needs the dev server and Chrome. Run it after changing how an editor takes or hands on the focus. The first run (2026-12-07) found a + whose Tab left Pilot for the page, selects that kept Tab, border queries that all landed on its width, the transition's rows taking no focus, and panels closing with the focus nowhere.

## Measuring the code search

`locate.accuracy.test.ts` (in the overlay's `dom/`) scores Pilot's code search ([handoff.md](handoff.md), *Finding the code, and the time*) on real pages: right, one of two, wrong, or silent, and how long each search takes. It's skipped in `pnpm test`; it runs when `LOCATE_PAGES` names the pages, `"<project folder>|<page.html>@<its url>,…;<another project>|…"`, with the report in the file `LOCATE_OUT` names (each wrong answer, and a sample of silent ones). `LOCATE_DEBUG=<part of a class list>` adds the best places for those elements and what each matched.

The pages are saved HTML, rendered from a copy of the project whose every tag carries its file and line (`data-src=<file>:<line>`, unquoted so PHP strings stay valid). The test removes the labels before Pilot describes the elements, so the search never sees them, and checks each answer against them. A PHP site renders from the command line (`php` with `$_GET` set and the site's `index.php` included); a static site's labeled HTML file is the page. Never label the project itself: copy it first.

`styles.accuracy.test.ts` (in the CLI) scores where Pilot finds a value's rule in the project's stylesheets (`styles.ts`), on a project whose compiled CSS sits beside its Sass (`css/X.css` from `scss/X.scss`): each compiled rule should be found in a Sass file of the same folder, never in the compiled CSS or another site's copy. It runs when `STYLES_ROOT` names the project, with the report in `STYLES_OUT`.

## Releasing `usepilot`

The published package is [packages/usepilot](../packages/usepilot). Publishing builds it first (`prepack` runs the build and copies `dist/`, `cli/` and the license in, with [build.mjs](../packages/usepilot/build.mjs): Node, not `rm` and `cp`, so packing works on Windows too).

1. Bump the version in [packages/usepilot/package.json](../packages/usepilot/package.json) (0.x for now: a patch for fixes, a minor for new features and for a new bridge version, which older Pilots can't join), or run `npm version patch --no-git-tag-version` there. Set the same version in [version.ts](../packages/cli/src/version.ts) (`VERSION`: `update` and `init` compare with it); `version.test.ts` fails until both match.
2. **Bring the user guide in line with this release** ([GUIDE.md](../packages/usepilot/GUIDE.md)): go through every change since the last tag (`git log vX.Y.Z..HEAD`) and check that each one a user can notice is in the guide as it now works, and that nothing removed or changed is still described. Then set the version in its first lines; `docs/guide.test.ts` fails until it matches the package's (*The user guide*, below).
3. Run the smoke test ([What each agent does that Pilot relies on](#what-each-agent-does-that-pilot-relies-on)) in the clients you can, with this version; fix what breaks first.
4. Publish, from that folder (it asks for your npm security key):

   ```bash
   cd packages/usepilot && npm publish
   ```

5. Commit the version bump.
6. **Tag it and publish it on GitHub**, right after npm, without being asked: an annotated tag `vX.Y.Z` on the version-bump commit (`git tag -a vX.Y.Z <commit> -m "usepilot X.Y.Z"`, pushed), then a release from it (`gh release create vX.Y.Z --verify-tag --title vX.Y.Z --notes-file …`). The notes are written for users, not copied from commits: a few bullets on what's new since the last release, in plain language, and an **Update every agent** line when the bridge version changed (older Pilots can't join the hub). Only versions published on npm get one.

npm can take a minute or two to show a new version. Users update with `npm install -D usepilot@latest`. A published version can't be changed or reused: fix forward with a new version. To try the package before publishing, `npm pack` makes the tarball, and a separate app installs it with `npm install -D <path to the .tgz>`.

## Releasing `usepilot-glass`

The glass script, [packages/glass](../packages/glass), is published on its own: projects install it (the agent does, from a glass job's prompt), and its version moves apart from Pilot's. There's no build: npm gets `src/glass.js` as it is, with its types, its README and the repo's license (copied in by `prepack`, out again by `postpack`). Its file is the lab's script ([labs/glass](../labs/glass/README.md)): `glass.test.ts` in the overlay checks the settings Pilot shows are its.

1. Bump the version in [packages/glass/package.json](../packages/glass/package.json) and `VERSION` near the top of [glass.js](../packages/glass/src/glass.js) (and the lab's copy, which stays identical).
2. Publish, from that folder (it asks for your npm security key):

   ```bash
   cd packages/glass && npm publish
   ```

3. Commit the version bump, then tag it and publish it on GitHub as `usepilot` is (step 6 above), with its own tags: `usepilot-glass-vX.Y.Z`, the release titled `usepilot-glass X.Y.Z`.

## Releasing `usepilot-progressive-blur`

As `usepilot-glass`, with no lab: the version in [packages/progressive-blur/package.json](../packages/progressive-blur/package.json) and `VERSION` in [progressive-blur.js](../packages/progressive-blur/src/progressive-blur.js), `npm publish` from its folder, the tag `usepilot-progressive-blur-vX.Y.Z`. **Publish it before the first `usepilot` that has the feature:** that version's prompts ask agents to install it.

## Releasing `usepilot-motion-blur`

The same: [packages/motion-blur/package.json](../packages/motion-blur/package.json) and `VERSION` in [motion-blur.js](../packages/motion-blur/src/motion-blur.js), `npm publish` from its folder, the tag `usepilot-motion-blur-vX.Y.Z`, before the first `usepilot` that has the feature.

**Install steps live in two places:** the root [README](../README.md) (GitHub) and [packages/usepilot/README.md](../packages/usepilot/README.md) (npm's page). Change both together.

### The user guide

[packages/usepilot/GUIDE.md](../packages/usepilot/GUIDE.md) is how to use Pilot, task by task, for the people who design with it and for their agents: asked "how do I make this change only on mobile?", an agent in their project answers from the guide instead of reading Pilot's minified code, and says so when Pilot doesn't do something. It ships in the package (`files`), so each project's copy (`node_modules/usepilot/GUIDE.md`) is the installed version's; `npx usepilot guide` prints it (bundled into the CLI as text, so it can't drift from the version run), both READMEs point to it, and `init` and `update` name it in what they print.

- **It must match the release.** Every change a user can notice updates the guide in the same change: a new feature added, a changed one rewritten, a removed one taken out (and listed under *What Pilot doesn't do (yet)* when people would look for it). Temporary things (test buttons, a flag kept off) stay out. Releasing checks it once more against every change since the last tag (step 2 above), and `docs/guide.test.ts` fails until the guide's version line is the package's, so a release can't skip it.
- **The user's view only**: what to press and type, and what happens, in plain words. No function or file names, no reasons or rejected alternatives: those are the docs' (this folder), which remain the spec. The guide repeats behavior the docs describe, on purpose: it's for another reader, and it ships, while the docs don't.
- **Why a file in the package** rather than the docs or a website: the docs are for whoever builds Pilot, and the repository is private; a site would describe the latest version, not the one installed. `init` doesn't add a pointer to the project's `AGENTS.md` or `CLAUDE.md`: that would edit the user's agent instructions, and agents look at a package's README first.

**Names:** Pilot is published as one package, `usepilot` (the plain `pilot` name on npm is an abandoned 2011 library). The npm organization `usepilot` reserves the `@usepilot/…` scope in case Pilot is ever split into several packages. The site will be `usepilot.design`.

## Styling

Pilot's styles are plain CSS, one file per component, combined at build time into a single `<style>` injected into Pilot's Shadow DOM. The build minifies it with esbuild, not lightningcss (Vite's default here): lightningcss rounds big numbers to six digits, which made the highlight and UI layers equal in every release up to 0.6.0, so highlights drew over Pilot's buttons and panels. The playground runs the unminified source, so it never showed; `tokens.test.ts` checks the setting.

```
packages/overlay/src/ui/
  App.tsx           composes the UI
  fonts.ts          registers Geist and Geist Mono
  px.ts             inline-style unit helper
  styles/
    index.css       entry: layer order + @imports
    tokens.css      design tokens (the project owner's)
    base.css        resets + shared building blocks (.surface, .field-box)
  components/
    <Name>/         <Name>.tsx + <Name>.css, one folder per component
```

To add a component, create `components/<Name>/<Name>.tsx` and `<Name>.css`, then add one `@import` line to [styles/index.css](../packages/overlay/src/ui/styles/index.css). Editors follow the same pattern under `src/editors/<name>/`.

- **Tokens are the project owner's.** [tokens.css](../packages/overlay/src/ui/styles/tokens.css) holds every `--plt-*` token, declared on `.root` (Pilot's container inside the Shadow DOM): color themes (light, plus dark via `prefers-color-scheme`), type scale, spacing, radius, shadow, sizes, z-index. Agents ask before any edit to it. Tokens hold only the shared part of a value: `--plt-shadow-lg` is drop shadows only, and each component adds its own inset ring.
- **Use only defined tokens, otherwise raw values.** A component may use a `var(--plt-*)` only if `tokens.css` defines it; when no token fits, write the raw value (`8px`). An undefined token causes no error, the property just silently gets no value, so `pnpm test` fails on any `var(--plt-…)` that `tokens.css` doesn't define ([tokens.test.ts](../packages/overlay/src/ui/styles/tokens.test.ts)).
- **Layers decide which rule wins.** The order is `@layer tokens, base, components`, and later layers win: a component rule always beats a base rule, whatever the specificity.
- **`@scope` isolates components.** Each component file wraps its rules in `@scope (.component-root) { … }`, so inner class names can stay short (`.button`, `.label`). Containers that host editors stop at the editor boundary, `@scope (.property-search) to (.editor)`, so their rules never leak into an editor.
- **Variants are attributes**, e.g. `data-variant="hover"` or `aria-pressed="true"`, styled as `:scope[data-variant="hover"]`.
- **Tokens are protected from the page.** CSS variables inherit into a Shadow DOM, and page CSS can set them on the `<pilot-root>` host, which beats `:host` declarations. So tokens are declared on `.root`, which page CSS can't reach. The short `--plt-` prefix (like Tailwind's `--tw-`) also means no site variable shares a name, so a missing token can't silently pick up a page value.
- **Sizes are in px, not rem.** Inside a Shadow DOM, `rem` still follows the host page's `<html>` font size, which Pilot doesn't control. Preact 11 doesn't add `px` to numeric inline styles: pass strings, with `px()` from `ui/px.ts`.
- **Native CSS nesting** (`&:hover`) is fine. The build flattens it.
- **Typography is set once on `.root`** (family, size, line height, OpenType features); components only change what differs.
- **No Tailwind**, for now. If revisited: Tailwind v4's `@property` rules are ignored inside a Shadow DOM, so shadow, ring and transform utilities need a workaround.

### Scrolling

Everything in Pilot that scrolls draws Pilot's own thumb, never the browser's scrollbar ([ScrollThumb](../packages/overlay/src/ui/components/ScrollThumb/ScrollThumb.tsx)): the property list, the comment thread and its field, the DOM tree, the select menus, the variables list, the `/` menu. A native scrollbar takes room on Windows and Linux and looks different in every browser. The pattern: the scrolling element hides its scrollbar (`scrollbar-width: none`, and `::-webkit-scrollbar { display: none }`), and sits at the top of a positioned box that doesn't scroll, which holds the `<ScrollThumb target={…} />` over its right edge.

### Fonts

Pilot's font is **Geist** (variable). It replaced Geist Mono, which made the UI read like code; Geist reads as UI text and fits more of a label in a row. **Geist Mono** (`--plt-font-mono`) is for code only: inline code and code blocks in the agent's replies.

- **No network request.** The woff2 files are vendored in [packages/overlay/src/assets/fonts](../packages/overlay/src/assets/fonts) and inlined into the bundle as a data URL: no Google Fonts or CDN. They come from Vercel's `geist` npm package (v1.9.2) under the SIL Open Font License, whose file sits next to them.
- **Registered from JavaScript, not CSS.** [ui/fonts.ts](../packages/overlay/src/ui/fonts.ts) registers them with the FontFace API (`document.fonts`): browsers don't reliably apply `@font-face` inside a Shadow DOM, and this way Pilot adds no `<style>` to the host page.
- **Their own family names**, `"PLT Geist"` and `"PLT Geist Mono"`, so they never collide with a Geist the host app loads (maybe another version or subset).
- **OpenType features:** `--plt-font-features` is `normal`, Geist's defaults. Its slashed zero (`ss09`) has no tabular version, so the fields couldn't use it; value fields use tabular figures instead.
