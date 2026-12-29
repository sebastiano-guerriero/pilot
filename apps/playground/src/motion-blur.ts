import { mountPilot } from "@pilot/overlay";
// The page's own script, as a project has once a job set a motion blur (its photo, its Hover me card and its ball have
// one in their CSS): Pilot's preview uses it, and loads no copy of its own.
import "usepilot-motion-blur";

// The motion blur demo: Pilot as on the main page (see main.ts). The dialog opens on the photo on reload
// (`?select=.card` for the card, which has none).
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  dev: { select: params.get("select") ?? ".photo" },
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
});
document.querySelector("[data-launch-pilot]")?.addEventListener("click", () => pilot.launch());

const ball = document.querySelector("[data-throw]");
ball?.addEventListener("click", () => ball.classList.add("is-thrown"));
ball?.addEventListener("animationend", () => ball.classList.remove("is-thrown"));
