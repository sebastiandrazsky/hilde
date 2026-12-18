/** The switchboard, wired to the server. Read-only: a stage socket can change nothing. */
import { useEffect } from "react";
import type { StageView } from "../../../shared/protocol";
import { useLiveView } from "../lib/socket";
import StageScreen from "../screens/Stage";

export function LiveStage({ token, compact = false, onDenied }: { token: string; compact?: boolean; onDenied?: () => void }) {
  const { view, connection, denied } = useLiveView<StageView>(token, "stage");
  useEffect(() => {
    if (denied && !view) onDenied?.();
  }, [denied, view, onDenied]);
  if (!view) {
    return (
      <main style={{ minHeight: compact ? 240 : "100vh", display: "grid", placeItems: "center", background: "var(--board, #2a1b12)", color: "var(--paper, #f3e9d2)", fontFamily: "var(--font-text)" }}>
        <p style={{ fontSize: compact ? 16 : 28 }}>{denied ? "This screen's link is no longer valid." : "Connecting the switchboard…"}</p>
      </main>
    );
  }
  return <StageScreen view={view} connection={connection} compact={compact} />;
}
