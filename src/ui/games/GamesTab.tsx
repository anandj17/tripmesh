import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createGame, GameKind, GameSummary, listGames, photoRefs, present, SyncEngine } from '../../core';
import { AvatarStack, Button, FadeIn, PressableScale, Segmented } from '../components';
import type { Nav } from '../nav';
import { colors, radius, shadow, space, type } from '../theme';
import { useToast } from '../toast';
import { useEngineVersion } from '../useEngine';
import type { TabProps } from '../trip/features';
import { CATALOG, gameInfo } from './catalog';
import { GameArt } from '../art/GameArt';
import { passGameFor } from './PassGameScreen';

/** Remembered while the app runs, so the tab reopens in the mode you last used. */
let lastMode: 'phones' | 'pass' = 'phones';

/** Games still worth showing: open lobbies, games in play, and results from the last hour. */
export function activeGames(engine: SyncEngine, tripId: string): GameSummary[] {
  const hour = Date.now() - 60 * 60 * 1000;
  return listGames(engine, tripId).filter((g) => !(g.state.phase === 'over' && g.updatedAt < hour) && !(g.state.ended && g.state.games === 0));
}

export function GamesTab({ engine, tripId, nav }: TabProps) {
  useEngineVersion(engine, tripId);
  const toast = useToast();
  const me = engine.identity.deviceId;
  const games = activeGames(engine, tripId);
  const trip = engine.getAlbum(tripId);
  const memberCount = Object.keys(trip?.members ?? {}).length;
  const photoCount = photoRefs(engine, tripId).length;
  const disconnected = engine.isDisconnected(tripId);
  const [mode, setModeState] = useState(lastMode);
  const setMode = (m: 'phones' | 'pass') => {
    lastMode = m;
    setModeState(m);
  };
  const pass = passGameFor(tripId);
  const passLive = pass && pass.phase !== 'lobby' && pass.phase !== 'over' ? pass : null;

  const start = (kind: GameKind) => {
    if (mode === 'pass') {
      const go = () => nav.push({ name: 'passGame', tripId, kind });
      if (passLive && passLive.kind !== kind) {
        return Alert.alert(`Stop ${gameInfo(passLive.kind).title}?`, 'A game is still going on this phone. Starting another ends it.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Start new game', style: 'destructive', onPress: go },
        ]);
      }
      return go();
    }
    const id = createGame(engine, tripId, kind);
    if (!id) return toast('Couldn’t start the game', 'error');
    nav.push({ name: 'game', tripId, gameId: id });
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40, gap: space.lg }}>
      <View style={{ paddingHorizontal: space.lg, gap: space.xs }}>
        <Segmented
          options={[
            { value: 'phones', label: 'Everyone’s phone', icon: 'phone-portrait-outline' },
            { value: 'pass', label: 'One phone', icon: 'repeat-outline' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>

      {mode === 'pass' && passLive ? (
        <Pressable
          onPress={() => nav.push({ name: 'passGame', tripId, kind: passLive.kind })}
          style={{ marginHorizontal: space.lg, borderRadius: radius.lg, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: gameInfo(passLive.kind).soft }}
        >
          <GameArt kind={passLive.kind} size={44} radius={24} />
          <View style={{ flex: 1 }}>
            <Text style={type.heading}>{gameInfo(passLive.kind).title}</Text>
            <Text style={type.caption}>In progress on this phone · tap to continue</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </Pressable>
      ) : null}

      {mode === 'phones' && disconnected ? (
        <Text style={[type.caption, { paddingHorizontal: space.lg }]}>This trip isn’t active, so games won’t reach your group. Make it active first.</Text>
      ) : null}

      {mode === 'phones' && games.length ? (
        <View style={{ gap: space.sm }}>
          <Text style={[type.label, { paddingHorizontal: space.lg }]}>Now playing</Text>
          {games.map((g) => (
            <LiveGame key={g.id} g={g} me={me} engine={engine} tripId={tripId} nav={nav} />
          ))}
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Text style={[type.label, { paddingHorizontal: space.lg }]}>Start a game</Text>
        <Text style={[type.caption, { paddingHorizontal: space.lg }]}>
          {mode === 'pass'
            ? 'Everyone plays on this one phone. Type in the players and pass it around; nobody else needs the app.'
            : `Everyone plays on their own phone, nearby and offline. ${memberCount > 1 ? 'Your group joins from this tab.' : 'Invite your group to the trip first.'}`}
        </Text>
        {CATALOG.map((info, i) => {
          const needsPhotos = info.kind === 'whosephoto' ? 3 : info.kind === 'wherewasthis' ? 4 : 0;
          return (
            <FadeIn key={info.kind} delay={i * 40}>
              <PressableScale
                onPress={() => start(info.kind)}
                scaleTo={0.98}
                style={[{ marginHorizontal: space.lg, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, flexDirection: 'row', gap: space.md, alignItems: 'center' }, shadow.card]}
              >
                <GameArt kind={info.kind} size={76} radius={20} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.heading}>{info.title}</Text>
                  <Text style={type.caption} numberOfLines={2}>
                    {info.tagline}
                  </Text>
                  <Text style={[type.caption, { color: info.color, fontWeight: '600' }]}>
                    {info.players} · {info.time}
                    {needsPhotos && photoCount < needsPhotos ? ' · add trip photos first' : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </PressableScale>
            </FadeIn>
          );
        })}
      </View>
    </ScrollView>
  );
}

function LiveGame(props: { g: GameSummary; me: string; engine: SyncEngine; tripId: string; nav: Nav }) {
  const { g, me, engine, tripId, nav } = props;
  const info = gameInfo(g.state.kind);
  const joined = g.state.players.includes(me);
  const players = present(g.state).map((id) => ({ id, name: g.state.names[id] ?? '' }));
  const open = () => nav.push({ name: 'game', tripId, gameId: g.id });
  const status =
    g.state.phase === 'lobby'
      ? `${engine.memberName(tripId, g.state.host)} is gathering players`
      : g.state.phase === 'over'
        ? g.state.result ?? 'Finished'
        : joined
          ? 'In progress: tap to rejoin'
          : 'In progress';
  return (
    <Pressable
      onPress={open}
      style={({ pressed }) => [
        { marginHorizontal: space.lg, borderRadius: radius.lg, padding: space.md, gap: space.sm, backgroundColor: info.soft, borderWidth: 1.5, borderColor: info.color + '40', opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <GameArt kind={info.kind} size={44} radius={24} />
        <View style={{ flex: 1 }}>
          <Text style={type.heading}>{info.title}</Text>
          <Text style={type.caption} numberOfLines={1}>
            {status}
          </Text>
        </View>
        <AvatarStack people={players} />
      </View>
      {g.state.phase === 'lobby' && !joined ? <Button title="Join" small icon="enter-outline" onPress={open} /> : null}
    </Pressable>
  );
}

/** Shown above a trip's tabs when someone opens a lobby this phone hasn't joined. */
export function GameInviteBanner(props: { engine: SyncEngine; tripId: string; nav: Nav }) {
  const { engine, tripId, nav } = props;
  useEngineVersion(engine, tripId);
  const me = engine.identity.deviceId;
  const lobby = listGames(engine, tripId).find((g) => g.state.phase === 'lobby' && !g.state.ended && g.state.host !== me && !g.state.players.includes(me));
  if (!lobby) return null;
  const info = gameInfo(lobby.state.kind);
  return (
    <FadeIn style={{ marginHorizontal: space.lg }}>
      <PressableScale
        onPress={() => nav.push({ name: 'game', tripId, gameId: lobby.id })}
        scaleTo={0.98}
        style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', borderRadius: radius.md, padding: space.md, backgroundColor: info.color }}
      >
        <Ionicons name={info.icon} size={22} color="#fff" />
        <Text style={{ flex: 1, color: '#fff', fontWeight: '700', fontSize: 15 }} numberOfLines={2}>
          {engine.memberName(tripId, lobby.state.host)} started {info.title}. Join in!
        </Text>
        <Ionicons name="chevron-forward" size={18} color="#fff" />
      </PressableScale>
    </FadeIn>
  );
}
