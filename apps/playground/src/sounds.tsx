import { render } from "preact";
import { useRef, useState } from "preact/hooks";
import { SOUND_NAMES, SoundPlayer, type SoundName } from "../../../packages/overlay/src/sounds/synth.ts";
import { setSoundPlayer } from "../../../packages/overlay/src/sounds/output.ts";
import { ScrubHandle } from "../../../packages/overlay/src/ui/components/ScrubHandle/ScrubHandle.tsx";
import "../../../packages/overlay/src/ui/styles/tokens.css";
import "../../../packages/overlay/src/ui/components/ScrubHandle/ScrubHandle.css";

// The sounds page (sounds.html): each of Pilot's sounds, to listen to while tuning them in sounds/synth.ts, and
// Pilot's own wheel and dial (ScrubHandle) to drag for their clicks.

const WHEN: Record<SoundName, string> = {
  sent: "Changes sent: Send, a comment, a task",
  discard: "Discard changes, in the toolbar: the unsent changes taken off the page",
  done: "A job is done, checked, and its changes are in the code",
  reply: "The agent replied in a thread, asked something, or brought versions",
  stuck: "Something's stuck with jobs waiting: Pilot not running, the agent failed or went quiet",
  solved: "Mark as solved in a comment (or Option+Enter), with its confetti",
  wheel: "The wheel, dragged: the number changes (every one when slow, about one per line faster)",
  dial: "The dial (an angle), dragged: once, as it starts turning",
};

const player = new SoundPlayer();
// What the wheel plays from, as mountPilot sets it.
setSoundPlayer(player);

const list = document.getElementById("list") as HTMLUListElement;
for (const name of SOUND_NAMES) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = `▶ ${name[0]?.toUpperCase()}${name.slice(1)}`;
  // The click itself unlocks audio (the player listens for it first, in the capture phase).
  button.addEventListener("click", () => player.play(name));
  const when = document.createElement("span");
  when.textContent = WHEN[name];
  item.append(button, when);
  list.append(item);
}

/** A value from 0 to 100 with Pilot's wheel, held at its limits as heldDrag holds a field's. */
function Wheel() {
  const [value, setValue] = useState(50);
  const start = useRef(50);
  return (
    <div class="wheel-demo">
      <span class="scrub-field">
        <input value={String(value)} readOnly />
        <ScrubHandle
          onStart={() => {
            start.current = value;
            return true;
          }}
          onScrub={(steps) => {
            const wanted = start.current + steps;
            setValue(Math.max(0, Math.min(100, wanted)));
            return wanted > 100 ? wanted - 100 : wanted < 0 ? wanted : 0;
          }}
        />
      </span>
      <span>Drag the wheel up and down: 0 to 100, Shift for ×10</span>
    </div>
  );
}

/** An angle with Pilot's dial, as rotate's field: no limits, Shift snaps to 45deg. */
function Dial() {
  const [value, setValue] = useState(30);
  const start = useRef(30);
  return (
    <div class="wheel-demo">
      <span class="scrub-field">
        <input value={`${value}deg`} readOnly />
        <ScrubHandle
          degrees={value}
          onStart={() => {
            start.current = value;
            return true;
          }}
          onScrub={(steps) => setValue(start.current + steps)}
        />
      </span>
      <span>Drag the dial: an angle, Shift snaps to 45deg</span>
    </div>
  );
}

render(
  <>
    <Wheel />
    <Dial />
  </>,
  document.getElementById("wheel") as HTMLElement,
);
