// Playback queue. Runs on the audio thread. The page posts float samples at the context's rate;
// this plays them in order and plays silence when it has none.
//
// Ring buffer of 30 s. When full, the OLDEST audio is dropped so the delay stays bounded.
// After the queue runs dry it waits for a short cushion (60 ms) before starting again, so audio that
// arrives in uneven network bursts does not stutter. It never waits longer than 120 ms: the last piece
// of a sentence can be shorter than the cushion, and it must be played, not kept for the next sentence.
class HildePlayback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.cap = Math.floor(sampleRate * 30);
    this.ring = new Float32Array(this.cap);
    this.read = 0;
    this.len = 0;
    this.primed = false;
    this.cushion = Math.floor(sampleRate * 0.06);
    this.maxWait = Math.floor(sampleRate * 0.12);
    this.waited = 0; // samples of silence played while audio below the cushion sat in the queue
    this.sinceReport = 0;
    this.peak = 0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m && m.type === "clear") {
        this.len = 0;
        this.read = 0;
        this.primed = false;
        this.waited = 0;
        this.report(true);
        return;
      }
      const s = m instanceof Float32Array ? m : m && m.samples;
      if (!s) return;
      let write = (this.read + this.len) % this.cap;
      for (let i = 0; i < s.length; i++) {
        this.ring[write] = s[i];
        write = (write + 1) % this.cap;
        if (this.len < this.cap) this.len++;
        else this.read = (this.read + 1) % this.cap; // full: overwrite the oldest sample
      }
    };
  }
  report(force) {
    if (!force && this.sinceReport < sampleRate / 15) return;
    this.port.postMessage({ queued: this.len, peak: this.peak });
    this.sinceReport = 0;
    this.peak = 0;
  }
  process(_inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    if (!this.primed && this.len > 0) {
      this.waited += out.length;
      if (this.len >= this.cushion || this.waited >= this.maxWait) {
        this.primed = true;
        this.waited = 0;
      }
    }
    let i = 0;
    if (this.primed) {
      const n = Math.min(out.length, this.len);
      for (; i < n; i++) {
        const v = this.ring[this.read];
        out[i] = v;
        const a = v < 0 ? -v : v;
        if (a > this.peak) this.peak = a;
        this.read = (this.read + 1) % this.cap;
      }
      this.len -= n;
      if (this.len === 0) this.primed = false;
    }
    for (; i < out.length; i++) out[i] = 0;
    // copy to further channels if the output is not mono
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    this.sinceReport += out.length;
    this.report(false);
    return true;
  }
}
registerProcessor("hilde-playback", HildePlayback);
