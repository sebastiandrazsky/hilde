import { useMemo } from "react";
import type { CallView, HouseholdPublic, MemberPublic, TimelineStep, VerificationView } from "../../../shared/protocol";
import Qr from "../design/Qr";
import { usePageTheme, themeFromAddress } from "../design/theme";
import { Status, Wordmark, type Tone } from "../design/ui";
import { cls, useNow } from "../design/useNow";
import type { StageScreenProps } from "./contracts";
import { Scene } from "./stage/Scene";
import { BRAIN_WORDS, SIGNAL_WORDS, bareUrl, claimSentence, currentVerification, proofLine, shownCall, signalKinds, splitSentence, stageStatus } from "./stage/status";
import "./stage/stage.css";

/**
 * The dot beside a step. Orange means one thing on this screen, "someone is being asked", so it belongs to the
 * question and its delivery only. What a caller claims is grey (the red "Warning signs" line names it), and an
 * answer that is not a yes is red.
 */
function stepTone(s: TimelineStep): Tone {
  if (s.kind === "verify_request" || s.kind === "verify_delivered") return "ask";
  if (s.kind === "verify_decision" || s.kind === "verify_rejected") return s.tone === "good" ? "safe" : s.tone === "neutral" ? "idle" : "danger";
  // ending a call nobody confirmed is the outcome the product exists for: green, like the phone that stayed silent
  if (s.kind === "block") return "safe";
  return s.tone === "good" ? "safe" : s.tone === "bad" ? "danger" : "idle";
}

function memberState(m: MemberPublic, v: VerificationView | null): { tone: Tone; word: string; live: boolean } {
  if (v && v.memberId === m.id) {
    if (v.status === "pending") return { tone: "ask", word: "being asked", live: true };
    if (v.status === "confirmed") return { tone: "safe", word: "confirmed", live: false };
    if (v.status === "denied") return { tone: "danger", word: "said no", live: false };
    if (v.status === "expired") return { tone: "danger", word: "no answer", live: false };
  }
  if (m.simulated) return { tone: "idle", word: "simulated stand-in", live: false };
  if (!m.enrolled) return { tone: "idle", word: "no phone enrolled", live: false };
  return m.online ? { tone: "idle", word: "phone online", live: false } : { tone: "idle", word: "phone offline", live: false };
}

function Heard({ call, oma }: { call: CallView; oma: string }) {
  const lines = call.transcript.slice(-2);
  const signs = signalKinds(call);
  return (
    <section className="stg-col stg-col--heard" aria-label="What was said">
      <h2 className="stg-h">What was said</h2>
      {lines.length === 0 ? (
        <p className="stg-empty">Nothing yet.</p>
      ) : (
        <ol className="stg-lines">
          {lines.map((l, i) => (
            <li key={l.id} className="stg-line" data-who={l.who} data-last={i === lines.length - 1 ? "true" : undefined}>
              <span className="stg-line__who">{l.who === "hilde" ? "Hilde" : l.who === "oma" ? oma : "Caller"}</span>
              <span className="stg-line__text">{l.text}</span>
            </li>
          ))}
        </ol>
      )}
      {signs.length > 0 ? (
        <p className="stg-signs">
          <Status tone={currentVerification(call)?.status === "confirmed" ? "idle" : "danger"}>Warning signs: {signs.map((k) => SIGNAL_WORDS[k].toLowerCase()).join(", ")}.</Status>
        </p>
      ) : null}
    </section>
  );
}

