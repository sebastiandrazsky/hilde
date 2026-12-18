You are working in the repository of "Hilde", a hackathon project (TypeScript, Bun 1.4 for tests, Vite + React for the browser). Hilde is an AI that answers phone calls for an elderly person. The caller talks to Hilde from a web page: the browser sends microphone audio to our server over a WebSocket and plays the audio the server sends back.

Your task: write the browser AUDIO ENGINE as a self-contained module with unit tests.

## Files you own (create exactly these, touch nothing else)

- `web/src/audio/pcm.ts`: pure functions, no browser APIs, fully unit-tested
- `web/src/audio/engine.ts`: the engine (uses Web Audio)
- `web/src/audio/worklets/capture.js`: AudioWorkletProcessor for the microphone (plain JavaScript)
- `web/src/audio/worklets/playback.js`: AudioWorkletProcessor for playback (plain JavaScript)
- `tests/audio.test.ts`: tests for `pcm.ts`, run with `bun test tests/audio.test.ts`

Do not edit package.json, tsconfig.json or any other file. Do not add dependencies. Do not run git.

## Wire format (fixed)

Audio in both directions is PCM, 16-bit signed little-endian, mono, 24000 Hz. The engine hands microphone audio to the app as `ArrayBuffer` chunks of about 40 ms (1920 bytes), and accepts `ArrayBuffer` chunks of any size for playback.

## `web/src/audio/pcm.ts`

Export:

```ts
export const TARGET_RATE = 24000;
/** clamp to [-1, 1], scale to int16 (round to nearest), little-endian by platform */
export function floatToPcm16(input: Float32Array): Int16Array;
export function pcm16ToFloat(input: Int16Array): Float32Array;
/** root mean square, 0 for an empty array */
export function rms(input: Float32Array): number;
/** map an RMS value to a 0..1 meter value on a perceptual (dB) scale: -60 dB or less -> 0, -10 dB or more -> 1 */
export function levelFromRms(value: number): number;
/**
 * Streaming linear resampler. Keeps its fractional position and the last input sample between calls,
 * so consecutive chunks join without clicks. When fromRate === toRate it returns the input unchanged.
 */
export function createResampler(fromRate: number, toRate: number): { process(input: Float32Array): Float32Array; reset(): void };
/**
 * Fixed-capacity FIFO of float samples for playback.
 * push() appends (when full, the OLDEST samples are dropped so latency stays bounded).
 * pull(out) fills `out` completely: queued samples first, then zeros. Returns how many real samples were written.
 */
export class SampleQueue {
  constructor(capacitySamples: number);
  push(samples: Float32Array): void;
  pull(out: Float32Array): number;
  clear(): void;
  readonly length: number;
}
/** Collects float samples and emits fixed-size chunks. flush() returns the remainder (possibly empty). */
export class Chunker {
  constructor(chunkSamples: number, onChunk: (chunk: Float32Array) => void);
  push(samples: Float32Array): void;
  flush(): Float32Array;
}
```

## `web/src/audio/engine.ts`

```ts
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
  /** Call from a user gesture. Starts playback, asks for the microphone, starts capture. Never rejects: failures show in the returned state (mic "denied" or "unavailable"), and playback still runs. */
  start(): Promise<AudioEngineState>;
  /** Call from a user gesture. Playback only, no microphone (text mode, or a phone that only listens). */
  startPlaybackOnly(): Promise<AudioEngineState>;
  /** try the microphone again after a denial */
  retryMic(): Promise<AudioEngineState>;
  /** stop the microphone and release it, keep playback */
  stopMic(): void;
  /** queue PCM16 LE mono 24 kHz for playback */
  play(pcm: ArrayBuffer): void;
  /** drop everything queued for playback at once (the other side was interrupted) */
  clearPlayback(): void;
  setMuted(muted: boolean): void;
  /** half duplex: while playback is audible, and for 250 ms after, microphone chunks are not emitted. Stops echo on loud speakers. */
  setSpeakerMode(on: boolean): void;
  /** milliseconds of audio still queued for playback */
  queuedMs(): number;
  stop(): void;
}

export function createAudioEngine(options: AudioEngineOptions): AudioEngine;
```

Requirements:
- Create the `AudioContext` with `{ sampleRate: 24000, latencyHint: "interactive" }`. Some browsers ignore the requested rate: always read `context.sampleRate` and resample with `createResampler` in both directions when it is not 24000.
- Microphone: `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })`. Map `NotAllowedError`/`SecurityError` to mic "denied"; a missing `mediaDevices`, `NotFoundError` or an insecure context to "unavailable".
- Capture path: MediaStreamSource -> AudioWorkletNode("hilde-capture"). The worklet posts Float32Array blocks to the main thread (transfer the buffer). Main thread: resample to 24 kHz if needed, compute the level, apply mute and speaker mode, chunk to 960 samples (40 ms), convert to PCM16, call `onChunk` with the `ArrayBuffer`. The capture node must NOT be connected to the speakers (connect it to a zero-gain GainNode that goes to `destination`, so the graph keeps pulling).
- Playback path: AudioWorkletNode("hilde-playback") -> destination. The main thread converts incoming PCM16 to float, resamples to the context rate if needed, and posts it to the worklet, which keeps a `SampleQueue`-style ring buffer (re-implement the small ring buffer inside the worklet file: worklets cannot import TypeScript modules) with a capacity of 30 seconds. The worklet reports its queue length and output level back about 15 times a second. `clearPlayback()` posts a "clear" message.
- Load worklets with `await context.audioWorklet.addModule(new URL("./worklets/capture.js", import.meta.url))` (Vite resolves this form).
- If `AudioWorklet` is not available, fall back to `ScriptProcessorNode` (buffer size 2048) for both paths, with the same behaviour.
- Mobile: resume the context inside `start()`; listen for `statechange` and `visibilitychange` and call `context.resume()` when the page is visible again and the context is "suspended" or "interrupted".
- `stop()` stops all tracks, disconnects nodes, closes the context, and makes later calls no-ops. Calling `start()` twice must not create two contexts.
- No audio is ever stored: no MediaRecorder, no blobs, no downloads.
- Strict TypeScript (the repo uses `strict` and `noUncheckedIndexedAccess`). No `any` in exported signatures. Comment the non-obvious parts briefly.

## Tests (`tests/audio.test.ts`, Bun test runner: `import { describe, expect, test } from "bun:test"`)

Cover at least: float/PCM16 round trip within one quantisation step, clamping of out-of-range input, `rms` and `levelFromRms` end points and monotonicity, the resampler (48000 -> 24000 halves the length within one sample; 44100 -> 24000 total output length across many uneven chunks equals the expected length within two samples; a 440 Hz sine resampled 48000 -> 24000 keeps its frequency: count zero crossings; chunked processing equals whole-buffer processing within 1e-3; identity when the rates are equal), `SampleQueue` (FIFO order, zero fill, drop-oldest on overflow, clear), `Chunker` (exact chunk sizes across uneven pushes, flush remainder).

## Done means

`bun test tests/audio.test.ts` passes, and `bunx tsc --noEmit -p tsconfig.json 2>&1 | grep "web/src/audio\|tests/audio"` prints nothing. Run both and fix what they report before you finish. Report the final test output.
