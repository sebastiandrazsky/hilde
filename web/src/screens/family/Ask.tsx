/**
 * Asked: Hilde is holding a caller and asks this phone. The whole screen is the question, the time left and two answers.
 * The orange lives on the status dot and the countdown ring; the canvas stays neutral.
 */
import { useId, type RefObject } from "react";
import { Bell, Check, TriangleAlert, X } from "lucide-react";
import { Countdown, Status } from "../../design/ui";
import type { FamilyView, VerificationView } from "../../../../shared/protocol";
import type { FamilyScreenProps } from "../contracts";
import { Kept } from "./Kept";
import { Shell } from "./Shell";
import { connectionWords, question } from "./words";

/** the ring turns to the danger hue for the last seconds */
const LAST_MS = 5_000;

export function Ask(props: {
  view: FamilyView;
  pending: VerificationView;
  now: number;
  armed: boolean;
  deciding: FamilyScreenProps["deciding"];
  decisionError?: string;
  connection: FamilyScreenProps["connection"];
  actions: FamilyScreenProps["actions"];
  /** the question takes focus when it appears, so a screen reader starts there and never on a button */
  questionRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { view, pending, now, armed, deciding, decisionError, connection, actions } = props;
  const ruleId = useId();
  const standId = useId();

  const q = question(pending, view.household.protectedName);
  const left = Math.max(0, pending.expiresAt - now);
  const timeUp = left <= 0;
  const frozen = deciding !== null || timeUp;
  // a household has at most one active call, so the active call is the one this request belongs to
  const code = view.activeCall?.shortId ?? null;
  const line = connectionWords(connection, true);
  const why = deciding !== null ? standId : ruleId;
  // The status at the top always says where the answer stands. It is a live region, so a change in it is read out.
  const stand =
    deciding === "confirm" ? `Signing your answer: ${q.yes}` : deciding === "deny" ? `Signing your answer: ${q.no}` : timeUp ? "Time is up" : "Hilde is asking you";
  const waiting = deciding !== null || !timeUp;

  const answer = (decision: "confirm" | "deny") => {
    // one answer per request: nothing is sent while one is being signed, or after the time is up
    if (frozen) return;
    actions.decide(pending.id, decision);
  };

  return (
    <Shell
      state="asked"
      bar={
        <>
          <Status tone={waiting ? "ask" : "idle"} live={waiting} className="fm-ask__status">
            <span id={standId}>{stand}</span>
          </Status>
          {view.me.simulated ? <Status>Simulated relative</Status> : null}
        </>
      }
    >
      <main className="fm-main">
        <div className="fm-ask__claim hl-enter" role="alert">
          <h1 className="hl-display fm-ask__question" tabIndex={-1} ref={props.questionRef}>
            <Kept text={q.headline} />
          </h1>
          {q.detail ? <p className="hl-body hl-dim">{q.detail}</p> : null}
        </div>

        {/* everything about answering sits together, in reach of the thumb: the time left, the rule, the two answers */}
        <div className="hl-actions fm-ask__decide">
          <div className="fm-ask__time">
            <span className="fm-ask__ring">
              <Countdown createdAt={pending.createdAt} expiresAt={pending.expiresAt} now={now} size="fill" stroke={6} tone={left <= LAST_MS ? "danger" : "ask"} />
            </span>
            <div className="fm-ask__rule">
              <p className="hl-body" id={ruleId}>
                {timeUp ? "Time is up. Without an answer Hilde does not connect the call." : "No answer in time means no connection."}
              </p>
              <p className="hl-foot hl-dim-2">{code ? `Call ${code}` : "Call in progress"}</p>
            </div>
          </div>

          {connection !== "online" ? (
            <Status tone={line.tone} live={line.live}>
              {line.text}
            </Status>
          ) : null}

          {decisionError ? (
            <p className="fm-note" role="alert">
              <TriangleAlert className="fm-note__icon" size={18} strokeWidth={2} aria-hidden="true" />
              <span>
                Hilde did not accept that answer. {decisionError}
                {timeUp ? "" : " Tap your answer again."}
              </span>
            </p>
          ) : null}

          <button
            type="button"
            className="btn hl-btn hl-btn--xl hl-btn--block fm-answer"
            aria-busy={deciding === "confirm" ? true : undefined}
            aria-disabled={frozen ? true : undefined}
            aria-describedby={frozen ? why : undefined}
            onClick={() => answer("confirm")}
          >
            {deciding === "confirm" ? (
              <span className="btn__spinner" aria-hidden="true" />
            ) : (
              <Check className="fm-answer__yes" size={24} strokeWidth={2} aria-hidden="true" />
            )}
            {deciding === "confirm" ? "Signing…" : q.yes}
          </button>

          <button
            type="button"
            className="btn hl-btn hl-btn--primary hl-btn--xl hl-btn--block fm-answer"
            aria-busy={deciding === "deny" ? true : undefined}
            aria-disabled={frozen ? true : undefined}
            aria-describedby={frozen ? why : undefined}
            onClick={() => answer("deny")}
          >
            {deciding === "deny" ? <span className="btn__spinner" aria-hidden="true" /> : <X size={24} strokeWidth={2} aria-hidden="true" />}
            {deciding === "deny" ? "Signing…" : q.no}
          </button>

          {armed ? null : (
            <div className="fm-ask__ringing">
              <Status>Ringing is off</Status>
              <button type="button" className="btn hl-btn hl-btn--text" onClick={actions.arm}>
                <Bell size={18} strokeWidth={2} aria-hidden="true" />
                Turn On Ringing
              </button>
            </div>
          )}
        </div>
      </main>
    </Shell>
  );
}
