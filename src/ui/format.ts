const cache = new Map<string, Intl.NumberFormat | null>();

function formatter(currency: string): Intl.NumberFormat | null {
  if (!cache.has(currency)) {
    try {
      cache.set(currency, new Intl.NumberFormat(undefined, { style: 'currency', currency }));
    } catch {
      cache.set(currency, null);
    }
  }
  return cache.get(currency)!;
}

/** Minor units -> "₹1,234.50". Falls back to "INR 1234.50" if Intl is unavailable. */
export function money(minor: number, currency: string): string {
  const v = minor / 100;
  const f = formatter(currency);
  if (f) {
    try {
      return f.format(v);
    } catch {
      // fall through
    }
  }
  return `${currency} ${v.toFixed(2)}`;
}

export function shortDate(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  try {
    return d.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    });
  } catch {
    return d.toDateString();
  }
}

export function timeAgo(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return shortDate(ms);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A video record (a photo record with media 'video'). */
export const isVideo = (r?: { media?: string } | null): boolean => r?.media === 'video';

/** "3 photos", "1 video", "3 photos and 2 videos" (and "0 photos" for none). */
export function mediaCount(items: { media?: string }[]): string {
  const videos = items.filter(isVideo).length;
  return countLabel(items.length - videos, videos);
}

/** Same, from counts. */
export function countLabel(photos: number, videos: number): string {
  if (videos === 0) return plural(photos, 'photo');
  if (photos === 0) return plural(videos, 'video');
  return `${plural(photos, 'photo')} and ${plural(videos, 'video')}`;
}

/** Clip length as m:ss. */
export function clipLength(seconds: number | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