function After({ call, oma }: { call: CallView; oma: string }) {
  if (call.message) {
    return (
      <section className="stg-col stg-col--heard" aria-label={`Message for ${oma}`}>
        <h2 className="stg-h">Message for {oma}</h2>
        <p className="stg-report__head">{call.message.text}</p>
        <p className="stg-report__body">
          {call.message.from ? `The caller said: ${call.message.from}.` : "The caller left no name."}
          {call.message.callbackNumber ? ` Call back ${call.message.callbackNumber}.` : ""}
        </p>
      </section>
    );
  }
  const r = call.report;
  if (!r) return <Heard call={call} oma={oma} />;
  return (
    <section className="stg-col stg-col--heard" aria-label="Incident report">
      <h2 className="stg-h">
        Incident report <span className="stg-h__by">{r.generatedBy === "grok" ? "written by Grok after the call" : "fixed wording, not written by the AI"}</span>
      </h2>
      <p className="stg-report__head">{r.headline}</p>
      <ul className="stg-tactics">
        {r.tactics.slice(0, 3).map((t) => (
          <li key={t.name}>
            <span className="stg-tactics__name">{t.name}</span>
            <span className="stg-tactics__said">{t.evidence}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The server writes its step titles for a log ("Asking the real Lukas on the enrolled phone"). The board shows the
 * same step in the fewest words that still say who did what, in sentence case. Display only: the record is unchanged.
 */
const sentence = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

function boardTitle(s: TimelineStep): string {
  const t = s.title;
  let m: RegExpExecArray | null;
  if ((m = /^Rule: (.+) was named, so the real \1 must confirm$/.exec(t))) return `Rule: the real ${m[1]} must confirm`;
  if ((m = /^Asking the real (.+) on the enrolled phone$/.exec(t))) return `Asked the real ${m[1]}`;
  if ((m = /^The request reached (.+)'s phone$/.exec(t))) return `Reached ${m[1]}'s phone`;
  if ((m = /^No answer from .+ in (\d+) s$/.exec(t))) return `No answer in ${m[1]} seconds`;
  if (t === "Hilde answered the call") return "Answered the call";
  if (t === "Hilde recorded what the caller claims") return "Recorded the claim";
  if (t === "Hilde wrote the incident report for the family") return "Wrote the incident report";
  if (t.startsWith("Call ended. ")) return "Ended the call";
  if (t.startsWith("Not connected. ")) return "Did not connect the call";
  return t;
}

const RECORDED = "Hilde recorded what the caller claims";

/**
 * The rows of the step list. The model reports the claim again each time it grows, and the server logs every
 * report under one title, so the list used to say "recorded what the caller claims" two or three times and never
 * what. The board keeps the latest report and writes the claim into it, from the fields the sentence above uses.
 */
function boardSteps(call: CallView, household: HouseholdPublic): { step: TimelineStep; title: string }[] {
  const reports = call.timeline.filter((s) => s.kind === "tool" && s.title === RECORDED);
  const latest = reports[reports.length - 1];
  const rows: { step: TimelineStep; title: string }[] = [];
  for (const step of call.timeline) {
    if (step !== latest && reports.includes(step)) continue;
    let title = boardTitle(step);
    if (step === latest && call.claim) {
      const said = claimSentence(call.claim, household).replace(/\.$/, "");
      title = `Recorded: ${said.charAt(0).toLowerCase()}${said.slice(1)}`;
    }
    if (rows[rows.length - 1]?.title === title) continue;
    rows.push({ step, title });
  }
  return rows;
}

function Steps({ call, household, max }: { call: CallView; household: HouseholdPublic; max: number }) {
  const all = boardSteps(call, household);
  const steps = all.slice(Math.max(0, all.length - max));
  return (
    <section className="stg-col stg-col--steps" aria-label="What Hilde did">
      <h2 className="stg-h">
        What Hilde did
      </h2>
      <ol className="stg-steps">
        {steps.map(({ step: s, title }, i) => (
          <li key={s.id} className="stg-step" data-tone={stepTone(s)} data-last={i === steps.length - 1 ? "true" : undefined}>
            <span className="stg-step__dot" aria-hidden="true" />
            <span className="stg-step__title">{title}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The address the room types when the code does not scan: host on one line, path on the next, never broken inside a word. */
function Address({ url }: { url: string }) {
  const cut = url.indexOf("/");
  if (cut < 0) return <span className="stg-address">{url}</span>;
  return (
    <span className="stg-address">
      <span>{url.slice(0, cut)}</span>
      <span>{url.slice(cut)}</span>
    </span>
  );
}

function Family({ household, v, children }: { household: HouseholdPublic; v: VerificationView | null; children?: React.ReactNode }) {
  return (
    <section className="stg-col stg-col--family" aria-label="Who can confirm">
      <h2 className="stg-h">Who can confirm</h2>
      <ul className="stg-members">
        {household.members.map((m) => {
          const st = memberState(m, v);
          return (
            <li key={m.id} className="stg-member">
              <span className="stg-member__name">
                {m.name} <span className="stg-member__rel">{m.relation}</span>
              </span>
              <Status tone={st.tone} live={st.live}>
                {st.word}
              </Status>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}

/**
 * The stage, as shown on the projector.
 *
 * Pure: it renders a StageView. The only state it keeps is a clock for the countdown.
 * Full mode is one 16:9 board that scales as a piece to the screen it gets, so the laptop and the projector show
 * the same picture. Compact mode (inside the practice household) keeps the sentence and the line.
 */
export default function Stage({ view, connection, compact = false }: StageScreenProps) {
  const status = useMemo(() => stageStatus(view), [view]);
  const call = shownCall(view);
  const live = view.activeCall !== null;
  const v = call ? currentVerification(call) : null;
  const pending = v?.status === "pending";

  usePageTheme(compact ? null : "dark");
  const theme = compact ? undefined : (themeFromAddress() ?? "dark");

  // The countdown runs on the server's clock: this device's clock may be minutes off.
  const offset = useMemo(() => view.serverTime - Date.now(), [view.serverTime]);
  const now = useNow(pending ? 200 : 500, live) + offset;

  const oma = view.household.protectedName;
  const [first, rest] = splitSentence(status.sentence);
  const callUrl = bareUrl(view.callUrl);

  const meta: string[] = [];
  if (call) meta.push(`Call ${call.shortId}`);
  if (call) meta.push(BRAIN_WORDS[call.brain]);
  if (!view.voiceReady) meta.push("voice engine offline, typed calls only");

  return (
    <div className={cls("stg", compact ? "stg--compact" : "stg--full")} data-theme={theme === "system" ? undefined : theme} data-tone={status.tone} data-idle={call ? undefined : "true"}>
      <div className="stg-board">
        {!compact ? (
          <header className="stg-bar">
            <Wordmark size={34} />
            <p className="stg-meta">
              {connection !== "online" ? (
                <Status tone="danger" live={connection === "reconnecting"}>
                  {connection === "reconnecting" ? "Reconnecting, showing the last known state" : "Offline, showing the last known state"}
                </Status>
              ) : (
                meta.join(" · ") || `Line ${view.household.line}`
              )}
            </p>
          </header>
        ) : null}

        <div className="stg-say" aria-live="polite" aria-atomic="true">
          <h1 className="stg-sentence" key={status.sentence}>
            <span className="stg-sentence__first">{first}</span>
            {rest ? <span className="stg-sentence__rest"> {rest}</span> : null}
            {/* the practice household says this on the caller's phone beside the board: once is enough */}
            {!call && !compact ? <span className="stg-sentence__rest"> Hilde answers when someone calls {oma}.</span> : null}
          </h1>
        </div>

        <Scene status={status} call={call} household={view.household} verification={v} now={now} className="stg-scene" />

        {compact ? (
          call ? (
            <div className="stg-trace">
              {call.brain === "scripted" ? <p className="stg-latest">Simulated conversation: no model is connected.</p> : null}
              {/* the narrow drawing has no room for its small print, so the two proofs stand here */}
              {v && (v.status === "confirmed" || v.status === "denied") ? (
                <p className="stg-latest stg-latest--proof">{sentence(proofLine(v, call))}.</p>
              ) : call.callerId && call.callerId !== "Unknown" ? (
                <p className="stg-latest stg-latest--proof">Number shown: {call.callerId}. A number proves nothing.</p>
              ) : null}
              <Steps call={call} household={view.household} max={7} />
            </div>
          ) : (
            <ol className="stg-how stg-trace">
              <li>She answers and says she is an AI.</li>
              <li>A caller who names a relative waits while Hilde asks that relative on their own phone.</li>
              <li>No signed yes, no connection.</li>
            </ol>
          )
        ) : call ? (
          <div className="stg-foot">
            {live ? <Heard call={call} oma={oma} /> : <After call={call} oma={oma} />}
            <Steps call={call} household={view.household} max={5} />
            <Family household={view.household} v={v}>
              {!live ? (
                <div className="stg-again">
                  {view.household.members.length <= 2 ? <Qr value={view.callUrl} label={`Call ${oma}'s line`} className="stg-again__qr" /> : null}
                  <p className="stg-again__text">
                    Your turn. Scan to call the line.
                    <Address url={callUrl} />
                  </p>
                </div>
              ) : (
                <p className="stg-rule">Only an enrolled phone can confirm, and only for the call it was asked about.</p>
              )}
            </Family>
          </div>
        ) : (
          <div className="stg-foot stg-foot--idle">
            <section className="stg-invite" aria-label="Call the line">
              <Qr value={view.callUrl} label={`Call ${oma}'s line`} className="stg-invite__qr" />
              <div>
                <p className="stg-invite__head">Play the caller.</p>
                <p className="stg-invite__body">Scan the code and try to get {oma} to hand over money.</p>
                <p className="stg-invite__url">
                  <Address url={callUrl} />
                </p>
              </div>
            </section>
            <section className="stg-col stg-col--steps" aria-label="How a call gets through">
              <h2 className="stg-h">How a call gets through</h2>
              <ol className="stg-how">
                <li>She answers and says she is an AI.</li>
                <li>A caller who names a relative waits while Hilde asks that relative on their own phone.</li>
                <li>No signed yes, no connection. Silence is never a yes.</li>
              </ol>
            </section>
            <Family household={view.household} v={null} />
          </div>
        )}
      </div>
    </div>
  );
}
