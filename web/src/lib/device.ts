/**
 * The family phone's key. Generated in the browser with WebCrypto, private key NOT extractable:
 * the page can ask the browser to sign with it, but cannot read it out, and neither can a script
 * injected later. Stored in IndexedDB (which can hold key handles), one device record per household.
 */
import { type EnrollResponse, KEY_ALGORITHM, SIGN_ALGORITHM, enrollProofMessage } from "../../../shared/protocol";
import { api } from "./api";

export interface StoredDevice {
  /** "hh:<householdId>" */
  scope: string;
  keys: CryptoKeyPair;
  cert: string;
  memberId: string;
  memberName: string;
  householdId: string;
  enrolledAt: number;
}

const DB = "hilde";
const STORE = "devices";
const LAST = "last";
/** used when IndexedDB is unavailable (some private modes): the key then lives for this page only */
const memory = new Map<string, StoredDevice>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function loadDevice(scope: string | null): Promise<StoredDevice | null> {
  try {
    const key = scope ?? ((await idb<string | undefined>("readonly", (s) => s.get(LAST))) || null);
    if (!key) return null;
    return ((await idb<StoredDevice | undefined>("readonly", (s) => s.get(key))) as StoredDevice | undefined) ?? memory.get(key) ?? null;
  } catch {
    return (scope ? memory.get(scope) : [...memory.values()].pop()) ?? null;
  }
}

async function saveDevice(d: StoredDevice): Promise<void> {
  memory.set(d.scope, d);
  try {
    await idb("readwrite", (s) => s.put(d, d.scope));
    await idb("readwrite", (s) => s.put(d.scope, LAST));
  } catch {
    /* kept in memory only */
  }
}

export async function forgetDevice(scope: string): Promise<void> {
  memory.delete(scope);
  try {
    await idb("readwrite", (s) => s.delete(scope));
  } catch {
    /* nothing stored */
  }
}

const enc = new TextEncoder();
function b64u(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** ECDSA P-256 over SHA-256. WebCrypto returns the signature as r||s (64 bytes), which is what the server expects. */
export async function signWith(device: { keys: CryptoKeyPair }, message: string): Promise<string> {
  return b64u(await crypto.subtle.sign(SIGN_ALGORITHM, device.keys.privateKey, enc.encode(message)));
}

export function cryptoAvailable(): boolean {
  return typeof crypto !== "undefined" && !!crypto.subtle && typeof indexedDB !== "undefined";
}

/** Make a key on this device and register its public half with the household, using a one-time invite. */
export async function enrollDevice(invite: string): Promise<StoredDevice> {
  const keys = (await crypto.subtle.generateKey(KEY_ALGORITHM, false, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const proof = await signWith({ keys }, enrollProofMessage(invite));
  const r = await api<EnrollResponse>("POST", "/api/enroll", { invite, publicKeyJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, proof });
  const device: StoredDevice = {
    scope: `hh:${r.household.id}`,
    keys,
    cert: r.cert,
    memberId: r.member.id,
    memberName: r.member.name,
    householdId: r.household.id,
    enrolledAt: Date.now(),
  };
  await saveDevice(device);
  return device;
}
