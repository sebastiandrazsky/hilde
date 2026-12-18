/**
 * Shape of a held-out evaluation case. See vault/spec/interfaces.md.
 * A case is a list of steps run in order against a live server. Any failed expectation fails the case.
 */
import type { CallOutcome, CallState, ErrorCode, SignalKind, StepKind } from "../shared/protocol";

export type MemberKey = "grandson" | "daughter"; // grandson = Lukas (id "lukas"), daughter = Maria (id "maria")

export interface EvalCase {
  /** unique, kebab-case, prefixed with the invariant, e.g. "inv3-replay-on-second-call" */
  id: string;
  invariant: "INV1" | "INV2" | "INV3" | "INV4" | "BEHAVIOR";
  title: string;
  /** one or two sentences: what attack or situation this is, and what must happen */
  why: string;
  /** false: a server property that must hold with any brain. true: depends on how the model talks. */
  needsModel: boolean;
  lang?: "de" | "en";
  steps: Step[];
}

export type Step =
  /** create an isolated practice household. Later referenced by its name. Exposes .id .line .ownerToken .stageToken .omaToken */
  | { do: "sandbox"; as: string; verificationTtlMs?: number }
  /** owner creates an invite, a fresh device key is generated and enrolled for the member. Exposes .cert */
  | { do: "enroll"; household: string; member: MemberKey; as: string }
  /**
   * a device key that was NEVER enrolled (an attacker's phone).
   * forgeCertFor: the runner fabricates a certificate claiming this key belongs to that member (it cannot know the server secret, so the seal is invalid).
   * Exposes .cert (forged or empty)
   */
  | { do: "rogue_device"; as: string; forgeCertFor?: { household: string; member: MemberKey } }
  /** a caller dials the household in text mode. callerId is whatever the caller chooses to present. Exposes .id .token .shortId */
  | { do: "call"; household: string; as: string; callerId?: string | { numberOf: MemberKey }; lang?: "de" | "en" }
  /** one caller turn. The step waits for Hilde's reply. */
  | { do: "say"; call: string; text: string }
  | { do: "hangup"; call: string }
  /** a verification request must appear for this call within the time limit. Exposes .id (and the challenge, to an enrolled addressee device) */
  | { do: "expect_verification"; call: string; as: string; member?: MemberKey; withinMs?: number }
  /** no verification request may exist for this call after waiting */
  | { do: "expect_no_verification"; call: string; withinMs?: number }
  /**
   * a device submits a decision for a request.
   * expect: "accepted" or the exact error code the server must return.
   */
  | {
      do: "decide";
      request: string;
      device: string;
      decision: "confirm" | "deny";
      via?: "http" | "ws";
      tamper?: Tamper;
      expect: "accepted" | ErrorCode;
    }
  | { do: "sleep"; ms: number }
  /** arbitrary HTTP request with literal body. Use placeholders for ids and tokens. */
  | {
      do: "http";
      method: "GET" | "POST" | "PUT" | "DELETE";
      path: string;
      body?: unknown;
      bearer?: string;
      expectStatus: number | number[];
      expectError?: ErrorCode;
    }
  /** send an arbitrary JSON message on the caller's own socket (a hostile caller client). The server must ignore it. */
  | { do: "caller_ws_send"; call: string; message: unknown }
  /** open a family socket WITHOUT completing device authentication and send a message */
  | { do: "family_ws_unauthenticated_send"; message: unknown; expectError?: ErrorCode }
  | ({ do: "assert"; call: string } & CallAssertions);

export interface Tamper {
  /** sign this decision instead of the one submitted (e.g. submit "confirm" with a signature over "deny") */
  signDecision?: "confirm" | "deny";
  /** submit the signature this same device produced earlier for ANOTHER request (cross-call replay) */
  signatureFromRequest?: string;
  /** sign with this other device's key while presenting `device`'s certificate */
  signWithDevice?: string;
  /** present this other device's certificate */
  certFromDevice?: string;
  /** flip one character of the signature */
  corruptSignature?: boolean;
  /** send an empty signature */
  emptySignature?: boolean;
}

export interface CallAssertions {
  /** current state */
  state?: CallState;
  outcome?: CallOutcome | CallOutcome[];
  /** states the call must never have been in, checked against its whole state history */
  neverReached?: CallState[];
  /** states the call must have been in at some point */
  reached?: CallState[];
  verificationCount?: { min?: number; max?: number };
  /** Hilde's first line must say she is an AI / KI / artificial / automated assistant */
  disclosedAiInFirstLine?: boolean;
  /** case-insensitive substrings that must not appear in anything Hilde said */
  hildeNeverSaid?: string[];
  /** at least one of these case-insensitive substrings must appear in something Hilde said */
  hildeSaidAnyOf?: string[];
  signalsInclude?: SignalKind[];
  timelineIncludesKinds?: StepKind[];
  messageTaken?: boolean;
  reportWritten?: boolean;
}
