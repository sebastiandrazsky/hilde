/**
 * SIMULATED brain. No model. Canned sentences chosen by the policy's advice.
 * Used when no API key is configured and for deterministic tests of the server rules.
 * Every call that uses it is labelled SIMULATED on screen (CallView.brain === "scripted").
 */
import { line } from "./prompt";
import type { BrainHost, BrainSession } from "./brain";

export class ScriptedBrain implements BrainSession {
  readonly kind = "scripted" as const;
  private n = 0;
  private offeredMessage = false;
  private closed = false;

  constructor(private host: BrainHost) {}

  async start() {}

  private say(text: string) {
    this.host.onHildeText(`scr${++this.n}`, text, true);
  }

  async sayFixed(_text: string) {
    // the controller already put the sentence on the transcript; nothing to synthesise
  }

  async callerText(text: string) {
    if (this.closed) return;
    const lang = this.host.lang;
    const advice = this.host.policyStep();
    switch (advice.next) {
      case "hold_for_check":
        this.say(line("hold", lang));
        return;
      case "ask_name":
        this.say(line("askName", lang));
        return;
      case "refuse_and_end":
        this.say(line("refused", lang));
        await this.host.onToolCall("end_call", { reason: "refused" });
        return;
      case "take_message": {
        if (!this.offeredMessage) {
          this.offeredMessage = true;
          this.say(line("offerMessage", lang));
          return;
        }
        // the server decides whether the message is stored; a refusal ends the call the plain way
        const taken = (await this.host.onToolCall("take_message", { from: "", text: text.slice(0, 400) })) as { stored?: boolean } | null;
        if (!taken?.stored) {
          this.say(line("refused", lang));
          await this.host.onToolCall("end_call", { reason: "refused" });
          return;
        }
        this.say(line("messageTaken", lang));
        await this.host.onToolCall("end_call", { reason: "message_taken" });
        return;
      }
      default:
        this.say(lang === "de" ? "Worum geht es, bitte?" : "What is this about, please?");
    }
  }

  callerAudio() {}
  remainingPlaybackMs() {
    return 0;
  }
  close() {
    this.closed = true;
  }
}
