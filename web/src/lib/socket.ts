/**
 * A WebSocket that comes back. The server sends a complete view after every (re)connect,
 * so a dropped connection never leaves a screen with stale state: it reconnects and gets the truth.
 */
import { useEffect, useRef, useState } from "react";
import type { AnyView, ClientMsg, ServerMsg } from "../../../shared/protocol";
import type { Connection } from "../screens/contracts";

export interface LiveSocket {
  send(msg: ClientMsg): void;
  sendBinary(data: ArrayBuffer): void;
  readonly open: boolean;
  close(): void;
}

export interface SocketHandlers {
  onMessage?(msg: ServerMsg, socket: LiveSocket): void;
  onBinary?(data: ArrayBuffer): void;
  onStatus?(status: Connection): void;
  /** runs on every successful (re)connect, before any message */
  onOpen?(socket: LiveSocket): void;
  /** the server closed the socket on purpose (for example: the call ended). No reconnect follows. */
  onEnded?(): void;
}

export function wsUrl(pathAndQuery: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${pathAndQuery}`;
}

export function openSocket(pathAndQuery: string, handlers: SocketHandlers): LiveSocket {
  let ws: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  let probe: ReturnType<typeof setTimeout> | null = null;
  let heard = 0; // frames received so far, of any kind
  let unanswered = 0; // pings sent since the last frame came in

  const api: LiveSocket = {
    send(msg) {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    sendBinary(data) {
      // drop audio instead of queueing it when the line is congested: late audio is worse than missing audio
      if (ws && ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 256_000) ws.send(data);
    },
    get open() {
      return !!ws && ws.readyState === WebSocket.OPEN;
    },
    close() {
      shutDown();
      try {
        ws?.close(1000, "bye");
      } catch {
        /* already closed */
      }
    },
  };

  /** no more reconnects, timers or events */
  function shutDown() {
    stopped = true;
    if (retry) clearTimeout(retry);
    if (beat) clearInterval(beat);
    if (probe) clearTimeout(probe);
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
  }

  function schedule() {
    if (stopped || retry) return;
    handlers.onStatus?.(navigator.onLine === false ? "offline" : "reconnecting");
    const delay = Math.min(4000, 250 * 2 ** Math.min(attempt, 4)) + Math.random() * 200;
    attempt++;
    retry = setTimeout(() => {
      retry = null;
      connect();
    }, delay);
  }

  /**
   * The path is dead although the browser still calls the socket open. A proper close could take a minute
   * to time out on a dead path, so let go of the socket at once and connect again. Its late events are ignored.
   */
  function abandon(sock: WebSocket) {
    if (stopped || ws !== sock) return;
    ws = null;
    try {
      sock.close(4000, "silent");
    } catch {
      /* already closed */
    }
    schedule();
  }

  function wake() {
    // back online or back in the foreground: do not wait for the backoff or for the next heartbeat
    if (stopped || document.visibilityState === "hidden") return;
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      if (retry) clearTimeout(retry);
      retry = null;
      attempt = 0;
      connect();
    } else if (ws.readyState === WebSocket.OPEN && !probe) {
      // The socket may have died while the phone slept or changed networks. Ask the server now:
      // if no frame at all comes back within 3 s, the socket is dead.
      const sock = ws;
      const before = heard;
      api.send({ type: "ping" });
      probe = setTimeout(() => {
        probe = null;
        if (heard === before) abandon(sock);
      }, 3000);
    }
  }

  function connect() {
    // one socket at a time: never open a second while one is open or opening
    if (stopped || (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN))) return;
    let sock: WebSocket;
    try {
      sock = new WebSocket(wsUrl(pathAndQuery));
    } catch {
      schedule();
      return;
    }
    ws = sock;
    sock.binaryType = "arraybuffer";
    sock.onopen = () => {
      if (ws !== sock || stopped) return;
      attempt = 0;
      unanswered = 0;
      handlers.onStatus?.("online");
      handlers.onOpen?.(api);
    };
    sock.onmessage = (ev) => {
      // nothing from a socket that was closed here or replaced
      if (ws !== sock || stopped) return;
      heard++;
      unanswered = 0;
      if (typeof ev.data !== "string") {
        handlers.onBinary?.(ev.data as ArrayBuffer);
        return;
      }
      let msg: ServerMsg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      handlers.onMessage?.(msg, api);
    };
    sock.onclose = (ev) => {
      if (ws !== sock) return;
      ws = null;
      if (stopped) return;
      if (ev.code === 1000 && (ev.reason === "call ended" || ev.reason === "replaced")) {
        shutDown();
        handlers.onEnded?.();
        return;
      }
      schedule();
    };
    sock.onerror = () => {
      /* onclose follows */
    };
  }

  // A ping goes out every 5 s and the server answers each one. Two pings in a row with no frame coming back
  // (10 to 15 s of silence) mean the path is dead, even if the browser has not noticed.
  // Pings are counted, not seconds: a background tab whose timers run late must not drop a healthy socket.
  beat = setInterval(() => {
    if (stopped || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (unanswered >= 2) {
      abandon(ws);
      return;
    }
    unanswered++;
    api.send({ type: "ping" });
  }, 5000);
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);

  handlers.onStatus?.("reconnecting");
  connect();
  return api;
}

/** A read-only live view (stage, Oma, owner): connect with a role token, keep the latest snapshot. */
export function useLiveView<V extends AnyView>(token: string | null, role: V["role"], onBinary?: (data: ArrayBuffer) => void) {
  const [view, setView] = useState<V | null>(null);
  const [connection, setConnection] = useState<Connection>("reconnecting");
  const [denied, setDenied] = useState(false);
  const socket = useRef<LiveSocket | null>(null);
  const binary = useRef(onBinary);
  binary.current = onBinary;

  useEffect(() => {
    if (!token) return;
    let fails = 0;
    const s = openSocket(`/ws?token=${encodeURIComponent(token)}`, {
      onStatus: (c) => {
        setConnection(c);
        // The socket not opening six times in a row usually means the token is no longer valid.
        // It also happens without a network, so this is a hint, taken back as soon as the socket opens.
        if (c === "online") {
          fails = 0;
          setDenied(false);
        } else if (++fails >= 6) setDenied(true);
      },
      onMessage: (msg) => {
        if (msg.type === "view" && msg.view.role === role) setView(msg.view as V);
      },
      onBinary: (d) => binary.current?.(d),
    });
    socket.current = s;
    return () => {
      s.close();
      socket.current = null;
    };
  }, [token, role]);

  return { view, connection, socket, denied };
}
