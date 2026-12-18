You are working in the repository of "Hilde", a hackathon project (TypeScript, Vite + React for the browser, Bun for tests). The caller talks to an AI from a web page: the browser sends microphone audio to our server over a WebSocket and plays the audio the server sends back. Wire format in both directions: PCM, 16-bit signed little-endian, mono, 24000 Hz.

`web/src/audio/pcm.ts` already exists (read it first, it is short). It exports `TARGET_RATE`, `floatToPcm16`, `pcm16ToFloat`, `rms`, `levelFromRms`, `createResampler`, `SampleQueue`, `Chunker`. Use them; do not change that file.

Your task: write the browser AUDIO ENGINE on top of it.

Work method: read `web/src/audio/pcm.ts`, then write the three files, then run the type check and fix what it reports. Do not explore the rest of the repository. Keep your reasoning short.

## Files you own (create exactly these three, touch nothing else)

- `web/src/audio/engine.ts`: the engine (uses Web Audio)
- `web/src/audio/worklets/capture.js`: AudioWorkletProcessor for the microphone (plain JavaScript)
- `web/src/audio/worklets/playback.js`: AudioWorkletProcessor for playback (plain JavaScript)

Do not edit package.json, tsconfig.json or any other file. Do not add dependencies. Do not run git.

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

## Done means

`bunx tsc --noEmit -p tsconfig.json 2>&1 | grep "web/src/audio"` prints nothing (the worklets folder is excluded from the type check), and `bun test tests/audio.test.ts` still passes. Run both and fix what they report before you finish. Report what you ran and its output.
