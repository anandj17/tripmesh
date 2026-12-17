import React, { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import type { SyncEngine } from '../core';
import { leaveNetwork, offlineNetwork, refreshHostQr, rejoinLastNetwork, startHosting, stopHosting } from '../rn/offlineNetwork';
import { Banner, Button, Header, IconName } from './components';
import { plural } from './format';
import { useHealth } from './health';
import { HealthBanner } from './HealthBanner';
import type { Nav } from './nav';
import { colors, radius, space, type, ui } from './theme';
import { useToast } from './toast';

export function NetworkScreen(props: { engine: SyncEngine; nav: Nav }) {
  const { engine, nav } = props;
  const { issues } = useHealth(engine);
  const toast = useToast();
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => offlineNetwork.subscribe(() => setTick((t) => t + 1)), []);
  const tripCount = engine.getAlbums().length;
  useEffect(() => refreshHostQr(engine), [engine, tripCount]);

  const st = offlineNetwork.state;
  const connected = new Set(engine.debugInfo().sessions.map((s) => s.peerId)).size;

  const saved = st.mode === 'idle' ? offlineNetwork.lastNetwork() : null;
  const rejoin = async () => {
    setBusy(true);
    try {
      const r = await rejoinLastNetwork(engine, () => {});
      toast(r.reachable ? 'Back on the offline network' : 'Joined. Waiting for the host phone…');
    } catch (e) {
      Alert.alert(
        `Couldn't join “${saved?.ssid ?? 'the network'}”`,
        `${e instanceof Error ? e.message : String(e)}\n\nMake sure the host phone is hosting and close by.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const host = async () => {
    setBusy(true);
    try {
      await startHosting(engine);
      toast('Offline network started');
    } catch (e) {
      Alert.alert("Couldn't start the offline network", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={ui.screen}>
      <Header title="Offline network" onBack={nav.pop} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl, gap: space.xl }}>
        <HealthBanner issues={issues.filter((i) => i.id !== 'noWifi')} nav={nav} />
        <View style={{ paddingHorizontal: space.lg, gap: space.xl }}>
          {st.mode === 'hosting' ? (
            <View style={{ alignItems: 'center', gap: space.lg }}>
              <View style={{ alignItems: 'center', gap: space.xs }}>
                <Text style={type.title}>You're hosting</Text>
                <Text style={[type.bodySoft, { textAlign: 'center' }]}>Others: TripMesh › Join › scan this code</Text>
              </View>
              <View style={{ padding: space.lg, backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border }}>
                <QRCode value={st.qr} size={220} ecl="M" />
              </View>
              <View style={[ui.card, { alignSelf: 'stretch', gap: 6 }]}>
                <Detail label="Network" value={st.ssid} />
                <Detail label="Password" value={st.password || 'none'} />
                <Detail label="Connected" value={plural(connected, 'phone')} />
              </View>
              <Text style={[type.caption, { textAlign: 'center' }]}>
                {st.fixed
                  ? 'This phone uses the same network every time it hosts, so phones that joined before reconnect by themselves.'
                  : 'This network gets a new name each time you host, so others need to scan the code again after you restart it.'}
              </Text>
              {st.hosts.length === 0 ? (
                <Banner tone="warning" title="No network address yet" body="Others may not be able to reach this phone. Stop and start hosting again." />
              ) : null}
              <Text style={[type.caption, { textAlign: 'center' }]}>
                Keep TripMesh open on this phone. While hosting, its normal Wi-Fi is off. No internet or mobile data is used.
              </Text>
              <Button title="Stop hosting" kind="danger" icon="stop-circle-outline" onPress={() => void stopHosting()} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : st.mode === 'joined' ? (
            <View style={{ gap: space.lg }}>
              <View style={{ alignItems: 'center', gap: space.sm }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.positiveSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="radio-outline" size={30} color={colors.positive} />
                </View>
                <Text style={type.title}>Connected to “{st.ssid}”</Text>
              </View>
              {st.hostReachable ? (
                <Text style={[type.bodySoft, { textAlign: 'center' }]}>Trips you share with the host phone sync automatically.</Text>
              ) : (
                <Banner
                  tone="warning"
                  title="The host phone isn't answering yet"
                  body="Make sure TripMesh is open on the host phone. TripMesh keeps trying in the background."
                />
              )}
              <Button title="Leave network" kind="secondary" onPress={() => void leaveNetwork()} />
            </View>
          ) : (
            <View style={{ gap: space.lg }}>
              <Text style={type.bodySoft}>
                No Wi-Fi or mobile signal? One phone creates a private Wi-Fi network and everyone else joins it by scanning a code.
              </Text>
              <Step icon="phone-portrait-outline" title="1. One phone hosts" body={offlineNetwork.canHost() ? 'Tap Host below. Android only.' : 'An Android phone in your group taps Host.'} />
              <Step icon="qr-code-outline" title="2. Others scan the code" body="On their phone: Join › scan the host's code." />
              <Step icon="sync-outline" title="3. Everything syncs" body="Photos sync while the phones are together." />
              {offlineNetwork.canHost() ? (
                <Button title="Host offline network" icon="radio-outline" onPress={host} busy={busy} />
              ) : (
                <Banner
                  tone="info"
                  title={Platform.OS === 'ios' ? "iPhones can't host" : "This phone can't host"}
                  body={Platform.OS === 'ios' ? 'Apple does not let apps create Wi-Fi networks. Ask an Android member to host, then scan their code.' : 'Hosting needs Android 8 or newer.'}
                />
              )}
              {saved ? (
                <View style={[ui.card, { gap: space.sm }]}>
                  <Text style={[type.body, { fontWeight: '600' }]}>Rejoin “{saved.ssid}”</Text>
                  <Text style={type.caption}>You joined this offline network before. No need to scan again while its host is hosting.</Text>
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button title="Rejoin" icon="radio-outline" onPress={rejoin} busy={busy} style={{ flex: 1 }} />
                    <Button title="Forget" kind="secondary" onPress={() => offlineNetwork.forgetLastNetwork()} />
                  </View>
                </View>
              ) : null}
              <Button title="Scan a host's code" kind="secondary" icon="qr-code-outline" onPress={() => nav.push({ name: 'scan' })} />
            </View>
          )}

          {Platform.OS === 'ios' ? (
            <View style={{ flexDirection: 'row', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md }}>
              <Ionicons name="phone-portrait-outline" size={20} color={colors.textSoft} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>iPhone to iPhone</Text>
                <Text style={type.caption}>
                  iPhones nearby sync directly, even with no network at all. Keep Wi-Fi and Bluetooth switched on. They don't need to be connected to anything.
                </Text>
              </View>
            </View>
          ) : null}
          <Button title="Can't connect? Troubleshoot" kind="ghost" icon="construct-outline" onPress={() => nav.push({ name: 'troubleshoot' })} />
        </View>
      </ScrollView>
    </View>
  );
}

function Detail(props: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text style={type.caption}>{props.label}</Text>
      <Text style={[type.body, { flexShrink: 1, textAlign: 'right' }]} selectable>
        {props.value}
      </Text>
    </View>
  );
}

function Step(props: { icon: IconName; title: string; body: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={props.icon} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '600' }]}>{props.title}</Text>
        <Text style={type.caption}>{props.body}</Text>
      </View>
    </View>
  );
}
