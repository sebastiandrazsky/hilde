/**
 * Oma's phone. One idea: all quiet.
 *
 * One sentence in very large type, German first with the English line under it, one status line and at most
 * one large action. She never has to decide anything about a stranger: unknown callers stay with Hilde, and
 * the phone rings only for a relative who confirmed on their own phone.
 *
 * Pure: props in, callbacks out. Built from the Hilde primitives (design/ui.css); Oma.css only arranges them
 * (prefix om-).
 */
import "./Oma.css";
import { Bell, Check, Phone, PhoneOff } from "lucide-react";
import { useId, useRef } from "react";
import { Status, Wordmark } from "../design/ui";
import type { OmaScreenProps } from "./contracts";
import { useRingBeat } from "./oma/useRingBeat";
import { confirmedByStandIn, connectionWords, fullStop, saidByCaller, twoLanguages, words } from "./oma/words";
import { clock } from "./phone/text";

/** A round mark next to a word: the check of a confirmation in the safe hue, or a neutral note. */
function Seal({ tone }: { tone: "safe" | "idle" }) {
  return (
    <span className="om-seal" data-tone={tone} aria-hidden="true">
      {tone === "safe" ? <Check size={16} strokeWidth={2} absoluteStrokeWidth /> : <PhoneOff size={14} strokeWidth={2} absoluteStrokeWidth />}
    </span>
  );
}

function Time({ at }: { at: number }) {
  return (
    <time className="hl-row__trail hl-num" dateTime={new Date(at).toISOString()}>
      {clock(at)} Uhr
    </time>
  );
}

