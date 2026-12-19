import { mountPilot } from "@pilot/overlay";
// Draws the elements whose CSS sets `--glass: liquid` (the CTA row).
import "usepilot-glass";

const pilot = mountPilot({
  // Its project's name (package.json): `npx usepilot` in apps/playground runs for this page.
  project: "playground",
  // Designing the property dialog: `?select=<selector>` in the URL keeps it open on every reload, anchored to that
  // element (`?select=.nav-link`), with an empty search. Without it, the real flow: Pilot opens as `npx usepilot`
  // starts for the site (or Option+P), and a reload (an agent's edit to index.html) selects nothing.
  ...(new URLSearchParams(location.search).get("select") ? { dev: { select: new URLSearchParams(location.search).get("select") as string } } : {}),
  // This project names its blocks with data-block (the CTA row): the
  // selection label tries it before data-testid, data-slot…
  nameAttributes: ["data-block"],
  // `?sounds` plays Pilot's sounds (sounds.html lists them).
  sounds: new URLSearchParams(location.search).has("sounds"),
  // `?bridge=http://127.0.0.1:4790` talks to a hub on another port: a runner of this branch's code
  // (`startRunner({ port })`) beside an installed Pilot that holds the usual one.
  ...(new URLSearchParams(location.search).get("bridge") ? { bridge: new URLSearchParams(location.search).get("bridge") as string } : {}),
});

// Playground-only: opens Pilot, as `npx usepilot` starting for the site does.
document.querySelector("[data-launch-pilot]")?.addEventListener("click", () => pilot.launch());
