import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { toHex, utf8Encode } from './bytes';
import type { Member } from './types';

/**
 * Bluetooth "I'm nearby" beacons.
 *
 * A phone broadcasts one 128-bit service UUID per trip: HMAC(albumKey, member + day).
 * Only trip members (who have the key) can compute or recognise it; strangers see a random
 * ID that changes daily. It's a whole UUID because iOS can only match exact service UUIDs
 * in the background, which also rules out faster rotation (a suspended app can't update
 * its filters), so the code changes once per UTC day.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

export const beaconDay = (ms: number) => Math.floor(ms / DAY_MS);

export function beaconUuid(albumKey: Uint8Array, deviceId: string, day: number): string {
  const b = hmac(sha256, albumKey, utf8Encode(`tripmesh-beacon|${deviceId}|${day}`)).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x40; // RFC 4122 version 4 / variant bits, so every stack accepts it
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = toHex(b).toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface BeaconTrip {
  albumId: string;
  name: string;
  key: Uint8Array;
  members: Member[];
  muted: boolean;
  createdAt: number;
}

export interface BeaconWatch {
  uuid: string;
  /** Rate-limit key: one notification per member, however many trips you share. */
  key: string;
  tripId: string;
  deviceId: string;
  title: string;
  body: string;
}

export interface BeaconPlan {
  /** This phone's beacon codes for today (one per trip, newest trips first). */
  advertise: string[];
  /** Codes of other members to watch for (yesterday, today, tomorrow). */
  watch: BeaconWatch[];
}

export function planBeacons(
  trips: BeaconTrip[],
  me: string,
  now: number,
  opts: { maxAdvertise?: number; maxWatch?: number } = {},
): BeaconPlan {
  const maxAdvertise = opts.maxAdvertise ?? 4;
  const maxWatch = opts.maxWatch ?? 60;
  const day = beaconDay(now);
  const byNewest = [...trips].sort((a, b) => b.createdAt - a.createdAt);
  const advertise = byNewest.slice(0, maxAdvertise).map((t) => beaconUuid(t.key, me, day));

  // Most recently seen members first, so the cap drops people you haven't seen in a while.
  const candidates: { t: BeaconTrip; m: Member }[] = [];
  for (const t of byNewest) {
    if (t.muted) continue;
    for (const m of t.members) if (m.deviceId !== me) candidates.push({ t, m });
  }
  candidates.sort((a, b) => b.m.lastSeen - a.m.lastSeen);

  const watch: BeaconWatch[] = [];
  const seen = new Set<string>();
  for (const { t, m } of candidates) {
    for (const d of [day, day - 1, day + 1]) {
      if (watch.length >= maxWatch) break;
      const uuid = beaconUuid(t.key, m.deviceId, d);
      if (seen.has(uuid)) continue;
      seen.add(uuid);
      const who = m.name || 'Someone';
      watch.push({
        uuid,
        key: m.deviceId,
        tripId: t.albumId,
        deviceId: m.deviceId,
        title: `${who} is nearby`,
        body: `From “${t.name}”. Open TripMesh to sync.`,
      });
    }
  }
  return { advertise, watch };
}

/** A short stable fingerprint of a plan, to skip pushing identical plans to native code. */
export function planFingerprint(p: BeaconPlan): string {
  return toHex(sha256(utf8Encode(JSON.stringify(p)))).slice(0, 16);
}
