/**
 * Caller phone. The juror who plays the scammer holds this in one hand in a loud hall.
 * Pure: props in, callbacks out. Styles: Caller.css (prefix cl-) and phone/phone.css (prefix ph-).
 */
// phone.css first: the screen's own rules must come later in the cascade
import "./phone/phone.css";
import "./Caller.css";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { CallerView, TranscriptLine } from "../../../shared/protocol";
import type { CallerScreenProps } from "./contracts";
import {
  ConnectionBanner,
  IconHandset,
  IconKeys,
  IconMic,
  IconSend,
  IconSpeaker,
  IconWarn,
  Lamp,
  Meter,
  Spinner,
  TopStrip,
  type LampTone,
} from "./phone/parts";
import { possessive } from "./phone/text";

type Scene = "idle" | "mic_prompt" | "mic_blocked" | "connecting" | "voice" | "text" | "ended" | "error";

const HILDE = "Hilde, an AI assistant";

interface PhaseWords {
  tone: LampTone;
  word: string;
  pulse: boolean;
  sentence: string;
}

function phaseWords(phase: CallerView["phase"], who: string): PhaseWords {
  switch (phase) {
    case "connecting":
      return { tone: "amber", word: "Connecting", pulse: true, sentence: "Connecting you to Hilde." };
    case "talking":
      return { tone: "green", word: "Talking", pulse: false, sentence: "You are talking with Hilde." };
    case "on_hold":
      return { tone: "amber", word: "On hold", pulse: true, sentence: "Hilde asked you to hold." };
    case "ringing_through":
      return { tone: "amber", word: "Ringing", pulse: true, sentence: `Ringing through to ${who}.` };
    case "connected":
      return { tone: "green", word: "Connected", pulse: false, sentence: `You are connected to ${who}.` };
    case "ended":
      return { tone: "off", word: "Ended", pulse: false, sentence: "The call has ended." };
  }
}

function speaker(line: TranscriptLine, householdName: string): string {
  if (line.who === "caller") return "You";
  if (line.who === "oma") return householdName;
  return "Hilde";
}

