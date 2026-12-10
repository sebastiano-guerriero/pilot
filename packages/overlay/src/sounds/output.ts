import type { SoundName, SoundPlayer } from "./synth.ts";

// Where Pilot's UI plays a sound from (the drag handles', ScrubHandle; Mark as solved, App): the player mountPilot made when it was
// asked for sounds (mountPilot({ sounds: true })), else nothing. One per page, as Pilot is.

let player: SoundPlayer | null = null;

/** Set by mountPilot when sounds are on (null to turn them off: destroy). */
export function setSoundPlayer(next: SoundPlayer | null): void {
  player = next;
}

/** Plays `name` if sounds are on; nothing otherwise. */
export function playSound(name: SoundName): void {
  player?.play(name);
}
