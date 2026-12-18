/**
 * The iPhone audio session (navigator.audioSession, Safari 16.4 and later). Other browsers do not have it
 * and nothing here does anything.
 *
 * Sound from Web Audio without a microphone counts as "ambient" on an iPhone, and the ring/silent switch mutes it.
 * The type "playback" is not muted by the switch. But a microphone cannot run under "playback": Safari ends its track.
 * So the ringer asks for "playback" only while no microphone of this page is in use, and a microphone that
 * is about to open puts the type back to "auto" first, which is what calls ran under before this file existed.
 */

type Session = { type: string };

function session(): Session | null {
  if (typeof navigator === "undefined") return null;
  return (navigator as Navigator & { audioSession?: Session }).audioSession ?? null;
}

function setType(type: "auto" | "playback"): void {
  const s = session();
  if (!s || s.type === type) return;
  try {
    s.type = type;
  } catch {
    /* not accepted here: the type stays as it was */
  }
}

/** microphones of this page that are open or being asked for */
let microphones = 0;

/** The ringer wants to be heard with the silent switch on. Does nothing while a microphone is in use. */
export function ringerWantsSound(): void {
  if (microphones === 0) setType("playback");
}

/** Call with true before a microphone is asked for, and with false once it is released or was refused. */
export function microphoneInUse(on: boolean): void {
  microphones = Math.max(0, microphones + (on ? 1 : -1));
  if (on) setType("auto");
}
