import { Directory, File, FileMode, Paths } from 'expo-file-system';
import type { AlbumState, FileKind, Store } from '../core';

const SAVE_DEBOUNCE_MS = 500;

/**
 * Layout: <documents>/tripmesh/albums/<albumId>/{state.json, thumbs/<id>.jpg, full/<id>.{jpg,mp4,mov}}
 * Full-size videos keep a video name (players and the gallery go by it); the type is read from the bytes.
 * Downloads arrive in full/<id>.part and are renamed once complete and verified.
 */
export class FileStore implements Store {
  private root = new Directory(Paths.document, 'tripmesh', 'albums');
  private pending = new Map<string, AlbumState>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    ensureDir(this.root);
  }

  async loadAlbums(): Promise<AlbumState[]> {
    const out: AlbumState[] = [];
    for (const entry of this.root.list()) {
      if (!(entry instanceof Directory)) continue;
      const f = new File(entry, 'state.json');
      if (!f.exists) continue;
      try {
        out.push(JSON.parse(await f.text()));
      } catch (e) {
        console.warn('corrupt album state', entry.uri, e);
      }
    }
    return out;
  }

  saveAlbum(state: AlbumState): void {
    this.pending.set(state.id, state);
    if (!this.timer) this.timer = setTimeout(() => this.flush(), SAVE_DEBOUNCE_MS);
  }

  /** Writes pending album states now (call when the app goes to background). */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const st of this.pending.values()) {
      const dir = this.albumDir(st.id);
      const tmp = new File(dir, 'state.json.tmp');
      const dest = new File(dir, 'state.json');
      try {
        tmp.writeSync(JSON.stringify(st));
        if (dest.exists) dest.delete();
        tmp.moveSync(dest);
      } catch (e) {
        console.warn('saving album state failed', e);
      }
    }
    this.pending.clear();
  }

  async listFiles(albumId: string, kind: FileKind): Promise<string[]> {
    const dir = this.kindDir(albumId, kind);
    const ids: string[] = [];
    for (const e of dir.list()) {
      if (!(e instanceof File)) continue;
      const [id, ext] = e.name.split('.');
      if (ext === 'part') {
        // Left over from a download cut off when the app last closed; it starts over.
        try {
          e.delete();
        } catch {
          // ignore
        }
      } else if (ext && EXTS.includes(ext as Ext)) ids.push(id);
    }
    return ids;
  }

  async readFile(albumId: string, kind: FileKind, id: string): Promise<Uint8Array | null> {
    const f = this.file(albumId, kind, id);
    return f.exists ? f.bytes() : null;
  }

  async writeFile(albumId: string, kind: FileKind, id: string, data: Uint8Array): Promise<void> {
    const f = this.file(albumId, kind, id, extFor(data));
    if (!f.exists) f.create({ intermediates: true });
    await f.write(data);
  }

  async fileSize(albumId: string, kind: FileKind, id: string): Promise<number | null> {
    const f = this.file(albumId, kind, id);
    return f.exists ? f.size : null;
  }

  async readChunk(albumId: string, kind: FileKind, id: string, offset: number, length: number): Promise<Uint8Array | null> {
    const f = this.file(albumId, kind, id);
    if (!f.exists) return null;
    const h = f.open(FileMode.ReadOnly);
    try {
      h.offset = offset;
      return await h.readBytes(length);
    } finally {
      h.close();
    }
  }

  async appendPart(albumId: string, kind: FileKind, id: string, data: Uint8Array, offset: number): Promise<void> {
    const f = this.part(albumId, kind, id);
    if (offset === 0 && f.exists) f.delete();
    if (!f.exists) f.create({ intermediates: true });
    const h = f.open(FileMode.ReadWrite);
    try {
      h.offset = offset;
      await h.writeBytes(data);
    } finally {
      h.close();
    }
  }

  async hashPart(albumId: string, kind: FileKind, id: string): Promise<string> {
    return (await this.part(albumId, kind, id).digest('SHA-256')).toLowerCase();
  }

  async commitPart(albumId: string, kind: FileKind, id: string): Promise<void> {
    const f = this.part(albumId, kind, id);
    const dest = this.file(albumId, kind, id, extFor(head(f)));
    if (dest.exists) dest.delete();
    f.moveSync(dest);
  }

  async discardPart(albumId: string, kind: FileKind, id: string): Promise<void> {
    const f = this.part(albumId, kind, id);
    if (f.exists) f.delete();
  }

  /** Moves a picked or compressed file into the trip (copies if it can't be moved). */
  async importFile(albumId: string, kind: FileKind, id: string, uri: string): Promise<void> {
    const src = new File(uri);
    const dest = this.file(albumId, kind, id, extFor(head(src)));
    if (dest.exists) dest.delete();
    try {
      src.moveSync(dest);
    } catch {
      src.copySync(dest);
    }
  }

  async deleteFile(albumId: string, kind: FileKind, id: string): Promise<void> {
    const f = this.file(albumId, kind, id);
    if (f.exists) f.delete();
  }

  async usage(albumId: string): Promise<{ thumbBytes: number; fullBytes: number }> {
    const sum = (kind: FileKind) =>
      this.kindDir(albumId, kind)
        .list()
        .reduce((n, e) => n + (e instanceof File ? e.size || 0 : 0), 0);
    return { thumbBytes: sum('thumb'), fullBytes: sum('full') };
  }

  async deleteAlbum(albumId: string): Promise<void> {
    this.pending.delete(albumId);
    const d = new Directory(this.root, albumId);
    if (d.exists) d.delete();
  }

  /** Deletes temporary files (picker copies, thumbnails being made). Returns bytes freed. */
  clearCache(): number {
    let freed = 0;
    try {
      for (const e of Paths.cache.list()) {
        try {
          freed += e instanceof File ? e.size || 0 : (e as Directory).size ?? 0;
          e.delete();
        } catch {
          // in use or protected; skip
        }
      }
    } catch {
      // cache not readable
    }
    return freed;
  }

  cacheSize(): number {
    try {
      return Paths.cache.list().reduce((n, e) => n + (e instanceof File ? e.size || 0 : (e as Directory).size ?? 0), 0);
    } catch {
      return 0;
    }
  }

  /** file:// URI for <Image>, or null if the file isn't here yet. */
  uriFor(albumId: string, kind: FileKind, id: string): string | null {
    const f = this.file(albumId, kind, id);
    return f.exists ? f.uri : null;
  }

  /** The file for this id: the given extension when writing, else whichever exists (videos are .mp4/.mov). */
  private file(albumId: string, kind: FileKind, id: string, ext?: Ext): File {
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('bad photo id');
    const dir = this.kindDir(albumId, kind);
    if (ext) return new File(dir, `${id}.${ext}`);
    if (kind === 'full') {
      for (const v of ['mp4', 'mov'] as const) {
        const video = new File(dir, `${id}.${v}`);
        if (video.exists) return video;
      }
    }
    return new File(dir, `${id}.jpg`);
  }

  private part(albumId: string, kind: FileKind, id: string): File {
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('bad photo id');
    return new File(this.kindDir(albumId, kind), `${id}.part`);
  }

  private albumDir(albumId: string): Directory {
    if (!/^[0-9a-zA-Z_-]{1,64}$/.test(albumId)) throw new Error('bad album id');
    const d = new Directory(this.root, albumId);
    ensureDir(d);
    return d;
  }

  private kindDir(albumId: string, kind: FileKind): Directory {
    const d = new Directory(this.albumDir(albumId), kind === 'thumb' ? 'thumbs' : 'full');
    ensureDir(d);
    return d;
  }
}

type Ext = 'jpg' | 'mp4' | 'mov';
const EXTS: Ext[] = ['jpg', 'mp4', 'mov'];

/** MP4 and QuickTime files carry "ftyp" at byte 4; QuickTime's brand is "qt  ". */
export function isMp4(data: Uint8Array): boolean {
  return data.length >= 8 && data[4] === 0x66 && data[5] === 0x74 && data[6] === 0x79 && data[7] === 0x70;
}

function extFor(data: Uint8Array): Ext {
  if (!isMp4(data)) return 'jpg';
  const brand = String.fromCharCode(...data.subarray(8, 12));
  return brand === 'qt  ' ? 'mov' : 'mp4';
}

/** The first bytes of a file (enough to tell its type). */
function head(f: File): Uint8Array {
  const h = f.open(FileMode.ReadOnly);
  try {
    return h.readBytesSync(12);
  } finally {
    h.close();
  }
}

function ensureDir(d: Directory): void {
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
}
