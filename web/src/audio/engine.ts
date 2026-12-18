/**
 * Browser audio engine: microphone in, speaker out, both as PCM 16-bit mono 24 kHz chunks.
 * No audio is ever stored: no recorder, no blobs, no downloads. Samples pass through and are gone.
 */
import { Chunker, TARGET_RATE, createResampler, floatToPcm16, levelFromRms, pcm16ToFloat, rms } from "./pcm";
import { microphoneInUse } from "./session";

export interface AudioEngineState {
  mic: "unknown" | "prompting" | "granted" | "denied" | "unavailable";
  /** playback is running */
  running: boolean;
  /** microphone capture is running */
  capturing: boolean;
  muted: boolean;
  speakerMode: boolean;
  /** the AudioContext's real sample rate */
  contextRate: number;
}

export interface AudioEngineOptions {
  /** microphone audio: PCM16 LE mono 24 kHz, about 40 ms per chunk */
  onChunk(pcm: ArrayBuffer): void;
  /** about 15 times a second: microphone level and playback level, each 0..1 */
  onLevels?(mic: number, out: number): void;
  onState?(state: AudioEngineState): void;
}

export interface AudioEngine {
  readonly state: AudioEngineState;
  /** Call from a tap. Starts playback, asks for the microphone, starts capture. Never rejects: a failure shows in the state. */
  start(): Promise<AudioEngineState>;
  /** Call from a tap. Playback only, no microphone. */
  startPlaybackOnly(): Promise<AudioEngineState>;
  retryMic(): Promise<AudioEngineState>;
  /** stop the microphone and release it, keep playback. A permission prompt that is still open is given up: answering it later opens nothing. */
  stopMic(): void;
  /** queue PCM16 LE mono 24 kHz for playback */
  play(pcm: ArrayBuffer): void;
  /** drop everything queued for playback at once */
  clearPlayback(): void;
  setMuted(muted: boolean): void;
  /** half duplex: while playback is audible, and for 250 ms after, microphone chunks are not sent */
  setSpeakerMode(on: boolean): void;
  /** milliseconds of audio still queued for playback */
  queuedMs(): number;
  stop(): void;
}

const CHUNK_SAMPLES = 960; // 40 ms at 24 kHz
const HANGOVER_MS = 250;

type Ctor = typeof AudioContext;

