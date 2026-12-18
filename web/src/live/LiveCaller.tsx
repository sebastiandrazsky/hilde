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

interface LineInfo {
  line: string;
  protectedName: string;
  busy: boolean;
  voiceReady: boolean;
}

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
      socket.current?.close();
      engine.current?.stop();
    };
  }, [loadInfo]);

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

  const endLocally = useCallback(() => {
    setStatus((s) => (s === "in_call" || s === "starting" ? "ended" : s));
    // let Hilde's last sentence finish before the audio stops
    const e = engine.current;
    if (e) {
      e.stopMic();
      const wait = Math.min(12_000, e.queuedMs() + 400);
      setTimeout(() => {
        if (engine.current === e && !call.current) {
          e.stop();
          engine.current = null;
        }
      }, wait);
    }
    call.current = null;
  }, []);

  const startCall = useCallback(
    async (mode: "voice" | "text", callerId?: string) => {
      if (call.current) return;
      setStatus("starting");
      setError(undefined);
      setView(null);
      let useMode = textOnly ? "text" : mode;
      try {
        if (useMode === "voice") {
          // must run inside the tap: browsers unlock audio and ask for the microphone only then
          await ensureEngine().start();
        }
        let r: StartCallResponse;
        try {
          r = await api<StartCallResponse>("POST", "/api/calls", { line, mode: useMode, lang: langRef.current, ...(callerId ? { callerId } : {}) });
        } catch (e) {
          if (useMode === "voice" && e instanceof ApiError && e.code === "voice_unavailable") {
            // voice engine busy or down: the call still happens, typed
            useMode = "text";
            engine.current?.stopMic();
            r = await api<StartCallResponse>("POST", "/api/calls", { line, mode: "text", lang: langRef.current, ...(callerId ? { callerId } : {}) });
          } else throw e;
        }
        call.current = { id: r.callId, token: r.callToken };
        socket.current?.close();
        socket.current = openSocket(`/ws?call=${encodeURIComponent(r.callId)}&callToken=${encodeURIComponent(r.callToken)}`, {
          onStatus: setConnection,
          onMessage: (msg) => {
            if (msg.type === "view" && msg.view.role === "caller") {
              setView(msg.view);
              if (msg.view.phase === "ended") endLocally();
            } else if (msg.type === "audio.clear") {
              engine.current?.clearPlayback();
            }
          },
          onBinary: (d) => engine.current?.play(d),
          onEnded: endLocally,
        });
        setStatus("in_call");
      } catch (e) {
        engine.current?.stop();
        engine.current = null;
        call.current = null;
        setStatus("error");
        setError(e instanceof Error ? e.message : "The call could not be started.");
        loadInfo();
      }
    },
    [line, textOnly, ensureEngine, endLocally, loadInfo],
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
      socket.current?.send({ type: "caller.hangup" });
      if (c) void api("POST", `/api/calls/${c.id}/hangup`, { callToken: c.token }).catch(() => undefined);
      engine.current?.clearPlayback();
      endLocally();
    },
    sendText: (text) => {
      const c = call.current;
      if (!c) return;
      if (socket.current?.open) socket.current.send({ type: "caller.text", text });
      else void api("POST", `/api/calls/${c.id}/text`, { callToken: c.token, text }).catch(() => undefined);
    },
    setMuted: (muted) => engine.current?.setMuted(muted),
    setSpeakerMode: (on) => engine.current?.setSpeakerMode(on),
    switchToText: () => engine.current?.stopMic(),
    retryMic: () => void engine.current?.retryMic(),
    reset: () => {
      socket.current?.close();
      socket.current = null;
      call.current = null;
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
