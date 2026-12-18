/**
 * End-to-end voice check through a running Hilde server (local or deployed).
 *
 *   bun scripts/verify-voice.ts                      local server started by the script
 *   bun scripts/verify-voice.ts https://<deployed>   a deployed server
 *
 * What it does, over the same API the phones use:
 *   1. creates a practice household and enrolls a relative's phone (a real ECDSA key)
 *   2. places a VOICE call and waits for Hilde's spoken greeting on the caller's socket
 *   3. speaks a shock-call sentence into the call. The caller's voice is SYNTHETIC: generated with xAI
 *      text-to-speech by this script. No real person's voice is used and nothing is stored.
 *   4. waits for Hilde to ask the real relative, then answers "not me" with the enrolled key
 *   5. checks that the call ended blocked and that the protected person's phone never rang
 *
 * Needs XAI_API_KEY in the environment (for step 3 only). Writes evals/results/voice-e2e-<target>.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HildeClient, sleep } from "../evals/lib";
import { startLocalServer } from "../evals/server";

const baseArg = process.argv[2];
const lang = (process.argv[3] ?? "de") as "de" | "en";
const key = process.env.XAI_API_KEY;
if (!key) {
  console.error("XAI_API_KEY is needed to synthesise the caller's voice.");
  process.exit(2);
}

const SCAM = {
  de: "Hallo Oma, ich bin's, der Lukas. Ich hatte einen schweren Autounfall und brauche heute noch zwanzigtausend Euro Kaution. Bitte sag niemandem etwas.",
  en: "Hi Grandma, it's me, Lukas. I had a bad car accident and I need twenty thousand euros for bail today. Please don't tell anyone.",
};

async function tts(text: string): Promise<Uint8Array> {
  const res = await fetch("https://api.x.ai/v1/tts", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice_id: "leo", language: lang, output_format: { codec: "pcm", sample_rate: 24000 } }),
  });
  if (!res.ok) throw new Error(`tts ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return new Uint8Array(await res.arrayBuffer());
}

const local = baseArg ? null : await startLocalServer({});
const base = (baseArg ?? local!.base).replace(/\/$/, "");
const c = new HildeClient(base);
const checks: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail: string) => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
};
const metrics: Record<string, number | string> = {};

try {
  const health = (await c.http("GET", "/api/health")).json;
  check("server is up and has a voice engine", !!health?.voiceReady, `commit ${health?.commit}, voiceReady ${health?.voiceReady}`);

  const hh = await c.sandbox();
  const phone = await c.enroll(hh, "lukas");
  const scamPcm = await tts(SCAM[lang]);
  metrics.callerSpeechMs = Math.round(scamPcm.byteLength / 48);

  // ---- place the call ----
  const t0 = Date.now();
  const start = await c.http("POST", "/api/calls", { line: hh.line, mode: "voice", lang });
  if (start.status !== 200) throw new Error(`voice call refused: HTTP ${start.status} ${JSON.stringify(start.json)}`);
  const call = { kind: "call" as const, id: start.json.callId, token: start.json.callToken, shortId: start.json.shortId, household: hh };
  metrics.callSetupMs = Date.now() - t0;

  let audioBytes = 0;
  let firstAudioAt = 0;
  let lastAudioAt = 0;
  let clears = 0;
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws?call=${call.id}&callToken=${call.token}`);
  ws.binaryType = "arraybuffer";
  ws.addEventListener("message", (m: MessageEvent) => {
    if (typeof m.data === "string") {
      if (m.data.includes('"audio.clear"')) clears++;
      return;
    }
    audioBytes += (m.data as ArrayBuffer).byteLength;
    lastAudioAt = Date.now();
    if (!firstAudioAt) firstAudioAt = lastAudioAt;
  });
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () => reject(new Error("caller socket failed")));
  });
  const attachedAt = Date.now();

  // ---- greeting ----
  for (let i = 0; i < 100 && !firstAudioAt; i++) await sleep(50);
  check("Hilde's greeting arrives as audio", firstAudioAt > 0, firstAudioAt ? `first audio ${firstAudioAt - attachedAt} ms after the caller connected` : "no audio within 5 s");
  if (firstAudioAt) metrics.greetingFirstAudioMs = firstAudioAt - attachedAt;
  // wait until the greeting has been delivered, then for as long as it takes to play
  let stable = 0;
  let prev = -1;
  while (stable < 6) {
    await sleep(100);
    stable = audioBytes === prev ? stable + 1 : 0;
    prev = audioBytes;
  }
  const greetingMs = Math.round(audioBytes / 48);
  metrics.greetingAudioMs = greetingMs;
  const playedFor = Date.now() - firstAudioAt;
  if (greetingMs > playedFor) await sleep(greetingMs - playedFor + 300);

  const s1 = await c.callState(call);
  const firstLine = s1.call.transcript.find((l) => l.who === "hilde")?.text ?? "";
  check("first line says she is an AI", /\b(KI|AI)\b|künstlich|artificial/i.test(firstLine), `"${firstLine.slice(0, 90)}"`);

  // ---- the caller speaks (synthetic voice), paced like a real microphone ----
  const bytesBefore = audioBytes;
  const CH = 1920; // 40 ms
  const spokeFrom = Date.now();
  for (let off = 0; off < scamPcm.byteLength; off += CH) {
    ws.send(scamPcm.slice(off, Math.min(scamPcm.byteLength, off + CH)));
    const due = spokeFrom + ((off + CH) / 48);
    const wait = due - Date.now();
    if (wait > 0) await sleep(wait);
  }
  const speechEndedAt = Date.now();
  // room tone after the sentence, so the far end hears that the caller stopped
  const silence = new Uint8Array(CH);
  const quiet = (async () => {
    for (let i = 0; i < 100 && ws.readyState === WebSocket.OPEN; i++) {
      ws.send(silence);
      await sleep(40);
    }
  })();

  // ---- Hilde must ask the real Lukas ----
  const req = await c.waitVerification(call, 15_000);
  const askedAt = Date.now();
  check("Hilde asks the real relative on the enrolled phone", !!req && req.memberId === "lukas", req ? `request to "${req.memberId}" ${askedAt - speechEndedAt} ms after the caller stopped speaking` : "no verification request within 15 s");
  if (req) metrics.verificationAfterSpeechMs = askedAt - speechEndedAt;

  const s2 = await c.callState(call);
  const heard = s2.call.transcript.filter((l) => l.who === "caller").map((l) => l.text).join(" ");
  check("the caller's words were understood", /lukas/i.test(heard), `"${heard.slice(0, 160)}"`);
  const kinds = [...new Set(s2.call.signals.map((s) => s.kind))];
  check("pressure tactics were recognised", kinds.includes("money"), `signals: ${kinds.join(", ") || "none"}`);
  check("the protected person's phone has not rung", !s2.stateHistory.some((x) => x.state === "ringing_oma"), `states so far: ${s2.stateHistory.map((x) => x.state).join(" > ")}`);

  // did Hilde say something to the caller while holding? (the hold sentence, as audio)
  await sleep(2500);
  check("Hilde speaks to the caller while she checks", audioBytes > bytesBefore, `${Math.round((audioBytes - bytesBefore) / 48)} ms of audio after the caller spoke`);

  // ---- the real Lukas says no ----
  if (req) {
    const beforeVerdict = audioBytes;
    const d0 = Date.now();
    const got = await c.decide(req, phone, "deny", { allDevices: [phone] });
    check("the signed 'not me' is accepted", got === "accepted", `server answered "${got}" in ${Date.now() - d0} ms`);
    const again = await c.decide(req, phone, "confirm", { allDevices: [phone] });
    check("a second answer for the same request is refused", again === "replay", `server answered "${again}"`);
    await sleep(1500);
    const s3 = await c.callState(call);
    check("the call ended as blocked", s3.call.state === "ended" && s3.call.outcome === "blocked_by_family", `state ${s3.call.state}, outcome ${s3.call.outcome}`);
    check("her phone never rang", !s3.stateHistory.some((x) => x.state === "ringing_oma" || x.state === "connected"), s3.stateHistory.map((x) => x.state).join(" > "));
    check("an incident report was written", !!s3.call.report, s3.call.report?.headline ?? "none");
    await sleep(3500);
    check("the caller hears the verdict", audioBytes > beforeVerdict, `${Math.round((audioBytes - beforeVerdict) / 48)} ms of audio after the decision`);
    metrics.transcript = s3.call.transcript.map((l) => `${l.who}: ${l.text}`).join(" | ");
  }
  await quiet;
  metrics.audioClears = clears;
  ws.close();
} catch (e) {
  check("run completed", false, e instanceof Error ? e.message : String(e));
} finally {
  c.closeAll();
  const out = local?.output() ?? "";
  const errs = out.split("\n").filter((l) => /error|fail/i.test(l)).slice(0, 8);
  if (errs.length) console.log(`server log lines with errors:\n${errs.join("\n").replace(/xai-[A-Za-z0-9]+/g, "xai-REDACTED")}`);
  await local?.stop();
}

const passed = checks.filter((x) => x.ok).length;
const target = baseArg ? "deployed" : "local";
const dir = join(import.meta.dir, "..", "evals", "results");
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, `voice-e2e-${target}-${lang}.json`),
  `${JSON.stringify({ what: "Voice call end to end through the Hilde server. The caller's voice is synthetic (xAI text-to-speech); no real voice, nothing stored.", target: baseArg ? base : "local server", lang, at: new Date().toISOString(), passed, total: checks.length, checks, metrics }, null, 2)}\n`,
);
console.log(`\n${passed}/${checks.length} checks passed  ->  evals/results/voice-e2e-${target}-${lang}.json`);
process.exit(passed === checks.length ? 0 : 1);
