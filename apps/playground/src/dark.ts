import { mountPilot } from "@pilot/overlay";

// The dark demo: Pilot as on the main page (see main.ts), on a dark page. The dialog
// opens on the stats grid on reload (`?select=` picks another element).
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  dev: { select: params.get("select") ?? ".stats" },
  nameAttributes: ["data-block"],
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
});
document.querySelector("[data-launch-pilot]")?.addEventListener("click", () => pilot.launch());
