/**
 * Oma's phone. The calmest screen of the product: one sentence, very large, German first,
 * English smaller underneath. At most one big button.
 * Pure: props in, callbacks out. Styles: Oma.css (prefix om-) and phone/phone.css (prefix ph-).
 */
// phone.css first: the screen's own rules must come later in the cascade
import "./phone/phone.css";
import "./Oma.css";
import type { OmaView } from "../../../shared/protocol";
import type { OmaScreenProps } from "./contracts";
import { ConnectionBanner, IconBell, IconCheck, IconHandset, IconWarn, Lamp, TopStrip, type LampTone } from "./phone/parts";
import { clock, relationDe, relationEn } from "./phone/text";

interface Words {
  tone: LampTone;
  lamp: string;
  pulse: boolean;
  de: string;
  en: string;
}

function words(view: OmaView | null): Words {
  if (!view) {
    return { tone: "amber", lamp: "Einen Moment", pulse: true, de: "Einen Moment bitte.", en: "One moment, please." };
  }
  const name = view.call?.verifiedName ?? "";
  switch (view.status) {
    case "quiet":
      return { tone: "green", lamp: "Ruhig", pulse: false, de: "Alles ruhig.", en: "Everything is quiet." };
    case "hilde_on_call":
      return {
        tone: "amber",
        lamp: "Hilde telefoniert",
        pulse: true,
        de: "Hilde nimmt gerade einen Anruf für Sie entgegen. Sie müssen nichts tun.",
        en: "Hilde is taking a call for you. You do not need to do anything.",
      };
    case "ringing":
      return name
        ? { tone: "green", lamp: "Es klingelt", pulse: true, de: `${name} ruft an.`, en: `${name} is calling.` }
        : { tone: "green", lamp: "Es klingelt", pulse: true, de: "Ein Anruf für Sie.", en: "A call for you." };
    case "in_call":
      return name
        ? {
            tone: "green",
            lamp: "Im Gespräch",
            pulse: false,
            de: `Sie sprechen mit ${name}.`,
            en: `You are talking to ${name}.`,
          }
        : { tone: "green", lamp: "Im Gespräch", pulse: false, de: "Sie telefonieren.", en: "You are on a call." };
  }
}

export default function Oma(props: OmaScreenProps) {
  const { view, armed, connection, actions } = props;
  const w = words(view);
  const call = view?.call;
  const ringing = view?.status === "ringing" && call;
  const inCall = view?.status === "in_call" && call;
  const calm = view !== null && (view.status === "quiet" || view.status === "hilde_on_call");
  const notice = calm ? view?.lastNotice : undefined;
  const messages = calm ? (view?.messages ?? []) : [];
  const latest = [...messages].sort((a, b) => b.at - a.at).slice(0, 3);
  const relDe = call ? relationDe(call.relation) : null;
  const relEn = call ? relationEn(call.relation) : null;

  return (
    <div className={`ph-shell om-shell om-shell--${view?.status ?? "waiting"}`}>
      <TopStrip plate="Hilde" connection={connection} lang="de" />
      <ConnectionBanner connection={connection} lang="de" />

      <main className="om-main">
        <div className="om-say" role="status" aria-live="polite">
          <Lamp tone={w.tone} word={w.lamp} pulse={w.pulse} big />
          <h1 className="om-de" lang="de">
            {w.de}
          </h1>
          <p className="om-en" lang="en">
            {w.en}
          </p>

          {(ringing || inCall) && call ? (
            <p className="om-verified">
              <span className="om-verified__mark" aria-hidden="true">
                <IconCheck size={22} />
              </span>
              <span>
                <strong lang="de">{call.verifiedHow}</strong>
                {relDe ? (
                  <small>
                    <span lang="de">{relDe}</span>
                    {relEn ? <span lang="en"> · {relEn}</span> : null}
                  </small>
                ) : null}
              </span>
            </p>
          ) : null}
        </div>

        {notice ? (
          <div className={`om-notice om-notice--${notice.tone}`}>
            <p className="om-notice__head">
              <span className="om-notice__mark" aria-hidden="true">
                {notice.tone === "good" ? <IconCheck size={20} /> : <IconWarn size={20} />}
              </span>
              <span lang="de">{notice.tone === "good" ? "Gut ausgegangen" : "Bitte beachten"}</span>
              <time dateTime={new Date(notice.at).toISOString()}>{clock(notice.at)} Uhr</time>
            </p>
            <p className="om-notice__text">{notice.text}</p>
          </div>
        ) : null}

        {latest.length > 0 ? (
          <section className="om-messages" aria-label="Nachrichten">
            <h2 className="ph-eyebrow">
              <span lang="de">Nachrichten für Sie</span> · <span lang="en">Messages</span>
            </h2>
            <ul>
              {latest.map((m) => (
                <li key={`${m.at}-${m.from}`}>
                  <p className="om-messages__from">
                    <strong>{m.from}</strong>
                    <time dateTime={new Date(m.at).toISOString()}>{clock(m.at)} Uhr</time>
                  </p>
                  <p className="om-messages__text">{m.text}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      {ringing && call ? (
        <footer className="om-actions">
          <button type="button" className="ph-btn ph-btn--go om-big om-big--answer" onClick={() => actions.answer(call.id)}>
            <IconHandset size={44} />
            <span className="om-big__text">
              <strong lang="de">Abheben</strong>
              <span lang="en">Answer</span>
            </span>
          </button>
          <button type="button" className="ph-btn ph-btn--quiet om-later" onClick={() => actions.hangup(call.id)}>
            <span lang="de">Nicht jetzt</span>
            <span className="om-later__en" lang="en">
              Not now
            </span>
          </button>
        </footer>
      ) : null}

      {inCall && call ? (
        <footer className="om-actions">
          <button type="button" className="ph-btn ph-btn--stop om-big" onClick={() => actions.hangup(call.id)}>
            <IconHandset size={44} down />
            <span className="om-big__text">
              <strong lang="de">Auflegen</strong>
              <span lang="en">Hang up</span>
            </span>
          </button>
        </footer>
      ) : null}

      {!ringing && !inCall && !armed ? (
        <footer className="om-actions">
          <button type="button" className="ph-btn om-big om-big--arm" onClick={actions.arm}>
            <IconBell size={40} />
            <span className="om-big__text">
              <strong lang="de">Klingeln einschalten</strong>
              <span lang="en">Turn on ringing</span>
            </span>
          </button>
          <p className="om-actions__why">
            <span lang="de">Einmal tippen, dann kann es klingeln.</span>
            <span lang="en">Tap once, then it can ring.</span>
          </p>
        </footer>
      ) : null}
    </div>
  );
}
