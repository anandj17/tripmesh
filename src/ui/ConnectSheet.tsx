import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import type { Member, SyncEngine } from '../core';
import { offlineNetwork, setHostTrip, startHosting, stopHosting } from '../rn/offlineNetwork';
import { Avatar, Button, Chip, IconName, Sheet } from './components';
import { adviseConnection, Advice, capsLine, memberHint, myPlatform, platformLabel } from './connect';
import { isOnWifi } from './health';
import type { Nav } from './nav';
import { colors, radius, space, type } from './theme';
import { useToast } from './toast';
import { makeActive, otherActiveName, pauseTrip } from './activeTrip';

export interface MemberStatus {
  member: Member;
  via?: string;
}

/** Advice plus everyone's status for one trip. */
export function useConnectState(engine: SyncEngine, tripId: string): { advice: Advice | null; members: MemberStatus[] } {
  const trip = engine.getAlbum(tripId);
  const me = engine.identity.deviceId;
  const sessions = engine.debugSessions().filter((s) => s.albumId === tripId);
  const via = new Map(sessions.map((s) => [s.peerId, s.via]));
  const others = Object.values(trip?.members ?? {}).filter((m) => m.deviceId !== me);
  const info = engine.debugInfo();
  const tag = info.albums.find((a) => a.id === tripId)?.tag;
  const blocked = engine
    .connectionIssues()
    .unreachable.some((u) => u.via === 'tcp' && info.peers.some((p) => p.deviceId === u.deviceId && tag && p.tags.includes(tag)));
  const net = offlineNetwork.state;
  const advice = adviseConnection({
    me: myPlatform(),
    others,
    connected: new Set(via.keys()),
    onWifi: isOnWifi(),
    net: net.mode,
    netName: 'ssid' in net ? net.ssid : undefined,
    canHost: offlineNetwork.canHost(),
    blocked,
  });
  const members = others
    .map((m) => ({ member: m, via: via.get(m.deviceId) }))
    .sort((a, b) => Number(!!b.via) - Number(!!a.via) || b.member.lastSeen - a.member.lastSeen);
  return { advice, members };
}

export function platformIcon(p?: string): IconName {
  return p === 'ios' ? 'logo-apple' : p === 'android' ? 'logo-android' : 'phone-portrait-outline';
}

export function ConnectSheet(props: { engine: SyncEngine; tripId: string; nav: Nav; visible: boolean; onClose: () => void }) {
  const { engine, tripId, nav } = props;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { advice, members } = useConnectState(engine, tripId);
  const net = offlineNetwork.state;
  const hosting = net.mode === 'hosting';
  const disconnected = engine.isDisconnected(tripId);
  const connectedCount = members.filter((m) => m.via).length;

  const setDisconnected = async (on: boolean) => {
    if (!on) return makeActive(engine, tripId, toast);
    await pauseTrip(engine, tripId, toast);
    props.onClose();
  };
  const otherActive = disconnected ? otherActiveName(engine, tripId) : null;

  const host = async () => {
    setBusy(true);
    try {
      if (hosting) setHostTrip(engine, tripId);
      else await startHosting(engine, tripId);
      toast('Network ready. Let the others scan your code.');
    } catch (e) {
      Alert.alert("Couldn't start the network", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const act = () => {
    switch (advice?.action?.kind) {
      case 'host':
        void host();
        break;
      case 'scan':
        props.onClose();
        nav.push({ name: 'scan' });
        break;
      case 'invite':
        props.onClose();
        nav.push({ name: 'invite', tripId });
        break;
      case 'showHost':
        if (net.mode === 'hosting' && net.tripId !== tripId) setHostTrip(engine, tripId);
        break;
    }
  };

  return (
    <Sheet visible={props.visible} onClose={props.onClose} title="Connect">
      <ScrollView contentContainerStyle={{ gap: space.lg }}>
        {disconnected ? (
          <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="pause-circle" size={34} color={colors.accent} />
            </View>
            <Text style={type.heading}>This trip isn't active</Text>
            <Text style={[type.bodySoft, { textAlign: 'center' }]}>
              {otherActive
                ? `Only one trip syncs at a time, and “${otherActive}” is active now. Making this trip active pauses it.`
                : 'Only one trip syncs at a time. Make this one active to sync it with your group.'}{' '}
              Anything you add here is kept.
            </Text>
            <Button title="Make active" icon="play-circle-outline" onPress={() => void setDisconnected(false)} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : hosting ? (
          <View style={{ alignItems: 'center', gap: space.md }}>
            <View style={{ padding: space.md, backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border }}>
              <QRCode value={net.qr} size={200} ecl="M" />
            </View>
            <Text style={[type.bodySoft, { textAlign: 'center' }]}>
              {net.tripId === tripId
                ? 'Others: TripMesh › Join › scan. It joins this network and this trip in one go.'
                : 'Others: TripMesh › Join › scan this code.'}
            </Text>
            {net.tripId !== tripId ? <Button title="Include this trip in the code" kind="secondary" small onPress={() => setHostTrip(engine, tripId)} /> : null}
            <Text style={type.caption}>
              “{net.ssid}” · password {net.password || 'none'}
            </Text>
            <Button title="Stop hosting" kind="danger" small icon="stop-circle-outline" onPress={() => void stopHosting()} />
          </View>
        ) : advice ? (
          <View style={{ gap: space.sm }}>
            <Text style={type.heading}>{advice.title}</Text>
            <Text style={type.bodySoft}>{advice.body}</Text>
            {advice.action ? <Button title={advice.action.label} onPress={act} busy={busy} style={{ marginTop: space.sm }} /> : null}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <Ionicons name="checkmark-circle" size={22} color={colors.positive} />
            <Text style={type.heading}>Everyone is connected</Text>
          </View>
        )}

        {members.length > 0 ? (
          <View style={{ gap: space.md }}>
            <Text style={type.label}>People in this trip</Text>
            {members.map(({ member: m, via }) => (
              <View key={m.deviceId} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Avatar id={m.deviceId} name={m.name || '?'} size={36} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={type.body} numberOfLines={1}>
                      {m.name || 'Unknown'}
                    </Text>
                    <Ionicons name={platformIcon(m.platform)} size={14} color={colors.muted} accessibilityLabel={platformLabel(m.platform)} />
                  </View>
                  <Text style={type.caption} numberOfLines={3}>
                    {memberHint(myPlatform(), m, via)}
                    {capsLine(m.caps) && !via ? `\n${capsLine(m.caps)}` : ''}
                  </Text>
                </View>
                {via && !disconnected ? <Chip text="Connected" tone="positive" dot /> : null}
              </View>
            ))}
          </View>
        ) : null}

        {!disconnected ? (
          <Button
            title={connectedCount > 0 ? `Pause and disconnect from ${connectedCount === 1 ? '1 person' : `${connectedCount} people`}` : 'Pause this trip'}
            kind="danger"
            icon="pause-circle-outline"
            onPress={() =>
              Alert.alert(
                'Pause this trip?',
                'This phone stops syncing it with everyone, and no trip syncs until you make one active. Nothing is deleted.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Pause', style: 'destructive', onPress: () => void setDisconnected(true) },
                ],
              )
            }
          />
        ) : null}

        <Button
          title="Can't connect? Troubleshoot"
          kind="secondary"
          icon="construct-outline"
          onPress={() => {
            props.onClose();
            nav.push({ name: 'troubleshoot', tripId });
          }}
        />
        <Button
          title="More network options"
          kind="ghost"
          small
          onPress={() => {
            props.onClose();
            nav.push({ name: 'network' });
          }}
        />
      </ScrollView>
    </Sheet>
  );
}
