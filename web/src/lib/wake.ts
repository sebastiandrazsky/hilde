import { useEffect, useRef } from "react";
/**
 * Keeps the screen on while a phone waits for a request or for a ring.
 * A locked phone suspends the page: no socket, no ringer, and the request runs out unanswered.
 *
 * Uses the Screen Wake Lock API (Safari 16.4 and later, Chrome). Where it is missing, or the phone refuses
 * (battery saver), nothing happens: the phone's own auto-lock setting still decides.
 * The browser drops the lock whenever the page is hidden, so it is asked for again each time the page comes back.
 */

interface Sentinel {
  readonly released: boolean;
  release(): Promise<void>;
}

export interface KeepAwake {
  /** ask again, for example from a later tap. Does nothing while the lock is held. */
  request(): void;
  /** stop asking and let the screen sleep again */
  release(): void;
}

export function keepAwake(): KeepAwake {
  const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<Sentinel> } }).wakeLock;
  let lock: Sentinel | null = null;
  let asking = false;
  let done = false;

  function request() {
    if (done || !wakeLock || asking || (lock && !lock.released) || document.visibilityState !== "visible") return;
    asking = true;
    wakeLock.request("screen").then(
      (l) => {
        asking = false;
        if (done) void l.release().catch(() => undefined);
        else lock = l;
      },
      () => {
        // refused: the next return to the page, or the next tap, asks again
        asking = false;
      },
    );
  }

  request();
  document.addEventListener("visibilitychange", request);
  return {
    request,
    release() {
      done = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => undefined);
      lock = null;
    },
  };
}

/**
 * The practice household draws three phones on one page. A browser allows sound after one tap in the page, so the
 * visitor's first tap or key press anywhere turns the ringing on for all of them. A real phone still asks on its own.
 */
export function useFirstTouch(enabled: boolean, run: () => void): void {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!enabled) return;
    const go = () => latest.current();
    // "click", not "pointerdown": on a touch screen only the finished tap counts as the user's gesture for sound
    window.addEventListener("click", go, { capture: true, once: true });
    window.addEventListener("keydown", go, { capture: true, once: true });
    return () => {
      window.removeEventListener("click", go, { capture: true });
      window.removeEventListener("keydown", go, { capture: true });
    };
  }, [enabled]);
}
