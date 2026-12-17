import { recordKind, TripRecord } from './types';

/** All money is integer minor units (e.g. paise, cents). Currencies are ISO 4217 codes. */

/**
 * Splits an amount equally. The leftover minor units (amount % n) go one each to the
 * first participants, so the shares always add up exactly.
 */
export function splitEqual(amount: number, participants: string[]): Record<string, number> {
  const people = [...new Set(participants)];
  if (people.length === 0) return {};
  const base = Math.floor(amount / people.length);
  let rest = amount - base * people.length;
  const out: Record<string, number> = {};
  for (const p of people) {
    out[p] = base + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
  }
  return out;
}

/** currency -> deviceId -> net (positive: is owed money; negative: owes money). */
export type Balances = Record<string, Record<string, number>>;

export function computeBalances(records: Iterable<TripRecord>): Balances {
  const out: Balances = {};
  const add = (cur: string, who: string, v: number) => {
    const m = (out[cur] ??= {});
    m[who] = (m[who] ?? 0) + v;
  };
  for (const r of records) {
    if (r.deleted) continue;
    if (recordKind(r) === 'expense' && r.expense) {
      const e = r.expense;
      add(e.currency, e.paidBy, e.amount);
      for (const [who, share] of Object.entries(e.split)) add(e.currency, who, -share);
    } else if (recordKind(r) === 'settlement' && r.settlement) {
      const s = r.settlement;
      // Paying someone back raises your balance and lowers theirs.
      add(s.currency, s.from, s.amount);
      add(s.currency, s.to, -s.amount);
    }
  }
  for (const cur of Object.keys(out)) {
    for (const who of Object.keys(out[cur])) if (out[cur][who] === 0) delete out[cur][who];
    if (Object.keys(out[cur]).length === 0) delete out[cur];
  }
  return out;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
  currency: string;
}

/**
 * Suggests few payments that settle everyone up: repeatedly match the biggest debtor
 * with the biggest creditor. Deterministic for the same balances.
 */
export function suggestTransfers(balances: Balances): Transfer[] {
  const out: Transfer[] = [];
  for (const currency of Object.keys(balances).sort()) {
    const entries = Object.entries(balances[currency]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const creditors = entries.filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
    const debtors = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
    const byAmount = (a: { id: string; v: number }, b: { id: string; v: number }) =>
      b.v - a.v || (a.id < b.id ? -1 : 1);
    while (creditors.length && debtors.length) {
      creditors.sort(byAmount);
      debtors.sort(byAmount);
      const c = creditors[0];
      const d = debtors[0];
      const amount = Math.min(c.v, d.v);
      out.push({ from: d.id, to: c.id, amount, currency });
      c.v -= amount;
      d.v -= amount;
      if (c.v === 0) creditors.shift();
      if (d.v === 0) debtors.shift();
    }
  }
  return out;
}

/** What one person owes/is owed per currency (non-zero only). */
export function balanceFor(balances: Balances, deviceId: string): { currency: string; amount: number }[] {
  return Object.keys(balances)
    .sort()
    .map((currency) => ({ currency, amount: balances[currency][deviceId] ?? 0 }))
    .filter((b) => b.amount !== 0);
}

/**
 * Parses user input like "1,234.50" or "12" into minor units. Returns null if invalid.
 * Assumes 2 decimal places (true for almost all currencies).
 */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[\s,_]/g, '');
  if (!/^\d{1,12}(\.\d{0,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.split('.');
  const v = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(v) ? v : null;
}

/** Minor units -> "1234.50" (no symbol, no grouping), for editing. */
export function amountToInput(minor: number): string {
  const whole = Math.floor(minor / 100);
  const frac = minor % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}
