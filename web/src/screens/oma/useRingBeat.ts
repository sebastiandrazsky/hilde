import { useEffect, useState } from "react";

/** One cycle of the telephone bell on Oma's phone: one second of ringing, three of pause (phone/ring.ts, "call"). */
const RING_CYCLE_MS = 4000;

/**
 * Counts the bell's cycles while the phone rings. The handset on the answer button moves once per count,
 * so the picture keeps the bell's rhythm for somebody who cannot hear it. 0 while nothing rings.
 */
export function useRingBeat(ringing: boolean): number {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (!ringing) return;
    setBeat(0);
    const id = window.setInterval(() => setBeat((n) => n + 1), RING_CYCLE_MS);
    return () => window.clearInterval(id);
  }, [ringing]);
  return beat;
}
