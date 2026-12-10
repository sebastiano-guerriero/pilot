// Pilot's sounds (mountPilot({ sounds: true })), drawn with Web Audio at play time: no audio files to ship or
// load, nothing taken from the host app. One family of soft bell tones: Sent rises, Done resolves upward, Reply
// calls downward ("bing-bong", the cabin's call), Stuck is lower and duller. Each is under a second.
// The project owner's: approved as they are. The notes, timbres and levels are all here; ask before changing them.
// Solved, the designer's Mark as solved, goes with its confetti: a soft puff, then a quick retro sparkle up
// (C6, E6, G6), shorter and brighter than Done's bells. Approved by the owner.
// Discard, the toolbar's Discard changes: Sent's sweep mirrored, falling and softer, the changes taken back.
// Approved by the owner.
// And the drag handles' (ScrubHandle): the wheel's detents while it's dragged (`wheel`), and the dial's one tap as
// it starts turning (`dial`). The owner's picks, after trying others (handoff.md, *Sounds*).

export type SoundName = "sent" | "discard" | "done" | "reply" | "stuck" | "solved" | "wheel" | "dial";

export const SOUND_NAMES: readonly SoundName[] = ["sent", "discard", "done", "reply", "stuck", "solved", "wheel", "dial"];

/** The level of every sound: quiet, as they play while the designer works. */
const VOLUME = 0.22;

interface Tone {
  /** Hz. */
  freq: number;
  /** Seconds after the sound starts. */
  at: number;
  /** Seconds to fade out (exponentially, to silence). */
  decay: number;
  gain: number;
  type?: OscillatorType;
  /** Overtones, as [multiple of freq, gain relative to the tone]: what makes it a bell rather than a beep. */
  partials?: Array<[number, number]>;
  /** Glide to this frequency over `glide` seconds (Sent's sweep). */
  to?: number;
  glide?: number;
  /** Seconds to rise to `gain`: 6ms by default, no click; less for a click that's meant. */
  attack?: number;
  /** A burst of noise around `freq` instead of a tone, this narrow (the band-pass's Q): a click's body. */
  noise?: number;
  /** Each play a little off `freq`, up to this share either way: a run of clicks doesn't sound machine-made. */
  jitter?: number;
}

const BELL: Array<[number, number]> = [
  [2, 0.18],
  [3, 0.06],
];

const SOUNDS: Record<SoundName, Tone[]> = {
  // A quick sweep up: off it goes.
  sent: [{ freq: 520, to: 1040, glide: 0.11, at: 0, decay: 0.16, gain: 0.5, partials: [[2, 0.08]] }],
  // Discard changes: Sent mirrored, a sweep down an octave, a little slower and quieter: taken back, not an error.
  discard: [{ freq: 880, to: 440, glide: 0.14, at: 0, decay: 0.2, gain: 0.4, partials: [[2, 0.06]] }],
  // G5 then C6, close together: settled.
  done: [
    { freq: 783.99, at: 0, decay: 0.5, gain: 0.7, partials: BELL },
    { freq: 1046.5, at: 0.085, decay: 0.8, gain: 0.8, partials: BELL },
  ],
  // C6 then G5, slower: the agent wants you.
  reply: [
    { freq: 1046.5, at: 0, decay: 0.6, gain: 0.7, partials: BELL },
    { freq: 783.99, at: 0.17, decay: 1.0, gain: 0.75, partials: BELL },
  ],
  // G4 then E4, triangle under a low-pass: something needs a look, not an alarm.
  stuck: [
    { freq: 392, at: 0, decay: 0.45, gain: 0.8, type: "triangle", partials: [[2, 0.12]] },
    { freq: 329.63, at: 0.2, decay: 0.7, gain: 0.8, type: "triangle", partials: [[2, 0.12]] },
  ],
  // Mark as solved, with its confetti: a soft puff of noise, then three quick, light notes up while the pieces fly
  // (C6, E6, G6), their retro, chiptune feel the owner's favorite. The designer's own close of a thread: brighter
  // and shorter than Done's two bells, which are the agent's work landing. (A low thump under the puff, the first
  // try, went: the owner's call, it muddied the retro feel.)
  solved: [
    { freq: 1300, at: 0, decay: 0.05, gain: 0.35, attack: 0.002, noise: 0.8 },
    { freq: 1046.5, at: 0.05, decay: 0.22, gain: 0.32, partials: [[2, 0.1]] },
    { freq: 1318.5, at: 0.1, decay: 0.24, gain: 0.3, partials: [[2, 0.1]] },
    { freq: 1568, at: 0.15, decay: 0.4, gain: 0.32, partials: [[2, 0.1]] },
  ],
  // The wheel's detents, as a real knob's (a volume knob with fine steps): a tiny, muffled click, low and dark,
  // its body a narrow band of noise and a faint low thump under it. Very subtle. (A dry, high tick, the first
  // try, was the owner's to replace.)
  wheel: [
    { freq: 950, at: 0, decay: 0.012, gain: 0.13, attack: 0.0015, noise: 2.2, jitter: 0.06 },
    { freq: 420, at: 0, decay: 0.014, gain: 0.05, attack: 0.002, jitter: 0.03 },
  ],
  // The dial starting to turn: one soft, low tap, as a knob giving way under the fingers, then nothing.
  dial: [
    { freq: 300, to: 240, glide: 0.05, at: 0, decay: 0.08, gain: 0.22, attack: 0.004 },
    { freq: 700, at: 0, decay: 0.03, gain: 0.08, attack: 0.003, noise: 1 },
  ],
};

