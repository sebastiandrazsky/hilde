/**
 * /sandbox: a private practice household on one screen. The visitor owns it, so the page can enroll
 * the relative's phone by itself. Other devices can join through the links. It shares nothing with the stage household.
 */
import { useEffect, useMemo, useState } from "react";
import type { InviteResponse, SandboxResponse, StageView } from "../../../shared/protocol";
import { api } from "../lib/api";
import { useLiveView } from "../lib/socket";
import { LiveCaller } from "../live/LiveCaller";
import { LiveFamily } from "../live/LiveFamily";
import { LiveOma } from "../live/LiveOma";
import { LiveStage } from "../live/LiveStage";
import SandboxScreen from "../screens/Sandbox";

const KEY = "hilde.sandbox";

async function loadOrCreate(): Promise<SandboxResponse> {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      const s = JSON.parse(saved) as SandboxResponse;
      // still known to the server? (practice households live in memory and end with a restart)
      await api("GET", "/api/owner/household", undefined, s.ownerToken);
      return s;
    }
  } catch {
    /* make a new one */
  }
  const s = await api<SandboxResponse>("POST", "/api/sandbox", {});
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
  return s;
}

export default function SandboxPage() {
  const [box, setBox] = useState<SandboxResponse | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [familyUrl, setFamilyUrl] = useState<Record<string, string>>({});
  // which phone needs a tap right now (on a narrow screen only one phone is visible at a time)
  const { view: board } = useLiveView<StageView>(box?.stageToken ?? null, "stage");
  const callState = board?.activeCall?.state;
  const attention = callState === "verifying" ? "family" : callState === "ringing_oma" ? "oma" : null;

  useEffect(() => {
    let cancelled = false;
    loadOrCreate()
      .then(async (s) => {
        if (cancelled) return;
        setBox(s);
        // an invite for the second relative, so a real second phone can join
        const other = s.household.members.find((m) => m.id !== s.household.members[0]?.id);
        if (other) {
          try {
            const inv = await api<InviteResponse>("POST", "/api/owner/invite", { memberId: other.id }, s.ownerToken);
            if (!cancelled) setFamilyUrl({ [other.id]: inv.url });
          } catch {
            /* the link is optional */
          }
        }
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "The practice household could not be created."));
    return () => {
      cancelled = true;
    };
  }, []);

  const origin = window.location.origin;
  const links = useMemo(
    () =>
      box
        ? {
            callUrl: `${origin}/call/${box.household.line}`,
            familyUrl,
            omaUrl: `${origin}/oma#t=${box.omaToken}`,
            stageUrl: `${origin}/stage#t=${box.stageToken}`,
          }
        : null,
    [box, familyUrl, origin],
  );

  if (error) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 32, fontFamily: "var(--font-text)", textAlign: "center" }}>
        <div>
          <h1 style={{ fontFamily: "var(--font-display)" }}>The practice household did not start.</h1>
          <p>{error}</p>
          <p>
            <a href="/sandbox">Try again</a>
          </p>
        </div>
      </main>
    );
  }
  if (!box || !links) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--board, #2a1b12)", color: "var(--paper, #f3e9d2)", fontFamily: "var(--font-text)" }}>
        <p style={{ fontSize: 24 }}>Setting up your practice household…</p>
      </main>
    );
  }
  const firstMember = box.household.members[0]!;
  return (
    <SandboxScreen
      household={box.household}
      links={links}
      stage={<LiveStage token={box.stageToken} compact />}
      caller={<LiveCaller line={box.household.line} householdName={box.household.protectedName} />}
      family={<LiveFamily scope={`hh:${box.household.id}`} autoEnroll={{ ownerToken: box.ownerToken, memberId: firstMember.id }} />}
      oma={<LiveOma token={box.omaToken} audio={false} />}
      attention={attention}
    />
  );
}
