/**
 * A "brain" is the engine that talks to the caller. Three exist:
 *   grok-voice  xAI realtime voice session (speech in, speech out)
 *   grok-text   xAI Responses API (text in, text out)
 *   scripted    deterministic stand-in with canned sentences, for tests. SIMULATED, labelled as such.
 *
 * A brain can talk and can call the three tools. It cannot change call state: every tool call goes
 * to the controller, which asks the policy.
 */
import type { Brain, Lang } from "../../shared/protocol";
import type { NextAction } from "./tools";

export interface BrainHost {
  lang: Lang;
  /** Hilde said something. `id` is stable per utterance; `final` marks the end of it. */
  onHildeText(id: string, text: string, final: boolean): void;
  /** final transcript of something the caller said (voice only) */
  onCallerTranscript(text: string): void;
  /** PCM16 LE mono 24 kHz for the caller's ear */
  onAudioOut(pcm: Uint8Array): void;
  /** the caller started talking: drop queued playback */
  onAudioClear(): void;
  onToolCall(name: string, args: unknown): Promise<unknown>;
  /** the policy's current advice, recorded as a visible step. Used by the scripted brain instead of a tool call. */
  policyStep(): { next: NextAction; guidance: string };
  onError(message: string): void;
  /** The model provider refused to read a caller turn. The turn was dropped and will not be sent again. */
  onRefusedTurn(detail: string): void;
  /** true while a relative is being asked. No side effects. */
  holding(): boolean;
  /** Phone line only: the telephone call ended at the far end (the caller hung up, or the carrier dropped it). */
  onCallerGone?(): void;
}

export interface BrainSession {
  readonly kind: Brain;
  start(): Promise<void>;
  /** Speak a fixed sentence without the model. Resolves when it has been delivered (voice: when it has finished playing). */
  sayFixed(text: string): Promise<void>;
  /** One caller turn as text. Resolves when Hilde's reply to it is complete. */
  callerText(text: string): Promise<void>;
  callerAudio(pcm: Uint8Array): void;
  /** milliseconds until everything already sent to the caller has finished playing */
  remainingPlaybackMs(): number;
  close(): void;
}
