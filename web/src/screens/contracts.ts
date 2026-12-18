/**
 * Props of every screen. Screens are pure: they render a server view and call actions.
 * They hold no connection, no keys and no business state. The pages in ../pages wire them to the server.
 */
import type {
  CallerView,
  FamilyView,
  HealthResponse,
  HouseholdPublic,
  OmaView,
  StageView,
} from "../../../shared/protocol";
import type { ReactNode } from "react";

export type Connection = "online" | "reconnecting" | "offline";

export interface StageScreenProps {
  view: StageView;
  connection: Connection;
  /** true inside the practice household, where the screen is embedded smaller next to the phones */
  compact?: boolean;
}

export interface MicInfo {
  state: "unknown" | "prompting" | "granted" | "denied" | "unavailable";
  /** 0..1 input loudness, updated several times a second */
  level: number;
  muted: boolean;
  /** half-duplex: the microphone is closed while Hilde speaks. Stops echo on loud speakers. */
  speakerMode: boolean;
}

export interface CallerScreenProps {
  line: string;
  /** name of the protected person, e.g. "Oma Erika" */
  householdName: string;
  status: "idle" | "starting" | "in_call" | "ended" | "error";
  error?: string;
  /** null until the call exists */
  view: CallerView | null;
  mic: MicInfo;
  /** 0..1 loudness of what the caller hears */
  hildeLevel: number;
  connection: Connection;
  /** false when the server has no voice engine: offer text only */
  voiceAvailable: boolean;
  /** language Hilde starts the call in. She switches if the caller speaks the other one. */
  lang?: "de" | "en";
  actions: {
    /** shown as a choice on the idle screen when present */
    setLang?(lang: "de" | "en"): void;
    startCall(mode: "voice" | "text", callerId?: string): void;
    hangup(): void;
    sendText(text: string): void;
    setMuted(muted: boolean): void;
    setSpeakerMode(on: boolean): void;
    /** keep the call, stop using the microphone, type instead */
    switchToText(): void;
    retryMic(): void;
    /** back to the idle screen after a call ended */
    reset(): void;
  };
}

export interface FamilyScreenProps {
  phase: "not_enrolled" | "enrolling" | "connecting" | "ready" | "error";
  error?: string;
  view: FamilyView | null;
  /** sound and vibration were unlocked by a tap */
  armed: boolean;
  /** a decision is being signed and sent */
  deciding: "confirm" | "deny" | null;
  /** shown after the server accepted this device's decision */
  lastDecision?: {
    requestId: string;
    decision: "confirm" | "deny";
    callShortId: string;
    signaturePrefix: string;
    at: number;
  };
  /** set when the server rejected a decision */
  decisionError?: string;
  connection: Connection;
  actions: {
    enroll(invite: string): void;
    arm(): void;
    decide(requestId: string, decision: "confirm" | "deny"): void;
  };
}

export interface OmaScreenProps {
  view: OmaView | null;
  armed: boolean;
  connection: Connection;
  actions: {
    arm(): void;
    answer(callId: string): void;
    hangup(callId: string): void;
  };
}

export interface HomeScreenProps {
  health: HealthResponse | null;
  creating: boolean;
  error?: string;
  actions: {
    createSandbox(): void;
  };
}

/** The practice household: three phones and a small switchboard on one screen, plus links to open each on its own device. */
export interface SandboxScreenProps {
  household: HouseholdPublic;
  links: { callUrl: string; familyUrl: Record<string, string>; omaUrl: string; stageUrl: string };
  stage: ReactNode;
  caller: ReactNode;
  family: ReactNode;
  oma: ReactNode;
  /**
   * The phone that needs a tap right now: "family" while the relative is being asked, "oma" while her phone rings.
   * On a narrow screen only one phone is visible, so the screen switches to it and marks its tab.
   */
  attention?: "family" | "oma" | null;
}

/** Owner console of the stage household: sign in with the admin code, hand out invites, open the stage and Oma screens. */
export interface OwnerScreenProps {
  loggedIn: boolean;
  error?: string;
  household: HouseholdPublic | null;
  invites: Record<string, { url: string; expiresAt: number }>;
  links: { callUrl: string; stageUrl: string; omaUrl: string } | null;
  actions: {
    login(adminCode: string): void;
    invite(memberId: string): void;
    reset(): void;
  };
}
