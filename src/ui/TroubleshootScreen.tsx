import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SyncEngine } from '../core';
import { diag } from '../rn/diagnostics';
import { offlineNetwork, rejoinLastNetwork, startHosting } from '../rn/offlineNetwork';
import { PREFERRED_PORT } from '../rn/tcpTransport';
import {
  ConnectResult,
  connectToTypedAddress,
  myAddresses,
  retryKnownAddresses,
  ScanProgress,
  scanLocalNetwork,
} from '../rn/troubleshoot';
import { makeActive } from './activeTrip';
import { Banner, Button, FadeIn, Field, Header, IconName, PressableScale } from './components';
import { isOnWifi } from './health';
import type { Nav } from './nav';
import { colors, radius, space, type, ui } from './theme';
import { useToast } from './toast';
import { useEngineVersion } from './useEngine';

type Where = 'wifi' | 'offline' | 'none';

const PLACES: { key: Where; icon: IconName; title: string; body: string }[] = [
  { key: 'wifi', icon: 'wifi-outline', title: 'On the same Wi-Fi', body: 'Home, hotel, café or office Wi-Fi, everyone on the same one.' },
  { key: 'offline', icon: 'radio-outline', title: 'On an offline network', body: 'One Android phone hosts, or you joined a host phone’s network.' },
  { key: 'none', icon: 'cloud-offline-outline', title: 'No Wi-Fi around', body: 'Trekking, on a train, somewhere without a network.' },
];

type Run =
  | { state: 'idle' }
  | { state: 'running'; label: string; progress?: ScanProgress }
  | { state: 'done'; result: ConnectResult; what: string }
  | { state: 'error'; message: string };

/**
 * "Can't connect?" Asks where the group is, checks the usual culprits for that situation,
 * and offers stronger ways to connect that don't rely on automatic discovery.
 */
