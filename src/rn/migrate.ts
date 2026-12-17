import { Directory, Paths } from 'expo-file-system';

/**
 * One-time move of local data from the app's old name (TripSync) to the new one (TripMesh).
 * Runs before anything reads storage. If both exist, the new folder wins and the old one is kept.
 */
export function migrateStorage(): void {
  try {
    const old = new Directory(Paths.document, 'tripsync');
    const neu = new Directory(Paths.document, 'tripmesh');
    if (old.exists && !neu.exists) old.rename('tripmesh');
  } catch (e) {
    console.warn('storage migration failed', e);
  }
}

migrateStorage();
