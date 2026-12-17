import { sha256 } from '@noble/hashes/sha2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { randomBytes as nobleRandom } from '@noble/hashes/utils.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { concat, toHex, utf8Encode } from './bytes';

export const NONCE_LEN = 24;
export const HANDSHAKE_NONCE_LEN = 16;

/** Uses globalThis.crypto.getRandomValues (polyfilled by expo-crypto on React Native). */
export function randomBytes(n: number): Uint8Array {
  return nobleRandom(n);
}

export function randomId(bytes = 16): string {
  return toHex(randomBytes(bytes));
}

export function sha256Hex(data: Uint8Array): string {
  return toHex(sha256(data));
}

/** Album tag advertised over Bonjour: first 8 bytes of sha256(albumKey || "tag"), hex. */
export function albumTag(albumKey: Uint8Array): string {
  return toHex(sha256(concat(albumKey, utf8Encode('tag'))).subarray(0, 8));
}

export function deriveSessionKey(
  albumKey: Uint8Array,
  nonceClient: Uint8Array,
  nonceServer: Uint8Array,
): Uint8Array {
  return hkdf(sha256, albumKey, concat(nonceClient, nonceServer), utf8Encode('tripmesh-session'), 32);
}

/** Returns nonce(24) || ciphertext. */
export function seal(key: Uint8Array, plaintext: Uint8Array): Uint8Array {
  const nonce = randomBytes(NONCE_LEN);
  const ct = xchacha20poly1305(key, nonce).encrypt(plaintext);
  return concat(nonce, ct);
}

/** Throws if the data was not sealed with this key. */
export function open(key: Uint8Array, sealed: Uint8Array): Uint8Array {
  if (sealed.length < NONCE_LEN + 16) throw new Error('sealed message too short');
  const nonce = sealed.subarray(0, NONCE_LEN);
  return xchacha20poly1305(key, nonce).decrypt(sealed.subarray(NONCE_LEN));
}
