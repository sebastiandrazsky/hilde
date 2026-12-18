/**
 * The caller's phone, wired to the server. The browser is only a microphone and a speaker:
 * the conversation with Grok runs on the server, and so does every decision.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CallerView, Lang, StartCallResponse } from "../../../shared/protocol";
import { type AudioEngine, createAudioEngine } from "../audio/engine";
import { ApiError, api } from "../lib/api";
import { type LiveSocket, openSocket } from "../lib/socket";
import CallerScreen from "../screens/Caller";
import type { CallerScreenProps, Connection, MicInfo } from "../screens/contracts";

/** GET /api/line/<line>. The server tells an anonymous caller only whether voice is possible; older servers also sent a name. */
interface LineInfo {
  line: string;
  protectedName?: string;
  voiceReady: boolean;
}

/**
 * How long the speaker stays on after the server marked a call ended, if the server never closes the socket.
 * Hilde's longest closing sentence takes about 12 s to speak, and the server allows itself up to about 17 s
 * (2.5 s + 75 ms per character, then 1.75 s) before it closes the socket. The microphone is already off by then.
 */
const LAST_WORDS_MS = 25_000;

/** ?lang= in the link wins, then what this visitor chose before, then the browser's language */
function pickLang(): Lang {
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "de" || q === "en") return q;
  try {
    const kept = sessionStorage.getItem("hilde.lang");
    if (kept === "de" || kept === "en") return kept;
  } catch {
    /* private mode: fall through */
  }
  return (navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en";
}

