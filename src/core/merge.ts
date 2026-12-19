import { ExpenseData, Member, MemberCaps, recordKind, SettlementData, TripRecord } from './types';

export interface MergeResult {
  changed: boolean;
  /** Ids that became deleted locally because of this merge. */
  newlyDeleted: string[];
}

/** Grow-only set of records keyed by id; `deleted` is a tombstone that always wins. */
export function mergeRecords(
  local: Record<string, TripRecord>,
  incoming: TripRecord[],
): MergeResult {
  let changed = false;
  const newlyDeleted: string[] = [];
  for (const r of incoming) {
    if (!isValidRecord(r)) continue;
    const cur = local[r.id];
    if (!cur) {
      local[r.id] = { ...r, deleted: !!r.deleted };
      changed = true;
      if (r.deleted) newlyDeleted.push(r.id);
    } else if (r.deleted && !cur.deleted) {
      local[r.id] = { ...cur, deleted: true };
      changed = true;
      newlyDeleted.push(r.id);
    }
  }
  return { changed, newlyDeleted };
}

/**
 * Members merge field by field: `lastSeen` is the max of both; name, platform and settings
 * come from the entry with the newer `profileAt` (stamped only by the member themselves).
 * Entries without it (older app versions, or written by an observer) fall back to the old
 * rule: the newer `lastSeen` wins.
 */
export function mergeMembers(local: Record<string, Member>, incoming: Member[]): boolean {
  let changed = false;
  for (const m of incoming) {
    if (!m || typeof m.deviceId !== 'string' || typeof m.lastSeen !== 'number') continue;
    const inProfileAt = typeof m.profileAt === 'number' ? m.profileAt : undefined;
    const cur = local[m.deviceId];
    if (!cur) {
      local[m.deviceId] = memberFrom(m, inProfileAt, undefined);
      changed = true;
      continue;
    }
    const takeProfile =
      inProfileAt !== undefined
        ? cur.profileAt === undefined || inProfileAt > cur.profileAt
        : cur.profileAt === undefined && m.lastSeen > cur.lastSeen;
    if (takeProfile) {
      const next = memberFrom(m, inProfileAt ?? cur.profileAt, cur);
      next.lastSeen = Math.max(cur.lastSeen, m.lastSeen);
      if (JSON.stringify(next) !== JSON.stringify(cur)) {
        local[m.deviceId] = next;
        changed = true;
      }
      continue;
    }
    if (m.lastSeen > cur.lastSeen) {
      cur.lastSeen = m.lastSeen;
      changed = true;
    }
    // Older profile: still fill in details the newer one lacks.
    if (!cur.platform && (m.platform === 'ios' || m.platform === 'android')) {
      cur.platform = m.platform;
      changed = true;
    }
    const caps = cleanCaps(m.caps);
    if (!cur.caps && caps) {
      cur.caps = caps;
      changed = true;
    }
  }
  return changed;
}

function memberFrom(m: Member, profileAt: number | undefined, prev: Member | undefined): Member {
  const platform = m.platform === 'ios' || m.platform === 'android' ? m.platform : prev?.platform;
  const caps = cleanCaps(m.caps) ?? prev?.caps;
  return {
    deviceId: m.deviceId,
    name: String(m.name ?? '').slice(0, 64),
    lastSeen: m.lastSeen,
    ...(platform ? { platform } : {}),
    ...(caps ? { caps } : {}),
    ...(profileAt !== undefined ? { profileAt } : {}),
  };
}

function cleanCaps(c: unknown): MemberCaps | undefined {
  if (!c || typeof c !== 'object') return undefined;
  const o = c as Record<string, unknown>;
  const out: MemberCaps = {};
  for (const k of ['bgSync', 'beacon', 'alerts'] as const) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  return out;
}

const MAX_RECORD_JSON = 8 * 1024;

export function isValidRecord(r: TripRecord): boolean {
  if (
    !r ||
    typeof r !== 'object' ||
    typeof r.id !== 'string' ||
    !/^[0-9a-f]{64}$/.test(r.id) ||
    typeof r.author !== 'string' ||
    typeof r.createdAt !== 'number'
  ) {
    return false;
  }
  if (r.kind !== undefined && (typeof r.kind !== 'string' || r.kind.length > 32)) return false;
  switch (recordKind(r)) {
    case 'photo':
      return true;
    case 'expense':
      return isValidExpense(r.expense);
    case 'settlement':
      return isValidSettlement(r.settlement);
    default:
      // A kind from a newer version: keep and relay it, within reason.
      try {
        return JSON.stringify(r).length <= MAX_RECORD_JSON;
      } catch {
        return false;
      }
  }
}

const isMoney = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const isCurrency = (c: unknown) => typeof c === 'string' && /^[A-Z]{3}$/.test(c);

export function isValidExpense(e: ExpenseData | undefined): boolean {
  if (!e || typeof e !== 'object') return false;
  if (typeof e.title !== 'string' || e.title.length > 200) return false;
  if (!isMoney(e.amount) || e.amount === 0 || !isCurrency(e.currency)) return false;
  if (typeof e.paidBy !== 'string' || typeof e.date !== 'number') return false;
  // Unknown split modes (from newer versions) are fine: balances only use the shares.
  if (typeof e.splitMode !== 'string' || e.splitMode.length > 16) return false;
  if (e.percents !== undefined) {
    if (!e.percents || typeof e.percents !== 'object') return false;
    const bps = Object.values(e.percents);
    if (bps.length > 100 || !bps.every((v) => Number.isSafeInteger(v) && v >= 0)) return false;
    if (bps.reduce((a, b) => a + b, 0) !== 10000) return false;
  }
  if (!e.split || typeof e.split !== 'object') return false;
  const shares = Object.values(e.split);
  if (shares.length === 0 || shares.length > 100 || !shares.every(isMoney)) return false;
  return shares.reduce((a, b) => a + b, 0) === e.amount;
}

export function isValidSettlement(s: SettlementData | undefined): boolean {
  return (
    !!s &&
    typeof s.from === 'string' &&
    typeof s.to === 'string' &&
    s.from !== s.to &&
    isMoney(s.amount) &&
    s.amount > 0 &&
    isCurrency(s.currency) &&
    typeof s.date === 'number'
  );
}
