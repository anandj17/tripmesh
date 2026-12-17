/** In-memory log that works in release builds, shown on the Diagnostics screen. */
const MAX_LINES = 300;
const lines: string[] = [];
const listeners = new Set<() => void>();

export const diag = {
  /** iOS Local Network permission as last checked: granted | denied | unknown | n/a */
  localNetwork: 'not checked' as string,
  /** Result of the last Bonjour publish. */
  published: 'not yet' as string,
  /** Set when the sync engine failed to start (e.g. could not open a port). */
  engineError: null as string | null,
  /** Transports compiled into this build: tcp (Wi-Fi), mpc (iPhone peer-to-peer). */
  transports: [] as string[],
  /** deviceId -> when Bluetooth last heard that member's beacon (this app run). */
  bluetoothSeen: new Map<string, number>(),

  log(msg: string): void {
    const t = new Date();
    const ts = `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
    lines.push(`${ts} ${msg}`);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    if (__DEV__) console.log(`[sync] ${msg}`);
    listeners.forEach((fn) => fn());
  },

  lines(): readonly string[] {
    return lines;
  },

  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
