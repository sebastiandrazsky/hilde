import { Fragment, useMemo } from "react";
import { CordRail } from "../design/Cord";
import { cls, useNow } from "../design/useNow";
import "../design/board.css";
import type { StageScreenProps } from "./contracts";
import { CallerPanel, CornerQr, FamilyPanel, IdleBody, State, Strip } from "./stage/parts";
import { BRAIN_WORDS, currentVerification, shownCall, stageStatus } from "./stage/status";
import "./stage/stage.css";

/** "A. B. C." -> ["A.", "B.", "C."], so the sentence breaks between statements and not inside one. */
function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter(Boolean);
}

/**
 * The switchboard, as shown on the projector.
 *
 * Pure: it renders a StageView and nothing else. The only state it keeps is presentation:
 * the cord's animation and a clock for the countdown ring.
 *
 * Full mode is drawn on a 1920 x 1080 board that scales as one piece to whatever screen it gets,
 * so nothing reflows between the laptop and the projector. Compact mode (inside the practice household)
 * keeps the sentence and the cord and drops what the phones next to it already show.
 */
export default function Stage({ view, connection, compact = false }: StageScreenProps) {
  const status = useMemo(() => stageStatus(view), [view]);
  const call = shownCall(view);
  const live = view.activeCall !== null;
  const idle = call === null;
  const pending = call ? currentVerification(call)?.status === "pending" : false;

  // The countdown runs on the server's clock: this device's clock may be minutes off.
  const offset = useMemo(() => view.serverTime - Date.now(), [view.serverTime]);
  const now = useNow(200, pending) + offset;

  const oma = view.household.protectedName;
  const rail = {
    mode: status.cord,
    lamp: status.lamp,
    pulse: status.pulse,
    label: status.cordLabel,
    word: status.lampWord,
    left: (
      <>
        <span className="stg-plate-title">Caller</span>
        <State lamp={status.callerLamp} word={status.callerWord} className="stg-plate-state" />
      </>
    ),
    right: (
      <>
        <span className="stg-plate-title">{oma}</span>
        <State lamp={status.omaLamp} word={status.omaWord} pulse={status.omaPulse} className="stg-plate-state" />
      </>
    ),
  };

  return (
    <div className={cls("stg-frame", compact ? "stg-frame--compact" : "stg-frame--full", "brd-ground")} data-tone={status.tone}>
      <div className={cls("stg", compact ? "stg--compact" : "stg--full", idle && "stg--idle", connection !== "online" && "stg--lost")}>
        <header className="stg-top">
          <div className="stg-brand">
            <span className="stg-wordmark">Hilde</span>
            <span className="stg-topline">
              Switchboard for {oma} · Line {view.household.line}
            </span>
          </div>
          <div className="stg-chips">
            {call && <span className="brd-plate">Call {call.shortId}</span>}
            {call &&
              (call.brain === "scripted" ? (
                <span className="brd-plate brd-plate--sim">{BRAIN_WORDS.scripted}</span>
              ) : (
                <span className="brd-plate">{BRAIN_WORDS[call.brain]}</span>
              ))}
            {!view.voiceReady && (
              <span className="brd-plate stg-chip-voice">
                <i className="brd-lamp brd-lamp--amber" aria-hidden="true" />
                voice engine offline: text calls only
              </span>
            )}
          </div>
        </header>

        <div className="stg-status">
          <div className="stg-status-live" aria-live="polite" aria-atomic="true">
            <h1 className="stg-sentence" key={status.sentence}>
              {sentences(status.sentence).map((part, i) => (
                <Fragment key={i}>
                  <span className="stg-sentence-part">{part}</span>{" "}
                </Fragment>
              ))}
            </h1>
            {idle && !compact && <p className="stg-subsentence">Hilde answers when someone calls {oma}.</p>}
          </div>
          {!live && !idle && !compact && <CornerQr view={view} />}
        </div>

        {compact ? (
          <div className="stg-rail-slot">
            <CordRail key="compact" size="compact" className="stg-rail stg-rail--wide" {...rail} />
            <CordRail key="narrow" size="narrow" className="stg-rail stg-rail--narrow" holdLabel={false} {...rail} />
          </div>
        ) : (
          <CordRail size="full" className="stg-rail" {...rail} />
        )}

        {idle && !compact ? (
          <IdleBody view={view} now={now} />
        ) : (
          <>
            <div className="stg-body">
              <CallerPanel call={call} household={view.household} compact={compact} />
              <FamilyPanel household={view.household} call={call} now={now}>
                <p className="stg-family-rule">A caller who names one of them is checked on that phone, and only that phone.</p>
              </FamilyPanel>
            </div>
            <Strip call={call} maxSteps={compact ? 3 : 7} />
          </>
        )}

        {connection !== "online" && (
          <div className="stg-banner" role="status">
            <i className={cls("brd-lamp", "brd-lamp--amber", connection === "reconnecting" && "brd-lamp--pulse")} aria-hidden="true" />
            <span className="stg-banner-text">
              {connection === "reconnecting" ? "Reconnecting to the switchboard" : "Switchboard offline"}
            </span>
            <span className="stg-banner-note">showing the last known state</span>
          </div>
        )}
      </div>
    </div>
  );
}
