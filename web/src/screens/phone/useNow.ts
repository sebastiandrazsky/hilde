import { useEffect, useRef, useState } from "react";

/**
 * The server's clock, estimated on this device, ticking while `active`.
 *
 * Countdowns must not depend on the phone's own clock being right. Every view carries `serverTime`;
 * the difference to the local clock is taken when a view arrives and applied to every later tick.
 */
export function useServerNow(serverTime: number | undefined, active: boolean, everyMs = 250): number {
  const offset = useRef(0);
  const seen = useRef<number | undefined>(undefined);
  if (serverTime !== undefined && seen.current !== serverTime) {
    seen.current = serverTime;
    offset.current = serverTime - Date.now();
  }

  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setTick((n) => (n + 1) % 1_000_000), everyMs);
    return () => window.clearInterval(t);
  }, [active, everyMs]);

  return Date.now() + offset.current;
}
