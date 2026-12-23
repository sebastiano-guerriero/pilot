// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { LOOKAHEAD, SOUND_NAMES, SoundPlayer } from "./synth.ts";

/** A stand-in AudioContext: records when sources start and buffers are made. */
class FakeContext {
  static last: FakeContext | null = null;
  state: AudioContextState = "running";
  currentTime = 3.2;
  sampleRate = 48000;
  destination = {};
  starts: number[] = [];
  buffers = 0;
  /** When its audio reached the speakers (performance.now()); 0 until then. */
  output = 1;
  constructor() {
    FakeContext.last = this;
  }
  private param() {
    return { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  }
  private node<T extends object>(extra: T) {
    return { ...extra, connect: (next: unknown) => next };
  }
  createGain() {
    return this.node({ gain: this.param() });
  }
  createBiquadFilter() {
    return this.node({ type: "", frequency: this.param(), Q: this.param() });
  }
  createOscillator() {
    return this.node({ type: "", frequency: this.param(), start: (at: number) => this.starts.push(at), stop() {} });
  }
  createBufferSource() {
    return this.node({ buffer: null, start: (at: number) => this.starts.push(at), stop() {} });
  }
  createBuffer(_channels: number, length: number) {
    this.buffers++;
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  getOutputTimestamp() {
    return { contextTime: this.currentTime, performanceTime: this.output };
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

const original = window.AudioContext;
let player: SoundPlayer | null = null;
afterEach(() => {
  player?.destroy();
  player = null;
  FakeContext.last = null;
  window.AudioContext = original;
  sessionStorage.clear();
  localStorage.clear();
  delete (navigator as { getAutoplayPolicy?: unknown }).getAutoplayPolicy;
});

describe("SoundPlayer", () => {
  it("starts every sound a moment past the audio clock, so its attack isn't cut off; the clicks' noise is made with the context", () => {
    window.AudioContext = FakeContext as unknown as typeof AudioContext;
    player = new SoundPlayer();
    window.dispatchEvent(new Event("pointerdown"));
    const context = FakeContext.last!;
    // Made on the gesture that unlocks audio, before any click.
    expect(context.buffers).toBe(1);
    for (const name of SOUND_NAMES) {
      context.starts = [];
      player.play(name);
      expect(Math.min(...context.starts), name).toBeCloseTo(context.currentTime + LOOKAHEAD, 6);
    }
    // Made once.
    expect(context.buffers).toBe(1);
  });

  it("skips a sound while audio is still locked, never playing it late", () => {
    window.AudioContext = FakeContext as unknown as typeof AudioContext;
    player = new SoundPlayer();
    player.play("wheel");
    const context = FakeContext.last!;
    context.state = "suspended";
    context.starts = [];
    player.play("wheel");
    expect(context.starts).toEqual([]);
  });

  it("skips a sound while the audio's clock hasn't started (a fresh context): it would play late, with the others", () => {
    window.AudioContext = FakeContext as unknown as typeof AudioContext;
    player = new SoundPlayer();
    window.dispatchEvent(new Event("pointerdown"));
    const context = FakeContext.last!;
    context.output = 0;
    player.play("wheel");
    expect(context.starts).toEqual([]);
    context.output = 812;
    player.play("wheel");
    expect(context.starts.length).toBeGreaterThan(0);
  });

  it("after a reload, starts with the page where its audio ran in the tab before; else on the first gesture", () => {
    window.AudioContext = FakeContext as unknown as typeof AudioContext;
    player = new SoundPlayer();
    expect(FakeContext.last).toBeNull();
    window.dispatchEvent(new Event("pointerdown"));
    expect(FakeContext.last).not.toBeNull();
    player.destroy();
    // The page reloads.
    FakeContext.last = null;
    player = new SoundPlayer();
    expect(FakeContext.last).not.toBeNull();
    player.destroy();
    // A browser that says audio can't start without a gesture now: on the first one, as before.
    FakeContext.last = null;
    (navigator as { getAutoplayPolicy?: unknown }).getAutoplayPolicy = () => "allowed-muted";
    player = new SoundPlayer();
    expect(FakeContext.last).toBeNull();
  });
});