export function TroubleshootScreen(props: { engine: SyncEngine; nav: Nav; tripId?: string }) {
  const { engine, nav } = props;
  useEngineVersion(engine, props.tripId);
  const toast = useToast();
  const [where, setWhere] = useState<Where | null>(() =>
    offlineNetwork.state.mode !== 'idle' ? 'offline' : isOnWifi() ? 'wifi' : null,
  );
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const [addresses, setAddresses] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const cancelled = useRef(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    void myAddresses().then(setAddresses);
    const unsub = offlineNetwork.subscribe(() => setTick((t) => t + 1));
    return () => {
      cancelled.current = true;
      unsub();
    };
  }, []);

  const active = engine.activeTripId();
  const trip = props.tripId ? engine.getAlbum(props.tripId) : active ? engine.getAlbum(active) : null;
  const tripInactive = !!props.tripId && engine.isDisconnected(props.tripId);
  const port = engine.debugInfo().port;
  const busy = run.state === 'running';
  const net = offlineNetwork.state;
  const saved = offlineNetwork.lastNetwork();

  const name = (id: string) => (trip ? engine.memberName(trip.id, id) : `Phone ${id.slice(0, 4)}`);

  const go = async (label: string, what: string, fn: (onProgress: (p: ScanProgress) => void) => Promise<ConnectResult>) => {
    setRun({ state: 'running', label });
    try {
      const result = await fn((progress) => setRun({ state: 'running', label, progress }));
      if (cancelled.current) return;
      setRun({ state: 'done', result, what });
      if (result.connected.length) toast(`Connected to ${result.connected.map(name).join(', ')}`, 'success');
    } catch (e) {
      if (!cancelled.current) setRun({ state: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const lookAgain = () =>
    go('Looking for your group again…', 'look', async () => {
      await engine.refreshDiscovery('troubleshooting: look again');
      const r = await retryKnownAddresses(engine);
      // Give Bonjour a few seconds to answer after restarting.
      await new Promise((res) => setTimeout(res, 4000));
      const now = new Set(engine.debugSessions().map((s) => s.peerId));
      return { ...r, connected: [...new Set([...r.connected, ...now])] };
    });
  const scan = () =>
    go('Checking every address on this network…', 'scan', (onProgress) => scanLocalNetwork(engine, onProgress, () => cancelled.current));
  const typedConnect = () => go(`Connecting to ${typed.trim()}…`, 'typed', () => connectToTypedAddress(engine, typed));

  return (
    <View style={ui.screen}>
      <Header title="Can't connect?" onBack={nav.pop} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
        <Text style={type.bodySoft}>
          Where are you and your group right now? TripMesh will check the usual problems and try harder to connect.
        </Text>

        <View style={{ gap: space.sm }}>
          {PLACES.map((p) => {
            const on = where === p.key;
            return (
              <PressableScale
                key={p.key}
                onPress={() => {
                  setWhere(p.key);
                  setRun({ state: 'idle' });
                }}
                scaleTo={0.98}
                style={[
                  ui.card,
                  { flexDirection: 'row', gap: space.md, alignItems: 'center', borderWidth: 1.5, borderColor: on ? colors.primary : 'transparent' },
                ]}
              >
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: on ? colors.primary : colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={p.icon} size={20} color={on ? '#fff' : colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{p.title}</Text>
                  <Text style={type.caption}>{p.body}</Text>
                </View>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? colors.primary : colors.faint} />
              </PressableScale>
            );
          })}
        </View>

        {where ? (
          <FadeIn key={where} style={{ gap: space.lg }}>
            <Text style={type.label}>CHECKS</Text>
            <View style={[ui.card, { gap: space.md }]}>
              {trip ? (
                <Check
                  ok={!tripInactive && !!active}
                  title={tripInactive || !active ? `“${trip.name}” isn't your active trip` : `“${trip.name}” is your active trip`}
                  body={tripInactive || !active ? 'Only the active trip syncs.' : undefined}
                  action={tripInactive && props.tripId ? { label: 'Make active', onPress: () => makeActive(engine, props.tripId!, toast) } : undefined}
                />
              ) : null}
              <Check
                ok={null}
                title="The other phone has TripMesh open on the same trip"
                body="Ask them to open TripMesh, open this trip and make it active. Phones only connect while the app is open (or Android background sync is on)."
              />
              {where === 'wifi' ? (
                <>
                  <Check ok={isOnWifi()} title={isOnWifi() ? 'This phone is on Wi-Fi' : 'This phone is not on Wi-Fi'} body={isOnWifi() ? 'Check the others are on the same network name.' : 'Join the same Wi-Fi as your group first.'} />
                  {Platform.OS === 'ios' ? (
                    <Check
                      ok={diag.localNetwork === 'denied' ? false : diag.localNetwork === 'granted' ? true : null}
                      title={diag.localNetwork === 'denied' ? 'Local Network access is off' : 'Local Network access'}
                      body={diag.localNetwork === 'denied' ? 'iPhones need it to see phones on Wi-Fi.' : 'Settings › TripMesh › Local Network must be on.'}
                      action={diag.localNetwork === 'denied' ? { label: 'Open Settings', onPress: () => void Linking.openSettings() } : undefined}
                    />
                  ) : null}
                </>
              ) : null}
              {where === 'offline' ? (
                net.mode === 'hosting' ? (
                  <Check ok title={`You're hosting “${net.ssid}”`} body="Others join by scanning your code on the Offline network screen." action={{ label: 'Show code', onPress: () => nav.push({ name: 'network' }) }} />
                ) : net.mode === 'joined' ? (
                  <Check ok={net.hostReachable} title={`You're on “${net.ssid}”`} body={net.hostReachable ? 'The host phone answered.' : "The host phone hasn't answered yet. Make sure TripMesh is open on it."} />
                ) : saved ? (
                  <Check
                    ok={false}
                    title={`Not on “${saved.ssid}” right now`}
                    body="If the host phone is hosting again, rejoin without scanning."
                    action={{
                      label: 'Rejoin',
                      onPress: () =>
                        void go(`Joining “${saved.ssid}”…`, 'rejoin', async () => {
                          await rejoinLastNetwork(engine, () => {});
                          return retryKnownAddresses(engine);
                        }),
                    }}
                  />
                ) : (
                  <Check
                    ok={false}
                    title="Not on an offline network"
                    body="Scan the host phone's code to join its network."
                    action={{ label: 'Scan code', onPress: () => nav.push({ name: 'scan' }) }}
                  />
                )
              ) : null}
              {where === 'none' ? (
                Platform.OS === 'ios' ? (
                  <Check ok={null} title="iPhones connect directly" body="Keep Wi-Fi and Bluetooth switched on (Control Center toggles are fine). They don't need to be connected to a network. Stay within a few metres." />
                ) : (
                  <Check
                    ok={false}
                    title="Android phones need a network"
                    body="One Android phone hosts an offline network and everyone joins it. No internet or mobile data is used."
                    action={
                      offlineNetwork.canHost()
                        ? {
                            label: 'Host now',
                            onPress: () =>
                              void startHosting(engine, props.tripId)
                                .then(() => nav.push({ name: 'network' }))
                                .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error')),
                          }
                        : { label: 'Scan code', onPress: () => nav.push({ name: 'scan' }) }
                    }
                  />
                )
              ) : null}
            </View>

            <Text style={type.label}>TRY HARDER</Text>
            <View style={{ gap: space.sm }}>
              <Button title="Look for my group again" icon="refresh" onPress={() => void lookAgain()} disabled={busy} />
              {where !== 'none' ? (
                <Button title="Scan this network for TripMesh phones" kind="secondary" icon="search" onPress={() => void scan()} disabled={busy || addresses.length === 0} />
              ) : null}
              {where !== 'none' && addresses.length === 0 ? (
                <Text style={type.caption}>Scanning needs this phone on Wi-Fi or an offline network.</Text>
              ) : null}
            </View>

            {run.state === 'running' ? (
              <View style={[ui.card, { gap: space.sm }]}>
                <Text style={[type.body, { fontWeight: '600' }]}>{run.label}</Text>
                {run.progress ? (
                  <>
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
                      <View style={{ height: 6, width: `${Math.round((run.progress.checked / Math.max(1, run.progress.total)) * 100)}%`, backgroundColor: colors.primary }} />
                    </View>
                    <Text style={type.caption}>
                      Checked {run.progress.checked} of {run.progress.total} · {run.progress.answered.length} answered
                    </Text>
                  </>
                ) : null}
              </View>
            ) : run.state === 'done' ? (
              <Result result={run.result} what={run.what} where={where} name={name} onOffline={() => nav.push({ name: 'network' })} />
            ) : run.state === 'error' ? (
              <Banner tone="negative" title="That didn't work" body={run.message} />
            ) : null}

            {where !== 'none' ? (
              <View style={[ui.card, { gap: space.sm }]}>
                <Text style={[type.body, { fontWeight: '700' }]}>Connect by address</Text>
                <Text style={type.caption}>
                  Still nothing? On the other phone, open this screen and read out its address, then type it here.
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                  <Text style={type.caption}>This phone's address</Text>
                  <Text style={[type.body, { fontWeight: '700' }]} selectable>
                    {addresses.length ? addresses.map((a) => (port && port !== PREFERRED_PORT ? `${a}:${port}` : a)).join(', ') : 'not on Wi-Fi'}
                  </Text>
                </View>
                <Field value={typed} onChangeText={setTyped} placeholder="e.g. 192.168.1.23" keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} />
                <Button title="Connect" kind="secondary" icon="link-outline" onPress={() => void typedConnect()} disabled={busy || !typed.trim()} />
              </View>
            ) : null}

            <Button title="See diagnostics" kind="ghost" icon="pulse-outline" onPress={() => nav.push({ name: 'diagnostics' })} />
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Check(props: { ok: boolean | null; title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  const icon: IconName = props.ok === true ? 'checkmark-circle' : props.ok === false ? 'alert-circle' : 'information-circle';
  const color = props.ok === true ? colors.positive : props.ok === false ? colors.accent : colors.textSoft;
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={20} color={color} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.body, { fontWeight: '600' }]}>{props.title}</Text>
        {props.body ? <Text style={type.caption}>{props.body}</Text> : null}
      </View>
      {props.action ? <Button title={props.action.label} small kind="secondary" onPress={props.action.onPress} /> : null}
    </View>
  );
}

function Result(props: { result: ConnectResult; what: string; where: Where; name: (id: string) => string; onOffline: () => void }) {
  const { result } = props;
  if (result.connected.length > 0) {
    return (
      <View style={[ui.card, { flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: colors.positiveSoft }]}>
        <Ionicons name="checkmark-circle" size={24} color={colors.positive} />
        <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>Connected to {result.connected.map(props.name).join(', ')}</Text>
      </View>
    );
  }
  const strangers = result.strangers.length;
  const body =
    props.what === 'scan'
      ? strangers > 0
        ? `${strangers} phone${strangers === 1 ? '' : 's'} with TripMesh answered, but not from this trip. Check they have the same trip open and active.`
        : props.where === 'wifi'
          ? 'No TripMesh phone answered on this Wi-Fi. Many hotel, office and public networks keep phones apart. Use an offline network instead.'
          : "The host phone didn't answer. Make sure TripMesh is open on it and it's still hosting."
      : props.what === 'typed'
        ? strangers > 0
          ? 'That phone answered but isn’t in this trip, or this trip isn’t active on it.'
          : 'Nothing answered at that address. Check the number, and that both phones are on the same network.'
        : 'Nobody new yet. Try scanning this network, or connect by address.';
  return (
    <View style={{ gap: space.sm }}>
      <Banner tone="warning" title="No connection yet" body={body} />
      {props.where === 'wifi' && props.what !== 'look' && strangers === 0 ? (
        <Button title="Use an offline network" kind="secondary" icon="radio-outline" onPress={props.onOffline} />
      ) : null}
    </View>
  );
}
