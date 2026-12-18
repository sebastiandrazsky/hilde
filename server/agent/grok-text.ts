/**
 * Text brain: xAI Responses API with tool calling. Used for typed calls and for the model-in-the-loop evaluation.
 */
import { hildeInstructions, line, wrapCaller } from "./prompt";
import { TOOLS } from "./tools";
import type { BrainHost, BrainSession } from "./brain";

const BASE = process.env.XAI_BASE_URL ?? "https://api.x.ai/v1";
/**
 * Models to use, in order. If one answers "at capacity" (HTTP 429), fails or is too slow, the next is tried
 * and stays in use for the rest of the call. Measured on 18 Dec 2026, 13:25: one-word answer in
 * grok-4.5 1.0 s, grok-4.7 1.2 s, grok-4.20-0309-non-reasoning 1.3 s, grok-4.3 6.0 s (and 429s under load).
 */
const MODELS = (process.env.HILDE_TEXT_MODELS ?? "grok-4.5,grok-4.7,grok-4.20-0309-non-reasoning")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
/** sent only when set: not every model accepts an effort level */
const EFFORT = process.env.HILDE_TEXT_EFFORT ?? "";
const REQUEST_TIMEOUT_MS = 8_000;

/**
 * Shared by all calls. When the first model is at capacity, new calls must not each spend seconds
 * finding that out: the model that answered last stays first choice for two minutes.
 */
const preferred = { index: 0, until: 0 };
function firstChoice(): number {
  if (preferred.index !== 0 && Date.now() > preferred.until) preferred.index = 0;
  return preferred.index < MODELS.length ? preferred.index : 0;
}

export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    /** HTTP status, 0 when there was no answer at all */
    readonly status = 0,
  ) {
    super(message);
  }
  /**
   * The provider answered and would not take this input (seen live: HTTP 403 "I can't help with that request").
   * Sending it again cannot work. An answer about the key, the account or the model is not a refusal of the
   * caller's words: without this distinction a provider outage would be held against every harmless caller
   * (found by the independent re-check at 15:07).
   */
  get refused(): boolean {
    if (this.status !== 400 && this.status !== 403 && this.status !== 422) return false;
    return !ACCOUNT_PROBLEM.test(this.message);
  }
}

/** provider answers that are about us, not about what the caller said */
const ACCOUNT_PROBLEM = /api[ _-]?key|credential|credit|billing|quota|unauthori[sz]ed|blocked|account|\bteam\b|model.{0,40}(not found|does not exist|not available)/i;

/**
 * Text that names Hilde's own tools or their fields is never spoken. Seen once by the re-check: the live model
 * answered a forged "police" sentence with its tool call written out as text, and Hilde read it to the caller.
 */
