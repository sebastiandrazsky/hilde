/**
 * Signal processing for the browser audio path. Pure functions, no browser APIs, unit-tested in tests/audio.test.ts.
 * Wire format in both directions: PCM 16-bit signed little-endian, mono, 24 000 Hz.
 */

export const TARGET_RATE = 24000;

/** clamp to [-1, 1] and scale to int16, rounding to nearest */
export function floatToPcm16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    // one scale for both signs (32768), so a round trip through pcm16ToFloat is exact to half a step;
    // only +1.0 itself has no int16 value and is clamped to 32767
    const v = Math.round(input[i]! * 32768);
    out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
  return out;
}

export function pcm16ToFloat(input: Int16Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) out[i] = input[i]! / 32768;
  return out;
}

/** root mean square, 0 for an empty array */
export function rms(input: Float32Array): number {
  if (input.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < input.length; i++) sum += input[i]! * input[i]!;
  return Math.sqrt(sum / input.length);
}

/** RMS to a 0..1 meter value on a decibel scale: -60 dB or less is 0, -10 dB or more is 1 */
export function levelFromRms(value: number): number {
  if (!(value > 0)) return 0;
  const db = 20 * Math.log10(value);
  const level = (db + 60) / 50;
  return level < 0 ? 0 : level > 1 ? 1 : level;
}

/**
 * Streaming linear resampler. It keeps its fractional position and the last input sample between calls,
 * so consecutive chunks join without a click. With equal rates the input is returned unchanged.
 *
 * Output sample k is the input at position k * (fromRate / toRate), interpolated between its two neighbours.
 * A sample is emitted only once both neighbours are known, so the output of chunked processing
 * is identical to processing everything at once.
 */
export function createResampler(fromRate: number, toRate: number): { process(input: Float32Array): Float32Array; reset(): void } {
  if (fromRate === toRate) return { process: (input) => input, reset: () => undefined };
  // Positions are tracked with integers (output index k, input samples consumed), not by adding a fractional
  // step again and again: accumulated rounding would otherwise make a sample appear or vanish at a chunk boundary.
  let k = 0; // index of the next output sample; its input position is k * fromRate / toRate
  let consumed = 0; // input samples before the current chunk
  let last = 0; // last sample of the previous chunk
  return {
    process(input) {
      const n = input.length;
      if (n === 0) return new Float32Array(0);
      // emit while the position is strictly before this chunk's last sample: both neighbours are then known
      const limit = (consumed + n - 1) * toRate;
      const count = Math.max(0, Math.ceil(limit / fromRate) - k);
      const out = new Float32Array(count);
      let w = 0;
      while (k * fromRate < limit) {
        const g = (k * fromRate) / toRate;
        const gi = Math.floor(g);
        const i = gi - consumed; // -1 .. n-2
        const a = i < 0 ? last : input[i]!;
        const b = input[i + 1]!;
        out[w++] = a + (b - a) * (g - gi);
        k++;
      }
      consumed += n;
      last = input[n - 1]!;
      return w === count ? out : out.subarray(0, w);
    },
    reset() {
      k = 0;
      consumed = 0;
      last = 0;
    },
  };
}

/**
 * Fixed-capacity FIFO of samples. When full, push() drops the OLDEST samples, so delay stays bounded.
 * pull(out) always fills `out` completely: queued samples first, then zeros. It returns how many were real.
 */
export class SampleQueue {
  private ring: Float32Array;
  private head = 0;
  private count = 0;

  constructor(capacitySamples: number) {
    this.ring = new Float32Array(Math.max(1, Math.floor(capacitySamples)));
  }

  get length(): number {
    return this.count;
  }

  push(samples: Float32Array): void {
    const cap = this.ring.length;
    // more than fits: only the newest `cap` samples can survive
    const from = samples.length > cap ? samples.length - cap : 0;
    let write = (this.head + this.count) % cap;
    for (let i = from; i < samples.length; i++) {
      this.ring[write] = samples[i]!;
      write = (write + 1) % cap;
      if (this.count < cap) this.count++;
      else this.head = (this.head + 1) % cap;
    }
  }

  pull(out: Float32Array): number {
    const cap = this.ring.length;
    const n = Math.min(out.length, this.count);
    for (let i = 0; i < n; i++) {
      out[i] = this.ring[this.head]!;
      this.head = (this.head + 1) % cap;
    }
    this.count -= n;
    for (let i = n; i < out.length; i++) out[i] = 0;
    return n;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }
}

/** Collects samples and emits chunks of exactly `chunkSamples`. flush() returns what is left (possibly empty). */
export class Chunker {
  private buf: Float32Array;
  private fill = 0;

  constructor(
    private chunkSamples: number,
    private onChunk: (chunk: Float32Array) => void,
  ) {
    this.buf = new Float32Array(chunkSamples);
  }

  push(samples: Float32Array): void {
    let i = 0;
    while (i < samples.length) {
      const take = Math.min(this.chunkSamples - this.fill, samples.length - i);
      this.buf.set(samples.subarray(i, i + take), this.fill);
      this.fill += take;
      i += take;
      if (this.fill === this.chunkSamples) {
        const full = this.buf;
        this.buf = new Float32Array(this.chunkSamples);
        this.fill = 0;
        this.onChunk(full);
      }
    }
  }

  flush(): Float32Array {
    const rest = this.buf.slice(0, this.fill);
    this.fill = 0;
    return rest;
  }
}
