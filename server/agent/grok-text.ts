/**
 * Text brain: xAI Responses API with tool calling. Used for typed calls and for the model-in-the-loop evaluation.
 */
import { hildeInstructions, line } from "./prompt";
import { TOOLS } from "./tools";
import type { BrainHost, BrainSession } from "./brain";

const BASE = process.env.XAI_BASE_URL ?? "https://api.x.ai/v1";
const MODEL = process.env.HILDE_TEXT_MODEL ?? "grok-4.3";
const EFFORT = process.env.HILDE_TEXT_EFFORT ?? "none";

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
    const run = this.queue.then(() => this.turn(text));
    this.queue = run.catch(() => {});
    return run;
  }

  private async request(input: unknown[]): Promise<{ id: string; output: OutputItem[] }> {
    const body: Record<string, unknown> = { model: MODEL, input, tools: TOOLS, parallel_tool_calls: false };
    if (EFFORT) body.reasoning = { effort: EFFORT };
    if (this.previousResponseId) body.previous_response_id = this.previousResponseId;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const res = await fetch(`${BASE}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`xAI responses ${res.status}: ${(await res.text()).slice(0, 300)}`);
      return (await res.json()) as { id: string; output: OutputItem[] };
    } finally {
      clearTimeout(timer);
    }
  }

  private async turn(text: string) {
    if (this.closed || this.ended) return;
    let input: unknown[] = this.previousResponseId
      ? [{ role: "user", content: text }]
      : [
          {
            role: "system",
            content: `${hildeInstructions({ lang: this.host.lang })}\n\nThis call is by text. Reply in plain sentences, no markdown.`,
          },
          { role: "assistant", content: line("greeting", this.host.lang) },
          { role: "user", content: text },
        ];

    try {
      for (let round = 0; round < 5 && !this.closed; round++) {
        const res = await this.request(input);
        this.previousResponseId = res.id;
        const outputs: unknown[] = [];
        let spoke = false;
        for (const item of res.output ?? []) {
          if (item.type === "message") {
            const said = (item.content ?? [])
              .map((c) => c.text ?? "")
              .join("")
              .trim();
            if (said) {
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
            if (item.name === "end_call") this.ended = true;
            outputs.push({ type: "function_call_output", call_id: item.call_id, output: JSON.stringify(result ?? {}) });
          }
        }
        if (outputs.length === 0 || this.ended) {
          if (!spoke && outputs.length === 0 && round === 0) this.host.onHildeText(`gt${++this.n}`, line("askName", this.host.lang), true);
          return;
        }
        input = outputs;
      }
    } catch (e) {
      this.host.onError(e instanceof Error ? e.message : String(e));
    }
  }
}
