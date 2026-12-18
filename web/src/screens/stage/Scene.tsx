/**
 * The line, as the room sees it.
 *
 * Three stations on one line: the caller, Hilde, the protected phone. A fourth hangs below Hilde on its own
 * channel: the relative's enrolled phone. The picture has five positions, one per fact of the call:
 *
 *   parked    nobody is calling
 *   loose     caller and Hilde are talking; the way on to the protected phone is not open
 *   hold      the caller waits; Hilde's question travels down the side channel to the relative's phone
 *   dropped   the relative said no (or nobody answered): the line parts and falls back to the caller
 *   plugged   the relative said yes: the line runs through to the protected phone
 *
 * Pure presentation of a StageView. The only motion with no server event behind it is the tremble of the
 * line while somebody is speaking (the stage receives the transcript, not audio levels).
 */
import { Check, Clock, Phone, PhoneIncoming, Smartphone, User, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CallView, HouseholdPublic, VerificationView } from "../../../../shared/protocol";
import { Countdown, Mark, type Tone } from "../../design/ui";
import { cls } from "../../design/useNow";
import { proofParts, type LampColor, type StageStatus } from "./status";

/** Where things sit. Two drawings of the same picture: wide for a board, tall for a phone-width column. */
interface Geometry {
  w: number;
  h: number;
  /** the call line */
  y: number;
  caller: number;
  hilde: number;
  oma: number;
  r: number;
  /** the relative's phone, below Hilde */
  fy: number;
  fr: number;
}
const WIDE: Geometry = { w: 1200, h: 280, y: 112, caller: 132, hilde: 600, oma: 1068, r: 40, fy: 230, fr: 36 };
const TALL: Geometry = { w: 600, h: 380, y: 128, caller: 74, hilde: 300, oma: 526, r: 44, fy: 300, fr: 40 };

const LAMP_TONE: Record<LampColor, Tone | "on"> = { off: "idle", paper: "on", amber: "ask", green: "safe", red: "danger" };

function pct(n: number, of: number): string {
  return `${(n / of) * 100}%`;
}

/** true while the element is narrower than `below` px */
function useNarrow(below: number): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < below));
    ro.observe(el);
    setNarrow(el.clientWidth < below);
    return () => ro.disconnect();
  }, [below]);
  return [ref, narrow];
}

/** Who is speaking right now, read from the transcript: an unfinished line, or one that ended a moment ago. */
function speaker(call: CallView | null, now: number): "caller" | "hilde" | "oma" | null {
  if (!call || call.state === "ended") return null;
  const last = call.transcript[call.transcript.length - 1];
  if (!last) return null;
  if (!last.final) return last.who;
  return now - last.at < 1400 ? last.who : null;
}

/** A string held at both ends that trembles while `active`. Writes the path directly, no React render per frame. */
function useTremble(x1: number, x2: number, y: number, active: boolean, maxAmp: number) {
  const ref = useRef<SVGPathElement | null>(null);
  const on = useRef(active);
  on.current = active;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const flat = `M${x1} ${y}L${x2} ${y}`;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.setAttribute("d", flat);
      return;
    }
    let raf = 0;
    let amp = 0;
    const t0 = performance.now();
    const N = 64;
    const tick = (now: number) => {
      const want = on.current ? 1 : 0;
      amp += (want - amp) * (want > amp ? 0.2 : 0.06);
      if (amp < 0.004) {
        el.setAttribute("d", flat);
      } else {
        const t = (now - t0) / 1000;
        // speech is uneven: let the height wander instead of holding one level
        const swell = 0.55 + 0.45 * Math.sin(t * 5.1) * Math.sin(t * 1.7 + 1);
        let d = "";
        for (let i = 0; i <= N; i++) {
          const u = i / N;
          const env = Math.sin(Math.PI * u) ** 2;
          const w = Math.sin(2 * Math.PI * (u * 3.2 - t * 1.1)) * 0.6 + Math.sin(2 * Math.PI * (u * 7.4 + t * 1.6)) * 0.4;
          d += `${i === 0 ? "M" : "L"}${(x1 + (x2 - x1) * u).toFixed(1)} ${(y + w * env * amp * swell * maxAmp).toFixed(2)}`;
        }
        el.setAttribute("d", d);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [x1, x2, y, maxAmp]);
  return ref;
}

