import { mountPilot } from "@pilot/overlay";
import "usepilot-glass";

// Plain elements to try easing gradients on: select one, add a mask, pick an easing.
const params = new URLSearchParams(location.search);
const pilot = mountPilot({
  project: "playground",
  ...(params.get("bridge") ? { bridge: params.get("bridge") as string } : {}),
  // `?select=.photo` opens with that element selected.
  ...(params.get("select") ? { dev: { select: params.get("select") as string } } : {}),
});
pilot.launch();
