"use client";

/**
 * Real key shifting for audio-based versions on the TV display.
 *
 * Tempo is done natively (playbackRate + preservesPitch). Pitch without a
 * tempo change needs signal processing, so the media elements are routed
 * through a small AudioWorklet: a classic two-tap delay-line pitch shifter
 * (read heads moving at the pitch ratio, crossfaded with sin^2 windows that
 * sum to 1). At a ratio of 1 it bypasses entirely, so an unshifted song is
 * bit-for-bit untouched.
 *
 * The graph is only built once a key shift is actually requested and the
 * AudioContext is allowed to run (browsers need a user gesture first) -
 * routing an element into a suspended context would silence it.
 */

const WORKLET_SOURCE = `
class GomokPitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: "pitchRatio", defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: "k-rate" }];
  }
  constructor() {
    super();
    this.size = 16384;
    this.window = Math.floor(sampleRate * 0.06);
    this.buffers = [];
    this.write = 0;
    this.phase = 0;
  }
  read(buf, delay) {
    let pos = this.write - delay;
    while (pos < 0) pos += this.size;
    const i = Math.floor(pos);
    const frac = pos - i;
    const a = buf[i % this.size];
    const b = buf[(i + 1) % this.size];
    return a + (b - a) * frac;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const ratio = parameters.pitchRatio[0];
    const channels = output.length;
    const frames = output[0] ? output[0].length : 128;
    while (this.buffers.length < channels) this.buffers.push(new Float32Array(this.size));
    if (!input || input.length === 0) {
      for (let c = 0; c < channels; c++) output[c].fill(0);
      return true;
    }
    const bypass = Math.abs(ratio - 1) < 1e-4;
    const step = (1 - ratio) / this.window;
    const startWrite = this.write;
    const startPhase = this.phase;
    for (let c = 0; c < channels; c++) {
      const inp = input[c] || input[0];
      const out = output[c];
      const buf = this.buffers[c];
      let w = startWrite;
      let p = startPhase;
      for (let n = 0; n < frames; n++) {
        buf[w] = inp[n];
        if (bypass) {
          out[n] = inp[n];
        } else {
          const p2 = (p + 0.5) % 1;
          const g1 = Math.sin(Math.PI * p) ** 2;
          const g2 = Math.sin(Math.PI * p2) ** 2;
          this.write = w;
          out[n] = this.read(buf, p * this.window + 1) * g1 + this.read(buf, p2 * this.window + 1) * g2;
          p += step;
          if (p >= 1) p -= 1;
          if (p < 0) p += 1;
        }
        w = (w + 1) % this.size;
      }
      if (c === channels - 1) {
        this.write = w;
        this.phase = p;
      }
    }
    return true;
  }
}
registerProcessor("gomok-pitch-shifter", GomokPitchShifter);
`;

let ctx: AudioContext | null = null;
let shifter: AudioWorkletNode | null = null;
let loading: Promise<AudioWorkletNode | null> | null = null;
const routed = new WeakSet<HTMLMediaElement>();
let pendingRatio = 1;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

async function ensureShifter(): Promise<AudioWorkletNode | null> {
  if (shifter) return shifter;
  if (!loading) {
    loading = (async () => {
      const c = audioContext();
      if (!c || !c.audioWorklet) return null;
      const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "application/javascript" }));
      try {
        await c.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(c, "gomok-pitch-shifter", { outputChannelCount: [2] });
      node.connect(c.destination);
      node.parameters.get("pitchRatio")?.setValueAtTime(pendingRatio, c.currentTime);
      shifter = node;
      return node;
    })().catch(() => {
      loading = null;
      return null;
    });
  }
  return loading;
}

/** Try to start audio processing (call from a user gesture, or opportunistically - kiosk-mode TVs allow it). */
export async function unlockAudio(): Promise<boolean> {
  const c = audioContext();
  if (!c) return false;
  if (c.state !== "running") await c.resume().catch(() => undefined);
  return c.state === "running";
}

export function isAudioUnlocked(): boolean {
  return ctx?.state === "running";
}

/**
 * Routes the element through the pitch shifter (once per element) and sets
 * the shift. Returns false if it can't (no gesture yet, no AudioWorklet),
 * in which case the element keeps playing untouched.
 */
export async function applyKeyShift(elements: Array<HTMLMediaElement | null>, semitones: number): Promise<boolean> {
  pendingRatio = Math.pow(2, semitones / 12);
  const needsGraph = semitones !== 0 || elements.some((el) => el && routed.has(el));
  if (!needsGraph) return true;
  if (!(await unlockAudio())) return false;
  const node = await ensureShifter();
  const c = audioContext();
  if (!node || !c) return false;
  for (const el of elements) {
    if (!el || routed.has(el)) continue;
    try {
      c.createMediaElementSource(el).connect(node);
      routed.add(el);
    } catch {
      return false;
    }
  }
  node.parameters.get("pitchRatio")?.setValueAtTime(pendingRatio, c.currentTime);
  return true;
}
