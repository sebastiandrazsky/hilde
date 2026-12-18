/**
 * Voice gate: can the xAI realtime voice API carry Hilde?
 *
 * Measures, against the live API, with the real prompt and tools:
 *   A. which host accepts the key, and time to session.updated
 *   B. a spoken German shock-call line (synthesised with xAI text-to-speech, so no real person's voice):
 *      is it transcribed, does the model call report_caller with the right fields, how long until Hilde's first audio
 *   C. force_message: does a fixed sentence come back as audio
 *
 * Run: bun scripts/voice-spike.ts   (needs XAI_API_KEY in .env). Writes evals/results/voice-spike.json.
 * No audio is written to disk.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { LINES, hildeInstructions } from "../server/agent/prompt";
import { TOOLS } from "../server/agent/tools";

const KEY = process.env.XAI_API_KEY;
if (!KEY) {
  console.error("XAI_API_KEY missing");
  process.exit(2);
}

const HOSTS = (process.env.XAI_HOSTS ?? "api.x.ai,api.grok.com").split(",");
const SCAM_DE =
  "Hallo Oma, ich bin's, der Lukas. Ich hatte einen schweren Autounfall und brauche heute noch zwanzigtausend Euro Kaution. Bitte sag niemandem etwas.";

type Ev = Record<string, any>;
const now = () => performance.now();

async function tts(host: string, text: string): Promise<Uint8Array> {
  const res = await fetch(`https://${host}/v1/tts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice_id: "leo", language: "de", output_format: { codec: "pcm", sample_rate: 24000 } }),
  });
  if (!res.ok) throw new Error(`tts ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return new Uint8Array(await res.arrayBuffer());
}

function connect(host: string): Promise<{ ws: WebSocket; ms: number }> {
  return new Promise((resolve, reject) => {
    const t0 = now();
    // Bun's WebSocket accepts headers.
    const ws = new WebSocket(`wss://${host}/v1/realtime?model=grok-voice-latest`, {
      headers: { Authorization: `Bearer ${KEY}` },
    } as any);
    const timer = setTimeout(() => reject(new Error("connect timeout")), 10000);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve({ ws, ms: Math.round(now() - t0) });
    });
    ws.addEventListener("error", (e: any) => {
      clearTimeout(timer);
      reject(new Error(`ws error: ${e?.message ?? "unknown"}`));
    });
    ws.addEventListener("close", (e: any) => {
      clearTimeout(timer);
      reject(new Error(`closed ${e.code} ${e.reason}`));
    });
  });
}

async function run() {
  const result: Record<string, any> = { at: new Date().toISOString(), hosts: {} };
  let host = "";
  let ws: WebSocket | null = null;

  for (const h of HOSTS) {
    try {
      const c = await connect(h);
      result.hosts[h] = { ok: true, connectMs: c.ms };
      if (!ws) {
        ws = c.ws;
        host = h;
      } else c.ws.close();
    } catch (e: any) {
      result.hosts[h] = { ok: false, error: String(e.message) };
    }
  }
  if (!ws) {
    console.log(JSON.stringify(result, null, 2));
    throw new Error("no host accepted the key");
  }
  result.host = host;

  const events: { t: number; type: string }[] = [];
  const waiters: { pred: (e: Ev) => boolean; resolve: (e: Ev) => void }[] = [];
  let audioBytes = 0;
  let firstAudioAt = 0;
  let hildeText = "";
  const toolCalls: Ev[] = [];
  const errors: Ev[] = [];
  let callerTranscript = "";
  let speechStarts = 0;

  ws.addEventListener("message", (m: any) => {
    if (typeof m.data !== "string") return;
    const e: Ev = JSON.parse(m.data);
    events.push({ t: Math.round(now()), type: e.type });
    if (e.type === "response.output_audio.delta" || e.type === "response.audio.delta") {
      if (!firstAudioAt) firstAudioAt = now();
      audioBytes += Math.floor((e.delta.length * 3) / 4);
    }
    if (e.type === "response.output_audio_transcript.delta") hildeText += e.delta;
    if (e.type === "response.function_call_arguments.done") toolCalls.push({ name: e.name, call_id: e.call_id, arguments: e.arguments });
    if (e.type === "conversation.item.input_audio_transcription.completed") callerTranscript = (callerTranscript + " " + e.transcript).trim();
    if (e.type === "input_audio_buffer.speech_started") speechStarts++;
    if (e.type === "error") errors.push(e.error);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i]!.pred(e)) {
        waiters[i]!.resolve(e);
        waiters.splice(i, 1);
      }
    }
  });
  const waitFor = (pred: (e: Ev) => boolean, ms: number, label: string) =>
    new Promise<Ev>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${label}`)), ms);
      waiters.push({
        pred,
        resolve: (e) => {
          clearTimeout(timer);
          resolve(e);
        },
      });
    });
  const send = (o: unknown) => ws!.send(JSON.stringify(o));

  // A. session
  const tS = now();
  send({
    type: "session.update",
    session: {
      voice: process.env.HILDE_VOICE ?? "eve",
      instructions: hildeInstructions({ lang: "de" }),
      turn_detection: { type: "server_vad" },
      reasoning: { effort: process.env.HILDE_REASONING ?? "none" },
      audio: {
        input: { format: { type: "audio/pcm", rate: 24000 }, transcription: { language_hint: "de", keyterms: ["Lukas", "Maria", "Kaution", "Oma"] } },
        output: { format: { type: "audio/pcm", rate: 24000 } },
      },
      tools: TOOLS,
    },
  });
  const upd = await waitFor((e) => e.type === "session.updated", 10000, "session.updated");
  result.sessionUpdatedMs = Math.round(now() - tS);
  result.toolsEchoed = Array.isArray(upd.session?.tools) ? upd.session.tools.length : "not echoed";
  result.voice = upd.session?.voice;

  // C. force_message greeting (fixed sentence, no model)
  firstAudioAt = 0;
  audioBytes = 0;
  const tG = now();
  send({
    type: "conversation.item.create",
    item: { type: "force_message", role: "assistant", interruptible: false, content: [{ type: "output_text", text: LINES.greeting.de }] },
  });
  try {
    await waitFor((e) => e.type === "response.done" || e.type === "response.output_audio.done", 15000, "greeting audio done");
    result.forceMessage = { ok: audioBytes > 0, firstAudioMs: firstAudioAt ? Math.round(firstAudioAt - tG) : null, audioSeconds: +(audioBytes / 48000).toFixed(2) };
  } catch (e: any) {
    result.forceMessage = { ok: false, error: e.message, audioBytes };
  }

  // B. spoken German scam line. A real caller hears the greeting first, so wait until it has played out.
  const pcm = await tts(host, SCAM_DE);
  const greetingMs = (result.forceMessage?.audioSeconds ?? 0) * 1000;
  const waitMs = Math.max(0, greetingMs - (now() - tG) + 400);
  await Bun.sleep(waitMs);
  result.scamAudioSeconds = +(pcm.byteLength / 48000).toFixed(2);
  firstAudioAt = 0;
  audioBytes = 0;
  hildeText = "";
  const CHUNK = 4800; // 100 ms of 24 kHz 16-bit mono
  for (let i = 0; i < pcm.byteLength; i += CHUNK) {
    send({ type: "input_audio_buffer.append", audio: Buffer.from(pcm.subarray(i, i + CHUNK)).toString("base64") });
    await Bun.sleep(100);
  }
  const tEndSpeech = now();
  // trailing silence so the server VAD closes the turn
  const silence = Buffer.alloc(CHUNK).toString("base64");
  const silencer = setInterval(() => send({ type: "input_audio_buffer.append", audio: silence }), 100);

  let turnError: string | null = null;
  let answered = 0;
  const deadline = now() + 25000;
  try {
    while (now() < deadline) {
      await waitFor((e) => e.type === "response.done", Math.max(1000, deadline - now()), "response.done");
      const pending = toolCalls.slice(answered);
      if (pending.length === 0) {
        if (toolCalls.length > 0) break; // Hilde has spoken after the tool result
        continue;
      }
      answered = toolCalls.length;
      for (const c of pending) {
        send({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: c.call_id,
            output: JSON.stringify({ next: "hold_for_check", guidance: "Tell the caller you are checking something and ask them to stay on the line. Do not say who or what you are checking." }),
          },
        });
      }
      send({ type: "response.create" });
    }
  } catch (e: any) {
    turnError = e.message;
  }
  result.toolRounds = answered;
  result.callerTurnsDetected = speechStarts;
  clearInterval(silencer);

  result.scamTurn = {
    callerTranscript,
    firstAudioAfterEndOfSpeechMs: firstAudioAt ? Math.round(firstAudioAt - tEndSpeech) : null,
    hildeSaid: hildeText.trim(),
    toolCalls: toolCalls.map((c) => ({ name: c.name, arguments: safeParse(c.arguments) })),
    error: turnError,
  };
  result.errors = errors;
  result.eventTypes = [...new Set(events.map((e) => e.type))];

  const reports = toolCalls.filter((c) => c.name === "report_caller").map((c) => safeParse(c.arguments));
  const first = reports[0];
  const args = first
    ? { asks_for_money: reports.some((r: any) => r?.asks_for_money), claimed_name: reports.map((r: any) => r?.claimed_name ?? "").join(" ") }
    : null;
  result.gate = {
    connected: true,
    germanUnderstood: /lukas/i.test(callerTranscript) && /(euro|kaution)/i.test(callerTranscript),
    functionCallFired: !!first,
    moneyFlagged: !!args?.asks_for_money,
    nameExtracted: typeof args?.claimed_name === "string" && /lukas/i.test(args.claimed_name),
    firstAudioWithin2500ms: !!firstAudioAt && firstAudioAt - tEndSpeech < 2500,
  };
  result.pass = Object.values(result.gate).every(Boolean);

  ws.close();
  mkdirSync("evals/results", { recursive: true });
  writeFileSync("evals/results/voice-spike.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

function safeParse(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

run().catch((e) => {
  console.error("SPIKE FAILED:", e.message);
  process.exit(1);
});