/** How far ahead of the audio clock a sound starts (s): past the blocks already rendered, too little to hear late. */
export const LOOKAHEAD = 0.012;

const RAN_KEY = "pilot:audio-ran";

/** Whether Pilot's audio ran in this tab before (see SoundPlayer's constructor). */
function ranBefore(): boolean {
  try {
    return sessionStorage.getItem(RAN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Whether the browser says audio may start without a gesture now; true where it can't say (Chrome). */
function autoplayAllowed(): boolean {
  const policy = (navigator as { getAutoplayPolicy?: (type: string) => string }).getAutoplayPolicy;
  return policy ? policy.call(navigator, "audiocontext") === "allowed" : true;
}

/**
 * Whether the context's audio has reached the speakers: its output timestamp
 * stays at zero until then (its clock stands still too). True where the
 * browser can't say.
 */
function started(context: AudioContext): boolean {
  if (typeof context.getOutputTimestamp !== "function") return true;
  return (context.getOutputTimestamp().performanceTime ?? 1) > 0;
}

/** Plays Pilot's sounds on one AudioContext, made on the first user gesture (browsers block audio before one). */
export class SoundPlayer {
  private context: AudioContext | null = null;
  private output: AudioNode | null = null;

  /**
   * Browsers start audio suspended until the page gets a click or a key (their autoplay rule): every gesture
   * on the page resumes it, so a sound due later (a job done while the designer looks elsewhere) can play.
   */
  private readonly unlock = () => {
    const context = this.ensure();
    if (context?.state === "suspended") void context.resume().catch(() => {});
  };

  /** The audio is running: remembered for this tab, so after a reload it starts with the page (see the constructor). */
  private readonly ran = () => {
    if (this.context?.state !== "running") return;
    try {
      sessionStorage.setItem(RAN_KEY, "1");
    } catch {
      // Not remembered: after a reload it starts on the first gesture.
    }
  };

  constructor() {
    window.addEventListener("pointerdown", this.unlock, true);
    window.addEventListener("keydown", this.unlock, true);
    // Its audio ran in this tab before the page reloaded (an agent's edit reloads a plain HTML page): started now,
    // so it runs by the designer's first drag. A fresh one takes a few hundred ms before it makes a sound (the
    // speakers starting): started by the drag itself, the drag's first clicks were lost (the owner's find in the
    // shadow lab, 2026-12-03). Browsers let a page reloaded after a click play (Chrome keeps the click across it);
    // where one says it won't (getAutoplayPolicy), the first gesture starts it, as before.
    if (ranBefore() && autoplayAllowed()) this.ensure();
  }

  play(name: SoundName): void {
    const context = this.ensure();
    if (!context || !this.output) return;
    // Not unlocked yet (no gesture since the page loaded): this one is skipped, never queued to play late.
    if (context.state !== "running") return;
    // Running, but nothing has reached the speakers yet (a fresh context, a few hundred ms): its clock stands still,
    // so what's set now would play later, all at once. Skipped too.
    if (!started(context)) return;
    // A moment ahead (LOOKAHEAD), every one: the audio renders in blocks ahead of `currentTime`, so a sound set
    // at it starts in the past, its attack skipped. The wheel's 12ms click lost its start that way (more of it
    // while a drag's first changes kept the page busy), and sounded clipped at the start of a drag (the owner's
    // find, 2026-12-03); before, the handles' played at `currentTime`, the others 10ms ahead.
    const start = context.currentTime + LOOKAHEAD;
    for (const tone of SOUNDS[name]) this.tone(context, this.output, start, tone);
  }

  destroy(): void {
    window.removeEventListener("pointerdown", this.unlock, true);
    window.removeEventListener("keydown", this.unlock, true);
    void this.context?.close().catch(() => {});
    this.context = null;
  }

  private noiseBuffer: AudioBuffer | null = null;

  /** A tenth of a second of white noise, made once: the clicks' body. */
  private noise(context: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.1), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }

  private ensure(): AudioContext | null {
    if (this.context) return this.context;
    const Context = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return null;
    try {
      this.context = new Context();
    } catch {
      return null;
    }
    this.context.addEventListener?.("statechange", this.ran);
    this.ran();
    const master = this.context.createGain();
    master.gain.value = VOLUME;
    // A gentle low-pass over everything: the overtones stay soft on laptop speakers.
    const soften = this.context.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = 5200;
    master.connect(soften).connect(this.context.destination);
    this.output = master;
    // The clicks' noise made now, with the context (on the gesture that unlocks it), not on a drag's first click.
    this.noise(this.context);
    return this.context;
  }

  private tone(context: AudioContext, output: AudioNode, start: number, tone: Tone): void {
    const at = start + tone.at;
    const end = at + tone.decay;
    const freq = tone.freq * (1 + (tone.jitter ? (Math.random() * 2 - 1) * tone.jitter : 0));
    const envelope = context.createGain();
    // A 6ms attack, no click (unless asked); then an exponential fall to silence.
    const attack = tone.attack ?? 0.006;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(tone.gain, at + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, Math.max(end, at + attack + 0.001));
    if (tone.noise) {
      const source = context.createBufferSource();
      source.buffer = this.noise(context);
      const band = context.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = freq;
      band.Q.value = tone.noise;
      source.connect(band).connect(envelope).connect(output);
      source.start(at);
      source.stop(end + 0.02);
      return;
    }
    if (tone.type === "triangle") {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1400;
      envelope.connect(filter).connect(output);
    } else {
      envelope.connect(output);
    }
    for (const [multiple, gain] of [[1, 1] as [number, number], ...(tone.partials ?? [])]) {
      const osc = context.createOscillator();
      osc.type = multiple === 1 ? (tone.type ?? "sine") : "sine";
      osc.frequency.setValueAtTime(freq * multiple, at);
      if (tone.to && tone.glide) osc.frequency.exponentialRampToValueAtTime((tone.to * freq * multiple) / tone.freq, at + tone.glide);
      const level = context.createGain();
      // Overtones fade faster than the fundamental, as a struck bell's do.
      level.gain.setValueAtTime(gain, at);
      if (multiple !== 1) level.gain.exponentialRampToValueAtTime(0.0001, at + tone.decay / (multiple * 0.8));
      osc.connect(level).connect(envelope);
      osc.start(at);
      osc.stop(end + 0.02);
    }
  }
}
