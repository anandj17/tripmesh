import { fromBase64, toBase64Url, utf8Decode, utf8Encode } from './bytes';

export interface Invite {
  albumId: string;
  name: string;
  /** base64 album key */
  key: string;
}

const PREFIX = 'tripmesh:1:';
/** Codes shared before the app was renamed from TripSync still work. */
const LEGACY_PREFIX = 'tripsync:1:';

function strip(text: string, prefixes: string[]): string | null {
  for (const p of prefixes) if (text.startsWith(p)) return text.slice(p.length);
  return null;
}

export function encodeInvite(inv: Invite): string {
  const json = JSON.stringify({ a: inv.albumId, n: inv.name, k: inv.key });
  return PREFIX + toBase64Url(utf8Encode(json));
}

export function decodeInvite(s: string): Invite | null {
  const text = s.trim();
  const body = strip(text, [PREFIX, LEGACY_PREFIX]);
  if (body === null) return null;
  try {
    const obj = JSON.parse(utf8Decode(fromBase64(body)));
    if (typeof obj.a !== 'string' || typeof obj.n !== 'string' || typeof obj.k !== 'string') return null;
    if (fromBase64(obj.k).length !== 32) return null;
    return { albumId: obj.a, name: obj.n, key: obj.k };
  } catch {
    return null;
  }
}

/** Everything a phone needs to join a host's offline hotspot and reach the host directly. */
export interface NetInvite {
  ssid: string;
  password: string;
  security: 'open' | 'wpa2' | 'wpa3';
  /** Host IPv4 addresses to try (the hotspot's own address first). */
  hosts: string[];
  port: number;
  deviceId: string;
  /** Host's album tags (already public via Bonjour), so we know which albums to sync. */
  tags: string[];
  /** Optional trip invite, so one scan joins the network and the trip. */
  trip?: Invite;
  /** The host reuses this network name and password every time it hosts. */
  fixed?: boolean;
}

const NET_PREFIX = 'tripmesh-net:1:';
const LEGACY_NET_PREFIX = 'tripsync-net:1:';

export function encodeNetInvite(n: NetInvite): string {
  const i = n.trip ? { a: n.trip.albumId, n: n.trip.name, k: n.trip.key } : undefined;
  const json = JSON.stringify({ s: n.ssid, p: n.password, x: n.security, h: n.hosts, o: n.port, d: n.deviceId, t: n.tags, i, f: n.fixed ? 1 : undefined });
  return NET_PREFIX + toBase64Url(utf8Encode(json));
}

export function decodeNetInvite(s: string): NetInvite | null {
  const text = s.trim();
  const body = strip(text, [NET_PREFIX, LEGACY_NET_PREFIX]);
  if (body === null) return null;
  try {
    const o = JSON.parse(utf8Decode(fromBase64(body)));
    if (typeof o.s !== 'string' || typeof o.p !== 'string' || typeof o.d !== 'string') return null;
    if (typeof o.o !== 'number' || !Array.isArray(o.h) || !Array.isArray(o.t)) return null;
    const security = o.x === 'open' || o.x === 'wpa3' ? o.x : 'wpa2';
    return {
      ssid: o.s,
      password: o.p,
      security,
      hosts: o.h.filter((h: unknown) => typeof h === 'string'),
      port: o.o,
      deviceId: o.d,
      tags: o.t.filter((t: unknown) => typeof t === 'string'),
      ...(o.f === 1 ? { fixed: true } : {}),
      ...(o.i && typeof o.i.a === 'string' && typeof o.i.n === 'string' && typeof o.i.k === 'string' && fromBase64(o.i.k).length === 32
        ? { trip: { albumId: o.i.a, name: o.i.n, key: o.i.k } }
        : {}),
    };
  } catch {
    return null;
  }
}