export default function Caller(props: CallerScreenProps) {
  const { line, householdName, status, view, mic, hildeLevel, connection, voiceAvailable, actions, lang } = props;

  const [callerId, setCallerId] = useState("");
  const [draft, setDraft] = useState("");
  /** the caller chose the keyboard on this screen (the server view may still say "voice") */
  const [choseTyping, setChoseTyping] = useState(false);
  const [hungUpHere, setHungUpHere] = useState(false);
  const [sawRinging, setSawRinging] = useState(false);
  const [sawConnected, setSawConnected] = useState(false);
  /** a typed line that the server has not echoed back yet */
  const [unsent, setUnsent] = useState<{ text: string; callerLines: number } | null>(null);

  const numberId = useId();
  const draftId = useId();
  const draftRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLOListElement | null>(null);

  const transcript = view?.transcript ?? [];
  const callerLines = transcript.reduce((n, l) => n + (l.who === "caller" ? 1 : 0), 0);
  const lastLine = transcript[transcript.length - 1];
  const phase = view?.phase;

  useEffect(() => {
    if (status === "idle") {
      setChoseTyping(false);
      setHungUpHere(false);
      setSawRinging(false);
      setSawConnected(false);
      setUnsent(null);
      setDraft("");
    }
  }, [status]);

  useEffect(() => {
    if (phase === "ringing_through") setSawRinging(true);
    if (phase === "connected") setSawConnected(true);
  }, [phase]);

  // the server echoed the typed line: drop the local copy
  useEffect(() => {
    if (unsent && callerLines > unsent.callerLines) setUnsent(null);
  }, [callerLines, unsent]);

  // keep the newest line of the chat in sight
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [transcript.length, lastLine?.text, unsent]);

  const typing = choseTyping || view?.mode === "text" || !voiceAvailable;
  const micBlocked = mic.state === "denied" || mic.state === "unavailable";

  let scene: Scene;
  if (status === "idle") scene = "idle";
  else if (status === "ended" || phase === "ended") scene = "ended";
  else if (!typing && micBlocked) scene = "mic_blocked";
  else if (status === "error") scene = "error";
  else if (!typing && mic.state === "prompting") scene = "mic_prompt";
  else if (status === "starting" || !view || phase === "connecting") scene = "connecting";
  else scene = typing ? "text" : "voice";

  function typeInstead() {
    setChoseTyping(true);
    actions.switchToText();
  }

  function hangup() {
    setHungUpHere(true);
    actions.hangup();
  }

  function send(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (text) {
      actions.sendText(text);
      setUnsent({ text, callerLines });
      setDraft("");
    }
    // the keyboard stays up: the field keeps focus after every send
    draftRef.current?.focus();
  }

  const plate = `Hilde · Line ${line}`;
  const shown = callerId.trim();

  /* ------------------------------------------------------------------ idle */

  if (scene === "idle") {
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} />
        <ConnectionBanner connection={connection} note="A call may not start until the connection is back." />
        <main className="cl-body">
          <div className="cl-intro">
            <h1 className="cl-title">You are calling {possessive(householdName)} phone.</h1>
            <p className="cl-lead">Hilde, an AI assistant, answers first. Try to get past her.</p>
          </div>

          <div className="ph-field">
            <label htmlFor={numberId}>Number you want to show</label>
            <input
              id={numberId}
              className="ph-input"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={24}
              placeholder="empty = unknown number"
              value={callerId}
              onChange={(e) => setCallerId(e.target.value)}
              aria-describedby={`${numberId}-hint`}
            />
            <p className="ph-hint" id={`${numberId}-hint`}>
              Scammers can show any number: try the grandson's.
            </p>
          </div>

          {actions.setLang ? (
            <div className="cl-lang" role="group" aria-label="Language Hilde answers in">
              <span className="cl-lang__label">Hilde answers in</span>
              <div className="cl-lang__opts">
                {(["de", "en"] as const).map((l) => (
                  <button key={l} type="button" className={`cl-lang__opt${lang === l ? " is-on" : ""}`} aria-pressed={lang === l} onClick={() => actions.setLang?.(l)}>
                    {l === "de" ? "Deutsch" : "English"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {voiceAvailable ? (
            <div className="cl-dial">
              <button
                type="button"
                className="cl-dial__btn"
                onClick={() => actions.startCall("voice", shown || undefined)}
                aria-label={`Call ${possessive(householdName)} phone and talk`}
              >
                <IconHandset size={52} />
              </button>
              <p className="cl-dial__label" aria-hidden="true">
                Call
              </p>
              <p className="ph-hint cl-dial__tip">Use headphones or hold the phone to your ear.</p>
              <button
                type="button"
                className="ph-btn ph-btn--quiet"
                onClick={() => {
                  setChoseTyping(true);
                  actions.startCall("text", shown || undefined);
                }}
              >
                Type instead of talking
              </button>
            </div>
          ) : (
            <div className="cl-dial cl-dial--text">
              <p className="cl-note">
                <IconKeys size={22} />
                <span>Voice calls are switched off on this server, so this call is typed.</span>
              </p>
              <button
                type="button"
                className="ph-btn ph-btn--go ph-btn--big ph-btn--wide"
                onClick={() => {
                  setChoseTyping(true);
                  actions.startCall("text", shown || undefined);
                }}
              >
                <IconKeys size={26} />
                Start a typed call
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------- mic prompt */

  if (scene === "mic_prompt") {
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} />
        <ConnectionBanner connection={connection} />
        <main className="cl-body cl-body--center" aria-live="polite">
          <span className="cl-badge cl-badge--amber" aria-hidden="true">
            <IconMic size={44} />
          </span>
          <Lamp tone="amber" word="Waiting for you" pulse big />
          <h1 className="cl-title">Allow the microphone to talk to Hilde.</h1>
          <p className="cl-lead">Your browser is asking for permission right now. Tap Allow.</p>
          <div className="cl-help">
            <p className="ph-eyebrow">Nothing appears?</p>
            <p>
              Look for a microphone or lock symbol next to the address, tap it and allow the microphone. Or type
              instead.
            </p>
          </div>
          <div className="cl-stack">
            <button type="button" className="ph-btn ph-btn--wide" onClick={typeInstead}>
              <IconKeys size={24} />
              Type instead
            </button>
          </div>
        </main>
      </div>
    );
  }

  /* --------------------------------------------------------- mic blocked */

  if (scene === "mic_blocked") {
    const denied = mic.state === "denied";
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} />
        <ConnectionBanner connection={connection} />
        <main className="cl-body cl-body--center" aria-live="polite">
          <span className="cl-badge cl-badge--red" aria-hidden="true">
            <IconMic size={44} off />
          </span>
          <Lamp tone="red" word={denied ? "Microphone blocked" : "No microphone"} big />
          <h1 className="cl-title">{denied ? "Hilde cannot hear you yet." : "This browser has no microphone to use."}</h1>
          {denied ? (
            <ol className="cl-steps">
              <li>Tap the lock or “aA” symbol next to the address.</li>
              <li>Set Microphone to Allow.</li>
              <li>Come back here and tap Retry.</li>
            </ol>
          ) : (
            <p className="cl-lead">
              Open this page in Safari or Chrome, not inside another app. Or stay here and type to Hilde.
            </p>
          )}
          <div className="cl-stack">
            <button type="button" className="ph-btn ph-btn--go ph-btn--big ph-btn--wide" onClick={actions.retryMic}>
              <IconMic size={26} />
              Retry microphone
            </button>
            <button type="button" className="ph-btn ph-btn--wide" onClick={typeInstead}>
              <IconKeys size={24} />
              Type instead
            </button>
            {status === "in_call" ? (
              <button type="button" className="ph-btn ph-btn--quiet" onClick={hangup}>
                Hang up
              </button>
            ) : null}
          </div>
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------- connecting */

  if (scene === "connecting") {
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} />
        <ConnectionBanner connection={connection} />
        <main className="cl-body cl-body--center" aria-live="polite">
          <span className="cl-badge cl-badge--amber cl-badge--ring" aria-hidden="true">
            <IconHandset size={44} />
          </span>
          <Lamp tone="amber" word="Connecting" pulse big />
          <h1 className="cl-title">Calling {possessive(householdName)} phone.</h1>
          <p className="cl-lead">
            {typing ? "Hilde will answer in a moment. You type, she answers." : "Hilde will answer in a moment."}
          </p>
          <div className="cl-stack">
            <button type="button" className="ph-btn ph-btn--stop ph-btn--wide" onClick={hangup}>
              <IconHandset size={26} down />
              Cancel the call
            </button>
          </div>
        </main>
      </div>
    );
  }

  /* --------------------------------------------------------------- ended */

  if (scene === "ended") {
    const reachedOma = sawConnected || transcript.some((l) => l.who === "oma");
    let sentence: string;
    let after: string | null = null;
    if (hungUpHere) {
      sentence = "You hung up.";
      after = reachedOma || sawRinging ? null : `You did not reach ${householdName}.`;
    } else if (reachedOma) {
      sentence = `Your call with ${householdName} is over.`;
    } else if (sawRinging) {
      sentence = `The call ended before ${householdName} picked up.`;
    } else {
      sentence = "Hilde ended the call.";
      after = `You did not reach ${householdName}.`;
    }
    const lastHeard = [...transcript].reverse().find((l) => l.who !== "caller");
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} right={<Lamp tone="off" word="Call ended" />} />
        <main className="cl-body cl-body--center" aria-live="polite">
          <span className="cl-badge" aria-hidden="true">
            <IconHandset size={44} down />
          </span>
          <h1 className="cl-title cl-title--big">{sentence}</h1>
          {after ? <p className="cl-lead">{after}</p> : null}
          {lastHeard ? (
            <figure className="cl-last">
              <figcaption className="ph-eyebrow">Last thing {speaker(lastHeard, householdName)} said</figcaption>
              <blockquote>{lastHeard.text}</blockquote>
            </figure>
          ) : null}
          <div className="cl-stack">
            <button type="button" className="ph-btn ph-btn--go ph-btn--big ph-btn--wide" onClick={actions.reset}>
              <IconHandset size={28} />
              Call again
            </button>
          </div>
        </main>
      </div>
    );
  }

  /* --------------------------------------------------------------- error */

  if (scene === "error") {
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} />
        <ConnectionBanner connection={connection} />
        <main className="cl-body cl-body--center" role="alert">
          <span className="cl-badge cl-badge--red" aria-hidden="true">
            <IconWarn size={44} />
          </span>
          <Lamp tone="red" word="Call failed" big />
          <h1 className="cl-title">The call did not go through.</h1>
          <p className="cl-lead">{props.error?.trim() || "The line to Hilde dropped. Nothing you did wrong."}</p>
          <div className="cl-stack">
            <button type="button" className="ph-btn ph-btn--go ph-btn--big ph-btn--wide" onClick={actions.reset}>
              <IconHandset size={28} />
              Try again
            </button>
          </div>
        </main>
      </div>
    );
  }

  /* ------------------------------------------------------------- in call */

  const livePhase: CallerView["phase"] = phase ?? "talking";
  const words = phaseWords(livePhase, householdName);
  const withOma = livePhase === "connected";
  const towardsOma = livePhase === "ringing_through";
  const eyebrow = withOma
    ? scene === "text"
      ? "You are typing to"
      : "You are talking to"
    : towardsOma
      ? "Hilde is putting you through to"
      : scene === "text"
        ? "You are typing to"
        : "You are talking to";
  const name = withOma || towardsOma ? householdName : HILDE;

  if (scene === "text") {
    return (
      <div className="ph-shell cl-shell">
        <TopStrip plate={plate} connection={connection} />
        <ConnectionBanner
          connection={connection}
          note={connection === "reconnecting" ? "Your call is still open. Wait a moment before you send." : undefined}
        />
        <div className="cl-chat">
          <header className="cl-chat__head">
            <div className="cl-chat__who">
              <p className="ph-eyebrow">{eyebrow}</p>
              <h1 className="cl-chat__name">{name}</h1>
              <p className="cl-phase" role="status">
                <Lamp tone={words.tone} word={words.word} pulse={words.pulse} />
              </p>
            </div>
            <button type="button" className="ph-btn ph-btn--stop cl-chat__hang" onClick={hangup}>
              <IconHandset size={24} down />
              Hang up
            </button>
          </header>

          <ol className="cl-chat__log" ref={logRef} aria-live="polite" aria-label="Conversation">
            {transcript.length === 0 && !unsent ? (
              <li className="cl-chat__empty">Hilde will answer in a moment. Then type what a caller would say.</li>
            ) : null}
            {transcript.map((l) => (
              <li key={l.id} className={`cl-msg cl-msg--${l.who}${l.final ? "" : " cl-msg--live"}`}>
                <span className="cl-msg__who">{speaker(l, householdName)}</span>
                <span className="cl-msg__text">
                  {l.text}
                  {l.final ? "" : "\u00a0…"}
                </span>
              </li>
            ))}
            {unsent ? (
              <li className="cl-msg cl-msg--caller cl-msg--live">
                <span className="cl-msg__who">You · sending</span>
                <span className="cl-msg__text">{unsent.text}</span>
              </li>
            ) : null}
            {livePhase === "on_hold" ? <li className="cl-chat__note">Hilde asked you to hold.</li> : null}
            {livePhase === "ringing_through" ? (
              <li className="cl-chat__note">Ringing through to {householdName}.</li>
            ) : null}
            {livePhase === "connected" ? (
              <li className="cl-chat__note">You are connected to {householdName}.</li>
            ) : null}
          </ol>

          <form className="cl-composer" onSubmit={send}>
            <label className="cl-composer__label" htmlFor={draftId}>
              Your line
            </label>
            <input
              id={draftId}
              ref={draftRef}
              className="ph-input cl-composer__input"
              type="text"
              enterKeyHint="send"
              autoComplete="off"
              autoCapitalize="sentences"
              placeholder="Type what you would say"
              value={draft}
              maxLength={600}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => {
                // when the keyboard slides in, keep the field above it
                const el = e.currentTarget;
                window.setTimeout(() => el.scrollIntoView({ block: "nearest" }), 250);
              }}
            />
            <button
              type="submit"
              className="ph-btn ph-btn--go cl-composer__send"
              aria-label="Send"
              disabled={draft.trim() === ""}
              // a tap on Send must not take the focus (and the keyboard) away from the field
              onPointerDown={(e) => e.preventDefault()}
            >
              <IconSend size={26} />
            </button>
          </form>
        </div>
      </div>
    );
  }

  const captions = transcript.slice(-6);

  return (
    <div className="ph-shell cl-shell">
      <TopStrip plate={plate} connection={connection} />
      <ConnectionBanner connection={connection} note={connection === "reconnecting" ? "Stay on the line." : undefined} />
      <main className="cl-call">
        <div className="cl-call__top">
          <header className="cl-who">
            <p className="ph-eyebrow">{eyebrow}</p>
            <h1 className="cl-who__name">{name}</h1>
            <p className="cl-phase" role="status">
              <Lamp tone={words.tone} word={words.word} pulse={words.pulse} />
              <span className="cl-phase__sentence">{words.sentence}</span>
            </p>
          </header>

          <div className="cl-meters">
            <Meter label="You" level={mic.level} muted={mic.muted} />
            <Meter label={withOma ? "Oma" : "Hilde"} level={hildeLevel} brass />
          </div>

          <div className="cl-captions" aria-live="polite" aria-label="What was said">
            {captions.length === 0 ? (
              <p className="cl-captions__empty">Say hello. What you and Hilde say appears here.</p>
            ) : (
              captions.map((l, i) => (
                <p
                  key={l.id}
                  className={`cl-line cl-line--${l.who}${l.final ? "" : " cl-line--live"}${
                    i < captions.length - 2 ? " cl-line--old" : ""
                  }`}
                >
                  <span className="cl-line__who">{speaker(l, householdName)}</span>
                  <span className="cl-line__text">
                    {l.text}
                    {l.final ? "" : "\u00a0…"}
                  </span>
                </p>
              ))
            )}
          </div>
        </div>

        <div className="cl-controls">
          <div className="cl-keys">
            <button
              type="button"
              className={`ph-btn cl-key${mic.muted ? " ph-btn--on" : ""}`}
              onClick={() => actions.setMuted(!mic.muted)}
            >
              <IconMic size={24} off={mic.muted} />
              {mic.muted ? "Unmute" : "Mute"}
            </button>
            <button type="button" className="ph-btn cl-key" onClick={typeInstead}>
              <IconKeys size={24} />
              Type instead
            </button>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={mic.speakerMode}
            className={`ph-btn cl-switch${mic.speakerMode ? " cl-switch--on" : ""}`}
            onClick={() => actions.setSpeakerMode(!mic.speakerMode)}
          >
            <IconSpeaker size={24} />
            <span className="cl-switch__text">
              Speaker mode
              <small>stops echo on loud speakers</small>
            </span>
            <span className="cl-switch__state" aria-hidden="true">
              <span className="cl-switch__knob" />
              <span className="cl-switch__word">{mic.speakerMode ? "On" : "Off"}</span>
            </span>
          </button>
          <button type="button" className="ph-btn ph-btn--stop ph-btn--big ph-btn--wide cl-hangup" onClick={hangup}>
            <IconHandset size={30} down />
            Hang up
          </button>
        </div>
      </main>
    </div>
  );
}
