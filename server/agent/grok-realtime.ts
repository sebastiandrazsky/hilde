/**
 * Voice brain: one xAI realtime voice session per call, held by the server.
 * The caller's browser only ever sends microphone audio to us and receives audio from us.
 * It never sees the API key, the prompt, the tools, or the session.
 */
import { hildeInstructions, wrapCaller } from "./prompt";
import { TOOLS } from "./tools";
import type { BrainHost, BrainSession } from "./brain";

const URL_BASE = process.env.XAI_REALTIME_URL ?? "wss://api.x.ai/v1/realtime";
const MODEL = process.env.HILDE_VOICE_MODEL ?? "grok-voice-latest";
const VOICE = process.env.HILDE_VOICE ?? "eve";
const REASONING = process.env.HILDE_VOICE_REASONING ?? "none";
const BYTES_PER_MS = 48; // 24 kHz, 16 bit, mono

type Ev = Record<string, any>;

export class GrokRealtimeBrain implements BrainSession {
  readonly kind = "grok-voice" as const;
  private ws: WebSocket | null = null;
  private ready = false;
  private closed = false;
  private ended = false;
  /** microphone audio that arrived before the session was ready (at most 3 s) */
  private backlog: Uint8Array[] = [];
  private backlogBytes = 0;

  /** our model of the caller's playback queue: when everything sent so far has finished playing */
  private playbackEndsAt = 0;
  /** until then the caller cannot interrupt (fixed sentences) */
  private uninterruptibleUntil = 0;

  private forcedPending = 0;
  private forcedIds = new Set<string>();
  private forcedWaiters: (() => void)[] = [];
  private activeResponseId: string | null = null;

  private handledCalls = new Set<string>();
  private callsByResponse = new Map<string, Promise<void>[]>();
  private transcripts = new Map<string, string>();
  private textWaiters: (() => void)[] = [];

