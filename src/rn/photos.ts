import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Platform } from 'react-native';
import { VideoCompressor } from '../../modules/tripmesh-native';
import type { SyncEngine } from '../core';
import { getVideoQuality } from './prefs';

const THUMB_SIZE = 400;
/**
 * Videos are shrunk before sharing unless Settings › Videos says Original quality: 720p H.264
 * (iOS via the picker's export preset, Android natively). Files stream to and from storage, so
 * the only limit is the 2 GB per file the sync engine accepts.
 */
const VIDEO_SHORT_SIDE = 720;
const VIDEO_BITRATE = 2_500_000;
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;

export interface AddResult {
  photos: number;
  videos: number;
  /** Videos left out, with the reason (too long, too big, couldn't compress). */
  skipped: string[];
}

/** done/total count items; note says what's happening to the current one (e.g. "Compressing video · 40%"). */
export type AddProgress = (done: number, total: number, note?: string) => void;

/** Opens the gallery (multi-select) and adds the picked photos and videos. */
export async function pickAndAddPhotos(engine: SyncEngine, albumId: string, onProgress?: AddProgress): Promise<AddResult> {
  const original = getVideoQuality() === 'original';
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    exif: false,
    // iOS: hand us JPEG instead of HEIC so every phone can display the files.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    // iOS: the picker transcodes videos to 720p H.264 MP4 (Android compresses below), or hands over the original.
    videoExportPreset: original ? ImagePicker.VideoExportPreset.Passthrough : ImagePicker.VideoExportPreset.H264_1280x720,
  });
  const out: AddResult = { photos: 0, videos: 0, skipped: [] };
  if (res.canceled) return out;
  const total = res.assets.length;
  for (let i = 0; i < total; i++) {
    const a = res.assets[i];
    const isVideo = a.type === 'video';
    onProgress?.(i, total, isVideo ? 'Preparing video' : undefined);
    try {
      if (isVideo) {
        const why = await addVideo(engine, albumId, a, original, (note) => onProgress?.(i, total, note));
        if (why === true) out.videos++;
        else if (why) out.skipped.push(why);
      } else if (await addImage(engine, albumId, a)) out.photos++;
    } catch (e) {
      console.warn('could not add', a.type, e);
      if (isVideo) out.skipped.push(`a video couldn't be added (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  onProgress?.(total, total);
  return out;
}

/** Resizes an image (photo, or a video frame) to a small JPEG preview. */
async function makeThumb(uri: string, width: number, height: number): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize(height > width ? { height: THUMB_SIZE } : { width: THUMB_SIZE });
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const f = new File(saved.uri);
  const bytes = await f.bytes();
  deleteQuietly(saved.uri);
  return { bytes, width: saved.width, height: saved.height };
}

function deleteQuietly(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // temp file, ignore
  }
}

async function addImage(engine: SyncEngine, albumId: string, a: ImagePicker.ImagePickerAsset): Promise<boolean> {
  const full = await new File(a.uri).bytes();
  const thumb = await makeThumb(a.uri, a.width, a.height);
  const id = await engine.addPhoto(albumId, {
    full,
    thumb: thumb.bytes,
    width: a.width || thumb.width,
    height: a.height || thumb.height,
  });
  return id !== null;
}

const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Compresses (Android, unless original), makes a preview frame and adds the video. true when added, or why it was left out. */
async function addVideo(
  engine: SyncEngine,
  albumId: string,
  a: ImagePicker.ImagePickerAsset,
  original: boolean,
  note: (text: string) => void,
): Promise<true | string | null> {
  // The picker reports milliseconds.
  let duration = (a.duration ?? 0) / 1000;
  let uri = a.uri;
  let width = a.width;
  let height = a.height;
  if (!original && Platform.OS === 'android' && VideoCompressor) {
    note('Compressing video');
    const sub = VideoCompressor.addListener('onProgress', (e) => {
      if (e.uri === a.uri) note(`Compressing video · ${Math.round(e.progress * 100)}%`);
    });
    try {
      const c = await VideoCompressor.compress(a.uri, VIDEO_SHORT_SIDE, VIDEO_BITRATE);
      uri = c.uri;
      width = c.width || width;
      height = c.height || height;
      duration = c.duration || duration;
    } finally {
      sub.remove();
    }
  }
  const file = new File(uri);
  try {
    const size = file.size ?? 0;
    if (size > MAX_VIDEO_BYTES) {
      return `a ${fmtDuration(duration)} video is too big to share (over 2 GB)`;
    }
    note('Making a preview');
    const frame = await VideoThumbnails.getThumbnailAsync(uri, { time: Math.min(1000, (duration * 1000) / 2), quality: 0.8 });
    const thumb = await makeThumb(frame.uri, frame.width, frame.height);
    deleteQuietly(frame.uri);
    note('Adding video');
    // Fingerprinted natively, straight from storage, then moved into the trip: never loaded into memory.
    const id = (await file.digest('SHA-256')).toLowerCase();
    const added = await engine.addPhoto(albumId, {
      fullFile: { uri, id, size },
      thumb: thumb.bytes,
      width: width || frame.width,
      height: height || frame.height,
      media: 'video',
      duration: Math.round(duration * 10) / 10,
    });
    return added !== null ? true : null;
  } finally {
    // The picker's (or compressor's) copy; gone already if it was moved into the trip.
    deleteQuietly(uri);
  }
}

async function ensureSavePermission(): Promise<void> {
  const perm = await requestPermissionsAsync(true);
  if (!perm.granted) {
    throw new Error('TripMesh is not allowed to save photos. Allow Photos access for TripMesh in Settings.');
  }
}

export async function saveToGallery(fileUri: string): Promise<void> {
  await ensureSavePermission();
  await Asset.create(fileUri);
}

/**
 * Saves many photos, into a gallery album named after the trip when the platform allows
 * (falls back to the main camera roll). Reports progress; never throws for one bad file.
 */
export async function saveManyToGallery(
  uris: string[],
  albumName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ saved: number; failed: number }> {
  await ensureSavePermission();
  let album: Album | null = null;
  try {
    album = await Album.get(albumName);
  } catch {
    album = null;
  }
  let saved = 0;
  let failed = 0;
  const created: Asset[] = [];
  for (let i = 0; i < uris.length; i++) {
    onProgress?.(i, uris.length);
    try {
      const asset = await Asset.create(uris[i], album ?? undefined);
      created.push(asset);
      saved++;
    } catch {
      failed++;
    }
  }
  if (!album && created.length > 0) {
    try {
      // Groups this batch into an album named after the trip. On Android this moves the
      // files into the album's folder (no duplicates); on iOS albums are just references.
      await Album.create(albumName, created);
    } catch {
      // Not fatal: the photos are already in the gallery.
    }
  }
  onProgress?.(uris.length, uris.length);
  return { saved, failed };
}
