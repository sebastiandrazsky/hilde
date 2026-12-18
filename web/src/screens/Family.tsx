/**
 * Family phone: the real relative. Quiet until Hilde asks; then the whole screen turns amber
 * and has to be understood in one second.
 * Pure: props in, callbacks out. Styles: Family.css (prefix fm-) and phone/phone.css (prefix ph-).
 */
// phone.css first: the screen's own rules must come later in the cascade
import "./phone/phone.css";
import "./Family.css";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { CallState, IncidentReport } from "../../../shared/protocol";
import type { FamilyScreenProps } from "./contracts";
import {
  ConnectionBanner,
  IconBell,
  IconCheck,
  IconChevron,
  IconCross,
  IconWarn,
  Lamp,
  Spinner,
  TopStrip,
  type LampTone,
} from "./phone/parts";
import { claimWording, countdown, possessive, when } from "./phone/text";
import { useServerNow } from "./phone/useNow";

const VERDICT: Record<IncidentReport["verdict"], { word: string; tone: LampTone }> = {
  scam_blocked: { word: "Scam blocked", tone: "red" },
  unverified: { word: "Not verified", tone: "amber" },
  verified_family: { word: "Verified family", tone: "green" },
  harmless_message: { word: "Message taken", tone: "off" },
};

const ACTIVE_CALL: Record<CallState, string> = {
  screening: "Hilde is talking to a caller. She has not asked you anything.",
  verifying: "Hilde is checking a caller with the family.",
  ringing_oma: "A confirmed call is ringing on her phone.",
  connected: "She is talking to a confirmed caller.",
  ended: "The last call has ended.",
};

function decisionWords(decision: string): string {
  const d = decision.toLowerCase();
  if (d.includes("den")) return "said: not me";
  if (d.includes("confirm")) return "confirmed";
  if (d.includes("expire") || d.includes("no_answer") || d.includes("timeout")) return "did not answer in time";
  return decision;
}

function InviteForm(props: { onEnroll(invite: string): void; label: string }) {
  const [invite, setInvite] = useState("");
  const id = useId();
  function submit(e: FormEvent) {
    e.preventDefault();
    const code = invite.trim();
    if (code) props.onEnroll(code);
  }
  return (
    <form className="fm-invite" onSubmit={submit}>
      <div className="ph-field">
        <label htmlFor={id}>Invite code</label>
        <input
          id={id}
          className="ph-input fm-invite__input"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Paste the code here"
          value={invite}
          onChange={(e) => setInvite(e.target.value)}
        />
      </div>
      <button type="submit" className="ph-btn ph-btn--go ph-btn--big ph-btn--wide" disabled={invite.trim() === ""}>
        {props.label}
      </button>
    </form>
  );
}

