/** Small fetch helper for the Hilde HTTP API. Errors carry the server's code and plain-language message. */
import type { ErrorCode } from "../../../shared/protocol";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | "network",
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(method: "GET" | "POST", path: string, body?: unknown, bearer?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("network", "No connection to Hilde. Check the network and try again.", 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const e = (json ?? {}) as { error?: ErrorCode; message?: string };
    throw new ApiError(e.error ?? "internal", e.message ?? `The server answered with ${res.status}.`, res.status);
  }
  return json as T;
}

/** read "#key=value&…" from the address, then remove it so a token does not stay visible or get shared by accident */
export function takeHashParam(key: string): string | null {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const v = params.get(key);
  if (v !== null) {
    params.delete(key);
    const rest = params.toString();
    window.history.replaceState(null, "", window.location.pathname + window.location.search + (rest ? `#${rest}` : ""));
  }
  return v;
}

export function remember(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: nothing is remembered */
  }
}

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
