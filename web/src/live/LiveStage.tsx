/** The stage, wired to the server. Read-only: a stage socket can change nothing. */
import { useEffect } from "react";
import { Notice } from "../design/Notice";
import type { StageView } from "../../../shared/protocol";
import { useLiveView } from "../lib/socket";
import StageScreen from "../screens/Stage";

export function LiveStage({ token, compact = false, onDenied }: { token: string; compact?: boolean; onDenied?: () => void }) {
  const { view, connection, denied } = useLiveView<StageView>(token, "stage");
  useEffect(() => {
    if (denied && !view) onDenied?.();
  }, [denied, view, onDenied]);
  if (!view) {
    return <Notice title={denied ? "This screen's link is no longer valid." : "Connecting to the line…"} theme="dark" fill={!compact} busy={!denied} />;
  }
  return <StageScreen view={view} connection={connection} compact={compact} />;
}
