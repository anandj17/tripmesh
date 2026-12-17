import React, { useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { balanceFor, computeBalances, SyncEngine } from '../core';
import { Button, Chip, EmptyState, FadeIn, Field, Header, IconButton, AvatarStack, PressableScale, Sheet } from './components';
import { LogoMark, Wordmark } from './Logo';
import { sceneFor, Scrim, TravelScene } from './art/Scenes';
import { Spot } from './art/Spots';
import { EXPENSES_LIVE } from './trip/features';
import { money, plural } from './format';
import { useHealth } from './health';
import { HealthBanner } from './HealthBanner';
import type { Nav } from './nav';
import { colors, radius, shadow, space, type, ui } from './theme';
import { useToast } from './toast';

export function TripsScreen(props: { engine: SyncEngine; nav: Nav }) {
  const { engine, nav } = props;
  const { issues, status } = useHealth(engine);
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  // The active trip (the one that syncs) first, then the rest newest first.
  const activeId = engine.activeTripId();
  const trips = engine.getAlbums().sort((a, b) => (a.id === activeId ? -1 : b.id === activeId ? 1 : 0));

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const prev = activeId ? engine.getAlbum(activeId)?.name : null;
      const id = await engine.createAlbum(name.trim());
      setCreating(false);
      setName('');
      toast(prev ? `Trip created and active. “${prev}” is paused.` : 'Trip created');
      nav.push({ name: 'trip', tripId: id });
    } catch (e) {
      Alert.alert('Could not create the trip', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={ui.screen}>
      <Header
        left={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.xs }}>
            <LogoMark size={34} />
            <Wordmark size={24} />
          </View>
        }
        right={
          <>
            <IconButton icon="radio-outline" label="Offline network" onPress={() => nav.push({ name: 'network' })} />
            <IconButton icon="settings-outline" label="Settings" onPress={() => nav.push({ name: 'settings' })} />
          </>
        }
      />
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm }}>
        <Text style={type.display}>Your trips</Text>
        <Chip text={status.text} tone={status.tone} icon={status.icon} onPress={() => nav.push({ name: 'network' })} />
      </View>
      <HealthBanner issues={issues} nav={nav} />

      <FlatList
        data={trips}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120, flexGrow: 1 }}
        ListEmptyComponent={
          <EmptyState
            art={<Spot kind="trips" width={220} />}
            icon="airplane-outline"
            title="No trips yet"
            body="Create a trip and invite your group, or scan a friend's invite code. Photos sync phone to phone. No internet needed."
          />
        }
        renderItem={({ item, index }) => {
          const recs = Object.values(item.records);
          const photos = recs.filter((r) => !r.deleted && (r.kind ?? 'photo') === 'photo').length;
          const members = Object.values(item.members).sort((a, b) => (a.deviceId === engine.identity.deviceId ? -1 : b.deviceId === engine.identity.deviceId ? 1 : 0));
          const mine = balanceFor(computeBalances(recs), engine.identity.deviceId);
          const st = engine.getStatus(item.id);
          return (
            <FadeIn delay={Math.min(index, 8) * 60}>
            <PressableScale onPress={() => nav.push({ name: 'trip', tripId: item.id })} scaleTo={0.98} style={[ui.card, { padding: 0 }]}>
              <View style={{ height: 136, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' }}>
                <TravelScene kind={sceneFor(item.name, item.id)} animated={index < 4} />
                <Scrim from={0.05} to={0.55} />
                <View style={{ position: 'absolute', top: space.md, right: space.md }}>
                  {(() => {
                    if (engine.isDisconnected(item.id)) return <Chip text="Not active" tone="neutral" icon="pause-circle-outline" />;
                    const pr = engine.getProgress(item.id);
                    if (pr.downloading.length > 0) {
                      const total = Math.max(1, pr.photos - pr.fullSkipped);
                      const pct = Math.floor(((total - pr.fullMissing) / total) * 100);
                      return <Chip text={`Syncing ${pct}%`} tone="primary" icon="sync" />;
                    }
                    if (st.nearby > 0) return <Chip text={`${st.nearby} nearby`} tone="positive" dot />;
                    return item.id === activeId ? <Chip text="Active" tone="primary" icon="radio-outline" /> : null;
                  })()}
                </View>
                <Text
                  style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.md, color: '#fff', fontSize: 22, fontWeight: '800', letterSpacing: -0.4, textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 8 }}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
              </View>
              <View style={{ padding: space.lg, gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <AvatarStack people={members.map((m) => ({ id: m.deviceId, name: m.name || '?' }))} />
                <Text style={[type.caption, { flex: 1 }]}>
                  {plural(members.length, 'member')} · {plural(photos, 'photo')}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </View>
              {EXPENSES_LIVE && mine.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {mine.map((b) => (
                    <Text key={b.currency} style={{ fontSize: 14, fontWeight: '600', color: b.amount > 0 ? colors.positive : colors.negative }}>
                      {b.amount > 0 ? `You're owed ${money(b.amount, b.currency)}` : `You owe ${money(-b.amount, b.currency)}`}
                    </Text>
                  ))}
                </View>
              ) : null}
              </View>
            </PressableScale>
            </FadeIn>
          );
        }}
      />

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: space.md, padding: space.lg, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border, ...shadow.card }}>
        <Button title="Join" kind="secondary" icon="qr-code-outline" onPress={() => nav.push({ name: 'scan' })} style={{ flex: 1 }} />
        <Button title="New trip" icon="add" onPress={() => setCreating(true)} style={{ flex: 1 }} />
      </View>

      <Sheet visible={creating} onClose={() => setCreating(false)} title="New trip">
        <Field
          label="Trip name"
          placeholder="e.g. Goa with college friends"
          value={name}
          onChangeText={setName}
          autoFocus
          maxLength={60}
          returnKeyType="done"
          onSubmitEditing={create}
        />
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.muted} />
          <Text style={[type.caption, { flex: 1 }]}>Only people you invite with the trip's QR code can see it.</Text>
        </View>
        <Button title="Create trip" onPress={create} disabled={!name.trim()} busy={busy} style={{ borderRadius: radius.md }} />
      </Sheet>
    </View>
  );
}