export function createAudioEngine(options: AudioEngineOptions): AudioEngine {
  const state: AudioEngineState = { mic: "unknown", running: false, capturing: false, muted: false, speakerMode: false, contextRate: 0 };
  let ctx: AudioContext | null = null;
  let playback: AudioWorkletNode | null = null;
  let capture: AudioWorkletNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let sink: GainNode | null = null;
  let stream: MediaStream | null = null;
  let stopped = false;
  let starting: Promise<void> | null = null;
  let micAsk = 0; // counts requests for the microphone; stopping the microphone makes an open request stale
  let holdsSession = false; // this engine has told the audio session that a microphone is in use

  let upsample = createResampler(TARGET_RATE, TARGET_RATE); // wire rate -> context rate
  let downsample = createResampler(TARGET_RATE, TARGET_RATE); // context rate -> wire rate
  let queuedSamples = 0; // at context rate: last report from the worklet plus what was pushed since
  let lastAudibleAt = 0;
  let micLevel = 0;
  let outLevel = 0;
  let levelTimer: ReturnType<typeof setInterval> | null = null;

  const emit = () => options.onState?.({ ...state });
  const set = (patch: Partial<AudioEngineState>) => {
    Object.assign(state, patch);
    emit();
  };

  const chunker = new Chunker(CHUNK_SAMPLES, (chunk) => {
    if (state.muted || !state.capturing) return;
    if (state.speakerMode && (queuedSamples > 0 || performance.now() - lastAudibleAt < HANGOVER_MS)) return;
    const pcm = floatToPcm16(chunk);
    options.onChunk(pcm.buffer as ArrayBuffer);
  });

  const holdSession = (on: boolean) => {
    if (holdsSession === on) return;
    holdsSession = on;
    microphoneInUse(on);
  };

  function onVisible() {
    // phones suspend audio when the page is hidden or a call comes in; pick it up again when the page is back
    if (!ctx || stopped || document.visibilityState !== "visible") return;
    const s = ctx.state as string;
    if (s === "suspended" || s === "interrupted") void ctx.resume().catch(() => undefined);
  }

  async function ensureContext(): Promise<boolean> {
    if (stopped) return false;
    if (ctx && playback) {
      if (ctx.state !== "running") await ctx.resume().catch(() => undefined);
      return true;
    }
    if (starting) {
      await starting;
      return !!playback;
    }
    starting = (async () => {
      const AC: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
      if (!AC) return;
      // Firefox refuses to connect a microphone to a context whose rate differs from the device's,
      // so there we take the default rate and resample ourselves.
      const firefox = /firefox/i.test(navigator.userAgent);
      let c: AudioContext;
      try {
        c = firefox ? new AC({ latencyHint: "interactive" }) : new AC({ sampleRate: TARGET_RATE, latencyHint: "interactive" });
      } catch {
        c = new AC();
      }
      // resume first: this must happen inside the tap, before any await that could lose the gesture
      const resumed = c.resume().catch(() => undefined);
      if (!c.audioWorklet) {
        void c.close();
        return;
      }
      try {
        // Served as plain files from web/public/worklets. (Bundled, they were inlined as data: URLs, which not every browser loads as a worklet.)
        await Promise.all([c.audioWorklet.addModule("/worklets/playback.js"), c.audioWorklet.addModule("/worklets/capture.js")]);
      } catch {
        void c.close();
        return;
      }
      await resumed;
      if (stopped) {
        void c.close();
        return;
      }
      ctx = c;
      upsample = createResampler(TARGET_RATE, c.sampleRate);
      downsample = createResampler(c.sampleRate, TARGET_RATE);
      const node = new AudioWorkletNode(c, "hilde-playback", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
      node.port.onmessage = (e: MessageEvent<{ queued: number; peak: number }>) => {
        queuedSamples = e.data.queued;
        outLevel = levelFromRms(e.data.peak * 0.7071);
        if (e.data.queued > 0 || e.data.peak > 0.004) lastAudibleAt = performance.now();
      };
      node.connect(c.destination);
      playback = node;
      c.addEventListener("statechange", onVisible);
      document.addEventListener("visibilitychange", onVisible);
      levelTimer = setInterval(() => {
        options.onLevels?.(state.capturing && !state.muted ? micLevel : 0, outLevel);
        micLevel *= 0.6; // decay, so the meter falls when no block arrives
      }, 66);
      set({ running: true, contextRate: c.sampleRate });
    })();
    try {
      await starting;
    } finally {
      starting = null;
    }
    return !!playback;
  }

  async function startMic(): Promise<void> {
    if (stopped || !ctx || state.capturing) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      set({ mic: "unavailable" });
      return;
    }
    const ask = ++micAsk;
    holdSession(true);
    set({ mic: "prompting" });
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    } catch (e) {
      if (ask !== micAsk) return; // given up while the prompt was open: nothing to report
      holdSession(false);
      const name = e instanceof DOMException ? e.name : "";
      set({ mic: name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable" });
      return;
    }
    // The engine was stopped, or stopMic() ran while the prompt was open (the caller chose to type):
    // a late "Allow" must not open the microphone.
    if (stopped || !ctx || ask !== micAsk) {
      for (const t of s.getTracks()) t.stop();
      return;
    }
    try {
      stream = s;
      source = ctx.createMediaStreamSource(s);
      capture = new AudioWorkletNode(ctx, "hilde-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
      capture.port.onmessage = (e: MessageEvent<Float32Array>) => {
        const block = downsample.process(e.data);
        const level = levelFromRms(rms(block));
        if (level > micLevel) micLevel = level;
        chunker.push(block);
      };
      // The tap must end somewhere for the graph to pull it, but must not be heard: route it through a silent gain.
      sink = ctx.createGain();
      sink.gain.value = 0;
      source.connect(capture);
      capture.connect(sink);
      sink.connect(ctx.destination);
      // a headset unplugged or permission revoked mid-call
      for (const t of s.getAudioTracks()) t.addEventListener("ended", () => stream === s && stopMicInternal("unavailable"));
      downsample.reset();
      set({ mic: "granted", capturing: true });
    } catch {
      for (const t of s.getTracks()) t.stop();
      stream = null;
      holdSession(false);
      set({ mic: "unavailable", capturing: false });
    }
  }

  function stopMicInternal(next?: AudioEngineState["mic"]) {
    micAsk++; // a prompt that is still open is given up: its answer is ignored
    for (const t of stream?.getTracks() ?? []) t.stop();
    stream = null;
    try {
      source?.disconnect();
      capture?.disconnect();
      sink?.disconnect();
    } catch {
      /* already disconnected */
    }
    if (capture) capture.port.onmessage = null;
    source = null;
    capture = null;
    sink = null;
    chunker.flush();
    micLevel = 0;
    holdSession(false);
    // a prompt nobody waits for any more is not "prompting"
    const mic = next ?? (state.mic === "prompting" ? "unknown" : undefined);
    if (state.capturing || mic) set({ capturing: false, ...(mic ? { mic } : {}) });
  }

  return {
    get state() {
      return { ...state };
    },
    async start() {
      if (await ensureContext()) await startMic();
      else if (!stopped) set({ mic: "unavailable" });
      return { ...state };
    },
    async startPlaybackOnly() {
      await ensureContext();
      return { ...state };
    },
    async retryMic() {
      if (await ensureContext()) await startMic();
      return { ...state };
    },
    stopMic() {
      stopMicInternal();
    },
    play(pcm) {
      if (!playback || stopped || pcm.byteLength < 2) return;
      const samples = upsample.process(pcm16ToFloat(new Int16Array(pcm, 0, pcm.byteLength >> 1)));
      if (samples.length === 0) return;
      // an own copy: the resampler may hand back the input unchanged, and the buffer is transferred to the audio thread
      const copy = Float32Array.from(samples);
      queuedSamples += copy.length;
      lastAudibleAt = performance.now();
      playback.port.postMessage(copy, [copy.buffer]);
    },
    clearPlayback() {
      queuedSamples = 0;
      upsample.reset();
      playback?.port.postMessage({ type: "clear" });
    },
    setMuted(muted) {
      set({ muted });
    },
    setSpeakerMode(on) {
      set({ speakerMode: on });
    },
    queuedMs() {
      return ctx ? Math.round((queuedSamples / ctx.sampleRate) * 1000) : 0;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      stopMicInternal();
      if (levelTimer) clearInterval(levelTimer);
      document.removeEventListener("visibilitychange", onVisible);
      try {
        playback?.disconnect();
      } catch {
        /* already disconnected */
      }
      playback = null;
      void ctx?.close().catch(() => undefined);
      ctx = null;
      set({ running: false, capturing: false });
    },
  };
}