export function LiveCaller({ line, householdName, textOnly = false }: { line: string; householdName?: string; textOnly?: boolean }) {
  const [info, setInfo] = useState<LineInfo | null>(null);
  const [status, setStatus] = useState<CallerScreenProps["status"]>("idle");
  const [error, setError] = useState<string | undefined>();
  const [view, setView] = useState<CallerView | null>(null);
  const [connection, setConnection] = useState<Connection>("online");
  const [mic, setMic] = useState<MicInfo>({ state: "unknown", level: 0, muted: false, speakerMode: false });
  const [hildeLevel, setHildeLevel] = useState(0);
  const [lang, setLangState] = useState<Lang>(pickLang);
  const langRef = useRef(lang);
  langRef.current = lang;

  const engine = useRef<AudioEngine | null>(null);
  const socket = useRef<LiveSocket | null>(null);
  const call = useRef<{ id: string; token: string } | null>(null);
  const alive = useRef(true);
  /** Counts call attempts. Hanging up, starting over or leaving the page raises it, which makes a start that is still under way stale. */
  const attempt = useRef(0);
  /** Set while startCall waits for the microphone prompt. Calling it goes on without the microphone, as a typed call. */
  const skipMic = useRef<(() => void) | null>(null);
  /** the timer that closes the audio after a call */
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** the caller is talking to the protected person, no longer to Hilde */
  const connected = useRef(false);

  /** close the audio now */
  const dropEngine = useCallback(() => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    engine.current?.stop();
    engine.current = null;
  }, []);

  /** a start that is still waiting (for the microphone prompt or for the server) must not turn into a call */
  const cancelStart = useCallback(() => {
    attempt.current++;
    skipMic.current?.();
    skipMic.current = null;
  }, []);

  const loadInfo = useCallback(() => {
    api<LineInfo>("GET", `/api/line/${encodeURIComponent(line)}`)
      .then((r) => alive.current && setInfo(r))
      .catch((e) => {
        if (!alive.current) return;
        if (e instanceof ApiError && e.code === "not_found") {
          setStatus("error");
          setError("This line does not exist. Scan the code again.");
        }
      });
  }, [line]);

  useEffect(() => {
    alive.current = true;
    loadInfo();
    return () => {
      alive.current = false;
      cancelStart();
      socket.current?.close();
      dropEngine();
    };
  }, [loadInfo, cancelStart, dropEngine]);

  const ensureEngine = useCallback((): AudioEngine => {
    if (engine.current) return engine.current;
    const e = createAudioEngine({
      onChunk: (pcm) => socket.current?.sendBinary(pcm),
      onLevels: (m, out) => {
        setMic((prev) => (Math.abs(prev.level - m) > 0.02 ? { ...prev, level: m } : prev));
        setHildeLevel((prev) => (Math.abs(prev - out) > 0.02 ? out : prev));
      },
      onState: (s) => setMic((prev) => ({ ...prev, state: s.mic, muted: s.muted, speakerMode: s.speakerMode })),
    });
    engine.current = e;
    return e;
  }, []);

  /**
   * The call is over on this phone. The microphone stops at once; the speaker stays on a little longer.
   *   "view":   the server marked the call ended. It does that first and speaks Hilde's closing sentence after
   *             ("the relative said no", "nobody answered"), so nothing of it is queued yet. Keep listening until
   *             the server closes the socket ("closed"), LAST_WORDS_MS at most.
   *   "closed": the server closed the socket after the sentence was sent. Play what is still queued, then stop.
   *   "hangup": the caller hung up. Stop almost at once.
   */
  const endLocally = useCallback((how: "view" | "closed" | "hangup") => {
    // every view after the first ended one, and the view that follows a hang-up, changes nothing
    if (how === "view" && !call.current) return;
    setStatus((s) => (s === "in_call" || s === "starting" ? "ended" : s));
    call.current = null;
    const e = engine.current;
    if (!e) return;
    e.stopMic();
    const wait = how === "view" ? LAST_WORDS_MS : Math.min(12_000, e.queuedMs() + 400);
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => {
      stopTimer.current = null;
      if (engine.current === e) {
        e.stop();
        engine.current = null;
      }
    }, wait);
  }, []);

  const startCall = useCallback(
    async (mode: "voice" | "text", callerId?: string) => {
      if (call.current) return;
      const my = ++attempt.current;
      /** the caller cancelled, started over or left while this start was waiting */
      const stale = () => my !== attempt.current;
      // a new call never reuses the audio of the one before (its closing sentence may still be playing)
      dropEngine();
      connected.current = false;
      setStatus("starting");
      setError(undefined);
      setView(null);
      let useMode = textOnly ? "text" : mode;
      try {
        if (useMode === "voice") {
          // must run inside the tap: browsers unlock audio and ask for the microphone only then
          const mic = ensureEngine().start();
          // The browser's prompt can stay open for as long as the visitor likes. "Type instead" ends the wait.
          const typed = new Promise<"typed">((go) => {
            skipMic.current = () => go("typed");
          });
          const how = await Promise.race([mic.then(() => "voice" as const), typed]);
          if (stale()) return;
          skipMic.current = null;
          if (how === "typed") useMode = "text";
        }
        let r: StartCallResponse;
        try {
          r = await api<StartCallResponse>("POST", "/api/calls", { line, mode: useMode, lang: langRef.current, ...(callerId ? { callerId } : {}) });
        } catch (e) {
          if (!stale() && useMode === "voice" && e instanceof ApiError && e.code === "voice_unavailable") {
            // voice engine busy or down: the call still happens, typed
            useMode = "text";
            engine.current?.stopMic();
            r = await api<StartCallResponse>("POST", "/api/calls", { line, mode: "text", lang: langRef.current, ...(callerId ? { callerId } : {}) });
          } else throw e;
        }
        if (stale()) {
          // Cancelled while the server was setting the call up. The call exists there and keeps the line busy:
          // end it, and do not attach to it.
          void api("POST", `/api/calls/${r.callId}/hangup`, { callToken: r.callToken }).catch(() => undefined);
          return;
        }
        call.current = { id: r.callId, token: r.callToken };
        socket.current?.close();
        socket.current = openSocket(`/ws?call=${encodeURIComponent(r.callId)}&callToken=${encodeURIComponent(r.callToken)}`, {
          onStatus: setConnection,
          onMessage: (msg) => {
            if (msg.type === "view" && msg.view.role === "caller") {
              setView(msg.view);
              if (msg.view.phase === "connected") {
                // Person to person, both must be able to talk at once. Speaker mode would keep this microphone
                // shut for the whole conversation, because the other phone sends sound without a pause.
                connected.current = true;
                if (engine.current?.state.speakerMode) engine.current.setSpeakerMode(false);
              }
              if (msg.view.phase === "ended") endLocally("view");
            } else if (msg.type === "audio.clear") {
              engine.current?.clearPlayback();
            }
          },
          onBinary: (d) => engine.current?.play(d),
          onEnded: () => endLocally("closed"),
        });
        setStatus("in_call");
      } catch (e) {
        if (stale()) return;
        dropEngine();
        call.current = null;
        setStatus("error");
        setError(e instanceof Error ? e.message : "The call could not be started.");
        loadInfo();
      }
    },
    [line, textOnly, ensureEngine, endLocally, dropEngine, loadInfo],
  );

  const actions: CallerScreenProps["actions"] = {
    setLang: (l) => {
      setLangState(l);
      try {
        sessionStorage.setItem("hilde.lang", l);
      } catch {
        /* private mode: the choice lasts for this page only */
      }
    },
    startCall: (mode, callerId) => void startCall(mode, callerId),
    hangup: () => {
      const c = call.current;
      // "Cancel the call" while connecting: there is no call id yet. startCall ends the call on the server
      // as soon as the server has answered.
      cancelStart();
      socket.current?.send({ type: "caller.hangup" });
      if (c) void api("POST", `/api/calls/${c.id}/hangup`, { callToken: c.token }).catch(() => undefined);
      engine.current?.clearPlayback();
      endLocally("hangup");
    },
    sendText: (text) => {
      const c = call.current;
      if (!c) return;
      if (socket.current?.open) socket.current.send({ type: "caller.text", text });
      else void api("POST", `/api/calls/${c.id}/text`, { callToken: c.token, text }).catch(() => undefined);
    },
    setMuted: (muted) => engine.current?.setMuted(muted),
    // not while talking to the protected person: see the "connected" view above
    setSpeakerMode: (on) => engine.current?.setSpeakerMode(on && !connected.current),
    switchToText: () => {
      if (skipMic.current) {
        // The microphone prompt is still open and no call exists yet: start the call typed, now.
        // The audio is closed, so answering the prompt later opens no microphone.
        const goOnTyped = skipMic.current;
        skipMic.current = null;
        goOnTyped();
        dropEngine();
      } else engine.current?.stopMic();
    },
    retryMic: () => void engine.current?.retryMic(),
    reset: () => {
      cancelStart();
      socket.current?.close();
      socket.current = null;
      call.current = null;
      // also cuts a closing sentence that is still playing
      dropEngine();
      setView(null);
      setError(undefined);
      setStatus("idle");
      loadInfo();
    },
  };

  return (
    <CallerScreen
      line={line}
      householdName={info?.protectedName ?? householdName ?? "Oma"}
      status={status}
      error={error}
      view={view}
      mic={mic}
      hildeLevel={hildeLevel}
      connection={connection}
      voiceAvailable={!textOnly && (info?.voiceReady ?? true)}
      lang={lang}
      actions={actions}
    />
  );
}