interface StationProps {
  g: Geometry;
  x: number;
  y: number;
  r: number;
  tone: Tone | "on";
  name: string;
  word: string;
  note?: string;
  ringing?: boolean;
  className?: string;
  children: React.ReactNode;
}

function Station({ g, x, y, r, tone, name, word, note, ringing, className, children }: StationProps) {
  return (
    <div className={cls("scn-st", className)} data-tone={tone} style={{ insetInlineStart: pct(x, g.w), insetBlockStart: pct(y, g.h), inlineSize: pct(r * 2, g.w) }}>
      <div className="scn-st__disc">
        {ringing ? <span className="scn-st__ripple" aria-hidden="true" /> : null}
        {children}
      </div>
      <div className="scn-st__label">
        <span className="scn-st__name">{name}</span>
        <span className="scn-st__word">{word}</span>
      </div>
      {note ? <p className="scn-st__below">{note}</p> : null}
    </div>
  );
}

export interface SceneProps {
  status: StageStatus;
  call: CallView | null;
  household: HouseholdPublic;
  verification: VerificationView | null;
  /** the server's clock, for the countdown */
  now: number;
  className?: string;
}

export function Scene({ status, call, household, verification, now, className }: SceneProps) {
  const mode = status.cord;
  const talking = speaker(call, now);
  const [box, narrow] = useNarrow(560);
  const g = narrow ? TALL : WIDE;
  const CX = g;
  const Y = g.y;
  const R = g.r;
  const FY = g.fy;
  const FR = g.fr;
  const amp = narrow ? 13 : 15;
  const callerSide = useTremble(g.caller + R, g.hilde - R, Y, (mode === "loose" || mode === "plugged") && (talking === "caller" || talking === "hilde"), amp);
  const omaSide = useTremble(g.hilde + R, g.oma - R, Y, mode === "plugged" && call?.state === "connected" && talking !== null, amp);

  const v = verification;
  const asked = v !== null && v.status !== "superseded";
  const vTone: Tone = !v ? "idle" : v.status === "pending" ? "ask" : v.status === "confirmed" ? "safe" : "danger";
  const vWord = !v
    ? ""
    : v.status === "pending"
      ? v.delivered
        ? "is being asked"
        : "reaching the phone"
      : v.status === "confirmed"
        ? "answered: that is me"
        : v.status === "denied"
          ? "answered: not me"
          : "did not answer in time";
  const proof = v && call && (v.status === "confirmed" || v.status === "denied") ? proofParts(v, call).join(" ") : undefined;

  // Orange belongs to the question and the phone it goes to. Red belongs to the caller from the moment he asks
  // for money, while Hilde screens and while he waits on hold: that is the picture of a shock call.
  // The server's own word rules count too: they hear "20,000 euros" before the model has written its report.
  const wantsMoney = call !== null && (call.state === "screening" || call.state === "verifying") && (call.claim?.asksForMoney === true || call.signals.some((x) => x.kind === "money"));
  const callerTone = wantsMoney ? "danger" : mode === "hold" ? "on" : LAMP_TONE[status.callerLamp];
  // When the line parts, the red belongs to the caller and to the relative's "no". Hilde did her job and the
  // protected phone is what stayed safe: it never rang.
  const parted = mode === "dropped" && call !== null && !call.message;
  const hildeTone = parted ? "on" : LAMP_TONE[status.lamp];
  const omaTone = parted ? "safe" : LAMP_TONE[status.omaLamp];
  // two lines under the caller: the number shown, then what it is worth
  const callerId = call?.callerId ? `${call.callerId}\na number proves nothing` : undefined;

  return (
    <div ref={box} className={cls("scn", narrow && "scn--tall", className)} data-mode={mode} data-ver={v ? v.status : "none"} role="img" aria-label={status.cordLabel}>
      <svg className="scn-lines" viewBox={`0 0 ${g.w} ${g.h}`} aria-hidden="true">
        {/* the way on to the protected phone: closed until a relative opens it */}
        <path className="scn-track" d={`M${CX.hilde + R} ${Y}L${CX.oma - R} ${Y}`} pathLength={100} />
        <path ref={omaSide} className="scn-through" d={`M${CX.hilde + R} ${Y}L${CX.oma - R} ${Y}`} pathLength={100} />
        {/* caller to Hilde */}
        <path ref={callerSide} className="scn-call" d={`M${CX.caller + R} ${Y}L${CX.hilde - R} ${Y}`} pathLength={100} />
        {/* where the line parted */}
        <g className="scn-cut" transform={`translate(${CX.caller + R + (CX.hilde - CX.caller - 2 * R) * 0.46} ${Y})`}>
          <path d="M-9 -9L9 9M9 -9L-9 9" />
        </g>
        {/* the side channel: Hilde to the relative's own phone */}
        {asked ? (
          <>
            <path className="scn-side" d={`M${CX.hilde} ${Y + R}L${CX.hilde} ${FY - FR}`} pathLength={100} />
            {v?.status === "pending" ? <circle className="scn-side-dot" r="5" cx={CX.hilde} cy={Y + R} /> : null}
          </>
        ) : null}
      </svg>

      <Station g={g} x={CX.caller} y={Y} r={R} tone={callerTone} name="Caller" word={status.callerWord} note={callerId} className="scn-st--caller">
        <PhoneIncoming strokeWidth={1.75} aria-hidden="true" />
      </Station>

      <Station g={g} x={CX.hilde} y={Y} r={R} tone={hildeTone} name="Hilde" word={parted ? "Ended the call" : status.lampWord} className="scn-st--hilde">
        <Mark />
      </Station>

      <Station g={g} x={CX.oma} y={Y} r={R} tone={omaTone} name={household.protectedName} word={status.omaWord} ringing={status.omaPulse} className="scn-st--oma">
        {call?.state === "connected" ? <Phone strokeWidth={1.75} aria-hidden="true" /> : <User strokeWidth={1.75} aria-hidden="true" />}
      </Station>

      {asked && v ? (
        <div
          key={v.id}
          className="scn-st scn-st--family"
          data-tone={vTone}
          style={{ insetInlineStart: pct(CX.hilde, g.w), insetBlockStart: pct(FY, g.h), inlineSize: pct(FR * 2, g.w) }}
        >
          <div className="scn-st__disc">
            {v.status === "pending" ? (
              <span className="scn-st__count">
                <Countdown createdAt={v.createdAt} expiresAt={v.expiresAt} now={now} size="fill" stroke={7} tone={v.expiresAt - now < 5000 ? "danger" : "ask"} />
              </span>
            ) : v.status === "confirmed" ? (
              <Check key="yes" className="scn-mark" strokeWidth={2.5} aria-hidden="true" />
            ) : v.status === "denied" ? (
              <X key="no" className="scn-mark" strokeWidth={2.5} aria-hidden="true" />
            ) : (
              <Clock key="late" className="scn-mark" strokeWidth={2} aria-hidden="true" />
            )}
          </div>
          <div className="scn-st__label">
            <span className="scn-st__name">
              <Smartphone strokeWidth={2} aria-hidden="true" />
              {v.memberName}'s own phone
            </span>
            <span className="scn-st__word">{vWord}</span>
            {proof ? <span className="scn-st__note">{proof}</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
