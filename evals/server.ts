/**
 * Starts a local Hilde server for tests and evals, on a free port, and waits until it answers.
 */
import { join } from "node:path";

export interface LocalServer {
  base: string;
  stop(): Promise<void>;
  /** everything the server printed */
  output(): string;
}

export async function startLocalServer(opts: { scriptedOnly?: boolean; env?: Record<string, string> } = {}): Promise<LocalServer> {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const root = join(import.meta.dir, "..");
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (typeof v === "string") env[k] = v;
  Object.assign(env, { PORT: String(port), HILDE_RATE_SCALE: "100000", HILDE_PUBLIC_ORIGIN: "", ...opts.env });
  if (opts.scriptedOnly) {
    // hermetic: no network, no key
    env.HILDE_FORCE_BRAIN = "scripted";
    env.XAI_API_KEY = "";
  }
  const proc = Bun.spawn(["bun", "server/index.ts"], { cwd: root, env, stdout: "pipe", stderr: "pipe" });
  let out = "";
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const dec = new TextDecoder();
    for await (const chunk of stream) out += dec.decode(chunk);
  };
  void pump(proc.stdout);
  void pump(proc.stderr);

  const base = `http://127.0.0.1:${port}`;
  const end = Date.now() + 15_000;
  for (;;) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) break;
    } catch {
      /* not up yet */
    }
    if (proc.exitCode !== null) throw new Error(`the server exited at once:\n${out}`);
    if (Date.now() > end) {
      proc.kill();
      throw new Error(`the server did not answer within 15 s:\n${out}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    base,
    output: () => out,
    stop: async () => {
      proc.kill();
      await proc.exited;
    },
  };
}