export default function Oma({ view, armed, connection, actions }: OmaScreenProps) {
  const online = connection === "online";
  const call = view?.call;
  const ringing = view?.status === "ringing" && call ? call : null;
  const inCall = view?.status === "in_call" && call ? call : null;
  /** the call whose confirmation is on screen */
  const confirmed = ringing ?? inCall;
  const calm = view !== null && (view.status === "quiet" || view.status === "hilde_on_call");
  const notice = calm ? view?.lastNotice : undefined;
  const latest = calm ? [...(view?.messages ?? [])].sort((a, b) => b.at - a.at).slice(0, 3) : [];

  // "Hilde passt auf" is only said while this phone can reach her (a short reconnect does not take it back)
  const w = words(view, connection !== "offline");
  const how = confirmed ? twoLanguages(confirmed.verifiedHow) : null;
  const did = notice ? twoLanguages(notice.text) : null;
  const line = connectionWords(connection, view !== null);
  const busy = connection === "reconnecting" || (online && view?.status === "hilde_on_call");
  const standIn = confirmed !== null && confirmedByStandIn(view);
  const beat = useRingBeat(ringing !== null);
  const whyId = useId();
  const messagesId = useId();

  // Motion reports a change in the call, never the first paint.
  const scene = `${view?.status ?? "waiting"}:${call?.id ?? ""}`;
  const seen = useRef({ scene, changed: false });
  if (seen.current.scene !== scene) seen.current = { scene, changed: true };
  const arrived = seen.current.changed;

  return (
    <div className="hl-phone om" data-status={view?.status ?? "waiting"} data-connection={connection} lang="de">
      <div className="om-page">
        <header className="hl-bar">
          <Wordmark />
          {/* the call code: how anyone sees that the confirmation below belongs to this call */}
          {confirmed ? <span className="om-code hl-foot hl-dim-2 hl-num">Anruf {confirmed.shortId}</span> : null}
        </header>

        <main className="om-body">
          {/* the live region stays; its content is replaced when the call moves on */}
          <div className="om-say" role="status" aria-live="polite">
            <div key={scene} className={arrived ? "om-say__in hl-enter" : "om-say__in"}>
              <h1 className="hl-display om-headline">
                <span>{w.de}</span>
                {w.de2 ? (
                  <>
                    {" "}
                    <span className="hl-dim">{w.de2}</span>
                  </>
                ) : null}
              </h1>
              <p className="om-en hl-dim-2" lang="en">
                {w.en}
              </p>

              {confirmed && how ? (
                <p className="om-verified">
                  <Seal tone="safe" />
                  <span className="om-verified__text">
                    <span className="hl-headline">{how.de}</span>
                    {how.en ? (
                      <>
                        {" "}
                        <span className="hl-sub hl-dim-2" lang="en">
                          {how.en}
                        </span>
                      </>
                    ) : null}
                  </span>
                </p>
              ) : null}
            </div>
          </div>

          {standIn ? (
            <Status className="om-status">
              <span>Simulierter Angehöriger</span>{" "}
              <span className="om-status__en" lang="en">
                Simulated relative
              </span>
            </Status>
          ) : null}

          {/* The line to Hilde. While a relative rings or talks it is only shown when it is broken. */}
          <Status tone={line.tone} live={busy} className={confirmed && online ? "hl-sr" : "om-status"}>
            <span>{line.de}</span>
            {line.en ? (
              <>
                {" "}
                <span className="om-status__en" lang="en">
                  {line.en}
                </span>
              </>
            ) : null}
          </Status>

          {notice || latest.length > 0 ? (
            <div className="om-log">
              {notice && did ? (
                <section aria-label="Der letzte Anruf">
                  <div className="hl-group">
                    <div className="hl-row om-row">
                      <Seal tone={notice.tone === "good" ? "safe" : "idle"} />
                      <div className="hl-row__main">
                        <p className="om-row__head">
                          <span className="om-row__who hl-headline">{notice.tone === "good" ? "Gut ausgegangen" : "Bitte beachten"}</span>
                          <Time at={notice.at} />
                        </p>
                        <p className="hl-row__title om-row__text">{did.de}</p>
                        {did.en ? (
                          <p className="hl-row__note om-row__text" lang="en">
                            {did.en}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}

              {latest.length > 0 ? (
                <section aria-labelledby={messagesId}>
                  <h2 className="hl-group-title om-title" id={messagesId}>
                    <span>Nachrichten für Sie</span>{" "}
                    <span className="om-title__en" lang="en">
                      Messages
                    </span>
                  </h2>
                  <ul className="hl-group om-list">
                    {latest.map((m, i) => {
                      const who = twoLanguages(m.from);
                      const said = saidByCaller(m.text);
                      const en = [who.en ? fullStop(who.en) : "", said?.gaveName ? `Gave the name ${said.gaveName}.` : ""].filter(Boolean).join(" ");
                      return (
                        <li className="hl-row om-row" key={`${m.at}-${i}`}>
                          <div className="hl-row__main">
                            <p className="om-row__head">
                              <span className="om-row__who hl-headline">{who.de}</span>
                              <Time at={m.at} />
                            </p>
                            <p className="hl-row__title om-row__text">{said ? `„${said.quote}“` : m.text}</p>
                            {/* the name stays a claim inside a sentence, never a sender line of its own */}
                            {said?.gaveName ? <p className="hl-row__title om-row__text hl-dim">Nennt sich {said.gaveName}.</p> : null}
                            {en ? (
                              <p className="hl-row__note om-row__text" lang="en">
                                {en}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {/* a name is what the caller said, never something Hilde checked */}
                  <p className="hl-group-note om-note">
                    <span>Namen laut Anrufer, nicht geprüft.</span>{" "}
                    <span lang="en">Names as the callers gave them, not checked.</span>
                  </p>
                </section>
              ) : null}
            </div>
          ) : null}
        </main>

        {ringing ? (
          <footer className="om-actions">
            <div className={arrived ? "hl-pop" : undefined}>
              <button type="button" className="btn hl-btn hl-btn--block om-big om-answer" onClick={() => actions.answer(ringing.id)}>
                {/* the handset moves once per ring of the bell */}
                <Phone key={beat} className="sfx sfx-wiggle-clockwise" size={32} strokeWidth={1.75} aria-hidden="true" />
                <span className="om-big__label">
                  <span>Abheben</span>{" "}
                  <span className="om-big__en" lang="en">
                    Answer
                  </span>
                </span>
              </button>
            </div>
            <button type="button" className="btn hl-btn hl-btn--text hl-btn--block om-later" onClick={() => actions.hangup(ringing.id)}>
              <span>Nicht jetzt</span>{" "}
              <span className="om-later__en" lang="en">
                Not Now
              </span>
            </button>
          </footer>
        ) : null}

        {inCall ? (
          <footer className="om-actions om-actions--end">
            <button type="button" className="btn om-end" onClick={() => actions.hangup(inCall.id)}>
              <span className="om-end__disc" aria-hidden="true">
                <PhoneOff size={36} strokeWidth={1.75} />
              </span>
              <span className="om-end__label">
                <span>Auflegen</span>{" "}
                <span className="om-end__en" lang="en">
                  Hang Up
                </span>
              </span>
            </button>
          </footer>
        ) : null}

        {!ringing && !inCall && !armed ? (
          <footer className="om-actions">
            <p className="om-why" id={whyId}>
              <span>Einmal tippen, dann kann es klingeln.</span>{" "}
              <span className="hl-sub hl-dim-2" lang="en">
                Tap once, then it can ring.
              </span>
            </p>
            <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block om-big" aria-describedby={whyId} onClick={actions.arm}>
              <Bell size={32} strokeWidth={1.75} aria-hidden="true" />
              <span className="om-big__label">
                <span>Klingeln einschalten</span>{" "}
                <span className="om-big__en" lang="en">
                  Turn On Ringing
                </span>
              </span>
            </button>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
