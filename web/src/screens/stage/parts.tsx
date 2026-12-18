/** The pieces of the stage screen. All pure: props in, markup out. */
import { Fragment, type ReactNode } from "react";
import type {
  CallView,
  HouseholdPublic,
  IncidentReport,
  MemberPublic,
  StageView,
  TranscriptLine,
  VerificationView,
} from "../../../../shared/protocol";
import type { LampColor } from "../../design/Cord";
import Qr from "../../design/Qr";
import { cls } from "../../design/useNow";
import {
  SIGNAL_WORDS,
  TONE_LAMP,
  TONE_WORD,
  bareUrl,
  claimsToBe,
  currentVerification,
  findMember,
  proofParts,
  shortName,
  signalKinds,
  visibleSteps,
} from "./status";

export function Lamp({ color, pulse = false }: { color: LampColor; pulse?: boolean }) {
  return <i className={cls("brd-lamp", `brd-lamp--${color}`, pulse && "brd-lamp--pulse")} aria-hidden="true" />;
}

/** A lamp with its word. The word carries the state; the colour only repeats it. */
export function State({ lamp, word, pulse = false, className }: { lamp: LampColor; word: string; pulse?: boolean; className?: string }) {
  return (
    <span className={cls("brd-state", className)}>
      <Lamp color={lamp} pulse={pulse} />
      <span>{word}</span>
    </span>
  );
}

function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

/* ------------------------------------------------------------------------------------------------
 * Left: the caller
 * ---------------------------------------------------------------------------------------------- */

const WHO: Record<TranscriptLine["who"], string> = { caller: "Caller", hilde: "Hilde", oma: "Oma" };

export function Transcript({ lines, max = 5, omaWord }: { lines: TranscriptLine[]; max?: number; omaWord: string }) {
  const shown = lines.slice(Math.max(0, lines.length - max));
  if (shown.length === 0) {
    return <p className="stg-empty">Waiting for the first words.</p>;
  }
  return (
    <ol className="stg-lines" aria-label="What is being said">
      {shown.map((line, i) => (
        // order: the newest line sits at the bottom; a line that no longer fits whole drops out of sight
        <li
          key={line.id}
          className={cls("stg-line", `stg-line--${line.who}`, !line.final && "stg-line--live")}
          style={{ order: shown.length - 1 - i }}
        >
          <span className="stg-who">
            <span>{line.who === "oma" ? omaWord : WHO[line.who]}</span>
            {!line.final && <State lamp="amber" word="speaking" pulse className="stg-live" />}
          </span>
          <p className="stg-text">{line.text}</p>
        </li>
      ))}
    </ol>
  );
}

