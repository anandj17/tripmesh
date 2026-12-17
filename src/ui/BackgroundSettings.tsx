import React, { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BackgroundSync } from '../rn/background';
import type { NearbyBeacons } from '../rn/nearby';
import { getSyncSettings, setSyncSettings, subscribeSyncSettings, SyncSettings } from '../rn/prefs';
import { Banner, Section, Segmented } from './components';
import { colors, radius, space, type } from './theme';
import { useToast } from './toast';

/** Settings › Background & nearby. */
export function BackgroundSettings(props: { background: BackgroundSync; nearby: NearbyBeacons }) {
  const { background, nearby } = props;
  const toast = useToast();
  const [s, setS] = useState<SyncSettings>(getSyncSettings());
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => {
      setS(getSyncSettings());
      setTick((t) => t + 1);
    };
    const a = subscribeSyncSettings(bump);
    const b = background.subscribe(bump);
    const c = nearby.subscribe(bump);
    void nearby.refreshStatus();
    return () => {
      a();
      b();
      c();
    };
  }, [background, nearby]);

  const denied = (message: string) =>
    Alert.alert('Permission needed', message, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open Settings', onPress: () => void Linking.openSettings() },
    ]);

  const toggleBg = async (on: boolean) => {
    if (on && !(await background.requestPermission())) {
      toast('Without notification permission you won’t see the background sync notification', 'info');
    }
    setSyncSettings({ bgSync: on });
    toast(on ? 'Background sync on' : 'Background sync off');
  };

  const toggleNearby = async (key: 'beacon' | 'alerts', on: boolean) => {
    if (on) {
      const err = await nearby.requestPermissions(key);
      if (err) {
        denied(err);
        return;
      }
    }
    setSyncSettings({ [key]: on });
  };

  const st = nearby.status;
  const bt = st?.bluetooth;
  const bg = background.state;
  const anyNearby = s.beacon || s.alerts;

  return (
    <Section title="Background & nearby">
      <View style={{ gap: space.lg, paddingHorizontal: space.lg }}>
        {background.supported() ? (
          <View style={{ gap: space.sm }}>
            <Toggle
              icon="sync-outline"
              title="Keep syncing in the background"
              body="TripMesh keeps finding trip members and syncing when you leave the app. A notification shows while it runs. Uses some battery."
              value={s.bgSync}
              onChange={(v) => void toggleBg(v)}
            />
            {s.bgSync ? (
              <View style={{ gap: space.sm, paddingLeft: 36 }}>
                <Text style={type.caption}>Stop when nobody is nearby for</Text>
                <Segmented
                  options={[
                    { value: '30', label: '30 min' },
                    { value: '60', label: '1 h' },
                    { value: '180', label: '3 h' },
                    { value: '0', label: 'Never' },
                  ]}
                  value={String(s.bgStopAfterMin)}
                  onChange={(v) => setSyncSettings({ bgStopAfterMin: Number(v) })}
                />
                <Text style={type.caption}>
                  {bg.mode === 'running'
                    ? `Running: ${bg.text}`
                    : bg.mode === 'stopped'
                      ? bg.reason === 'idle'
                        ? 'Paused because nobody was nearby. It starts again when you open TripMesh.'
                        : 'Stopped. It starts again when you open TripMesh.'
                      : bg.mode === 'error'
                        ? `Couldn't start: ${bg.message}`
                        : 'Starts when you leave the app.'}
                </Text>
              </View>
            ) : null}
          </View>
        ) : Platform.OS === 'ios' ? (
          <View style={{ flexDirection: 'row', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md }}>
            <Ionicons name="information-circle-outline" size={20} color={colors.textSoft} />
            <Text style={[type.caption, { flex: 1 }]}>
              iPhones can't sync in the background; Apple pauses apps you leave. TripMesh finishes photos already on their way, and can tell you when a trip member is nearby so you can open it.
            </Text>
          </View>
        ) : null}

        <Toggle
          icon="bluetooth"
          title="Let trip members know I'm nearby"
          body="Broadcasts a private Bluetooth signal that only people in your trips can recognise. It changes daily."
          value={s.beacon}
          onChange={(v) => void toggleNearby('beacon', v)}
          disabled={!nearby.supported()}
        />
        <Toggle
          icon="notifications-outline"
          title="Notify me when a trip member is nearby"
          body="Even when TripMesh is closed. At most once every 30 minutes per person. Mute single trips in Trip details."
          value={s.alerts}
          onChange={(v) => void toggleNearby('alerts', v)}
          disabled={!nearby.supported()}
        />

        {anyNearby && bt === 'off' ? <Banner tone="warning" title="Bluetooth is off" body="Turn on Bluetooth for nearby alerts to work." /> : null}
        {anyNearby && bt === 'unauthorized' ? (
          <Banner
            tone="negative"
            title="Bluetooth access is off for TripMesh"
            body="Nearby alerts can't work without it."
            action={{ label: 'Open Settings', onPress: () => void Linking.openSettings() }}
          />
        ) : null}
        {s.alerts && st?.notifications === 'denied' ? (
          <Banner
            tone="negative"
            title="Notifications are blocked"
            body="You won't see nearby alerts."
            action={{ label: 'Open Settings', onPress: () => void Linking.openSettings() }}
          />
        ) : null}
        {anyNearby && nearby.lastError && bt === 'on' ? <Banner tone="warning" title="Bluetooth problem" body={nearby.lastError} /> : null}

        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="people-outline" size={14} color={colors.muted} />
          <Text style={[type.caption, { flex: 1 }]}>People in your trips can see these settings, so they know what to expect from your phone.</Text>
        </View>
      </View>
    </Section>
  );
}

function Toggle(props: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  body: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start', opacity: props.disabled ? 0.5 : 1 }}>
      <Ionicons name={props.icon} size={22} color={colors.textSoft} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.body}>{props.title}</Text>
        <Text style={type.caption}>{props.body}</Text>
      </View>
      <Switch value={props.value} onValueChange={props.onChange} disabled={props.disabled} trackColor={{ true: colors.primaryBright, false: colors.surfaceAlt }} thumbColor="#fff" />
    </View>
  );
}