function Alerts(props: { alerts: IncidentReport[]; now: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  if (props.alerts.length === 0) {
    return (
      <section className="fm-alerts" aria-label="Past alerts">
        <h2 className="ph-eyebrow">Past alerts</h2>
        <p className="ph-hint">None so far. When Hilde stops a suspicious call, the report appears here.</p>
      </section>
    );
  }
  return (
    <section className="fm-alerts" aria-label="Past alerts">
      <h2 className="ph-eyebrow">Past alerts</h2>
      <ul className="fm-alerts__list">
        {props.alerts.map((a) => {
          const key = `${a.callId}-${a.createdAt}`;
          const isOpen = open === key;
          const verdict = VERDICT[a.verdict];
          const panel = `${base}-${key}`;
          return (
            <li key={key} className={`fm-alert${isOpen ? " fm-alert--open" : ""}`}>
              <button
                type="button"
                className="fm-alert__head"
                aria-expanded={isOpen}
                aria-controls={panel}
                onClick={() => setOpen(isOpen ? null : key)}
              >
                <span className="fm-alert__meta">
                  <Lamp tone={verdict.tone} word={verdict.word} />
                  <time dateTime={new Date(a.createdAt).toISOString()}>{when(a.createdAt, props.now)}</time>
                </span>
                <span className="fm-alert__headline">{a.headline}</span>
                <span className="fm-alert__more">
                  {isOpen ? "Close report" : "Read report"}
                  <IconChevron open={isOpen} size={14} />
                </span>
              </button>
              {isOpen ? (
                <div className="fm-report" id={panel}>
                  <p>{a.summary}</p>

                  {a.verification ? (
                    <p className="fm-report__asked">
                      Hilde asked {a.verification.askedMember}. {a.verification.askedMember}{" "}
                      {decisionWords(a.verification.decision)}
                      {a.verification.decidedAfterMs !== undefined
                        ? `, after ${Math.max(1, Math.round(a.verification.decidedAfterMs / 1000))} s`
                        : ""}
                      .
                    </p>
                  ) : null}

                  {a.tactics.length > 0 ? (
                    <>
                      <h3 className="ph-eyebrow">Tactics the caller used</h3>
                      <ul className="fm-report__tactics">
                        {a.tactics.map((t, i) => (
                          <li key={i}>
                            <strong>{t.name}</strong>
                            <span>{t.evidence}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}

                  {a.familyActions.length > 0 ? (
                    <>
                      <h3 className="ph-eyebrow">What the family can do</h3>
                      <ol className="fm-report__actions">
                        {a.familyActions.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ol>
                    </>
                  ) : null}

                  {a.policeDraft ? (
                    <>
                      <h3 className="ph-eyebrow">Draft for the police</h3>
                      <p className="fm-report__draft">{a.policeDraft}</p>
                      <p className="ph-hint">A draft for you to use. Hilde does not file anything herself.</p>
                    </>
                  ) : null}

                  <p className="ph-mono fm-report__foot">
                    call {a.callId} ·{" "}
                    {a.generatedBy === "grok" ? "report written by Grok" : "report from a fixed template, no model"}
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function Family(props: FamilyScreenProps) {
  const { phase, view, armed, deciding, lastDecision, decisionError, connection, actions } = props;

  const pending = phase === "ready" && view?.pending && view.pending.status === "pending" ? view.pending : null;
  const now = useServerNow(view?.serverTime, pending !== null);

  const askRef = useRef<HTMLHeadingElement | null>(null);
  const pendingId = pending?.id;
  useEffect(() => {
    // when Hilde asks, put keyboard and screen reader on the question (never on a button)
    if (pendingId) askRef.current?.focus();
  }, [pendingId]);

  // a scripted stand-in is always labelled, on every screen it appears on
  const simulated = view?.me.simulated ? " · SIMULATED" : "";
  const plate = view ? `Family · ${view.me.name}${simulated}` : "Family phone";

  /* ------------------------------------------------------- not enrolled */

  if (phase === "not_enrolled") {
    return (
      <div className="ph-shell fm-shell">
        <TopStrip plate="Family phone" connection={connection} right={<Lamp tone="off" word="Not enrolled" />} />
        <ConnectionBanner connection={connection} />
        <main className="fm-body">
          <h1 className="fm-title">This phone is not enrolled.</h1>
          <p className="fm-lead">
            Only an enrolled phone can answer for the family. The household owner hands out a one-time invite: scan
            their QR code, or paste the invite code here.
          </p>
          {props.error ? (
            <p className="fm-problem" role="alert">
              <IconWarn size={22} />
              <span>{props.error}</span>
            </p>
          ) : null}
          <InviteForm onEnroll={actions.enroll} label="Enroll this phone" />
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------- enrolling */

  if (phase === "enrolling") {
    return (
      <div className="ph-shell fm-shell">
        <TopStrip plate="Family phone" connection={connection} right={<Lamp tone="amber" word="Enrolling" pulse />} />
        <ConnectionBanner connection={connection} />
        <main className="fm-body" aria-live="polite">
          <h1 className="fm-title">Enrolling this phone.</h1>
          <ol className="fm-progress">
            <li>
              <Spinner />
              <span>
                Making a key on this phone.
                <small>It stays here. It cannot be copied off this phone.</small>
              </span>
            </li>
            <li>
              <Spinner />
              <span>
                Registering it with the household.
                <small>The invite works once, then it is used up.</small>
              </span>
            </li>
          </ol>
          <p className="ph-hint">This takes a few seconds. Keep this page open.</p>
        </main>
      </div>
    );
  }

  /* -------------------------------------------------------------- error */

  if (phase === "error") {
    return (
      <div className="ph-shell fm-shell">
        <TopStrip plate={plate} connection={connection} right={<Lamp tone="red" word="Problem" />} />
        <ConnectionBanner connection={connection} />
        <main className="fm-body" role="alert">
          <h1 className="fm-title">This phone cannot answer for the family right now.</h1>
          <p className="fm-problem">
            <IconWarn size={22} />
            <span>{props.error?.trim() || "The connection to the household failed."}</span>
          </p>
          {view ? (
            <p className="fm-lead">
              Reload the page. If it stays like this, ask the household owner for a new invite. Until then Hilde
              connects nothing in your name.
            </p>
          ) : (
            <>
              <p className="fm-lead">
                Ask the household owner for a new invite and paste the code here. An invite works only once.
              </p>
              <InviteForm onEnroll={actions.enroll} label="Try this invite" />
            </>
          )}
          <button type="button" className="ph-btn ph-btn--wide" onClick={() => window.location.reload()}>
            Reload this page
          </button>
        </main>
      </div>
    );
  }

  /* --------------------------------------------------------- connecting */

  if (phase === "connecting" || !view) {
    return (
      <div className="ph-shell fm-shell">
        <TopStrip plate={plate} connection={connection} right={<Lamp tone="amber" word="Connecting" pulse />} />
        <ConnectionBanner connection={connection} />
        <main className="fm-body" aria-live="polite">
          <h1 className="fm-title">
            {view ? `Connecting to ${possessive(view.household.protectedName)} household.` : "Connecting to the household."}
          </h1>
          <p className="fm-lead fm-lead--row">
            <Spinner />
            <span>This phone is proving that it is the enrolled one.</span>
          </p>
          <p className="ph-hint">
            {view ? `Signed in as ${view.me.name}, ${view.me.relation}. ` : ""}
            Until this phone is connected, Hilde cannot ask you, and she connects nothing without an answer.
          </p>
        </main>
      </div>
    );
  }

  const oma = view.household.protectedName;

  /* ------------------------------------------------------------ PENDING */

  if (pending) {
    const words = claimWording(pending, oma);
    const total = Math.max(1, pending.expiresAt - pending.createdAt);
    const left = Math.max(0, pending.expiresAt - now);
    const timeUp = left <= 0;
    const frozen = deciding !== null || timeUp;
    // a household has at most one active call, so the active call is the one this request belongs to
    const code = view.activeCall?.shortId ?? null;

    return (
      <div className="ph-shell fm-shell fm-shell--asking">
        <ConnectionBanner connection={connection} note="Your answer can only be sent when the connection is back." />
        <main className="fm-ask">
          <div className="fm-ask__head">
            <div className="fm-ask__top">
              <Lamp tone="amber" word="Answer now" pulse big />
              <span className="fm-ask__me">
                {view.me.name}
                {simulated}
                {armed ? "" : " · sound off"}
              </span>
            </div>

            {decisionError ? (
              <p className="fm-ask__error" role="alert">
                <IconWarn size={22} />
                <span>
                  Hilde did not accept that answer: {decisionError} {timeUp ? "" : "Tap your answer again."}
                </span>
              </p>
            ) : null}

            <div className="fm-ask__claim" role="alert">
              <h1 className="fm-ask__title" tabIndex={-1} ref={askRef}>
                <span>Hilde is asking</span> <strong>YOU</strong>
              </h1>
              <p className="fm-ask__sentence">
                {words.lead}
                {words.shout ? (
                  <>
                    {" "}
                    <strong>{words.shout}</strong>
                  </>
                ) : null}
                {words.tail}
              </p>
              {words.extra ? <p className="fm-ask__extra">{words.extra}</p> : null}
            </div>
          </div>

          <button
            type="button"
            className={`ph-btn ph-btn--go fm-answer fm-answer--yes${deciding === "confirm" ? " fm-answer--busy" : ""}`}
            disabled={frozen}
            onClick={() => actions.decide(pending.id, "confirm")}
          >
            {deciding === "confirm" ? <Spinner /> : <IconCheck size={34} />}
            <span className="fm-answer__text">
              <strong>{deciding === "confirm" ? "Signing …" : "That is me."}</strong>
              <span>{deciding === "confirm" ? "Sending: that is me." : "Put me through."}</span>
            </span>
          </button>

          <div className="fm-ask__band">
            <div className="fm-ask__codes">
              <span className="fm-ask__code">{code ? `Call ${code}` : "Call in progress"}</span>
              <span
                className="fm-ask__clock"
                role="timer"
                aria-label={`${Math.ceil(left / 1000)} seconds left to answer`}
              >
                {countdown(left)}
              </span>
            </div>
            <div className="fm-ask__bar" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
            </div>
            <p className="fm-ask__rule">
              {timeUp
                ? "Time is up. Without an answer Hilde does not connect the call."
                : "No answer in time means no connection."}
            </p>
          </div>

          <button
            type="button"
            className={`ph-btn ph-btn--stop fm-answer fm-answer--no${deciding === "deny" ? " fm-answer--busy" : ""}`}
            disabled={frozen}
            onClick={() => actions.decide(pending.id, "deny")}
          >
            {deciding === "deny" ? <Spinner /> : <IconCross size={34} />}
            <span className="fm-answer__text">
              <strong>{deciding === "deny" ? "Signing …" : "Not me."}</strong>
              <span>{deciding === "deny" ? "Sending: not me." : "Block it."}</span>
            </span>
          </button>
        </main>
      </div>
    );
  }

  /* ------------------------------------------------------- ready, calm */

  const call = view.activeCall;
  const decidedCallLive = lastDecision && call && call.shortId === lastDecision.callShortId ? call.state : null;

  let through = "Hilde is putting the call through.";
  if (decidedCallLive === "ringing_oma") through = `${possessive(oma)} phone is ringing.`;
  else if (decidedCallLive === "connected") through = `${oma} is on the call.`;

  return (
    <div className="ph-shell fm-shell">
      <TopStrip plate={plate} connection={connection} />
      <ConnectionBanner connection={connection} note="Hilde cannot ask you until this phone is connected again." />
      <main className="fm-body">
        {decisionError ? (
          <div className="fm-result fm-result--problem" role="alert">
            <Lamp tone="red" word="Answer not accepted" big />
            <h1 className="fm-title">Hilde did not accept your answer.</h1>
            <p className="fm-lead">{decisionError}</p>
            <p className="ph-hint">
              Nothing was connected on your word. If Hilde asks again, answer on this phone. If you are unsure, call{" "}
              {oma} yourself.
            </p>
          </div>
        ) : null}

        {lastDecision ? (
          <div
            className={`fm-result ${lastDecision.decision === "deny" ? "fm-result--blocked" : "fm-result--through"}`}
            role="status"
          >
            {lastDecision.decision === "deny" ? (
              <>
                <Lamp tone="red" word="Blocked" big />
                <h1 className="fm-title">You said: not me.</h1>
                <p className="fm-lead">
                  Hilde ended the call. {possessive(oma)} phone never rang.
                </p>
              </>
            ) : (
              <>
                <Lamp tone="green" word="Confirmed" big />
                <h1 className="fm-title">You confirmed.</h1>
                <p className="fm-lead">{through}</p>
              </>
            )}
            <p className="ph-mono fm-result__proof">
              signed on this phone, bound to call {lastDecision.callShortId}, sig {lastDecision.signaturePrefix}…
              <br />
              {when(lastDecision.at, view.serverTime)}
            </p>
          </div>
        ) : null}

        <div className="fm-duty">
          <p className="ph-eyebrow">
            {view.me.name}, {view.me.relation}
            {simulated}
          </p>
          {lastDecision || decisionError ? (
            <p className="fm-duty__small">On duty for {oma}.</p>
          ) : (
            <h1 className="fm-title fm-title--duty">On duty for {oma}.</h1>
          )}
          {call && !decidedCallLive ? (
            <p className="fm-duty__call" role="status">
              <Lamp tone="amber" word={`Call ${call.shortId}`} pulse />
              <span>{ACTIVE_CALL[call.state]}</span>
            </p>
          ) : null}
        </div>

        {armed ? (
          <p className="fm-armed">
            <IconBell size={24} />
            <span>
              <strong>Ringing is on.</strong> This phone rings and vibrates when Hilde needs you.
            </span>
          </p>
        ) : (
          <div className="fm-arm">
            <button type="button" className="ph-btn ph-btn--go ph-btn--big ph-btn--wide" onClick={actions.arm}>
              <IconBell size={28} />
              Turn on ringing
            </button>
            <p className="ph-hint">Phones only make sound after a tap. Tap once, so this phone can ring when Hilde asks.</p>
          </div>
        )}

        <Alerts alerts={view.alerts} now={view.serverTime} />
      </main>
    </div>
  );
}
