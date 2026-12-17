import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SyncEngine } from '../core';
import { Avatar, Button, Chip, Divider, ListRow, Section } from './components';
import { TripHero } from './TripHero';
import { capsLine, memberHint, myPlatform, platformLabel } from './connect';
import { ConnectSheet, platformIcon, useConnectState } from './ConnectSheet';
import { plural, shortDate, timeAgo } from './format';
import type { Nav } from './nav';
import { colors, radius, space, type, ui } from './theme';
import { EXPENSES_LIVE } from './trip/features';
import { useToast } from './toast';
import { makeActive, otherActiveName, pauseTrip } from './activeTrip';
import { useEngineVersion } from './useEngine';

export function TripInfoScreen(props: { engine: SyncEngine; tripId: string; nav: Nav }) {
  const { engine, tripId, nav } = props;
  useEngineVersion(engine, tripId);
  const [connectOpen, setConnectOpen] = useState(false);
  const toast = useToast();
  const { advice, members } = useConnectState(engine, tripId);
  const trip = engine.getAlbum(tripId);
  if (!trip) return null;
  const photos = engine.getPhotos(tripId).length;
  const expenses = engine.getRecords(tripId, 'expense').length;
  const iphones = Object.values(trip.members).filter((m) => m.platform === 'ios').length;
  const androids = Object.values(trip.members).filter((m) => m.platform === 'android').length;
  const disconnected = engine.isDisconnected(tripId);

  return (
    <View style={ui.screen}>
      <TripHero trip={trip} subtitle={`Created ${shortDate(trip.createdAt)}`} onBack={nav.pop} height={200} />
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
        <Text style={[type.bodySoft, { paddingHorizontal: space.lg }]}>
          {plural(photos, 'photo')}
          {EXPENSES_LIVE ? ` · ${plural(expenses, 'expense')}` : ''}
          {iphones || androids ? ` · ${[iphones ? plural(iphones, 'iPhone') : '', androids ? `${androids} Android` : ''].filter(Boolean).join(', ')}` : ''}
        </Text>

        {advice && !disconnected ? (
          <View style={{ marginHorizontal: space.lg, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.lg, gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Ionicons name="bulb-outline" size={18} color={colors.primary} />
              <Text style={[type.heading, { color: colors.primary, flex: 1 }]}>{advice.title}</Text>
            </View>
            <Text style={type.bodySoft}>{advice.body}</Text>
            {advice.action ? <Button title={advice.action.label} small onPress={() => setConnectOpen(true)} style={{ alignSelf: 'flex-start', marginTop: 4 }} /> : null}
          </View>
        ) : null}

        <Section title={plural(members.length + 1, 'member')}>
          <View style={[ui.card, { padding: 0, marginHorizontal: space.lg, overflow: 'hidden' }]}>
            <ListRow
              left={<Avatar id={engine.identity.deviceId} name={engine.identity.name} size={40} />}
              title={`${engine.identity.name} (you)`}
              subtitle={`This ${platformLabel(myPlatform())}${capsLine(engine.identity.caps) ? ` · ${capsLine(engine.identity.caps)}` : ' · Background & nearby off'}`}
              chevron
              onPress={() => nav.push({ name: 'settings' })}
            />
            {members.map(({ member: m, via }) => (
              <React.Fragment key={m.deviceId}>
                <Divider />
                <ListRow
                  left={<Avatar id={m.deviceId} name={m.name || '?'} size={40} />}
                  title={m.name || 'Unknown'}
                  subtitle={[
                    `${platformLabel(m.platform)} · ${via ? memberHint(myPlatform(), m, via) : `last synced ${timeAgo(m.lastSeen)}`}`,
                    capsLine(m.caps),
                    via ? '' : memberHint(myPlatform(), m),
                  ]
                    .filter(Boolean)
                    .join('\n')}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Ionicons name={platformIcon(m.platform)} size={18} color={colors.muted} />
                      {via && !disconnected ? <Chip text="Connected" tone="positive" dot /> : null}
                    </View>
                  }
                />
              </React.Fragment>
            ))}
          </View>
          <Text style={[type.caption, { paddingHorizontal: space.lg }]}>
            People you haven't met appear here once someone who has met them syncs with you.
          </Text>
        </Section>

        <Section title="On this phone">
          <View style={[ui.card, { padding: 0, marginHorizontal: space.lg, overflow: 'hidden' }]}>
            <ListRow
              icon={disconnected ? 'pause-circle-outline' : 'sync-outline'}
              title="Active trip"
              subtitle={
                !disconnected
                  ? 'This trip syncs with your group. Only one trip is active at a time.'
                  : otherActiveName(engine, tripId)
                    ? `“${otherActiveName(engine, tripId)}” is active. Turn on to switch to this trip.`
                    : 'Turn on to sync this trip with your group.'
              }
              right={
                <Switch
                  value={!disconnected}
                  onValueChange={(on) => {
                    if (on) makeActive(engine, tripId, toast);
                    else void pauseTrip(engine, tripId, toast);
                  }}
                  trackColor={{ true: colors.primaryBright, false: colors.surfaceAlt }}
                  thumbColor="#fff"
                />
              }
            />
            <Divider />
            <ListRow icon="folder-outline" title="Storage" subtitle="Free up space, choose what to download" chevron onPress={() => nav.push({ name: 'tripStorage', tripId })} />
            <Divider />
            <ListRow
              icon="notifications-outline"
              title="Nearby alerts for this trip"
              subtitle={
                engine.identity.caps?.alerts
                  ? 'Get notified when someone from this trip is close by'
                  : 'Turn on nearby alerts in Settings first'
              }
              right={
                <Switch
                  value={!engine.isNearbyMuted(tripId) && !!engine.identity.caps?.alerts}
                  disabled={!engine.identity.caps?.alerts}
                  onValueChange={(v) => engine.setNearbyMuted(tripId, !v)}
                  trackColor={{ true: colors.primaryBright, false: colors.surfaceAlt }}
                  thumbColor="#fff"
                />
              }
            />
          </View>
        </Section>

        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <Button title="Invite people" icon="person-add-outline" onPress={() => nav.push({ name: 'invite', tripId })} />
          <Button
            title={disconnected ? 'Make active' : 'Connect'}
            kind="secondary"
            icon={disconnected ? 'play-circle-outline' : 'link-outline'}
            onPress={() => {
              if (!disconnected) return setConnectOpen(true);
              makeActive(engine, tripId, toast);
            }}
          />
        </View>
      </ScrollView>
      <ConnectSheet engine={engine} tripId={tripId} nav={nav} visible={connectOpen} onClose={() => setConnectOpen(false)} />
    </View>
  );
}
