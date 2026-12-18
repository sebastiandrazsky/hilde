You are working in the repository of "Hilde", a hackathon project (TypeScript, Bun 1.4 for tests, Vite + React for the browser). The browser sends microphone audio to our server and plays the audio the server sends back. Wire format in both directions: PCM, 16-bit signed little-endian, mono, 24000 Hz.

Your task: write the pure signal-processing module for the browser audio engine, with unit tests.

Work method: everything you need is in this prompt. Do not explore the repository. Write both files first, then run the tests, then fix what fails. Keep your reasoning short.

## Files you own (create exactly these two, touch nothing else)

- `web/src/audio/pcm.ts`: pure functions, no browser APIs
- `tests/audio.test.ts`: tests, run with `bun test tests/audio.test.ts`

Do not edit package.json, tsconfig.json or any other file. Do not add dependencies. Do not run git.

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

## Tests (`tests/audio.test.ts`, Bun test runner: `import { describe, expect, test } from "bun:test"`)

Cover at least: float/PCM16 round trip within one quantisation step, clamping of out-of-range input, `rms` and `levelFromRms` end points and monotonicity, the resampler (48000 -> 24000 halves the length within one sample; 44100 -> 24000 total output length across many uneven chunks equals the expected length within two samples; a 440 Hz sine resampled 48000 -> 24000 keeps its frequency: count zero crossings; chunked processing equals whole-buffer processing within 1e-3; identity when the rates are equal), `SampleQueue` (FIFO order, zero fill, drop-oldest on overflow, clear), `Chunker` (exact chunk sizes across uneven pushes, flush remainder).

## Done means

`bun test tests/audio.test.ts` passes. The repo uses TypeScript `strict` and `noUncheckedIndexedAccess`: array reads are `T | undefined`, so use `?? 0` or a non-null assertion where you index typed arrays. No `any` in exported signatures. Run the tests and fix what they report before you finish. Report the final test output.
