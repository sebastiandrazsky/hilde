/**
 * The words on Oma's phone. German first; the English line sits under it, dimmed.
 * Pure functions, no browser state.
 */
import type { OmaView } from "../../../../shared/protocol";
import type { Connection } from "../contracts";
import { relationDe, relationEn } from "../phone/text";

export interface Words {
  /** the headline: what is happening */
  de: string;
  /** its second line, shown in the dimmed tone */
  de2?: string;
  en: string;
}

/** "ihr Enkel" -> "Ihr Enkel." */
function sentence(text: string): string {
  const t = text.trim();
  if (!t) return t;
  const head = t.charAt(0).toLocaleUpperCase("de") + t.slice(1);
  return /[.!?…]$/.test(head) ? head : `${head}.`;
}

/**
 * The server writes some lines in both languages, joined by " · " ("Bestätigt … · confirmed …").
 * The part before the dot is German, the rest English.
 */
export function twoLanguages(text: string): { de: string; en?: string } {
  const at = text.indexOf(" · ");
  if (at < 0) return { de: text.trim() };
  const en = text.slice(at + 3).trim();
  return { de: text.slice(0, at).trim(), en: en ? en.charAt(0).toUpperCase() + en.slice(1) : undefined };
}

/** A message for her, as the server words it for this screen, taken apart. */
export interface Said {
  /** the caller's own sentence */
  quote: string;
  /** the name the caller gave; nobody checked it */
  gaveName?: string;
}

const SERVER_MESSAGE = /^(?:Nennt sich · gave the name: (.+?)\. )?Der Anrufer sagte · caller said: „([\s\S]*)“$/;

/**
 * The server writes a message as one line in both languages ("Nennt sich · gave the name: X. Der Anrufer
 * sagte · caller said: „…“"). This returns its two parts, or null for any other wording: then the line is
 * shown as it came.
 */
export function saidByCaller(text: string): Said | null {
  const m = SERVER_MESSAGE.exec(text.trim());
  if (!m || m[2] === undefined) return null;
  return { quote: m[2], gaveName: m[1] };
}

/** "Caller, not verified" -> "Caller, not verified." */
export function fullStop(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/**
 * One sentence per state. `watching` is false while this phone has no connection: then the screen
 * does not claim that Hilde is watching.
 */
export function words(view: OmaView | null, watching: boolean): Words {
  if (!view) return { de: "Einen Moment bitte.", en: "One moment, please." };

  const name = view.call?.verifiedName ?? "";
  const relDe = view.call ? relationDe(view.call.relation) : null;
  const relEn = relDe && view.call ? relationEn(view.call.relation) : null;

  switch (view.status) {
    case "quiet":
      return watching
        ? { de: "Alles ruhig.", de2: "Hilde passt auf.", en: "Everything is quiet. Hilde is watching your phone." }
        : { de: "Alles ruhig.", en: "Everything is quiet." };
    case "hilde_on_call":
      return {
        de: "Hilde telefoniert für Sie.",
        de2: "Sie müssen nichts tun.",
        en: "Hilde is taking a call for you. You do not need to do anything.",
      };
    case "ringing":
      if (!name) return { de: "Ein Anruf für Sie.", en: "A call for you." };
      return {
        de: `${name} ruft an.`,
        de2: relDe ? sentence(relDe) : undefined,
        en: relEn ? `${name}, ${relEn}, is calling.` : `${name} is calling.`,
      };
    case "in_call":
      if (!name) return { de: "Sie telefonieren.", en: "You are on a call." };
      return {
        de: `Sie sprechen mit ${name}.`,
        de2: relDe ? sentence(relDe) : undefined,
        en: relEn ? `You are talking to ${name}, ${relEn}.` : `You are talking to ${name}.`,
      };
  }
}

export interface ConnectionWords {
  tone: "idle" | "safe" | "danger";
  de: string;
  en?: string;
}

/**
 * The line to the server, in words. `hadView` is false until the first view arrived: then the phone is
 * connecting for the first time and nothing was lost.
 */
export function connectionWords(connection: Connection, hadView: boolean): ConnectionWords {
  switch (connection) {
    case "online":
      return { tone: "safe", de: "Mit Hilde verbunden" };
    case "reconnecting":
      return hadView
        ? { tone: "danger", de: "Verbindung wird wiederhergestellt\u00a0…", en: "Connection lost. Reconnecting\u00a0…" }
        : { tone: "idle", de: "Verbindung wird hergestellt\u00a0…", en: "Connecting\u00a0…" };
    case "offline":
      return { tone: "danger", de: "Keine Verbindung. Bitte WLAN prüfen.", en: "No connection. Check the Wi-Fi." };
  }
}

/** True when the relative who confirmed this call is a scripted stand-in. The screen then says so. */
export function confirmedByStandIn(view: OmaView | null): boolean {
  const name = view?.call?.verifiedName.trim().toLowerCase();
  if (!view || !name) return false;
  return view.household.members.some((m) => m.simulated && (m.name.trim().split(/\s+/)[0] ?? "").toLowerCase() === name);
}
