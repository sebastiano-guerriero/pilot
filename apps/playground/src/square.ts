import { mountPilot } from "@pilot/overlay";
import "usepilot-glass";

// One square in the middle, to try Pilot on: open from the start, as `npx usepilot` starting for the site opens it.
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
});
pilot.launch();
