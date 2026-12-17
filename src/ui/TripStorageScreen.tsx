import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import type { SyncEngine } from '../core';
import { Button, Divider, Header, ListRow, Section } from './components';
import { plural } from './format';
import type { Nav } from './nav';
import { bytes } from './SyncProgress';
import { colors, space, type, ui } from './theme';
import { useToast } from './toast';
import { useEngineVersion } from './useEngine';

/** What this trip keeps on this phone. Nothing here affects other members. */
export function TripStorageScreen(props: { engine: SyncEngine; tripId: string; nav: Nav }) {
  const { engine, tripId, nav } = props;
  const version = useEngineVersion(engine, tripId);
  const toast = useToast();
  const [usage, setUsage] = useState<{ thumbBytes: number; fullBytes: number } | null>(null);
  useEffect(() => {
    engine.storageUsage(tripId).then(setUsage, () => setUsage(null));
  }, [engine, tripId, version]);

  const trip = engine.getAlbum(tripId);
  if (!trip) return null;
  const photos = engine.getPhotos(tripId);
  const fullHere = photos.filter((p) => engine.hasFile(tripId, 'full', p.id));
  const hidden = engine.getHiddenPhotos(tripId);
  const auto = engine.isAutoFull(tripId);
  const mineFull = fullHere.filter((p) => p.author === engine.identity.deviceId).length;

  const freeAll = () =>
    Alert.alert(
      'Remove full-size photos?',
      `Frees about ${bytes(usage?.fullBytes ?? 0)}. Small previews stay, and you can download any photo again by opening it while someone who has it is nearby.${mineFull ? `\n\n${mineFull} are photos you added. Make sure others have them first.` : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            const n = await engine.removeFromDevice(tripId, fullHere.map((p) => p.id), 'full');
            toast(`Removed ${plural(n, 'full-size photo')}`);
          },
        },
      ],
    );

  const leave = () =>
    Alert.alert(
      `Leave “${trip.name}”?`,
      'All its photos are deleted from this phone. Other members keep theirs, and you can rejoin with the trip code.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave and delete',
          style: 'destructive',
          onPress: async () => {
            await engine.leaveTrip(tripId);
            toast(`Left ${trip.name}`);
            nav.popTo('trips');
          },
        },
      ],
    );

  return (
    <View style={ui.screen}>
      <Header title="Storage" subtitle={trip.name} onBack={nav.pop} />
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
        <View style={[ui.card, { marginHorizontal: space.lg, gap: 4 }]}>
          <Text style={type.caption}>On this phone</Text>
          <Text style={type.title}>{usage ? bytes(usage.thumbBytes + usage.fullBytes) : '…'}</Text>
          <Text style={type.caption}>
            {plural(fullHere.length, 'full-size photo')} ({usage ? bytes(usage.fullBytes) : '…'}) · previews {usage ? bytes(usage.thumbBytes) : '…'}
          </Text>
        </View>

        <Section title="Downloads">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg }}>
            <View style={{ flex: 1 }}>
              <Text style={type.body}>Download full-size photos</Text>
              <Text style={type.caption}>
                {auto ? 'Automatically, when someone nearby has them.' : 'Only previews. Open a photo to download it in full size.'}
              </Text>
            </View>
            <Switch value={auto} onValueChange={(v) => engine.setAutoFull(tripId, v)} trackColor={{ true: colors.primaryBright, false: colors.surfaceAlt }} thumbColor="#fff" />
          </View>
        </Section>

        <Section title="Free up space">
          <View>
            <ListRow
              icon="phone-portrait-outline"
              title="Remove full-size photos"
              subtitle="Keeps small previews. Download any photo again later."
              onPress={fullHere.length ? freeAll : undefined}
              right={<Text style={type.caption}>{usage ? bytes(usage.fullBytes) : ''}</Text>}
            />
            <Divider />
            <ListRow
              icon="eye-off-outline"
              title={`Hidden photos (${hidden.length})`}
              subtitle={hidden.length ? 'Hidden on this phone only. Tap to show them again.' : 'Hide photos from the photo grid: select › Free up space.'}
              onPress={
                hidden.length
                  ? () => {
                      engine.restorePhotos(tripId, hidden.map((p) => p.id));
                      toast(`Restored ${plural(hidden.length, 'photo')}`);
                    }
                  : undefined
              }
            />
          </View>
        </Section>

        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <Button title="Leave trip and delete from this phone" kind="danger" icon="exit-outline" onPress={leave} />
          <Text style={[type.caption, { textAlign: 'center' }]}>Other members are not affected.</Text>
        </View>
      </ScrollView>
    </View>
  );
}
