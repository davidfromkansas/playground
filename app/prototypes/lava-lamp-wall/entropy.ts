/**
 * Our own little LavaRand, following Cloudflare's published design:
 *
 *   seed = KDF(photo hash || previous seed || system randomness)
 *   output = CSPRNG(seed)
 *
 * KDF is HKDF-SHA-256 and the CSPRNG is AES-256-CTR, both from Web Crypto.
 * The browser's own crypto.getRandomValues is always mixed in, so even if
 * the simulated lamps were predictable the output stays as strong as the
 * browser's generator. The lamps (and your pointer) can only add to it.
 */

const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(s: string) {
  const clean = s.trim().toLowerCase();
  if (!/^([0-9a-f]{2})+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toBase64(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(s: string) {
  try {
    const bin = atob(s.trim());
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function concat(parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function cryptoAvailable() {
  return typeof crypto !== "undefined" && !!crypto.subtle;
}

export async function sha256(data: Bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

export class LavaRand {
  private seed: Bytes = new Uint8Array(32);
  private key: CryptoKey | null = null;
  private counter: Bytes = new Uint8Array(16);
  private queue: Promise<unknown> = Promise.resolve();
  reseeds = 0;

  get ready() {
    return this.key !== null;
  }

  /** Mix a new photo (plus any extra noise, e.g. pointer timings) into the seed. */
  reseed(photo: Bytes, extra: Uint8Array) {
    return this.serial(async () => {
      const photoHash = await sha256(photo);
      const system = crypto.getRandomValues(new Uint8Array(32));
      const material = concat([photoHash, this.seed, system, extra]);
      const ikm = await crypto.subtle.importKey("raw", material, "HKDF", false, [
        "deriveBits",
      ]);
      const bits = await crypto.subtle.deriveBits(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: this.seed,
          info: enc.encode("lava-lamp-wall seed v1"),
        },
        ikm,
        256,
      );
      this.seed = new Uint8Array(bits);
      this.key = await crypto.subtle.importKey(
        "raw",
        this.seed,
        "AES-CTR",
        false,
        ["encrypt"],
      );
      this.counter = new Uint8Array(16);
      this.reseeds++;
      return {
        frameHash: hex(photoHash),
        seed: hex(this.seed),
        bytesMixed: photo.length + extra.length + system.length,
      };
    });
  }

  /** n bytes of keystream: AES-256-CTR over zeros. */
  bytes(n: number) {
    return this.serial(async () => {
      if (!this.key) throw new Error("Not seeded yet");
      const blocks = Math.ceil(n / 16);
      const out = await crypto.subtle.encrypt(
        { name: "AES-CTR", counter: this.counter, length: 64 },
        this.key,
        new Uint8Array(blocks * 16),
      );
      bump(this.counter, blocks);
      return new Uint8Array(out).slice(0, n);
    });
  }

  /** Run crypto steps one at a time so a reseed never splits an output. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

/** Add n to the low 64 bits of a big-endian 128-bit counter block. */
export function bump(counter: Uint8Array, n: number) {
  let carry = n;
  for (let i = 15; i >= 8 && carry > 0; i--) {
    const v = counter[i] + (carry & 0xff);
    counter[i] = v & 0xff;
    carry = Math.floor(carry / 256) + (v >> 8);
  }
}

const ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";

/** Unbiased password using rejection sampling on the lava stream. */
export async function password(rand: LavaRand, length: number) {
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < length) {
    for (const b of await rand.bytes(length * 2)) {
      if (b < limit && out.length < length) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}

/** AES-256-GCM. Output is base64(iv || ciphertext). */
export async function encryptText(rand: LavaRand, keyHex: string, text: string) {
  const key = await aesKey(keyHex);
  const iv = await rand.bytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(text),
  );
  return toBase64(concat([iv, new Uint8Array(ct)]));
}

export async function decryptText(keyHex: string, payload: string) {
  const key = await aesKey(keyHex);
  const data = fromBase64(payload);
  if (!data || data.length < 29) throw new Error("Not a ciphertext");
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.slice(0, 12) },
    key,
    data.slice(12),
  );
  return new TextDecoder().decode(pt);
}

async function aesKey(keyHex: string) {
  const raw = fromHex(keyHex);
  if (!raw || raw.length !== 32) throw new Error("Key must be 64 hex characters");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
