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

/** Percentages are stored as integer basis points: 100% = 10000. */
export const FULL_PERCENT = 10000;

/**
 * Splits an amount by percentages (basis points that sum to FULL_PERCENT). Each person gets
 * the floor of their exact share; the leftover minor units go one each to those with the
 * biggest fractional remainders (ties: biggest percentage, then id), so shares add up exactly
 * and every phone computes the same split.
 */
export function splitByPercent(amount: number, percents: Record<string, number>): Record<string, number> {
  const entries = Object.entries(percents).filter(([, bp]) => bp > 0);
  const total = entries.reduce((a, [, bp]) => a + bp, 0);
  if (total === 0) return {};
  const parts = entries.map(([id, bp]) => {
    const exact = amount * bp;
    return { id, bp, share: Math.floor(exact / total), rem: exact % total };
  });
  let rest = amount - parts.reduce((a, p) => a + p.share, 0);
  const byRemainder = [...parts].sort((a, b) => b.rem - a.rem || b.bp - a.bp || (a.id < b.id ? -1 : 1));
  for (const p of byRemainder) {
    if (rest <= 0) break;
    p.share++;
    rest--;
  }
  const out: Record<string, number> = {};
  for (const p of parts) if (p.share > 0) out[p.id] = p.share;
  return out;
}

/** Parses "33.33" or "50" into basis points (0..FULL_PERCENT). Returns null if invalid. */
export function parsePercent(text: string): number | null {
  const t = text.replace(/[\s%]/g, '');
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.split('.');
  const v = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return v <= FULL_PERCENT ? v : null;
}

/** Basis points -> "33.33" / "50", for editing and display. */
export function percentToInput(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = bp % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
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

/**
 * Who owes whom without simplifying: each person in an expense owes the payer their share,
 * and each recorded payment pays down what the payer owed the receiver. Debts between the
 * same two people (same currency) are netted, so at most one transfer per pair.
 * Every person's net comes out the same as with suggestTransfers; there are just more payments.
 */
export function pairwiseDebts(records: Iterable<TripRecord>): Transfer[] {
  // currency -> "a\u0000b" (a < b) -> amount b owes a (negative: a owes b)
  const pairs: Record<string, Record<string, number>> = {};
  const owe = (cur: string, debtor: string, creditor: string, v: number) => {
    if (debtor === creditor || v === 0) return;
    const m = (pairs[cur] ??= {});
    const [a, b, sign] = debtor < creditor ? [debtor, creditor, -1] : [creditor, debtor, 1];
    const k = `${a}\u0000${b}`;
    m[k] = (m[k] ?? 0) + sign * v;
  };
  for (const r of records) {
    if (r.deleted) continue;
    if (recordKind(r) === 'expense' && r.expense) {
      const e = r.expense;
      for (const [who, share] of Object.entries(e.split)) owe(e.currency, who, e.paidBy, share);
    } else if (recordKind(r) === 'settlement' && r.settlement) {
      const s = r.settlement;
      // from paid to: from's debt to to shrinks (or to now owes from).
      owe(s.currency, s.to, s.from, s.amount);
    }
  }
  const out: Transfer[] = [];
  for (const currency of Object.keys(pairs).sort()) {
    for (const k of Object.keys(pairs[currency]).sort()) {
      const v = pairs[currency][k];
      if (v === 0) continue;
      const [a, b] = k.split('\u0000');
      out.push(v > 0 ? { from: b, to: a, amount: v, currency } : { from: a, to: b, amount: -v, currency });
    }
  }
  return out.sort((x, y) => (x.currency < y.currency ? -1 : x.currency > y.currency ? 1 : y.amount - x.amount));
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