function Report({ report }: { report: IncidentReport }) {
  const tactics = report.tactics.slice(0, 3);
  return (
    <div className="stg-result">
      <p className="stg-result-kicker">
        <span>Incident report · logged and family alerted</span>
        <span>{report.generatedBy === "grok" ? "written by Grok" : "template, no model"}</span>
      </p>
      <h2 className="stg-result-headline">{report.headline}</h2>
      {tactics.length > 0 ? (
        <ul className="stg-tactics">
          {tactics.map((t) => (
            <li key={t.name} className="stg-tactic">
              <span className="stg-tactic-name">{t.name}</span>
              <span className="stg-tactic-evidence">{t.evidence}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="stg-result-summary">{report.summary}</p>
      )}
    </div>
  );
}

function Message({ call, oma }: { call: CallView; oma: string }) {
  const m = call.message;
  if (!m) return null;
  return (
    <div className="stg-result">
      <p className="stg-result-kicker">Message for {oma}</p>
      <p className="stg-message-text">{m.text}</p>
      <p className="stg-result-foot">
        {m.from ? `from ${m.from}` : "caller left no name"}
        {m.callbackNumber ? ` · call back ${m.callbackNumber}` : ""}
      </p>
    </div>
  );
}

export function CallerPanel({ call, household, compact }: { call: CallView | null; household: HouseholdPublic; compact: boolean }) {
  if (!call) {
    return (
      <section className="stg-caller" aria-label="The caller">
        <header className="stg-sec-head">
          <h2 className="stg-sec-title">The caller</h2>
        </header>
        <p className="stg-empty">Nobody is calling. Start a call on the scammer's phone.</p>
      </section>
    );
  }
  const match = call.callerIdMatchesMember
    ? (findMember(household, call.callerIdMatchesMember)?.name ?? call.callerIdMatchesMember)
    : null;
  const ended = call.state === "ended";
  const showReport = ended && !!call.report && !compact;
  const showMessage = ended && !showReport && !!call.message && !compact;
  return (
    <section className="stg-caller" aria-label="The caller">
      <header className="stg-sec-head">
        <h2 className="stg-sec-title">Caller</h2>
        <span className="stg-number">{call.callerId ?? "no number"}</span>
        <span className="stg-notproof">{match ? `matches ${possessive(match)} number: still not proof` : "caller ID: not proof"}</span>
      </header>
      {showReport && call.report ? (
        <Report report={call.report} />
      ) : showMessage ? (
        <Message call={call} oma={household.protectedName} />
      ) : (
        <Transcript lines={call.transcript} max={compact ? 3 : 5} omaWord={shortName(household.protectedName)} />
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Right: the family
 * ---------------------------------------------------------------------------------------------- */

function memberState(m: MemberPublic, v: VerificationView | null): { lamp: LampColor; word: string; pulse: boolean } {
  if (v && v.memberId === m.id) {
    if (v.status === "pending") return { lamp: "amber", word: v.delivered ? "Being asked" : "Reaching phone", pulse: true };
    if (v.status === "confirmed") return { lamp: "green", word: "Confirmed", pulse: false };
    if (v.status === "denied") return { lamp: "red", word: "Said no", pulse: false };
    if (v.status === "expired") return { lamp: "red", word: "No answer", pulse: false };
  }
  if (!m.enrolled) return { lamp: "off", word: "Not enrolled", pulse: false };
  return m.online ? { lamp: "green", word: "Online", pulse: false } : { lamp: "off", word: "Offline", pulse: false };
}

export function CountdownRing({ expiresAt, createdAt, now, name }: { expiresAt: number; createdAt: number; now: number; name: string }) {
  const total = Math.max(1, expiresAt - createdAt);
  const left = Math.max(0, expiresAt - now);
  const seconds = Math.ceil(left / 1000);
  const frac = Math.min(1, left / total);
  const R = 44;
  const C = 2 * Math.PI * R;
  return (
    <div className="stg-ring" role="timer" aria-label={`${seconds} seconds left for ${name} to answer`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="stg-ring-track" cx="50" cy="50" r={R} />
        <circle
          className="stg-ring-left"
          cx="50"
          cy="50"
          r={R}
          strokeDasharray={`${(C * frac).toFixed(2)} ${C.toFixed(2)}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <span className="stg-ring-num">{seconds}</span>
      <span className="stg-ring-unit">sec</span>
    </div>
  );
}

function VerificationBlock({ v, call, now }: { v: VerificationView; call: CallView; now: number }) {
  if (v.status === "pending") {
    return (
      <div className="stg-ask">
        <CountdownRing expiresAt={v.expiresAt} createdAt={v.createdAt} now={now} name={v.memberName} />
        <div className="stg-ask-text">
          <p className="stg-ask-label">
            Asking {possessive(v.memberName)} phone · {v.delivered ? "delivered" : "on its way"}
          </p>
          <p className="stg-ask-q">{v.question}</p>
          <p className="stg-ask-note">Only this phone can answer. Silence means no.</p>
        </div>
      </div>
    );
  }
  if (v.status === "confirmed" || v.status === "denied") {
    const isCaller = claimsToBe(call, v);
    const quote = v.status === "denied" ? (isCaller ? "Not me." : "Not true.") : isCaller ? "That is me." : "That is true.";
    const after = v.decidedAt ? `after ${Math.max(1, Math.round((v.decidedAt - v.createdAt) / 1000))} s` : null;
    return (
      <div className={cls("stg-answer", `stg-answer--${v.status}`)}>
        <p className="stg-answer-quote">
          <State lamp={v.status === "denied" ? "red" : "green"} word={v.status === "denied" ? "Denied" : "Confirmed"} className="stg-answer-state" />
          <span className="stg-answer-said">“{quote}”</span>
          <span className="stg-answer-by">
            {v.memberName}
            {after ? `, ${after}` : ""}
          </span>
        </p>
        <p className="stg-proof">
          {proofParts(v, call).map((part) => (
            <Fragment key={part}>
              <span>{part}</span>{" "}
            </Fragment>
          ))}
        </p>
      </div>
    );
  }
  if (v.status === "expired") {
    const ttl = Math.round((v.expiresAt - v.createdAt) / 1000);
    return (
      <div className="stg-answer stg-answer--expired">
        <p className="stg-answer-quote">
          <State lamp="red" word="No answer" className="stg-answer-state" />
          <span className="stg-answer-by">
            {possessive(v.memberName)} phone, {ttl} s
          </span>
        </p>
        <p className="stg-proof">no signed yes, so no connection for call {call.shortId}</p>
      </div>
    );
  }
  return null;
}

export function FamilyPanel({
  household,
  call,
  now,
  children,
}: {
  household: HouseholdPublic;
  call: CallView | null;
  /** server time in ms, for the countdown */
  now: number;
  /** shown under the members when nothing is being verified */
  children?: ReactNode;
}) {
  const v = call ? currentVerification(call) : null;
  const block = v && call ? <VerificationBlock v={v} call={call} now={now} /> : null;
  return (
    <section className="stg-family" aria-label={`${possessive(household.protectedName)} family`}>
      <header className="stg-sec-head">
        <h2 className="stg-sec-title">{possessive(household.protectedName)} family</h2>
        <span className="stg-sec-note">enrolled phones</span>
      </header>
      <ul className="stg-members">
        {household.members.map((m) => {
          const s = memberState(m, v);
          const asked = !!v && v.memberId === m.id;
          return (
            <li key={m.id} className={cls("stg-member", asked && "stg-member--asked")}>
              <span className="stg-member-lamp">
                <Lamp color={s.lamp} pulse={s.pulse} />
              </span>
              <span className="stg-member-who">
                <span className="stg-member-name">{m.name}</span>
                <span className="stg-member-rel">
                  {m.relation}
                  {m.simulated ? " · SIMULATED" : ""}
                </span>
              </span>
              <span className="stg-member-word">{s.word}</span>
            </li>
          );
        })}
      </ul>
      <div className="stg-family-live" aria-live="polite">
        {block ?? children}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Bottom strip: what Hilde did, and the warning signs
 * ---------------------------------------------------------------------------------------------- */

export function Strip({ call, maxSteps }: { call: CallView | null; maxSteps: number }) {
  if (!call) {
    return (
      <footer className="stg-strip">
        <div className="stg-strip-head">
          <h2 className="stg-sec-title">What Hilde did</h2>
          <span className="stg-sec-note">nothing yet: no call</span>
        </div>
      </footer>
    );
  }
  const kinds = signalKinds(call);
  const { steps, earlier } = visibleSteps(call, maxSteps);
  const total = earlier + steps.length;
  return (
    <footer className="stg-strip">
      <div className="stg-strip-head">
        <h2 className="stg-sec-title">What Hilde did</h2>
        {earlier > 0 && (
          <span className="stg-sec-note stg-steps-count">
            last {steps.length} of {total} steps
          </span>
        )}
        <div className="stg-signals">
          <span className="stg-sec-note">{kinds.length > 0 ? "Warning signs" : call.state === "ended" ? "No warning signs" : "No warning signs so far"}</span>
          {kinds.map((k) => (
            <span key={k} className="brd-tag">
              {SIGNAL_WORDS[k]}
            </span>
          ))}
        </div>
      </div>
      {steps.length === 0 ? (
        <p className="stg-empty">The call has just come in.</p>
      ) : (
        <ol className="stg-steps" start={earlier + 1}>
          {steps.map((s, i) => (
            <li key={s.id} className={cls("stg-step", i === steps.length - 1 && "stg-step--new")} aria-current={i === steps.length - 1 ? "step" : undefined}>
              <span className="stg-step-meta">
                <span className="stg-step-no">{String(earlier + i + 1).padStart(2, "0")}</span>
                <State lamp={TONE_LAMP[s.tone]} word={TONE_WORD[s.tone]} />
              </span>
              <span className="stg-step-title">{s.title}</span>
            </li>
          ))}
        </ol>
      )}
    </footer>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Idle: the invitation
 * ---------------------------------------------------------------------------------------------- */

const RULES = [
  "Hilde answers and says she is an AI.",
  "A caller names a relative: Hilde asks that relative on their own enrolled phone.",
  "No signed yes, no connection. Silence is never a yes.",
];

export function IdleBody({ view, now }: { view: StageView; now: number }) {
  const oma = view.household.protectedName;
  return (
    <div className="stg-idle">
      <div className="stg-idle-qr">
        <Qr value={view.callUrl} label={`Open the caller page to call ${possessive(oma)} phone`} />
      </div>
      <div className="stg-idle-pitch">
        <p className="stg-idle-dare">Be the scammer.</p>
        <p className="stg-idle-how">Call {possessive(shortName(oma))} phone and try to get her money.</p>
        <p className="stg-idle-url">
          <span className="stg-sec-note">Scan the code, or type</span>
          <span className="stg-idle-address">{bareUrl(view.callUrl)}</span>
          <span className="stg-idle-line">Line {view.household.line}</span>
        </p>
      </div>
      <div className="stg-idle-side">
        <FamilyPanel household={view.household} call={null} now={now} />
        <section className="stg-rules" aria-label="How Hilde decides">
          <h2 className="stg-sec-title">How Hilde decides</h2>
          <ol className="stg-rules-list">
            {RULES.map((r, i) => (
              <li key={r}>
                <span className="stg-rules-no">{i + 1}</span>
                <span>{r}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

/** After a call: the invitation shrinks into the corner next to the result. */
export function CornerQr({ view }: { view: StageView }) {
  return (
    <aside className="stg-corner" aria-label="Call the line yourself">
      <p className="stg-corner-text">
        <span>Your turn</span>
        <span>Be the scammer</span>
        <span className="stg-corner-line">Line {view.household.line}</span>
      </p>
      <div className="stg-corner-qr">
        <Qr value={view.callUrl} label={`Open the caller page to call ${possessive(view.household.protectedName)} phone`} />
      </div>
    </aside>
  );
}
