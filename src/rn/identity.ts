import { Directory, File, Paths } from 'expo-file-system';
import { Identity, randomId } from '../core';

const dir = new Directory(Paths.document, 'tripmesh');
const file = new File(dir, 'identity.json');

export function loadIdentity(): Identity | null {
  try {
    if (!file.exists) return null;
    const v = JSON.parse(file.textSync());
    return typeof v.deviceId === 'string' && typeof v.name === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function createIdentity(name: string): Identity {
  const id: Identity = { deviceId: randomId(16), name: name.trim().slice(0, 40) };
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  if (!file.exists) file.create();
  file.writeSync(JSON.stringify(id));
  return id;
}

/** Persists a new display name (the engine is updated separately). */
export function saveIdentityName(name: string): void {
  const cur = loadIdentity();
  if (!cur) return;
  file.writeSync(JSON.stringify({ ...cur, name: name.trim().slice(0, 40) }));
}
