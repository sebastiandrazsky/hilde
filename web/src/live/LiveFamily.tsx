/**
 * A relative's phone, wired to the server. This is the only place that can let a call through:
 * it holds the device key, proves it when it connects, and signs each decision for one specific request.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { type DecisionResponse, type FamilyView, type InviteResponse, approvalMessage, deviceAuthMessage } from "../../../shared/protocol";
import { ApiError, api } from "../lib/api";
import { type StoredDevice, cryptoAvailable, enrollDevice, forgetDevice, loadDevice, signWith } from "../lib/device";
import { type LiveSocket, openSocket } from "../lib/socket";
import { type KeepAwake, keepAwake, useFirstTouch } from "../lib/wake";
import FamilyScreen from "../screens/Family";
import type { Connection, FamilyScreenProps } from "../screens/contracts";
import { createRinger } from "../screens/phone/ring";

interface Props {
  /** "hh:<householdId>": use the key enrolled for that household. null: the key this device enrolled last. */
  scope: string | null;
  /** an invite from the address bar */
  invite?: string | null;
  /** practice household only: the page owns the household, so it can invite this phone by itself */
  autoEnroll?: { ownerToken: string; memberId: string };
  /** practice household only: the page's first tap turns the ringing on, so this phone shows no button for it */
  armOnFirstTouch?: boolean;
}

export function LiveFamily({ scope, invite, autoEnroll, armOnFirstTouch = false }: Props) {
  const [phase, setPhase] = useState<FamilyScreenProps["phase"]>("connecting");
  const [error, setError] = useState<string | undefined>();
  const [view, setView] = useState<FamilyView | null>(null);
  const [connection, setConnection] = useState<Connection>("reconnecting");
  const [armed, setArmed] = useState(false);
  const [deciding, setDeciding] = useState<"confirm" | "deny" | null>(null);
  const [lastDecision, setLastDecision] = useState<FamilyScreenProps["lastDecision"]>();
  const [decisionError, setDecisionError] = useState<string | undefined>();

  const device = useRef<StoredDevice | null>(null);
  const socket = useRef<LiveSocket | null>(null);
  const ringer = useRef(createRinger());
  /** keeps the screen on once the phone is armed: a locked phone cannot show a request or ring */
  const awake = useRef<KeepAwake | null>(null);
  const viewRef = useRef<FamilyView | null>(null);
  viewRef.current = view;

  /** refusals of this phone's key in a row, without a successful sign-in between them */
  const refusals = useRef(0);
  const connectRef = useRef<((d: StoredDevice) => void) | null>(null);
  const connect = useCallback((d: StoredDevice) => {
    device.current = d;
    socket.current?.close();
    setPhase("connecting");
    socket.current = openSocket("/ws?role=family", {
      onStatus: setConnection,
      // every (re)connect proves the key again: the server sends a fresh nonce, the phone signs it
      onOpen: (s) => s.send({ type: "family.hello", cert: d.cert }),
      onMessage: (msg, s) => {
        if (msg.type === "family.challenge") {
          void signWith(d, deviceAuthMessage(msg.nonce)).then((signature) => s.send({ type: "family.auth", signature }));
        } else if (msg.type === "family.ready") {
          refusals.current = 0;
          setPhase("ready");
          setError(undefined);
        } else if (msg.type === "view" && msg.view.role === "family") {
          setView(msg.view);
        } else if (msg.type === "error" && (msg.code === "unknown_device" || msg.code === "bad_signature")) {
          s.close();
          // One refusal can be a stray (a server that has just restarted, a challenge answered twice). The key is
          // the phone's enrolment, so it is thrown away only when a second attempt in a row is refused as well.
          refusals.current += 1;
          if (refusals.current < 2) {
            window.setTimeout(() => {
              if (device.current === d) connectRef.current?.(d);
            }, 1500);
            return;
          }
          // the household no longer knows this key (it was replaced, or a practice household expired)
          void forgetDevice(d.scope);
          device.current = null;
          setView(null);
          setPhase("not_enrolled");
          setError("This phone is no longer registered with the household. Ask for a new invite.");
        }
      },
    });
  }, []);
  connectRef.current = connect;

  const enroll = useCallback(
    async (code: string) => {
      setPhase("enrolling");
      setError(undefined);
      try {
        connect(await enrollDevice(code.trim()));
      } catch (e) {
        setPhase("not_enrolled");
        setError(e instanceof Error ? e.message : "This phone could not be registered.");
      }
    },
    [connect],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cryptoAvailable()) {
        setPhase("error");
        setError("This browser cannot keep a device key. Open the page in Safari or Chrome, not inside another app.");
        return;
      }
      if (invite) return enroll(invite);
      const have = await loadDevice(scope);
      if (cancelled) return;
      if (have) return connect(have);
      if (autoEnroll) {
        try {
          const inv = await api<InviteResponse>("POST", "/api/owner/invite", { memberId: autoEnroll.memberId }, autoEnroll.ownerToken);
          if (!cancelled) await enroll(inv.invite);
        } catch (e) {
          if (!cancelled) {
            setPhase("error");
            setError(e instanceof Error ? e.message : "This phone could not be registered.");
          }
        }
        return;
      }
      setPhase("not_enrolled");
    })();
    return () => {
      cancelled = true;
      socket.current?.close();
      ringer.current.stop();
      awake.current?.release();
      awake.current = null;
    };
    // run once per mount: the props identify the phone and do not change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ring while a request is waiting for this relative
  const pendingId = view?.pending?.status === "pending" ? view.pending.id : null;
  useEffect(() => {
    if (pendingId) {
      ringer.current.start("verify");
      setDecisionError(undefined);
    } else ringer.current.stop();
  }, [pendingId]);

  const decide = useCallback(async (requestId: string, decision: "confirm" | "deny") => {
    const d = device.current;
    const pending = viewRef.current?.pending;
    if (!d || !pending || pending.id !== requestId || !pending.challenge) return;
    // read now: once the server has the decision, its next view may have no active call any more
    const callShortId = viewRef.current?.activeCall?.shortId ?? "";
    setDeciding(decision);
    setDecisionError(undefined);
    ringer.current.stop();
    try {
      // the signature covers this household, this call, this request, this member, a server nonce, an expiry, and the decision
      const signature = await signWith(d, approvalMessage(pending.challenge, decision));
      await api<DecisionResponse>("POST", `/api/verify/${encodeURIComponent(requestId)}/decision`, { cert: d.cert, decision, signature });
      setLastDecision({ requestId, decision, callShortId, signaturePrefix: signature.slice(0, 16), at: Date.now() });
    } catch (e) {
      setDecisionError(e instanceof ApiError ? e.message : "The answer could not be sent. Try again.");
    } finally {
      setDeciding(null);
    }
  }, []);

  const arm = (quiet = false) => {
    void ringer.current.arm(quiet);
    if (awake.current) awake.current.request();
    else awake.current = keepAwake();
    setArmed(true);
  };
  useFirstTouch(armOnFirstTouch && !armed, () => arm(true));

  return (
    <FamilyScreen
      phase={phase}
      error={error}
      view={view}
      armed={armed || armOnFirstTouch}
      deciding={deciding}
      lastDecision={lastDecision}
      decisionError={decisionError}
      connection={connection}
      actions={{
        enroll: (code) => void enroll(code),
        arm: () => arm(),
        decide: (requestId, decision) => void decide(requestId, decision),
      }}
    />
  );
}
