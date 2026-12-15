/**
 * Password hashing and tokens with the Web Crypto API, which both Node and the
 * phone app's WebView provide, so the same auth code runs on the server and on the phone.
 */

const webcrypto = globalThis.crypto;
const enc = new TextEncoder();

const toHex = (buf: ArrayBuffer | Uint8Array) =>
  Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32): string {
  const buf = webcrypto.getRandomValues(new Uint8Array(bytes));
  return toBase64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(text: string): Promise<string> {
  return toHex(await webcrypto.subtle.digest("SHA-256", enc.encode(text)));
}

/** Compare two byte arrays in time that doesn't depend on where they differ. */
function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const PBKDF2_ITERATIONS = 210_000;
const KEY_BITS = 256;

async function pbkdf2(password: string, salt: Uint8Array, iterations: number, bits: number): Promise<Uint8Array> {
  const key = await webcrypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(
    await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, bits),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const key = await pbkdf2(password, salt, PBKDF2_ITERATIONS, KEY_BITS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(key)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts[0] === "pbkdf2-sha256" && parts.length === 4) {
    const expected = fromBase64(parts[3]);
    const actual = await pbkdf2(password, fromBase64(parts[2]), Number(parts[1]), expected.length * 8);
    return equalBytes(actual, expected);
  }
  if (parts[0] === "scrypt" && parts.length === 6) return verifyScrypt(password, parts);
  return false;
}

/** Accounts created on a server before PBKDF2 was used have scrypt hashes (Node only). */
async function verifyScrypt(password: string, [, N, r, p, saltB64, keyB64]: string[]): Promise<boolean> {
  const nodeCrypto = "node:crypto";
  const { scrypt } = (await import(/* @vite-ignore */ nodeCrypto)) as {
    scrypt: (pw: string, salt: Uint8Array, len: number, opts: object, cb: (err: Error | null, key: Uint8Array) => void) => void;
  };
  const expected = fromBase64(keyB64);
  const actual = await new Promise<Uint8Array>((resolve, reject) =>
    scrypt(password, fromBase64(saltB64), expected.length, { N: Number(N), r: Number(r), p: Number(p) }, (err, key) =>
      err ? reject(err) : resolve(new Uint8Array(key)),
    ),
  );
  return equalBytes(actual, expected);
}
