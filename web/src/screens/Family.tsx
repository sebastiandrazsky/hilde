/**
 * The relative's phone. One idea: is this you?
 *
 * Quiet until Hilde asks. Then the question takes the whole screen: the claim in the reader's terms, the time left
 * as a ring, and two answers of the same size. The answer is signed on this phone and bound to one call; the call
 * code stays visible wherever a decision is shown.
 *
 * Pure: props in, callbacks out. Built from design/ui; Family.css (prefix fm-) only arranges.
 */
import "./Family.css";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Bell, Check, RotateCw, Smartphone, TriangleAlert, X } from "lucide-react";
import type { FamilyView } from "../../../shared/protocol";
import { Status } from "../design/ui";
import type { FamilyScreenProps } from "./contracts";
import { Alerts } from "./family/Alerts";
import { Ask } from "./family/Ask";
import { Enroll } from "./family/Enroll";
import { Kept } from "./family/Kept";
import { Shell } from "./family/Shell";
import { callWords, capital, connectionWords, tie } from "./family/words";
import { possessive, when } from "./phone/text";
import { useServerNow } from "./phone/useNow";

type LastDecision = NonNullable<FamilyScreenProps["lastDecision"]>;

/** "Signed on this phone, bound to call A7F3, 13:57." The proof that an answer belongs to one call. */
function proof(last: LastDecision, serverTime: number): string {
  const call = last.callShortId ? `call ${last.callShortId}` : "this one call";
  return `Signed on this phone, bound to ${call}, ${when(last.at, serverTime)}.`;
}

/** The proof as one quiet line. The start of the signature is kept as its tooltip, not as text to read. */
function Proof({ last, serverTime }: { last: LastDecision; serverTime: number }) {
  return (
    <p className="hl-foot hl-dim-2" title={last.signaturePrefix ? `Signature ${last.signaturePrefix}…` : undefined}>
      {proof(last, serverTime)}
    </p>
  );
}

/** A result arrives on an icon tile with one spring, then a two-tone headline: what happened, and what it meant. */
function Result(props: { tone: "safe" | "danger"; icon: ReactNode; first: string; second: string; role: "status" | "alert"; children: ReactNode }) {
  return (
    <section className="fm-result" role={props.role}>
      <span className="hl-tile hl-pop" data-tone={props.tone}>
        {props.icon}
      </span>
      <h1 className="hl-display">
        {props.first}{" "}
        <span className="hl-dim fm-result__second">
          <Kept text={props.second} />
        </span>
      </h1>
      {props.children}
    </section>
  );
}

function Ready(props: { view: FamilyView } & Pick<FamilyScreenProps, "armed" | "lastDecision" | "decisionError" | "connection" | "actions">) {
  const { view, armed, lastDecision, decisionError, connection, actions } = props;
  const whyId = useId();
  const oma = view.household.protectedName;
  const call = view.activeCall;
  const decidedCallLive = lastDecision && call && call.shortId === lastDecision.callShortId ? call.state : null;

  let through = "Hilde is putting the call through.";
  if (decidedCallLive === "ringing_oma") through = `${tie(possessive(oma))} phone is ringing.`;
  else if (decidedCallLive === "connected") through = `${tie(oma)} is on the call.`;

  const answered = Boolean(lastDecision || decisionError);
  const line = connectionWords(connection, false);
  const other = call && !decidedCallLive ? callWords(call.state, oma) : null;
  const duty = `This phone confirms calls for ${tie(oma)}.`;
  // after an answer the report is the news: it stands directly under the verdict and the phone's settings follow
  const reportFirst = answered && view.alerts.length > 0;

  return (
    <Shell state={answered ? "answered" : "ready"}>
      <main className="fm-main">
        {decisionError ? (
          <Result tone="danger" icon={<TriangleAlert size={30} strokeWidth={1.75} aria-hidden="true" />} first="Answer not accepted." second="Nothing was connected." role="alert">
            <p className="hl-body">{decisionError}</p>
            <p className="hl-foot hl-dim-2">
              If Hilde asks again, answer on this phone. If you are unsure, call {oma} yourself.
            </p>
          </Result>
        ) : null}

        {lastDecision && !decisionError ? (
          lastDecision.decision === "deny" ? (
            <Result tone="danger" icon={<X size={30} strokeWidth={1.75} aria-hidden="true" />} first="Blocked." second={`${tie(possessive(oma))} phone never rang.`} role="status">
              <Proof last={lastDecision} serverTime={view.serverTime} />
            </Result>
          ) : (
            <Result tone="safe" icon={<Check size={30} strokeWidth={1.75} aria-hidden="true" />} first="Confirmed." second={through} role="status">
              <Proof last={lastDecision} serverTime={view.serverTime} />
            </Result>
          )
        ) : null}

        {reportFirst ? <Alerts alerts={view.alerts} now={view.serverTime} /> : null}

        <section className="fm-home">
          <div className="fm-duty">
            {answered ? (
              <h2 className="hl-title-2">
                <Kept text={duty} />
              </h2>
            ) : (
              <h1 className="hl-display">
                <Kept text={duty} />
              </h1>
            )}
            <div className="fm-lines">
              <Status tone={line.tone} live={line.live}>
                {line.text}
              </Status>
              {other && call ? (
                <Status tone={other.tone} live={other.live}>
                  Call {call.shortId}. {other.text}
                </Status>
              ) : null}
              {lastDecision && decisionError ? (
                // an earlier answer that was accepted stays on record under the one that was not; a record, so no hue
                <Status>
                  Earlier answer: {lastDecision.decision === "deny" ? "blocked" : "confirmed"}. {proof(lastDecision, view.serverTime)}
                </Status>
              ) : null}
            </div>
          </div>

          <div className="fm-phone">
            <div className="hl-group">
              <div className="hl-row">
                <div className="hl-row__main">
                  <div className="hl-row__title">{view.me.name}</div>
                  <div className="hl-row__note">{capital(view.me.relation)}</div>
                </div>
                {view.me.simulated ? <Status className="hl-row__trail">Simulated</Status> : null}
              </div>
              <div className="hl-row">
                <div className="hl-row__main">
                  <div className="hl-row__title">Ringing</div>
                  <div className="hl-row__note" id={whyId}>
                    {armed ? "Rings when Hilde asks. Keep this page open." : "Phones only make sound after a tap."}
                  </div>
                </div>
                <Status tone={armed ? "safe" : "idle"} className="hl-row__trail">
                  {armed ? "On" : "Off"}
                </Status>
              </div>
            </div>
            {armed ? null : (
              <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" aria-describedby={whyId} onClick={actions.arm}>
                <Bell size={20} strokeWidth={2} aria-hidden="true" />
                Turn On Ringing
              </button>
            )}
          </div>
        </section>

        {reportFirst ? null : <Alerts alerts={view.alerts} now={view.serverTime} />}
      </main>
    </Shell>
  );
}

