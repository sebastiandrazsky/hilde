/**
 * Every word the caller's phone shows or announces, in one place, so the same thing has the same name everywhere.
 *
 * The screen never shows the protected person's name: a caller who does not know it must not learn it here.
 * What Hilde protects is called "the phone" or "this line".
 */
import type { CallerView } from "../../../../shared/protocol";
import type { Tone } from "../../design/ui";
import type { Connection } from "../contracts";

export const HILDE = "Hilde";
export const ROLE = "AI assistant";
/** the voice on the protected phone, once a relative has let the call through */
export const ON_THE_PHONE = "On the phone";

export const IDLE = {
  title: "Hilde answers this line.",
  lede: "She is an AI assistant who answers unknown calls for this household.",
  start: "Start Call",
  type: "Type Instead",
  langLabel: "Hilde speaks",
  numberLabel: "Number shown",
  numberPlaceholder: "Unknown",
  numberHint: "Scammers can show any number. Try a relative’s.",
  micHint: "Use headphones or hold the phone to your ear.",
  textOnly: "Voice is off on this server, so this call is typed.",
  waitOnline: "A call can start when the connection is back.",
} as const;

export const LANGS = [
  { value: "de", label: "Deutsch" },
  { value: "en", label: "English" },
] as const;

export const MIC = {
  promptTitle: "Allow the microphone to talk to Hilde.",
  promptBody: "The browser is asking now. If nothing appears, tap the microphone or lock symbol next to the address and allow it.",
  deniedTitle: "Hilde cannot hear you yet.",
  deniedBody: "Tap the lock or aA symbol next to the address, set Microphone to Allow, then try again.",
  missingTitle: "This browser has no microphone to use.",
  missingBody: "Open this page in Safari or Chrome, not inside another app. Or type to Hilde here.",
} as const;

export const FAILED = {
  title: "The call did not go through.",
  fallback: "The line to Hilde dropped. It was nothing you did.",
} as const;

export const ACTION = {
  retry: "Try Again",
  type: "Type Instead",
  end: "End Call",
  cancel: "Cancel Call",
  done: "Done",
  send: "Send",
} as const;

export const CONTROL = {
  mute: "Mute",
  speaker: "Speaker",
  speakerWhy: "Stops echo on loud speakers.",
  type: "Type",
  end: "End",
  cancel: "Cancel",
} as const;

export const CAPTIONS = {
  label: "What was said",
  empty: "Say hello. What Hilde says appears here.",
  waiting: "Hilde will answer in a moment.",
  waitingTyped: "Hilde will answer in a moment. You type, she answers.",
} as const;

export const CHAT = {
  label: "Conversation",
  empty: "Hilde will answer in a moment. Then type what a caller would say.",
  fieldLabel: "Your words",
  placeholder: "Type what you would say",
  sending: "Sending",
  emptyReason: "Type something first.",
  you: "You",
} as const;

export interface StatusWords {
  tone: Tone;
  /** the dot breathes while something is going on */
  live: boolean;
  /** the short line on screen */
  text: string;
  /** the full sentence for screen readers, said once when it changes */
  spoken: string;
  /** shown with an icon instead of a dot: something is wrong with the connection */
  problem?: boolean;
}

/**
 * The one status line of a call. The connection outranks the call, a wait outranks what the caller does
 * with the microphone, and only then comes who is speaking.
 */
export function callStatus(o: {
  phase: CallerView["phase"];
  connection: Connection;
  typing: boolean;
  muted: boolean;
  hildeSpeaking: boolean;
  /** typed call: the caller's line is the last one, so Hilde's answer is on its way */
  awaitingHilde?: boolean;
}): StatusWords | null {
  if (o.connection === "offline") {
    return { tone: "idle", live: false, problem: true, text: "No connection. Check the Wi-Fi.", spoken: "No connection. Check the Wi-Fi. This page reconnects by itself." };
  }
  if (o.connection === "reconnecting") {
    return o.typing
      ? { tone: "idle", live: true, text: "Reconnecting. Wait a moment before you send.", spoken: "Connection lost. Reconnecting. Your call is still open. Wait a moment before you send." }
      : { tone: "idle", live: true, text: "Reconnecting. Stay on the line.", spoken: "Connection lost. Reconnecting. Stay on the line." };
  }
  switch (o.phase) {
    case "connecting":
      return { tone: "idle", live: true, text: "Calling", spoken: "Connecting you to Hilde." };
    case "on_hold":
      return { tone: "ask", live: true, text: "On hold while Hilde asks a relative", spoken: "Hilde asked you to hold. She is asking a relative." };
    case "ringing_through":
      return { tone: "safe", live: true, text: "Hilde is putting you through", spoken: "Hilde is putting you through. The phone is ringing." };
    case "connected":
      if (o.muted && !o.typing) return { tone: "safe", live: false, text: "Hilde has put you through. You are muted.", spoken: "Hilde has put you through." };
      return { tone: "safe", live: false, text: "Hilde has put you through", spoken: "Hilde has put you through." };
    case "ended":
      return null;
    case "talking":
      if (o.typing) return o.awaitingHilde ? { tone: "idle", live: true, text: "Hilde is answering", spoken: "Hilde is answering." } : null;
      if (o.muted) return { tone: "idle", live: false, text: "You are muted", spoken: "You are talking with Hilde, an AI assistant." };
      if (o.hildeSpeaking) return { tone: "idle", live: true, text: "Hilde is speaking", spoken: "You are talking with Hilde, an AI assistant." };
      return { tone: "idle", live: false, text: "Listening", spoken: "You are talking with Hilde, an AI assistant." };
  }
}

/** what a typed call announces while nothing needs a status line */
export const TYPING_SPOKEN = "You are typing to Hilde, an AI assistant.";

export interface Outcome {
  /** the line parted: the call was refused or never confirmed */
  cut: boolean;
  title: string;
  /** the second, dimmed line of the headline */
  detail: string | null;
}

/**
 * How the call ended, from what this phone saw. The server tells a caller nothing about the family's
 * decision, so the wording stays with facts the caller already has.
 */
export function outcome(o: { hungUpHere: boolean; reached: boolean; rang: boolean; lastFromHilde: string | null }): Outcome {
  if (o.hungUpHere) {
    return { cut: false, title: "You ended the call.", detail: o.reached || o.rang ? null : "Hilde had not put you through." };
  }
  if (o.reached) return { cut: false, title: "The call is over.", detail: "Hilde had put you through." };
  if (o.rang) return { cut: false, title: "The call ended before anyone picked up.", detail: null };
  return {
    cut: true,
    title: "Hilde did not put you through.",
    detail: o.lastFromHilde ? `Hilde said, “${o.lastFromHilde}”` : "You did not reach the phone.",
  };
}
