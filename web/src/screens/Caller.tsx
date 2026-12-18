/**
 * The caller's phone (/call/<line>). Whoever holds it plays a caller, often a scammer, in a loud room.
 *
 * One idea: you are talking to Hilde, an AI. The call is a line: it moves with the voices, rests as dots
 * while a relative is asked, parts when the call is refused and turns green when it is put through.
 *
 * Pure: props in, callbacks out. Built on the design system (design/ui.css, VoiceLine); this screen's own
 * styles only arrange it (Caller.css, prefix cl-). Words: caller/copy.ts.
 */
import "./Caller.css";
import { ArrowUp, Keyboard, Mic, MicOff, Phone, PhoneOff, Volume1, Volume2, WifiOff } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { CallerView, TranscriptLine } from "../../../shared/protocol";
import { VoiceLine, type VoiceLineMode, type VoiceLineTone } from "../design/VoiceLine";
import { Wordmark } from "../design/ui";
import {
  ACTION,
  CAPTIONS,
  CHAT,
  CONTROL,
  FAILED,
  HILDE,
  IDLE,
  LANGS,
  MIC,
  ON_THE_PHONE,
  ROLE,
  TYPING_SPOKEN,
  callStatus,
  outcome,
} from "./caller/copy";
import { CallStatus, Control, Segmented, useLinger } from "./caller/parts";
import type { CallerScreenProps, Connection } from "./contracts";

type Scene = "idle" | "mic_prompt" | "mic_blocked" | "connecting" | "voice" | "text" | "ended" | "error";

/** who a line on the leading side belongs to; the caller's own lines sit on the trailing side */
function voiceOf(line: TranscriptLine): string {
  return line.who === "oma" ? ON_THE_PHONE : HILDE;
}

/** The connection, in the top bar of the screens that have one. Says nothing on screen while all is well. */
function BarConnection({ connection }: { connection: Connection }) {
  const word = connection === "online" ? "Connected" : connection === "reconnecting" ? "Reconnecting" : "No connection";
  return (
    <span className={connection === "online" ? "hl-sr" : "hl-status"} data-live={connection === "reconnecting" ? "true" : undefined} role="status">
      {connection === "offline" ? <WifiOff size={16} strokeWidth={2} aria-hidden="true" /> : <span className="hl-status__dot" aria-hidden="true" />}
      <span>{word}</span>
    </span>
  );
}

