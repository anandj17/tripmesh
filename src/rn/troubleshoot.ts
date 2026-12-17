import * as Network from 'expo-network';
import { Platform } from 'react-native';
import { Hotspot } from '../../modules/tripmesh-native';
import type { SyncEngine } from '../core';
import { diag } from './diagnostics';
import { offlineNetwork } from './offlineNetwork';
import { PREFERRED_PORT, probe } from './tcpTransport';

/**
 * "Try harder" connection tools for the troubleshooting screen. They don't depend on
 * Bonjour, which some Wi-Fi networks block: they dial addresses directly.
 */

export interface ScanProgress {
  checked: number;
  total: number;
  /** Addresses where something answered on TripMesh's port. */
  answered: string[];
}

export interface ConnectResult {
  /** deviceIds that connected. */
  connected: string[];
  /** Addresses that answered but weren't anyone from the active trip. */
  strangers: string[];
  scanned: number;
}

function isPrivateV4(ip: string): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** This phone's IPv4 addresses on Wi-Fi-like networks (including a hotspot it hosts or joined). */
export async function myAddresses(): Promise<string[]> {
  const out: string[] = [];
  if (Hotspot && Platform.OS === 'android') {
    for (const a of Hotspot.localAddresses()) {
      if (/^(rmnet|ccmni|v4-|tun|dummy|lo)/i.test(a.iface)) continue; // mobile data, VPN
      out.push(a.address);
    }
  }
  try {
    const state = await Network.getNetworkStateAsync();
    const onWifiish = state.type === Network.NetworkStateType.WIFI || offlineNetwork.state.mode !== 'idle';
    const ip = await Network.getIpAddressAsync();
    if (onWifiish && ip) out.push(ip);
  } catch {
    // no address available
  }
  return [...new Set(out.filter(isPrivateV4))];
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

async function connectAll(engine: SyncEngine, hosts: string[], port = PREFERRED_PORT): Promise<{ connected: string[]; strangers: string[] }> {
  const connected = new Set<string>();
  const strangers: string[] = [];
  await pool(hosts, 4, async (host) => {
    const ids = await engine.connectToAddress(host, port);
    if (ids.length) ids.forEach((id) => connected.add(id));
    else strangers.push(host);
  });
  return { connected: [...connected], strangers };
}

/**
 * Checks every address on this phone's Wi-Fi (a /24 around its own address) for TripMesh,
 * then connects to whatever answers. Takes about 5–10 seconds.
 */
export async function scanLocalNetwork(
  engine: SyncEngine,
  onProgress: (p: ScanProgress) => void,
  isCancelled: () => boolean = () => false,
): Promise<ConnectResult> {
  const mine = await myAddresses();
  const prefixes = [...new Set(mine.map((ip) => ip.split('.').slice(0, 3).join('.')))].slice(0, 2);
  const targets: string[] = [];
  for (const p of prefixes) for (let i = 1; i <= 254; i++) {
    const ip = `${p}.${i}`;
    if (!mine.includes(ip)) targets.push(ip);
  }
  diag.log(`troubleshoot: scanning ${targets.length} addresses on ${prefixes.map((p) => `${p}.x`).join(', ') || 'no Wi-Fi'}`);
  const progress: ScanProgress = { checked: 0, total: targets.length, answered: [] };
  onProgress({ ...progress });
  await pool(targets, 40, async (host) => {
    if (isCancelled()) return;
    try {
      const sock = await probe(host, PREFERRED_PORT, 700);
      sock.destroy();
      progress.answered.push(host);
    } catch {
      // nothing there
    }
    progress.checked++;
    if (progress.checked % 8 === 0 || progress.checked === progress.total) onProgress({ ...progress, answered: [...progress.answered] });
  });
  if (isCancelled()) return { connected: [], strangers: [], scanned: progress.checked };
  diag.log(`troubleshoot: ${progress.answered.length} address(es) answered: ${progress.answered.join(', ') || 'none'}`);
  const r = await connectAll(engine, progress.answered);
  return { ...r, scanned: progress.checked };
}

/** Dials addresses we already know for trip members (discovered earlier, or a saved host). */
export async function retryKnownAddresses(engine: SyncEngine): Promise<ConnectResult> {
  const hosts = new Set<string>();
  for (const p of engine.debugInfo().peers) if ((p.via ?? 'tcp') === 'tcp' && p.host) hosts.add(p.host);
  const saved = offlineNetwork.lastNetwork();
  if (saved) saved.hosts.forEach((h) => hosts.add(h));
  const r = await connectAll(engine, [...hosts]);
  return { ...r, scanned: hosts.size };
}

/** Dials one address typed by the user (e.g. read off the other phone's troubleshooting screen). */
export async function connectToTypedAddress(engine: SyncEngine, text: string): Promise<ConnectResult> {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?\s*$/.exec(text);
  if (!m) throw new Error('Type an address like 192.168.1.23');
  const r = await connectAll(engine, [m[1]], m[2] ? Number(m[2]) : PREFERRED_PORT);
  return { ...r, scanned: 1 };
}
