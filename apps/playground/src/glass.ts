import { mountPilot } from "@pilot/overlay";
// The page's own glass script, as a project has once a job set glass (its Hover me button is glass in its CSS):
// Pilot's preview uses it, and loads no copy of its own.
import "usepilot-glass";

// The glass demo: Pilot as on the main page (see main.ts), over a picture, to try the Glass editor. The dialog
// opens on the card on reload (`?select=.pill` for the one over the lines).
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  dev: { select: params.get("select") ?? ".card" },
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
});
document.querySelector("[data-launch-pilot]")?.addEventListener("click", () => pilot.launch());
