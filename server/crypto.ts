/**
 * Small crypto helpers: random ids, sealed (MAC'd) tokens, and ECDSA P-256 signature checks.
 * Device signatures use the same WebCrypto call in the browser and here, so the formats match by construction.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { KEY_ALGORITHM, SIGN_ALGORITHM } from "../shared/protocol";

const enc = new TextEncoder();

export function b64uEncode(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function b64uDecode(s: string): Uint8Array | null {
  if (typeof s !== "string" || s.length === 0 || s.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  return new Uint8Array(Buffer.from(s, "base64url"));
}

export function randomId(bytes = 16): string {
  return randomBytes(bytes).toString("base64url");
}

/** Short human code without look-alike characters, e.g. "A7F3". */
export function shortCode(len = 4): string {
  const alphabet = "ACDEFHJKLMNPRTUVWXY34679";
  const buf = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[buf[i]! % alphabet.length];
  return out;
}

function mac(secret: string, data: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

/** payload -> "<base64url JSON>.<base64url HMAC-SHA256>" */
export function seal(secret: string, payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(secret, body).toString("base64url")}`;
}

/** Returns the payload only if the MAC is genuine and (when present) `exp` is in the future. */
export function unseal<T extends Record<string, unknown>>(secret: string, token: unknown, now = Date.now()): T | null {
  if (typeof token !== "string" || token.length > 4096) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const tag = token.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(body) || !/^[A-Za-z0-9_-]+$/.test(tag)) return null;
  const expected = mac(secret, body);
  const given = Buffer.from(tag, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    if (payload === null || typeof payload !== "object") return null;
    const exp = (payload as { exp?: unknown }).exp;
    if (typeof exp === "number" && exp < now) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Accepts only a public P-256 key: no private part, right curve. Returns a clean copy. */
export function cleanPublicJwk(jwk: unknown): JsonWebKey | null {
  if (jwk === null || typeof jwk !== "object") return null;
  const j = jwk as Record<string, unknown>;
  if (j.kty !== "EC" || j.crv !== "P-256") return null;
  if (typeof j.x !== "string" || typeof j.y !== "string") return null;
  if (!/^[A-Za-z0-9_-]{43}$/.test(j.x) || !/^[A-Za-z0-9_-]{43}$/.test(j.y)) return null;
  if ("d" in j) return null;
  return { kty: "EC", crv: "P-256", x: j.x, y: j.y };
}

export function keyFingerprint(jwk: JsonWebKey): string {
  return createHash("sha256").update(`${jwk.x}.${jwk.y}`).digest("hex").slice(0, 16);
}

/** ECDSA P-256 / SHA-256, signature in IEEE P1363 form (64 bytes), base64url. Never throws. */
export async function verifySignature(jwk: JsonWebKey, message: string, signatureB64u: unknown): Promise<boolean> {
  try {
    if (typeof signatureB64u !== "string") return false;
    const sig = b64uDecode(signatureB64u);
    if (!sig || sig.byteLength !== 64) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, KEY_ALGORITHM, false, ["verify"]);
    return await crypto.subtle.verify(SIGN_ALGORITHM, key, sig as BufferSource, enc.encode(message) as BufferSource);
  } catch {
    return false;
  }
}

export function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}
