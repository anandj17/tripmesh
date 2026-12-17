import React, { useState } from 'react';
import { Alert, FlatList, Image, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { pickAndAddPhotos, saveManyToGallery } from '../../rn/photos';
import { Button, EmptyState, Fab, IconButton, IconName } from '../components';
import { Spot } from '../art/Spots';
import { clipLength, countLabel, isVideo, mediaCount, plural } from '../format';
import { colors, space, type } from '../theme';
import { useToast } from '../toast';
import { useEngineVersion } from '../useEngine';
import type { TabProps } from './features';

const GAP = 2;

export function PhotosTab({ engine, store, tripId, nav }: TabProps) {
  useEngineVersion(engine, tripId);
  const toast = useToast();
  const { width } = useWindowDimensions();
  const [progress, setProgress] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const photos = engine.getPhotos(tripId);
  const tile = Math.floor((width - GAP * 2) / 3);
  const me = engine.identity.deviceId;
  const tripName = engine.getAlbum(tripId)?.name ?? 'TripMesh';
  const selecting = selected !== null;
  const recs = (ids: string[]) => ids.map((id) => engine.getAlbum(tripId)?.records[id]).filter((r) => !!r);

  const add = async () => {
    try {
      setProgress('Opening…');
      const r = await pickAndAddPhotos(engine, tripId, (done, total, note) => {
        const n = `${Math.min(done + 1, total)} of ${total}`;
        setProgress(note ? (total > 1 ? `${note} (${n})` : note) : `Adding ${n}`);
      });
      if (r.photos + r.videos > 0) toast(`Added ${countLabel(r.photos, r.videos)}`);
      if (r.skipped.length) {
        Alert.alert(
          r.skipped.length === 1 ? 'A video was left out' : `${r.skipped.length} videos were left out`,
          `${r.skipped.map((x) => `• ${x[0].toUpperCase()}${x.slice(1)}`).join('\n')}\n\nVideos can be up to 2 GB each. Trim longer ones in your gallery, then add them again.`,
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add photos", 'error');
    } finally {
      setProgress(null);
    }
  };

  const toggle = (id: string) => {
    const next = new Set(selected ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  /** Saves photos whose full-size file is on this phone; reports the rest. */
  const save = async (ids: string[]) => {
    const ready = ids.filter((id) => engine.hasFile(tripId, 'full', id));
    const missing = ids.length - ready.length;
    if (ready.length === 0) {
      toast('None of these are on this phone in full size yet', 'info');
      return;
    }
    try {
      setProgress(`Saving 0 of ${ready.length}`);
      const uris = ready.map((id) => store.uriFor(tripId, 'full', id)).filter((u): u is string => !!u);
      const { saved, failed } = await saveManyToGallery(uris, tripName, (d, t) => setProgress(`Saving ${Math.min(d + 1, t)} of ${t}`));
      const notes = [missing ? `${missing} not downloaded yet` : '', failed ? `${failed} failed` : ''].filter(Boolean).join(', ');
      toast(`Saved ${failed ? plural(saved, 'item') : mediaCount(recs(ready))} to “${tripName}” in your gallery${notes ? ` (${notes})` : ''}`, failed ? 'info' : 'success');
      setSelected(null);
    } catch (e) {
      Alert.alert("Couldn't save to your gallery", e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  const saveAll = () => {
    const readyRecs = photos.filter((p) => engine.hasFile(tripId, 'full', p.id));
    const ready = readyRecs.length;
    Alert.alert(
      photos.some(isVideo) ? 'Save all photos and videos?' : 'Save all photos?',
      `${mediaCount(readyRecs)} will be saved to an album called “${tripName}” in your gallery.${ready < photos.length ? ` ${photos.length - ready} aren't on this phone in full size yet and will be skipped.` : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save all', onPress: () => void save(photos.map((p) => p.id)) },
      ],
    );
  };

  const freeUp = (ids: string[]) => {
    const mine = ids.filter((id) => engine.getAlbum(tripId)?.records[id]?.author === me).length;
    Alert.alert(
      `Remove ${mediaCount(recs(ids))} from this phone?`,
      `Only this phone is affected. Others keep their copies.${mine ? `\n\n${mine} of these you added yourself. Make sure someone else has them first, or they could be lost.` : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Keep small previews',
          onPress: async () => {
            await engine.removeFromDevice(tripId, ids, 'full');
            setSelected(null);
            toast('Full-size copies removed. Open a photo to download it again.');
          },
        },
        {
          text: 'Hide completely',
          style: 'destructive',
          onPress: async () => {
            await engine.removeFromDevice(tripId, ids, 'hide');
            setSelected(null);
            toast(`Hidden ${mediaCount(recs(ids))}. Restore them in Storage.`);
          },
        },
      ],
    );
  };

  const deleteForEveryone = (ids: string[]) =>
    Alert.alert(`Delete ${mediaCount(recs(ids))} for everyone?`, "They'll be removed from every phone in the trip.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const label = mediaCount(recs(ids));
          for (const id of ids) await engine.deletePhoto(tripId, id);
          setSelected(null);
          toast(`Deleted ${label}`);
        },
      },
    ]);

  if (photos.length === 0) {
    const hidden = engine.getHiddenPhotos(tripId).length;
    return (
      <EmptyState
        art={<Spot kind="photos" width={220} />}
        icon="images-outline"
        title="No photos yet"
        body={
          hidden
            ? `${plural(hidden, 'photo')} hidden on this phone. Add more, or restore them in Storage.`
            : 'Add photos and videos from your gallery. Everyone in the trip gets them when your phones are near each other.'
        }
        action={<Button title={progress ?? 'Add photos'} icon="add" onPress={add} busy={!!progress} style={{ marginTop: space.sm }} />}
      />
    );
  }

  const sel = [...(selected ?? [])];
  const allMine = sel.length > 0 && sel.every((id) => engine.getAlbum(tripId)?.records[id]?.author === me);

  return (
    <View style={{ flex: 1 }}>
      {selecting ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingBottom: space.sm }}>
          <IconButton icon="close" label="Cancel selection" onPress={() => setSelected(null)} />
          <Text style={[type.heading, { flex: 1 }]}>{sel.length ? `${sel.length} selected` : 'Select photos'}</Text>
          <Button
            title={sel.length === photos.length ? 'Select none' : 'Select all'}
            kind="ghost"
            small
            onPress={() => setSelected(sel.length === photos.length ? new Set() : new Set(photos.map((p) => p.id)))}
          />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.sm, paddingBottom: space.xs }}>
          <Text style={[type.caption, { flex: 1 }]}>{mediaCount(photos)} · press and hold to select</Text>
          <Button title="Select" kind="ghost" small onPress={() => setSelected(new Set())} />
          <IconButton icon="download-outline" label="Save all to gallery" size={22} onPress={saveAll} />
        </View>
      )}

      <FlatList
        data={photos}
        keyExtractor={(p) => p.id}
        numColumns={3}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: 110 }}
        extraData={selected}
        renderItem={({ item }) => {
          const uri = engine.hasFile(tripId, 'thumb', item.id) ? store.uriFor(tripId, 'thumb', item.id) : null;
          const isSel = !!selected?.has(item.id);
          const noFull = !engine.hasFile(tripId, 'full', item.id);
          return (
            <Pressable
              onPress={() => (selecting ? toggle(item.id) : nav.push({ name: 'viewer', tripId, photoId: item.id }))}
              onLongPress={() => (selecting ? toggle(item.id) : setSelected(new Set([item.id])))}
              delayLongPress={300}
              style={{ width: tile, height: tile, backgroundColor: colors.surface }}
            >
              {uri ? (
                <Image source={{ uri }} style={{ width: tile, height: tile, opacity: isSel ? 0.7 : 1 }} resizeMode="cover" />
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="cloud-download-outline" size={22} color={colors.faint} />
                </View>
              )}
              {uri && noFull ? (
                <View style={{ position: 'absolute', left: 6, bottom: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, padding: 3 }}>
                  <Ionicons name={engine.isFullSkipped(tripId, item.id) ? 'cloud-outline' : 'hourglass-outline'} size={12} color="#fff" />
                </View>
              ) : null}
              {isVideo(item) ? (
                <View style={{ position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 }}>
                  <Ionicons name="play" size={10} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '600' }}>{clipLength(item.duration)}</Text>
                </View>
              ) : null}
              {selecting ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    borderWidth: 2,
                    borderColor: '#fff',
                    backgroundColor: isSel ? colors.primary : 'rgba(0,0,0,0.25)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {isSel ? <Ionicons name="checkmark" size={15} color="#fff" /> : null}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />

      {selecting ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-around', paddingVertical: space.sm, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Action icon="download-outline" label={progress ?? 'Save'} disabled={!sel.length || !!progress} onPress={() => void save(sel)} />
          <Action icon="phone-portrait-outline" label="Free up space" disabled={!sel.length} onPress={() => freeUp(sel)} />
          {allMine ? <Action icon="trash-outline" label="Delete" danger disabled={!sel.length} onPress={() => deleteForEveryone(sel)} /> : null}
        </View>
      ) : (
        <Fab icon="add" label="Add photos" onPress={add} busy={!!progress && progress.startsWith('Opening')} text={progress ?? undefined} />
      )}
    </View>
  );
}

function Action(props: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const color = props.disabled ? colors.faint : props.danger ? colors.negative : colors.text;
  return (
    <Pressable onPress={props.onPress} disabled={props.disabled} style={{ alignItems: 'center', gap: 2, paddingHorizontal: space.md, paddingVertical: 4 }}>
      <Ionicons name={props.icon} size={22} color={color} />
      <Text style={{ fontSize: 12, color, fontWeight: '600' }}>{props.label}</Text>
    </Pressable>
  );
}
