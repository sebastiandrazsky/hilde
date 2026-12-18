import { describe, expect, test } from "bun:test";
import { Chunker, SampleQueue, createResampler, floatToPcm16, levelFromRms, pcm16ToFloat, rms } from "../web/src/audio/pcm";

const sine = (hz: number, rate: number, n: number) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const zeroCrossings = (x: Float32Array) => {
  let n = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1]! < 0 !== x[i]! < 0) n++;
  return n;
};
const concat = (parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

describe("PCM16 conversion", () => {
  test("round trip stays within one quantisation step", () => {
    const x = sine(440, 24000, 2400);
    const back = pcm16ToFloat(floatToPcm16(x));
    for (let i = 0; i < x.length; i++) expect(Math.abs(back[i]! - x[i]!)).toBeLessThanOrEqual(1 / 32767 + 1e-9);
  });
  test("out-of-range input is clamped, not wrapped", () => {
    const y = floatToPcm16(Float32Array.from([2, -2, 1, -1, 0, Number.POSITIVE_INFINITY]));
    expect([...y]).toEqual([32767, -32768, 32767, -32768, 0, 32767]);
  });
});

describe("level meter", () => {
  test("rms of silence, of an empty block and of a full-scale square", () => {
    expect(rms(new Float32Array(100))).toBe(0);
    expect(rms(new Float32Array(0))).toBe(0);
    expect(rms(Float32Array.from([1, -1, 1, -1]))).toBeCloseTo(1, 6);
  });
  test("meter end points and monotonicity", () => {
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(10 ** (-60 / 20))).toBeCloseTo(0, 6);
    expect(levelFromRms(10 ** (-10 / 20))).toBeCloseTo(1, 6);
    expect(levelFromRms(1)).toBe(1);
    let prev = -1;
    for (let db = -70; db <= 0; db += 2) {
      const v = levelFromRms(10 ** (db / 20));
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe("resampler", () => {
  test("48000 to 24000 halves the length", () => {
    const out = createResampler(48000, 24000).process(sine(440, 48000, 4800));
    expect(Math.abs(out.length - 2400)).toBeLessThanOrEqual(1);
  });
  test("44100 to 24000: total length over uneven chunks", () => {
    const r = createResampler(44100, 24000);
    const sizes = [1, 127, 128, 441, 1000, 3, 4096, 2, 777];
    let total = 0;
    let inTotal = 0;
    for (let round = 0; round < 5; round++) {
      for (const n of sizes) {
        total += r.process(new Float32Array(n)).length;
        inTotal += n;
      }
    }
    expect(Math.abs(total - (inTotal * 24000) / 44100)).toBeLessThanOrEqual(2);
  });
  test("a 440 Hz tone keeps its frequency", () => {
    const out = createResampler(48000, 24000).process(sine(440, 48000, 48000));
    // one second of 440 Hz crosses zero 880 times
    expect(Math.abs(zeroCrossings(out) - 880)).toBeLessThanOrEqual(2);
  });
  test("chunked processing equals whole-buffer processing", () => {
    for (const [from, to] of [
      [48000, 24000],
      [44100, 24000],
      [24000, 48000],
      [16000, 24000],
    ] as const) {
      const x = sine(300, from, 9001);
      const whole = createResampler(from, to).process(x);
      const r = createResampler(from, to);
      const parts: Float32Array[] = [];
      let at = 0;
      for (const n of [1, 2, 3, 500, 128, 128, 4000, 7, 5000]) {
        // copy: process() may return a view of a buffer, and the input must not be kept by reference
        parts.push(Float32Array.from(r.process(x.subarray(at, Math.min(x.length, at + n)))));
        at += n;
      }
      const chunked = concat(parts);
      expect(chunked.length).toBe(whole.length);
      for (let i = 0; i < whole.length; i++) expect(Math.abs(chunked[i]! - whole[i]!)).toBeLessThan(1e-3);
    }
  });
  test("equal rates: input is returned unchanged", () => {
    const x = sine(440, 24000, 100);
    expect(createResampler(24000, 24000).process(x)).toBe(x);
  });
  test("reset starts a new stream", () => {
    const r = createResampler(48000, 24000);
    const first = Float32Array.from(r.process(sine(440, 48000, 1000)));
    r.process(sine(100, 48000, 333));
    r.reset();
    expect([...r.process(sine(440, 48000, 1000))]).toEqual([...first]);
  });
});

describe("SampleQueue", () => {
  test("first in, first out, then zeros", () => {
    const q = new SampleQueue(8);
    q.push(Float32Array.from([1, 2, 3]));
    q.push(Float32Array.from([4, 5]));
    expect(q.length).toBe(5);
    const out = new Float32Array(7);
    expect(q.pull(out)).toBe(5);
    expect([...out]).toEqual([1, 2, 3, 4, 5, 0, 0]);
    expect(q.length).toBe(0);
  });
  test("overflow drops the oldest samples", () => {
    const q = new SampleQueue(4);
    q.push(Float32Array.from([1, 2, 3]));
    q.push(Float32Array.from([4, 5, 6]));
    expect(q.length).toBe(4);
    const out = new Float32Array(4);
    q.pull(out);
    expect([...out]).toEqual([3, 4, 5, 6]);
    q.push(Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]));
    q.pull(out);
    expect([...out]).toEqual([6, 7, 8, 9]);
  });
  test("wraps around and clears", () => {
    const q = new SampleQueue(4);
    const out = new Float32Array(2);
    for (let i = 0; i < 10; i++) {
      q.push(Float32Array.from([i, i + 0.5]));
      expect(q.pull(out)).toBe(2);
      expect([...out]).toEqual([i, i + 0.5]);
    }
    q.push(Float32Array.from([1, 2, 3]));
    q.clear();
    expect(q.length).toBe(0);
    expect(q.pull(out)).toBe(0);
    expect([...out]).toEqual([0, 0]);
  });
});

describe("Chunker", () => {
  test("exact chunk sizes across uneven pushes, remainder on flush", () => {
    const chunks: Float32Array[] = [];
    const c = new Chunker(960, (x) => chunks.push(x));
    const x = Float32Array.from({ length: 5000 }, (_, i) => i);
    let at = 0;
    for (const n of [1, 959, 1, 2000, 39, 2000]) {
      c.push(x.subarray(at, at + n));
      at += n;
    }
    expect(chunks.length).toBe(5);
    for (const ch of chunks) expect(ch.length).toBe(960);
    const rest = c.flush();
    expect(rest.length).toBe(5000 - 5 * 960);
    expect([...concat([...chunks, rest])]).toEqual([...x]);
    expect(c.flush().length).toBe(0);
  });
});
