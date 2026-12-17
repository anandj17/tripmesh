import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import type { SyncEngine } from '../core';
import type { BackgroundSync } from '../rn/background';
import type { NearbyBeacons } from '../rn/nearby';
import { BackgroundSettings } from './BackgroundSettings';
import { saveIdentityName } from '../rn/identity';
import { getVideoQuality, setVideoQuality, VideoQuality } from '../rn/prefs';
import { Avatar, Button, Divider, Field, Header, ListRow, Section } from './components';
import type { Nav } from './nav';
import { space, type, ui } from './theme';
import { useToast } from './toast';

export function SettingsScreen(props: { engine: SyncEngine; nav: Nav; background: BackgroundSync; nearby: NearbyBeacons }) {
  const { engine, nav } = props;
  const toast = useToast();
  const [name, setName] = useState(engine.identity.name);
  const [quality, setQuality] = useState<VideoQuality>(getVideoQuality());

  const chooseQuality = () => {
    const pick = (q: VideoQuality) => {
      setVideoQuality(q);
      setQuality(q);
    };
    Alert.alert(
      'Videos you add',
      'Compressed: 720p, about 20 MB a minute. Quick to share, light on everyone\'s storage.\n\nOriginal quality: exactly as recorded, up to 2 GB per video. 4K can be 200–400 MB a minute, and every phone in the trip gets a copy.',
      [
        { text: 'Compressed (recommended)', onPress: () => pick('compressed') },
        { text: 'Original quality', onPress: () => pick('original') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };
  const changed = name.trim() && name.trim() !== engine.identity.name;

  const saveName = () => {
    const clean = name.trim();
    if (!clean) return;
    engine.setName(clean);
    saveIdentityName(clean);
    toast('Name updated. Others see it next time you sync.');
  };

  return (
    <View style={ui.screen}>
      <Header title="Settings" onBack={nav.pop} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <Avatar id={engine.identity.deviceId} name={engine.identity.name} size={64} />
        </View>
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <Field label="Your name" value={name} onChangeText={setName} maxLength={40} hint="Shown to people in your trips." />
          {changed ? <Button title="Save name" small onPress={saveName} style={{ alignSelf: 'flex-start' }} /> : null}
        </View>
        <BackgroundSettings background={props.background} nearby={props.nearby} />
        <Section title="Videos">
          <ListRow
            icon="videocam-outline"
            title={quality === 'original' ? 'Original quality' : 'Compressed (720p)'}
            subtitle={
              quality === 'original'
                ? 'Videos you add are shared exactly as recorded. Big files take longer and use more space.'
                : 'Videos you add are shrunk to 720p before sharing: quick, and light on storage.'
            }
            chevron
            onPress={chooseQuality}
          />
        </Section>
        <Section title="This phone">
          <View>
            <ListRow icon="radio-outline" title="Offline network" subtitle="Sync with no Wi-Fi or mobile signal" chevron onPress={() => nav.push({ name: 'network' })} />
            <Divider />
            <ListRow icon="folder-outline" title="Storage" subtitle="See what uses space and free some up" chevron onPress={() => nav.push({ name: 'storage' })} />
            <Divider />
            <ListRow icon="pulse-outline" title="Diagnostics" subtitle="Connection details and log, for troubleshooting" chevron onPress={() => nav.push({ name: 'diagnostics' })} />
          </View>
        </Section>
        <Section title="About">
          <Text style={[type.caption, { paddingHorizontal: space.lg }]}>
            TripMesh · Your data stays on your group's phones. No accounts, no cloud.
          </Text>
        </Section>
      </ScrollView>
    </View>
  );
}
