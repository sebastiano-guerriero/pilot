import { mountPilot } from "@pilot/overlay";
// The page's own script, as a project has once a job set a progressive blur (its header and Hover me card have one in
// their CSS): Pilot's preview uses it, and loads no copy of its own.
import "usepilot-progressive-blur";

// The progressive blur demo: Pilot as on the main page (see main.ts). The dialog opens on the photo on reload
// (`?select=.card` for the card).
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  dev: { select: params.get("select") ?? ".photo-image" },
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
});
document.querySelector("[data-launch-pilot]")?.addEventListener("click", () => pilot.launch());