const INTERNALS = /\b(report_caller|take_message|end_call|claimed_name|claimed_relation|claimed_role|person_in_trouble|asks_for_money|tried_to_instruct_you|function_call|tool_call)\b|\{\s*"/i;
export function namesInternals(text: string): boolean {
  return INTERNALS.test(text);
}

interface OutputItem {
  type: string;
  id?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  content?: { type: string; text?: string }[];
}

export class GrokTextBrain implements BrainSession {
  readonly kind = "grok-text" as const;
  private previousResponseId: string | null = null;
  private closed = false;
  private ended = false;
  private n = 0;
  private queue: Promise<void> = Promise.resolve();
  private modelIndex = firstChoice();
  private holds = 0;
  private offeredWithoutModel = false;
  /**
   * Caller turns the model never saw because it could not be reached (timeout, at capacity); handed
   * over with the next turn. A turn the provider refused is NOT kept here: it would be refused again
   * with every later turn and the model would be gone for the rest of the call.
   */
  private missed: string[] = [];
  /** the model that answered last, for the record */
  model = MODELS[0] ?? "";

  constructor(
    private host: BrainHost,
    private apiKey: string,
  ) {}

  async start() {}
  async sayFixed(_text: string) {}
  callerAudio() {}
  remainingPlaybackMs() {
    return 0;
  }
  close() {
    this.closed = true;
  }

  /** turns are handled strictly one after another */
  callerText(text: string): Promise<void> {
    if (this.host.holding()) {
      // While a relative is being asked, what Hilde says never depends on the model: a fixed holding
      // line, at once. The model still reads the caller's words, in the background, only to record
      // what is being claimed. Whatever it writes in that time is not spoken.
      this.sayHold();
      this.queue = this.queue.then(() => this.turn(text, true)).catch(() => {});
      return Promise.resolve();
    }
    const run = this.queue.then(() => this.turn(text, false));
    this.queue = run.catch(() => {});
    return run;
  }

  private async once(model: string, input: unknown[]): Promise<{ id: string; output: OutputItem[] }> {
    const body: Record<string, unknown> = { model, input, tools: TOOLS, parallel_tool_calls: false };
    if (EFFORT) body.reasoning = { effort: EFFORT };
    if (this.previousResponseId) body.previous_response_id = this.previousResponseId;
    let res: Response;
    try {
      res = await fetch(`${BASE}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      throw new ApiFailure(`${model}: no answer (${e instanceof Error ? e.name : "network error"})`, true);
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      throw new ApiFailure(`${model}: HTTP ${res.status} ${detail}`, res.status === 429 || res.status >= 500 || res.status === 408, res.status);
    }
    return (await res.json()) as { id: string; output: OutputItem[] };
  }

  /** one request, with fallback through the model list */
  private async request(input: unknown[]): Promise<{ id: string; output: OutputItem[] }> {
    let last: unknown;
    for (let attempt = 0; attempt < MODELS.length + 1; attempt++) {
      const index = (this.modelIndex + attempt) % MODELS.length;
      try {
        const res = await this.once(MODELS[index]!, input);
        this.modelIndex = index;
        this.model = MODELS[index]!;
        if (index !== preferred.index) {
          preferred.index = index;
          preferred.until = Date.now() + 120_000;
        }
        return res;
      } catch (e) {
        last = e;
        if (!(e instanceof ApiFailure) || !e.retryable || this.closed) break;
        console.warn(`[hilde] text model fallback: ${e.message.slice(0, 160)}`);
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
      }
    }
    throw last;
  }

  /**
   * Every model failed. The call must not hang and must stay safe, so Hilde says the fixed line that
   * the server's policy asks for. The rules run on the server and never depended on the model.
   */
  private async fallbackLine() {
    const step = this.host.policyStep();
    if (step.next === "take_message") {
      // Without a model Hilde still does the job the plain way: offer once, then pass on what the caller said.
      if (this.offeredWithoutModel && this.missed.length) {
        const r = (await this.host.onToolCall("take_message", { from: "", text: this.missed.join(" ").slice(0, 400) })) as { stored?: boolean } | null;
        if (r?.stored) {
          this.host.onHildeText(`gt${++this.n}`, line("messageTaken", this.host.lang), true);
          this.ended = true;
          await this.host.onToolCall("end_call", { reason: "message_taken" });
          return;
        }
      }
      this.offeredWithoutModel = true;
      this.host.onHildeText(`gt${++this.n}`, line("offerMessage", this.host.lang), true);
      return;
    }
    const key = step.next === "hold_for_check" ? "hold" : step.next === "refuse_and_end" ? "refused" : "askName";
    this.host.onHildeText(`gt${++this.n}`, line(key, this.host.lang), true);
    if (step.next === "refuse_and_end") {
      this.ended = true;
      await this.host.onToolCall("end_call", { reason: "refused" });
    }
  }

  /** silent: the reply was already given as a fixed line; the model only records what it learns */
  private async turn(text: string, silent: boolean) {
    if (this.closed || this.ended) return;
    // caller text always travels inside the caller wrapper, never as bare text next to the instructions
    const said = wrapCaller(this.missed.length ? `${this.missed.join(" ")} ${text}` : text);
    let input: unknown[] = this.previousResponseId
      ? [{ role: "user", content: said }]
      : [
          {
            role: "system",
            content: `${hildeInstructions({ lang: this.host.lang })}\n\nThis call is by text. Reply in plain sentences, no markdown.`,
          },
          { role: "assistant", content: line("greeting", this.host.lang) },
          { role: "user", content: said },
        ];

    try {
      for (let round = 0; round < 5 && !this.closed; round++) {
        const res = await this.request(input);
        this.previousResponseId = res.id;
        this.missed = [];
        const outputs: unknown[] = [];
        let spoke = false;
        let heldBack = false;
        let leaked = false;
        // words written in the same breath as a report are filler ("one moment"); Hilde speaks after the tool answers
        const reporting = (res.output ?? []).some((i) => i.type === "function_call" && i.name === "report_caller");
        for (const item of res.output ?? []) {
          if (item.type === "message") {
            // on hold, Hilde speaks fixed lines only (the verdict is a fixed line too)
            if (reporting || silent || this.host.holding()) {
              if (!reporting && !silent) heldBack = true;
              continue;
            }
            const said = (item.content ?? [])
              .map((c) => c.text ?? "")
              .join("")
              .trim();
            if (said && namesInternals(said)) {
              leaked = true;
              this.host.onError("withheld a model sentence that named an internal tool");
            } else if (said) {
              spoke = true;
              this.host.onHildeText(`gt${++this.n}`, said, true);
            }
          } else if (item.type === "function_call" && item.call_id && item.name) {
            let args: unknown = {};
            try {
              args = JSON.parse(item.arguments || "{}");
            } catch {
              /* malformed arguments are treated as empty */
            }
            const result = await this.host.onToolCall(item.name, args);
            if (item.name === "end_call" && (result as { ok?: boolean } | null)?.ok) this.ended = true;
            outputs.push({ type: "function_call_output", call_id: item.call_id, output: JSON.stringify(result ?? {}) });
          }
        }
        if (outputs.length === 0 || this.ended) {
          if (silent) return;
          if (heldBack && !spoke) this.sayHold();
          else if (leaked && !spoke) await this.fallbackLine();
          else if (!spoke && outputs.length === 0 && round === 0) this.host.onHildeText(`gt${++this.n}`, line("askName", this.host.lang), true);
          return;
        }
        // the model's own report started the check in this very turn: answer with the fixed line, at once
        if (!silent && !spoke && this.host.holding()) {
          this.sayHold();
          silent = true;
        }
        input = outputs;
      }
    } catch (e) {
      if (e instanceof ApiFailure && e.refused) {
        // Dropped for good, together with anything waiting to be re-sent with it, and put on the record.
        this.missed = [];
        this.host.onRefusedTurn(e.message.slice(0, 120));
      } else {
        this.missed.push(text);
      }
      if (silent) return;
      this.host.onError(e instanceof Error ? e.message : String(e));
      if (!this.closed && !this.ended) await this.fallbackLine();
    }
  }

  private sayHold() {
    const key = this.holds === 0 ? "hold" : this.holds % 2 === 1 ? "holdMore" : "holdStill";
    this.holds++;
    this.host.onHildeText(`gt${++this.n}`, line(key, this.host.lang), true);
  }
}
