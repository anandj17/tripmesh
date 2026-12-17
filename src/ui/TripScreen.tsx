import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SyncEngine } from '../core';
import type { FileStore } from '../rn/fileStore';
import { Button, Chip, FadeIn, GradientFill, PressableScale, Segmented } from './components';
import { HeroButton, TripHero } from './TripHero';
import { ConnectSheet, useConnectState } from './ConnectSheet';
import { plural } from './format';
import { useHealth } from './health';
import { HealthBanner } from './HealthBanner';
import type { Nav } from './nav';
import { SyncProgress } from './SyncProgress';
import { colors, radius, space, type, ui } from './theme';
import { TRIP_FEATURES } from './trip/features';
import { useToast } from './toast';
import { makeActive, otherActiveName } from './activeTrip';
import { GameInviteBanner } from './games/GamesTab';

export function TripScreen(props: { engine: SyncEngine; store: FileStore; tripId: string; tab?: string; nav: Nav }) {
  const { engine, store, tripId, nav } = props;
  const { issues, status } = useHealth(engine, tripId);
  const { advice, members } = useConnectState(engine, tripId);
  const [connectOpen, setConnectOpen] = useState(false);
  const toast = useToast();
  const trip = engine.getAlbum(tripId);
  if (!trip) return null;
  const feature = TRIP_FEATURES.find((f) => f.key === props.tab) ?? TRIP_FEATURES[0];
  const memberCount = Object.keys(trip.members).length;
  const connectedCount = members.filter((m) => m.via).length;
  // A compact hint only when nobody is connected; otherwise the Connect button is enough.
  const disconnected = engine.isDisconnected(tripId);
  const showHint = !disconnected && !!advice && connectedCount === 0 && issues.length === 0;
  const reconnect = () => makeActive(engine, tripId, toast);
  const otherActive = disconnected ? otherActiveName(engine, tripId) : null;

  return (
    <View style={ui.screen}>
      <TripHero
        trip={trip}
        subtitle={`${plural(memberCount, 'member')} · trip details`}
        onBack={nav.pop}
        onTitlePress={() => nav.push({ name: 'tripInfo', tripId })}
        right={<HeroButton icon="person-add-outline" label="Invite" onPress={() => nav.push({ name: 'invite', tripId })} />}
      />
      <View style={{ gap: space.md, paddingVertical: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg }}>
          <Chip text={status.text} tone={status.tone} icon={status.icon} onPress={() => setConnectOpen(true)} />
          {disconnected ? (
            <Button title="Make active" small icon="play-circle-outline" onPress={reconnect} />
          ) : (
            <Button title="Connect" kind="ghost" small icon="link-outline" onPress={() => setConnectOpen(true)} />
          )}
        </View>
        {disconnected ? (
          <FadeIn
            style={{ marginHorizontal: space.lg, flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: space.md }}
          >
            <Ionicons name="pause-circle" size={22} color={colors.accent} />
            <Text style={[type.caption, { flex: 1, color: colors.textSoft }]}>
              {otherActive
                ? `Only one trip syncs at a time, and “${otherActive}” is active now. Make this trip active to sync it; anything you add here is kept.`
                : 'This trip isn’t syncing. Make it active to sync with your group; anything you add here is kept.'}
            </Text>
          </FadeIn>
        ) : (
          <HealthBanner issues={issues} nav={nav} />
        )}
        {showHint ? (
          <FadeIn style={{ marginHorizontal: space.lg }}>
            <PressableScale
              onPress={() => setConnectOpen(true)}
              scaleTo={0.98}
              style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', borderRadius: radius.md, padding: space.md, overflow: 'hidden' }}
            >
              <GradientFill />
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="bulb-outline" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#fff' }}>{advice!.title}</Text>
                <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)' }} numberOfLines={2}>
                  {advice!.body}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#fff" />
            </PressableScale>
          </FadeIn>
        ) : null}
        {!disconnected && connectedCount === 0 && memberCount > 1 ? (
          <View style={{ paddingHorizontal: space.lg, flexDirection: 'row', justifyContent: 'center' }}>
            <Button title="Can't see your group? Troubleshoot" kind="ghost" small icon="construct-outline" onPress={() => nav.push({ name: 'troubleshoot', tripId })} />
          </View>
        ) : null}
        <SyncProgress engine={engine} tripId={tripId} />
        {feature.key !== 'games' ? <GameInviteBanner engine={engine} tripId={tripId} nav={nav} /> : null}
        {TRIP_FEATURES.length > 1 ? (
          <View style={{ paddingHorizontal: space.lg }}>
            <Segmented
              options={TRIP_FEATURES.map((f) => ({ value: f.key, label: f.title, icon: f.icon, badge: f.badge }))}
              value={feature.key}
              onChange={(key) => nav.replace({ name: 'trip', tripId, tab: key })}
            />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <feature.Component engine={engine} store={store} tripId={tripId} nav={nav} />
      </View>
      <ConnectSheet engine={engine} tripId={tripId} nav={nav} visible={connectOpen} onClose={() => setConnectOpen(false)} />
    </View>
  );
}
