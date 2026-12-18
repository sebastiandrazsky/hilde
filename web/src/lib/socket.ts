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
  let lastHeard = Date.now();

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
      stopped = true;
      if (retry) clearTimeout(retry);
      if (beat) clearInterval(beat);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      try {
        ws?.close(1000, "bye");
      } catch {
        /* already closed */
      }
    },
  };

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

  function wake() {
    // back online or back in the foreground: do not wait for the backoff
    if (stopped || document.visibilityState === "hidden") return;
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      if (retry) clearTimeout(retry);
      retry = null;
      attempt = 0;
      connect();
    }
  }

  function connect() {
    if (stopped) return;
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
      attempt = 0;
      lastHeard = Date.now();
      handlers.onStatus?.("online");
      handlers.onOpen?.(api);
    };
    sock.onmessage = (ev) => {
      lastHeard = Date.now();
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
        stopped = true;
        handlers.onEnded?.();
        return;
      }
      schedule();
    };
    sock.onerror = () => {
      /* onclose follows */
    };
  }

  beat = setInterval(() => {
    if (stopped || !ws || ws.readyState !== WebSocket.OPEN) return;
    // a connection that says nothing for 45 s is dead, even if the browser has not noticed
    if (Date.now() - lastHeard > 45_000) {
      try {
        ws.close(4000, "silent");
      } catch {
        /* onclose follows */
      }
      return;
    }
    api.send({ type: "ping" });
  }, 15_000);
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
        // the socket never opening at all usually means the token is no longer valid
        if (c === "online") fails = 0;
        else if (++fails >= 6) setDenied(true);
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