export default function Caller(props: CallerScreenProps) {
  const { status, view, mic, hildeLevel, connection, voiceAvailable, actions, lang } = props;

  const [callerId, setCallerId] = useState("");
  const [draft, setDraft] = useState("");
  /** the caller chose the keyboard on this screen (the server view may still say "voice") */
  const [choseTyping, setChoseTyping] = useState(false);
  const [hungUpHere, setHungUpHere] = useState(false);
  const [sawRinging, setSawRinging] = useState(false);
  const [sawConnected, setSawConnected] = useState(false);
  /** a typed line that the server has not echoed back yet */
  const [unsent, setUnsent] = useState<{ text: string; callerLines: number } | null>(null);

  const langId = useId();
  const numberId = useId();
  const hintId = useId();
  const draftId = useId();
  const draftRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLOListElement | null>(null);
  /** lines that were already there when the conversation came on screen: they do not arrive, they are */
  const seen = useRef<Set<string> | null>(null);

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

  // keep the newest line of the conversation in sight
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [transcript.length, lastLine?.text, unsent]);

  // Hilde's voice has gaps between words: hold "speaking" across them
  const hildeAudible = hildeLevel > 0.08 || (lastLine !== undefined && lastLine.who === "hilde" && !lastLine.final);
  const hildeSpeaking = useLinger(hildeAudible, 900);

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

  // remember which lines were on screen when the chat opened, so only later ones arrive with motion
  if (scene !== "text") seen.current = null;
  else if (seen.current === null) seen.current = new Set(transcript.map((l) => l.id));

  function typeInstead() {
    setChoseTyping(true);
    actions.switchToText();
  }

  function startTyped() {
    setChoseTyping(true);
    actions.startCall("text", callerId.trim() || undefined);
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

  /** the wordmark bar: before the call and when something stands in its way. A call shows who it is with. */
  let bar = false;
  /** what a screen reader hears when this screen comes up or its state changes; see the region at the end */
  let spoken = "";
  let livePhase: CallerView["phase"] | undefined;
  let body: ReactNode;

  if (scene === "idle") {
    /* ---------------------------------------------------------------- before the call */
    bar = true;
    const offline = connection !== "online";
    body = (
      <main className="hl-phone__body cl-body">
        <div className="cl-head">
          <h1 className="hl-display">{IDLE.title}</h1>
          <p className="hl-dim">{IDLE.lede}</p>
        </div>

        <div className="cl-opts">
          {actions.setLang ? (
            <div className="cl-opt">
              <span className="cl-opt__label" id={langId}>
                {IDLE.langLabel}
              </span>
              <div className="cl-opt__ctl">
                <Segmented value={lang} options={LANGS} onChange={(l) => actions.setLang?.(l)} labelledBy={langId} />
              </div>
            </div>
          ) : null}
          <div className="cl-opt">
            <label className="cl-opt__label" htmlFor={numberId}>
              {IDLE.numberLabel}
            </label>
            <div className="cl-opt__ctl cl-rail">
              <input
                id={numberId}
                className="cl-number"
                type="tel"
                inputMode="tel"
                enterKeyHint="done"
                autoComplete="off"
                maxLength={24}
                placeholder={IDLE.numberPlaceholder}
                value={callerId}
                onChange={(e) => setCallerId(e.target.value)}
                aria-describedby={`${numberId}-hint`}
              />
            </div>
          </div>
          <p className="cl-opts__hint" id={`${numberId}-hint`}>
            {IDLE.numberHint}
          </p>
        </div>

        <div className="hl-actions cl-actions">
          {voiceAvailable ? (
            <>
              <button
                type="button"
                className="btn hl-btn hl-btn--primary hl-btn--block"
                aria-describedby={hintId}
                onClick={() => actions.startCall("voice", callerId.trim() || undefined)}
              >
                <Phone size={20} strokeWidth={2} aria-hidden="true" />
                {IDLE.start}
              </button>
              <button type="button" className="btn hl-btn hl-btn--text hl-btn--block" onClick={startTyped}>
                {IDLE.type}
              </button>
              <p className="cl-hint" id={hintId}>
                {offline ? IDLE.waitOnline : IDLE.micHint}
              </p>
            </>
          ) : (
            <>
              <p className="cl-note" id={hintId}>
                <Keyboard size={20} strokeWidth={2} aria-hidden="true" />
                <span>
                  {IDLE.textOnly}
                  {offline ? ` ${IDLE.waitOnline}` : ""}
                </span>
              </p>
              <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" aria-describedby={hintId} onClick={startTyped}>
                {IDLE.start}
              </button>
            </>
          )}
        </div>
      </main>
    );
  } else if (scene === "mic_prompt") {
    /* ---------------------------------------------------------------- the microphone */
    bar = true;
    spoken = `${MIC.promptTitle} ${MIC.promptBody}`;
    body = (
      <main className="hl-phone__body cl-body">
        <div className="cl-head hl-enter">
          <span className="hl-tile" aria-hidden="true">
            <Mic size={28} strokeWidth={1.75} />
          </span>
          <h1 className="hl-title">{MIC.promptTitle}</h1>
          <p className="hl-dim">{MIC.promptBody}</p>
        </div>
        {/* the step that helps is the browser's own Allow button, so nothing is filled here */}
        <div className="hl-actions cl-actions">
          <button type="button" className="btn hl-btn hl-btn--block" onClick={typeInstead}>
            {ACTION.type}
          </button>
        </div>
      </main>
    );
  } else if (scene === "mic_blocked") {
    bar = true;
    const denied = mic.state === "denied";
    const title = denied ? MIC.deniedTitle : MIC.missingTitle;
    const text = denied ? MIC.deniedBody : MIC.missingBody;
    spoken = `${title} ${text}`;
    body = (
      <main className="hl-phone__body cl-body">
        <div className="cl-head hl-enter">
          <span className="hl-tile" aria-hidden="true">
            <MicOff size={28} strokeWidth={1.75} />
          </span>
          <h1 className="hl-title">{title}</h1>
          <p className="hl-dim">{text}</p>
        </div>
        {/* the same two steps either way; the one that helps comes first: allow and retry, or type */}
        <div className="hl-actions cl-actions">
          {denied ? (
            <>
              <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" onClick={() => actions.retryMic()}>
                {ACTION.retry}
              </button>
              <button type="button" className="btn hl-btn hl-btn--block" onClick={typeInstead}>
                {ACTION.type}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" onClick={typeInstead}>
                {ACTION.type}
              </button>
              <button type="button" className="btn hl-btn hl-btn--block" onClick={() => actions.retryMic()}>
                {ACTION.retry}
              </button>
            </>
          )}
          {status === "in_call" ? (
            <button type="button" className="btn hl-btn hl-btn--text hl-btn--block" onClick={hangup}>
              {ACTION.end}
            </button>
          ) : null}
        </div>
      </main>
    );
  } else if (scene === "error") {
    /* ---------------------------------------------------------------- the call failed */
    bar = true;
    body = (
      <main className="hl-phone__body cl-body">
        {/* an alert is read out when it appears, so it does not go through the quiet region as well */}
        <div className="cl-head hl-enter" role="alert">
          <span className="hl-tile" aria-hidden="true">
            <PhoneOff size={28} strokeWidth={1.75} />
          </span>
          <h1 className="hl-title">{FAILED.title}</h1>
          <p className="hl-dim">{props.error?.trim() || FAILED.fallback}</p>
        </div>
        <div className="hl-actions cl-actions">
          <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" onClick={() => actions.reset()}>
            {ACTION.retry}
          </button>
        </div>
      </main>
    );
  } else if (scene === "ended") {
    /* ---------------------------------------------------------------- the call is over */
    const reached = sawConnected || transcript.some((l) => l.who === "oma");
    const lastFromHilde = [...transcript].reverse().find((l) => l.who === "hilde")?.text.trim() || null;
    const result = outcome({ hungUpHere, reached, rang: sawRinging, lastFromHilde });
    spoken = result.detail ? `${result.title} ${result.detail}` : result.title;
    body = (
      <main className="hl-phone__body cl-body cl-call">
        <header className="cl-result hl-enter">
          <h1 className="hl-title">{result.title}</h1>
          {/* Hilde's own last sentence can be long: it is set as body text. The short outcomes keep the headline size. */}
          {result.detail ? <p className={result.detail.startsWith("Hilde said") ? "hl-body hl-dim cl-result__quote" : "hl-title hl-dim"}>{result.detail}</p> : null}
        </header>
        <div className="cl-line" data-cut={result.cut ? "true" : undefined}>
          <VoiceLine level={0} mode={result.cut ? "cut" : "idle"} height={96} />
        </div>
        {/* the room the captions had: the line ends where it was during the call */}
        <div className="cl-captions" aria-hidden="true" />
        <div className="hl-actions cl-actions">
          <button type="button" className="btn hl-btn hl-btn--primary hl-btn--block" onClick={() => actions.reset()}>
            {ACTION.done}
          </button>
        </div>
      </main>
    );
  } else {
    /* ---------------------------------------------------------------- in the call */
    const now: CallerView["phase"] = scene === "connecting" ? "connecting" : (phase ?? "talking");
    livePhase = now;
    const through = now === "ringing_through" || now === "connected";
    const lineMode: VoiceLineMode = now === "connecting" ? "idle" : now === "on_hold" ? "hold" : through ? "through" : "live";
    const lineTone: VoiceLineTone = now === "on_hold" ? "ask" : through ? "safe" : "ink";
    // the loudest voice on the line right now: what the caller hears, or the caller
    const level = Math.max(hildeLevel, mic.muted || mic.state !== "granted" ? 0 : mic.level);
    const awaitingHilde = transcript.length > 0 && transcript[transcript.length - 1]?.who === "caller";
    const words = callStatus({ phase: now, connection, typing: scene === "text", muted: mic.muted, hildeSpeaking, awaitingHilde });

    if (scene === "text") {
      const empty = draft.trim() === "";
      const twoVoices = transcript.some((l) => l.who === "oma");
      spoken = words?.spoken ?? TYPING_SPOKEN;
      body = (
        <main className="hl-phone__body cl-body cl-chat">
          <header className="cl-chat__head">
            <div>
              <h1 className="hl-title-2">{HILDE}</h1>
              <p className="hl-sub hl-dim">{ROLE}</p>
            </div>
            <button type="button" className="btn cl-round cl-round--end" aria-label={ACTION.end} title={ACTION.end} onClick={hangup}>
              <PhoneOff size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </header>

          <ol className="cl-log" ref={logRef} aria-live="polite" aria-label={CHAT.label}>
            {transcript.length === 0 && !unsent ? <li className="cl-log__empty">{CHAT.empty}</li> : null}
            {transcript.map((l, i) => {
              const mine = l.who === "caller";
              const turn = i > 0 && transcript[i - 1]?.who !== l.who;
              // with two voices on the leading side, say whose turn it is when that voice changes
              const before = transcript.slice(0, i).reverse().find((p) => p.who !== "caller");
              const named = !mine && twoVoices && before?.who !== l.who;
              return (
                <li key={l.id} className="cl-msg" data-side={mine ? "out" : "in"} data-turn={turn ? "true" : undefined} data-new={seen.current?.has(l.id) ? undefined : "true"}>
                  {named ? <span className="cl-msg__who">{voiceOf(l)}</span> : <span className="hl-sr">{mine ? CHAT.you : voiceOf(l)}: </span>}
                  <span className="cl-msg__text">
                    {l.text}
                    {l.final ? "" : "\u00a0…"}
                  </span>
                </li>
              );
            })}
            {unsent ? (
              <li className="cl-msg" data-side="out" data-turn={lastLine && lastLine.who !== "caller" ? "true" : undefined}>
                <span className="hl-sr">{CHAT.you}: </span>
                <span className="cl-msg__text">{unsent.text}</span>
                <span className="cl-msg__state">{CHAT.sending}</span>
              </li>
            ) : null}
          </ol>

          {/* a wait or a way through is shown as in a spoken call: the status and the line, on top of the field */}
          <div className="cl-strip">
            <CallStatus words={words} />
            {now === "talking" ? null : <VoiceLine level={level} mode={lineMode} tone={lineTone} height={16} />}
          </div>

          <form className="cl-composer" onSubmit={send}>
            <label className="hl-sr" htmlFor={draftId}>
              {CHAT.fieldLabel}
            </label>
            <input
              id={draftId}
              ref={draftRef}
              className="cl-composer__field"
              type="text"
              inputMode="text"
              enterKeyHint="send"
              autoComplete="off"
              autoCapitalize="sentences"
              placeholder={CHAT.placeholder}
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
              className="btn cl-round cl-round--send"
              aria-label={ACTION.send}
              title={ACTION.send}
              aria-disabled={empty}
              aria-describedby={empty ? `${draftId}-why` : undefined}
              // a tap on Send must not take the focus (and the keyboard) away from the field
              onPointerDown={(e) => e.preventDefault()}
            >
              <ArrowUp size={22} strokeWidth={2.5} aria-hidden="true" />
            </button>
            {/* read as the button's description while there is nothing to send, not as text of its own */}
            <span id={`${draftId}-why`} hidden>
              {CHAT.emptyReason}
            </span>
          </form>
        </main>
      );
    } else {
      // what the caller hears, as captions: the room is loud
      const heard = transcript.filter((l) => l.who !== "caller").slice(-2);
      const waiting = scene === "connecting";
      spoken = words?.spoken ?? "";
      body = (
        <main className="hl-phone__body cl-body cl-call">
          <header className="cl-who">
            <h1 className="hl-display">{HILDE}</h1>
            <p className="cl-who__role hl-dim">{ROLE}</p>
            <CallStatus words={words} className="cl-who__status" />
          </header>

          <div className="cl-line">
            <VoiceLine level={level} mode={lineMode} tone={lineTone} height={96} />
          </div>

          <div className="cl-captions" aria-live="polite" aria-label={CAPTIONS.label}>
            {heard.length === 0 ? (
              <p className="cl-caption cl-caption--empty">{waiting ? (typing ? CAPTIONS.waitingTyped : CAPTIONS.waiting) : CAPTIONS.empty}</p>
            ) : (
              heard.map((l, i) => (
                <p key={l.id} className={`cl-caption${i < heard.length - 1 ? " cl-caption--old" : " hl-enter"}`}>
                  <span className="hl-sr">{voiceOf(l)}: </span>
                  {l.text}
                  {l.final ? "" : "\u00a0…"}
                </p>
              ))
            )}
          </div>

          <div className="cl-dock" role="group" aria-label="Call controls">
            {waiting ? null : (
              <div className="cl-dock__tools">
                <Control
                  icon={mic.muted ? <MicOff size={24} strokeWidth={2} aria-hidden="true" /> : <Mic size={24} strokeWidth={2} aria-hidden="true" />}
                  label={CONTROL.mute}
                  pressed={mic.muted}
                  onClick={() => actions.setMuted(!mic.muted)}
                />
                {/* once the call is on the protected phone, the echo guard has nothing to guard */}
                {now === "connected" ? null : (
                  <Control
                    icon={mic.speakerMode ? <Volume2 size={24} strokeWidth={2} aria-hidden="true" /> : <Volume1 size={24} strokeWidth={2} aria-hidden="true" />}
                    label={CONTROL.speaker}
                    pressed={mic.speakerMode}
                    hint={CONTROL.speakerWhy}
                    onClick={() => actions.setSpeakerMode(!mic.speakerMode)}
                  />
                )}
                <Control icon={<Keyboard size={24} strokeWidth={2} aria-hidden="true" />} label={CONTROL.type} name={ACTION.type} onClick={typeInstead} />
              </div>
            )}
            <Control
              end
              icon={<PhoneOff size={26} strokeWidth={2} aria-hidden="true" />}
              label={waiting ? CONTROL.cancel : CONTROL.end}
              name={waiting ? ACTION.cancel : ACTION.end}
              onClick={hangup}
            />
          </div>
        </main>
      );
    }
  }

  return (
    <div className="hl-phone cl" data-scene={scene} data-phase={livePhase}>
      {bar ? (
        <header className="hl-bar">
          <Wordmark />
          <BarConnection connection={connection} />
        </header>
      ) : null}
      {body}
      {/* One quiet region for the whole screen. It is here from the first render, so a screen reader hears
          each change: a new scene, a new phase of the call, a lost connection. What is on screen changes
          more often (who is speaking), and that would talk over the call. */}
      <span className="hl-sr" role="status">
        {spoken}
      </span>
    </div>
  );
}