  constructor(
    private host: BrainHost,
    private apiKey: string,
    private keyterms: string[] = [],
  ) {}

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(new Error("voice engine did not answer in time")), 10_000);
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          // a start that failed or timed out must not leave the session open at the provider
          this.close();
          reject(err);
        } else resolve();
      };
      // Bun's WebSocket client accepts request headers.
      const ws = new WebSocket(`${URL_BASE}?model=${MODEL}`, { headers: { Authorization: `Bearer ${this.apiKey}` } } as any);
      this.ws = ws;
      ws.addEventListener("open", () => {
        this.send({
          type: "session.update",
          session: {
            voice: VOICE,
            instructions: hildeInstructions({ lang: this.host.lang }),
            turn_detection: { type: "server_vad" },
            reasoning: { effort: REASONING },
            audio: {
              input: {
                format: { type: "audio/pcm", rate: 24000 },
                transcription: { language_hint: this.host.lang, keyterms: this.keyterms.slice(0, 50) },
              },
              output: { format: { type: "audio/pcm", rate: 24000 } },
            },
            tools: TOOLS,
          },
        });
      });
      ws.addEventListener("message", (m: MessageEvent) => {
        if (typeof m.data !== "string") return;
        let e: Ev;
        try {
          e = JSON.parse(m.data);
        } catch {
          return;
        }
        if (e.type === "session.updated" && !this.ready) {
          this.ready = true;
          for (const chunk of this.backlog) this.append(chunk);
          this.backlog = [];
          this.backlogBytes = 0;
          done();
        }
        this.onEvent(e);
      });
      ws.addEventListener("error", () => done(new Error("voice engine connection failed")));
      ws.addEventListener("close", () => {
        done(new Error("voice engine closed the connection"));
        if (!this.closed) {
          this.closed = true;
          this.host.onError("voice engine closed the connection");
        }
        this.releaseWaiters();
      });
    });
  }

  private send(o: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(o));
  }

  private append(pcm: Uint8Array) {
    this.send({ type: "input_audio_buffer.append", audio: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString("base64") });
  }

  callerAudio(pcm: Uint8Array) {
    if (this.closed || this.ended) return;
    if (!this.ready) {
      if (this.backlogBytes < 3000 * BYTES_PER_MS) {
        this.backlog.push(pcm);
        this.backlogBytes += pcm.byteLength;
      }
      return;
    }
    this.append(pcm);
  }

  remainingPlaybackMs(): number {
    return Math.max(0, this.playbackEndsAt - Date.now());
  }

  /** A fixed sentence spoken by text-to-speech inside the session. The model is not involved and the caller cannot interrupt it. */
  sayFixed(text: string): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.activeResponseId) {
      // stop whatever the model was saying; the fixed sentence takes over
      this.send({ type: "response.cancel" });
      this.host.onAudioClear();
      this.playbackEndsAt = Date.now();
    }
    this.forcedPending++;
    this.send({
      type: "conversation.item.create",
      item: { type: "force_message", role: "assistant", interruptible: false, content: [{ type: "output_text", text }] },
    });
    return new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        // resolve when the sentence has finished playing on the caller's side
        setTimeout(resolve, this.remainingPlaybackMs() + 250);
      };
      this.forcedWaiters.push(finish);
      // never hang: estimate 75 ms per character plus margin
      setTimeout(finish, 2500 + text.length * 75);
    });
  }

  /** a typed caller turn inside a voice session */
  callerText(text: string): Promise<void> {
    if (this.closed || this.ended) return Promise.resolve();
    this.send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: wrapCaller(text) }] } });
    this.send({ type: "response.create" });
    return new Promise<void>((resolve) => {
      this.textWaiters.push(resolve);
      setTimeout(resolve, 20_000);
    });
  }

  private releaseWaiters() {
    for (const w of this.forcedWaiters.splice(0)) w();
    for (const w of this.textWaiters.splice(0)) w();
  }

  private onEvent(e: Ev) {
    switch (e.type) {
      case "response.created": {
        const id = e.response?.id as string | undefined;
        if (!id) break;
        if (this.forcedPending > 0) {
          this.forcedPending--;
          this.forcedIds.add(id);
        } else {
          this.activeResponseId = id;
        }
        break;
      }

      case "response.output_audio.delta":
      case "response.audio.delta": {
        if (typeof e.delta !== "string" || this.ended) break;
        const pcm = new Uint8Array(Buffer.from(e.delta, "base64"));
        const now = Date.now();
        this.playbackEndsAt = Math.max(this.playbackEndsAt, now) + pcm.byteLength / BYTES_PER_MS;
        if (this.forcedIds.has(e.response_id)) this.uninterruptibleUntil = this.playbackEndsAt;
        this.host.onAudioOut(pcm);
        break;
      }

      case "response.output_audio_transcript.delta": {
        if (this.forcedIds.has(e.response_id) || typeof e.delta !== "string") break;
        const acc = (this.transcripts.get(e.item_id) ?? "") + e.delta;
        this.transcripts.set(e.item_id, acc);
        this.host.onHildeText(`rt_${e.item_id}`, acc, false);
        break;
      }
      case "response.output_audio_transcript.done": {
        if (this.forcedIds.has(e.response_id)) break;
        const full = typeof e.transcript === "string" && e.transcript ? e.transcript : (this.transcripts.get(e.item_id) ?? "");
        if (full) this.host.onHildeText(`rt_${e.item_id}`, full, true);
        break;
      }

      case "conversation.item.input_audio_transcription.completed": {
        if (typeof e.transcript === "string" && e.transcript.trim()) this.host.onCallerTranscript(e.transcript.trim());
        break;
      }

      case "input_audio_buffer.speech_started": {
        // barge-in: the caller talks over Hilde. Fixed sentences cannot be interrupted.
        if (Date.now() >= this.uninterruptibleUntil) {
          this.host.onAudioClear();
          this.playbackEndsAt = Date.now();
        }
        break;
      }

      case "response.function_call_arguments.done": {
        const callId = e.call_id as string;
        if (!callId || this.handledCalls.has(callId)) break;
        this.handledCalls.add(callId);
        let args: unknown = {};
        try {
          args = JSON.parse(e.arguments || "{}");
        } catch {
          /* malformed arguments are treated as empty */
        }
        const name = String(e.name ?? "");
        const p = this.host
          .onToolCall(name, args)
          .catch(() => ({ error: "tool failed" }))
          .then((result) => {
            if (name === "end_call" && (result as { ok?: boolean } | null)?.ok) this.ended = true;
            this.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify(result ?? {}) } });
          });
        const list = this.callsByResponse.get(e.response_id) ?? [];
        list.push(p);
        this.callsByResponse.set(e.response_id, list);
        break;
      }

      case "response.done":
      case "response.cancelled": {
        const id = e.response?.id as string | undefined;
        if (id && this.forcedIds.has(id)) {
          const w = this.forcedWaiters.shift();
          if (w) w();
          break;
        }
        if (id && this.activeResponseId === id) this.activeResponseId = null;
        const calls = id ? this.callsByResponse.get(id) : undefined;
        if (calls && calls.length) {
          this.callsByResponse.delete(id!);
          // all tool outputs first, then exactly one response.create
          void Promise.all(calls).then(() => {
            if (!this.closed && !this.ended) this.send({ type: "response.create" });
          });
        } else {
          for (const w of this.textWaiters.splice(0)) w();
        }
        break;
      }

      case "error": {
        const msg = String(e.error?.message ?? "unknown error");
        // cancelling when nothing is active is harmless
        if (!/no active response/i.test(msg)) this.host.onError(`voice engine: ${msg}`);
        break;
      }
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.ws?.close();
    } catch {
      /* already closed */
    }
    this.releaseWaiters();
  }
}
