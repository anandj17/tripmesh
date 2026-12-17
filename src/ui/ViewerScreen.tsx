import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { SyncEngine } from '../core';
import type { FileStore } from '../rn/fileStore';
import { saveToGallery } from '../rn/photos';
import { EmptyState, Header, IconButton } from './components';
import { clipLength, isVideo, shortDate } from './format';
import type { Nav } from './nav';
import { space, ui } from './theme';
import { useToast } from './toast';
import { useEngineVersion } from './useEngine';

export function ViewerScreen(props: { engine: SyncEngine; store: FileStore; tripId: string; photoId: string; nav: Nav }) {
  const { engine, store, tripId, photoId, nav } = props;
  useEngineVersion(engine, tripId);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const rec = engine.getAlbum(tripId)?.records[photoId];

  if (!rec || rec.deleted) {
    return (
      <View style={ui.screen}>
        <Header onBack={nav.pop} />
        <EmptyState icon="trash-outline" title="Deleted" body="The person who added this deleted it." />
      </View>
    );
  }

  const full = engine.hasFile(tripId, 'full', photoId) ? store.uriFor(tripId, 'full', photoId) : null;
  const thumb = engine.hasFile(tripId, 'thumb', photoId) ? store.uriFor(tripId, 'thumb', photoId) : null;
  const mine = rec.author === engine.identity.deviceId;
  const uri = full ?? thumb;
  const video = isVideo(rec);
  const noun = video ? 'video' : 'photo';
  const Noun = video ? 'Video' : 'Photo';

  const save = async () => {
    if (!full) {
      toast(`The full ${noun} is still on its way. Try again once it has arrived.`, 'info');
      return;
    }
    setSaving(true);
    try {
      await saveToGallery(full);
      toast('Saved to your gallery');
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const skipped = !full && engine.isFullSkipped(tripId, photoId);

  const download = () => {
    const now = engine.downloadFull(tripId, photoId);
    toast(now ? `Downloading full ${noun}…` : 'It will download when someone who has it is nearby', now ? 'success' : 'info');
  };

  const more = () =>
    Alert.alert(`This ${noun} on your phone`, 'Only this phone is affected. Others keep their copies.', [
      ...(full
        ? [
            {
              text: 'Remove full-size copy (keep preview)',
              onPress: async () => {
                await engine.removeFromDevice(tripId, [photoId], 'full');
                toast('Full-size copy removed');
              },
            },
          ]
        : []),
      {
        text: 'Hide from this phone',
        style: 'destructive' as const,
        onPress: async () => {
          await engine.removeFromDevice(tripId, [photoId], 'hide');
          toast(`${Noun} hidden. Restore it in Storage.`);
          nav.pop();
        },
      },
      { text: 'Cancel', style: 'cancel' as const },
    ]);

  const del = () =>
    Alert.alert(`Delete ${noun}?`, "It will be removed from everyone's phone in this trip.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await engine.deletePhoto(tripId, photoId);
          toast(`${Noun} deleted`);
          nav.pop();
        },
      },
    ]);

  const white = '#FFFFFF';
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: space.sm }}>
        <IconButton icon="chevron-back" label="Back" color={white} onPress={nav.pop} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: white, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
            {mine ? 'You' : rec.authorName || 'Someone'}
          </Text>
          <Text style={{ color: '#CBD5E1', fontSize: 13 }}>{shortDate(rec.createdAt)}{video ? ` · ${clipLength(rec.duration)}` : ''}</Text>
        </View>
        {saving ? <ActivityIndicator color={white} style={{ marginHorizontal: 10 }} /> : <IconButton icon="download-outline" label="Save to gallery" color={full ? white : '#64748B'} onPress={save} />}
        {mine ? <IconButton icon="trash-outline" label="Delete" color={white} onPress={del} /> : null}
        <IconButton icon="ellipsis-horizontal" label="More" color={white} onPress={more} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        {video && full ? (
          <ClipPlayer uri={full} />
        ) : uri ? (
          <Image source={{ uri }} style={{ flex: 1 }} resizeMode="contain" blurRadius={full ? 0 : 3} />
        ) : (
          <View style={{ alignItems: 'center', gap: space.md }}>
            <ActivityIndicator color={white} />
            <Text style={{ color: white }}>Waiting for this {noun}…</Text>
          </View>
        )}
        {!full && uri && skipped ? (
          <Pressable
            onPress={download}
            style={{ position: 'absolute', bottom: space.xl, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }}
          >
            <Text style={{ color: '#000', fontWeight: '600' }}>Download full {noun}</Text>
          </Pressable>
        ) : !full && uri ? (
          <View style={{ position: 'absolute', bottom: space.xl, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}>
            <ActivityIndicator size="small" color={white} />
            <Text style={{ color: white }}>Waiting for full {noun}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Plays a video file with the system controls; starts playing when opened. */
function ClipPlayer(props: { uri: string }) {
  const player = useVideoPlayer(props.uri, (p) => {
    p.loop = false;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}
