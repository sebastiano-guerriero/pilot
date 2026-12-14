import { mountPilot } from "@pilot/overlay";
// The glass script, as a project has once a job set glass: glass works here as soon as its CSS asks for it.
import "usepilot-glass";

// A blank page, to build on and try Pilot (glass first): Pilot open from the start, as `npx usepilot` starting
// for the site opens it.
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
});
pilot.launch();