export default function Family(props: FamilyScreenProps) {
  const { phase, view, armed, deciding, lastDecision, decisionError, connection, actions } = props;

  const pending = phase === "ready" && view?.pending && view.pending.status === "pending" ? view.pending : null;
  const now = useServerNow(view?.serverTime, pending !== null);

  const questionRef = useRef<HTMLHeadingElement | null>(null);
  const pendingId = pending?.id;
  useEffect(() => {
    // when Hilde asks, put keyboard and screen reader on the question (never on a button)
    if (pendingId) questionRef.current?.focus();
  }, [pendingId]);

  /* not part of the household yet: add this phone, watch it being added, or try another invite */
  if (phase === "not_enrolled" || phase === "enrolling" || (phase === "error" && !view)) {
    return <Enroll phase={phase} error={props.error} connection={connection} onEnroll={actions.enroll} />;
  }

  /* the household knows this phone, but it cannot answer right now */
  if (phase === "error") {
    return (
      <Shell state="error">
        <main className="fm-main">
          <div className="fm-intro" role="alert">
            <span className="hl-tile">
              <Smartphone size={30} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="hl-title">This phone cannot confirm calls right now</h1>
            <Status tone="danger">{props.error?.trim() || "The connection to the household failed."}</Status>
            <p className="hl-body hl-dim">
              Reload the page. If it stays like this, ask the household owner for a new invite. Until then Hilde connects nothing in your name.
            </p>
          </div>
          <div className="hl-actions">
            <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" onClick={() => window.location.reload()}>
              <RotateCw size={20} strokeWidth={2} aria-hidden="true" />
              Reload Page
            </button>
          </div>
        </main>
      </Shell>
    );
  }

  if (phase === "connecting" || !view) {
    return (
      <Shell state="connecting">
        <main className="fm-main" aria-live="polite">
          <div className="fm-intro">
            <span className="hl-tile">
              <Smartphone size={30} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="hl-title">
              <Kept text={view ? `Connecting to ${tie(possessive(view.household.protectedName))} household` : "Connecting to the household"} />
            </h1>
            {connection === "offline" ? (
              <Status tone="danger">No connection. Check the Wi-Fi. This page reconnects by itself.</Status>
            ) : (
              <Status live>This phone is proving that it is the one the household added.</Status>
            )}
            <p className="hl-body hl-dim">
              {view ? `Signed in as ${view.me.name}, ${view.me.relation}. ` : ""}
              Until this phone is connected, Hilde cannot ask you, and connects nothing without an answer.
            </p>
          </div>
        </main>
      </Shell>
    );
  }

  if (pending) {
    return (
      <Ask
        view={view}
        pending={pending}
        now={now}
        armed={armed}
        deciding={deciding}
        decisionError={decisionError}
        connection={connection}
        actions={actions}
        questionRef={questionRef}
      />
    );
  }

  return <Ready view={view} armed={armed} lastDecision={lastDecision} decisionError={decisionError} connection={connection} actions={actions} />;
}
