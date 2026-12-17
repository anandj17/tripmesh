import type { SyncEngine } from '../core';

/**
 * Only one trip syncs at a time. Makes `tripId` the active trip (pausing whichever was
 * active) and says so.
 */
export function makeActive(engine: SyncEngine, tripId: string, toast: (text: string) => void): void {
  const prev = engine.activeTripId();
  const name = engine.getAlbum(tripId)?.name ?? 'This trip';
  const prevName = prev && prev !== tripId ? engine.getAlbum(prev)?.name : null;
  void engine.setDisconnected(tripId, false);
  toast(prevName ? `“${name}” is now your active trip. “${prevName}” is paused.` : `“${name}” is now your active trip.`);
}

/** Pauses `tripId`, leaving no trip active. */
export function pauseTrip(engine: SyncEngine, tripId: string, toast: (text: string) => void): Promise<void> {
  toast('Paused. No trip is syncing until you make one active.');
  return engine.setDisconnected(tripId, true);
}

/** Name of the active trip, unless it's `exceptId` (or there is none). */
export function otherActiveName(engine: SyncEngine, exceptId: string): string | null {
  const id = engine.activeTripId();
  return id && id !== exceptId ? (engine.getAlbum(id)?.name ?? null) : null;
}
