/**
 * The ringer of the family phone and of Oma's phone. Web Audio API only: oscillators, no audio files.
 * Pure browser module, no React.
 *
 *   const ringer = createRinger();
 *   button.onclick = () => ringer.arm();   // must run inside a tap: browsers keep audio locked until then
 *   ringer.start("verify");                // Hilde is asking this relative: insistent two-tone alert
 *   ringer.start("call");                  // a confirmed call rings on Oma's phone: telephone bell cadence
 *   ringer.stop();
 *
 * start() before arm() is safe: there is no sound, but the phone still vibrates where the browser allows it.
 * If start() ran before arm(), arm() picks the ringing up as soon as the audio is unlocked.
 *
 * arm() answers with a short two-note tone, so the person holding the phone hears that the ringer works.
 * iPhone: the ring/silent switch mutes plain Web Audio. arm() and start() ask for the "playback" audio session
 * (Safari 16.4 and later), which the switch does not mute. An iPhone has no web vibration at all.
 */
import { ringerWantsSound } from "../../audio/session";

export type RingKind = "verify" | "call";

export interface Ringer {
  /**
   * Create or resume the AudioContext. Call from a click or touch handler.
   * `quiet`: unlock without the two-note answer (the practice household arms its drawn phones on the visitor's
   * first tap, whatever that tap was for).
   */
  arm(quiet?: boolean): Promise<void>;
  /** Start ringing (loops until stop). Calling it again with the same kind does nothing. */
  start(kind: RingKind): void;
  stop(): void;
}

interface Pattern {
  /** length of one cycle in seconds */
  cycle: number;
  /** vibration for one cycle, milliseconds: on, off, on, ... */
  vibrate: number[];
  /** schedule the tones of one cycle, starting at `t0` (AudioContext time) */
  play(ctx: AudioContext, out: AudioNode, t0: number): AudioScheduledSourceNode[];
}

/** One tone with a soft attack and release, so it does not click. */
function tone(
  ctx: AudioContext,
  out: AudioNode,
  type: OscillatorType,
  freq: number,
  t0: number,
  dur: number,
  peak: number,
): OscillatorNode {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.setValueAtTime(peak, t0 + Math.max(0.012, dur - 0.03));
  gain.gain.linearRampToValueAtTime(0, t0 + dur);
  osc.connect(gain);
  gain.connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
  return osc;
}

/**
 * "verify": high-low, high-low, high-low, short pause. Hard to ignore in a loud hall.
 * Both notes sit where small phone speakers are loudest (about 1 to 1.4 kHz).
 */
const VERIFY: Pattern = {
  cycle: 1.5,
  vibrate: [180, 60, 180, 60, 180, 60, 180, 60, 180, 60, 180, 360],
  play(ctx, out, t0) {
    const nodes: AudioScheduledSourceNode[] = [];
    const step = 0.18;
    for (let i = 0; i < 6; i++) {
      const freq = i % 2 === 0 ? 1318.5 : 987.8; // E6, B5
      nodes.push(tone(ctx, out, "square", freq, t0 + i * step, step - 0.02, 0.22));
      nodes.push(tone(ctx, out, "sine", freq * 2, t0 + i * step, step - 0.02, 0.1));
    }
    return nodes;
  },
};

/**
 * "call": a telephone bell. One second of ringing, then a pause: the single-ring cadence of continental
 * European exchanges. The pause is 3 s instead of the usual 4 s so that a second ring comes sooner.
 * The bell is two partials, switched on and off 25 times a second, the way a clapper strikes two gongs.
 */
const CALL: Pattern = {
  cycle: 4,
  vibrate: [1000, 3000],
  play(ctx, out, t0) {
    const nodes: AudioScheduledSourceNode[] = [];
    const ringFor = 1;
    const strike = 1 / 25;
    const strikes = Math.round(ringFor / strike);
    for (let i = 0; i < strikes; i++) {
      const t = t0 + i * strike;
      const freq = i % 2 === 0 ? 1245 : 1568; // two gongs, a major third apart
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.5, t + 0.004);
      // each strike rings on past the next one, like metal
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.18);
      nodes.push(osc);
    }
    return nodes;
  },
};

const PATTERNS: Record<RingKind, Pattern> = { verify: VERIFY, call: CALL };

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function vibrate(pattern: number[] | 0): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    // browsers refuse to vibrate before the first tap and log an error for every attempt: do not ask
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return;
    navigator.vibrate(pattern);
  } catch {
    // not allowed here (for example inside a frame): the sound still plays
  }
}

export function createRinger(): Ringer {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let current: RingKind | null = null;
  let timer: number | null = null;
  let live: AudioScheduledSourceNode[] = [];

  function ensureGraph(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      // the compressor keeps overlapping bell strikes from clipping at full volume
      const squash = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(squash);
      squash.connect(ctx.destination);
    } catch {
      ctx = null;
      master = null;
    }
    return ctx;
  }

  function silence(): void {
    for (const node of live) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // already stopped
      }
    }
    live = [];
  }

  function cycle(): void {
    if (!current) return;
    const pattern = PATTERNS[current];
    vibrate(pattern.vibrate);
    if (ctx && master && ctx.state === "running") {
      // sources of the cycle before this one have finished by now
      live = pattern.play(ctx, master, ctx.currentTime + 0.03);
    }
    timer = window.setTimeout(cycle, pattern.cycle * 1000);
  }

  function restart(): void {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    silence();
    if (current) cycle();
  }

  return {
    async arm(quiet = false) {
      // first thing inside the tap, before any sound is made
      ringerWantsSound();
      const c = ensureGraph();
      if (!c) return;
      try {
        if (c.state !== "running") {
          // outside a tap, resume() can stay pending for ever: never let arm() hang on it
          await Promise.race([c.resume(), new Promise<void>((done) => window.setTimeout(done, 1500))]);
        }
        // iOS only unlocks audio once something has actually been played inside the tap
        const blip = c.createBufferSource();
        blip.buffer = c.createBuffer(1, 1, c.sampleRate);
        blip.connect(c.destination);
        blip.start();
      } catch {
        // stays locked; the next tap can try again
      }
      if (c.state !== "running") return;
      // ringing that started before the audio was unlocked becomes audible now
      if (current) restart();
      // otherwise two short rising notes: the ringer is on and this is how loud it is
      else if (master && !quiet) {
        const t = c.currentTime + 0.05;
        tone(c, master, "sine", 880, t, 0.12, 0.3);
        tone(c, master, "sine", 1318.5, t + 0.15, 0.16, 0.3);
      }
    },

    start(kind) {
      if (typeof window === "undefined") return;
      if (current === kind && timer !== null) return;
      current = kind;
      // armed: a call on this page may have put the audio session back to "auto" since then
      if (ctx) ringerWantsSound();
      // an armed context can fall back to "suspended" (screen lock, incoming call): try to wake it
      if (ctx && ctx.state !== "running") {
        void ctx.resume().then(
          () => {
            if (current) restart();
          },
          () => undefined,
        );
      }
      restart();
    },

    stop() {
      const wasRinging = current !== null;
      current = null;
      if (timer !== null && typeof window !== "undefined") window.clearTimeout(timer);
      timer = null;
      silence();
      if (wasRinging) vibrate(0);
    },
  };
}
