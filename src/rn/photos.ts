import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import type { SyncEngine } from '../core';

const THUMB_SIZE = 400;

/** Opens the gallery (multi-select) and adds the picked photos. Returns how many were added. */
export async function pickAndAddPhotos(
  engine: SyncEngine,
  albumId: string,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    exif: false,
    // iOS: hand us JPEG instead of HEIC so every phone can display the files.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (res.canceled) return 0;
  let added = 0;
  for (let i = 0; i < res.assets.length; i++) {
    onProgress?.(i, res.assets.length);
    try {
      if (await addOne(engine, albumId, res.assets[i])) added++;
    } catch (e) {
      console.warn('could not add photo', e);
    }
  }
  onProgress?.(res.assets.length, res.assets.length);
  return added;
}

async function addOne(engine: SyncEngine, albumId: string, a: ImagePicker.ImagePickerAsset): Promise<boolean> {
  const full = await new File(a.uri).bytes();
  const ctx = ImageManipulator.manipulate(a.uri);
  ctx.resize(a.height > a.width ? { height: THUMB_SIZE } : { width: THUMB_SIZE });
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const thumbFile = new File(saved.uri);
  const thumb = await thumbFile.bytes();
  try {
    thumbFile.delete();
  } catch {
    // temp file, ignore
  }
  const id = await engine.addPhoto(albumId, {
    full,
    thumb,
    width: a.width || saved.width,
    height: a.height || saved.height,
  });
  return id !== null;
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
