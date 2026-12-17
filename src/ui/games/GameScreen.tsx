import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { canStart, GAMES, photoRefs, present, SyncEngine, takeOver } from '../../core';
import type { FileStore } from '../../rn/fileStore';
import { Avatar, Button, Chip, FadeIn, Header, IconButton, ListRow, Sheet } from '../components';
import type { Nav } from '../nav';
import { colors, radius, space, type, ui } from '../theme';
import { useToast } from '../toast';
import { gameInfo } from './catalog';
import { GameArt } from '../art/GameArt';
import { GameView, PlayerRow, useGame } from './kit';
import { ImposterPlay, ImposterReveal } from './ImposterView';
import { MafiaPlay, MafiaReveal } from './MafiaView';
import { MrWhitePlay, MrWhiteReveal } from './MrWhiteView';
import { PhotoPlay, PhotoReveal } from './PhotoGamesView';

export function GameScreen(props: { engine: SyncEngine; store: FileStore; tripId: string; gameId: string; nav: Nav }) {
  const { engine, store, tripId, gameId, nav } = props;
  const g = useGame(engine, tripId, gameId);
  const [menu, setMenu] = useState(false);
  const [rules, setRules] = useState(false);
  const toast = useToast();

  if (!g) {
    return (
      <View style={ui.screen}>
        <Header title="Game" onBack={nav.pop} />
        <Text style={[type.bodySoft, { padding: space.xl, textAlign: 'center' }]}>This game has ended or hasn’t reached this phone yet.</Text>
      </View>
    );
  }
  const info = gameInfo(g.s.kind);
  const joined = g.s.players.includes(g.me) && !g.s.left.includes(g.me);
  const playing = g.s.phase !== 'lobby' && g.s.phase !== 'over';

  const leave = () => {
    setMenu(false);
    const go = () => {
      g.send({ a: 'leave' });
      nav.pop();
    };
    if (!playing && !g.isHost) return go();
    Alert.alert(
      g.isHost && g.s.phase === 'lobby' ? 'Close the lobby?' : 'Leave this game?',
      g.isHost && g.s.phase === 'lobby' ? 'The game closes for everyone.' : 'You can’t come back into this round.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: go },
      ],
    );
  };
  const end = () => {
    setMenu(false);
    Alert.alert('End the game for everyone?', 'Everyone sees the results.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End game', style: 'destructive', onPress: () => g.send({ a: 'end' }) },
    ]);
  };
  const takeOverHost = () => {
    setMenu(false);
    Alert.alert(
      `Run the game from this phone?`,
      `Only do this if ${g.name(g.s.host)}’s phone has left or gone quiet. Their phone stops running the game.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Take over',
          onPress: () => {
            if (takeOver(engine, tripId, gameId)) toast('You’re the host now');
          },
        },
      ],
    );
  };

  let body: React.ReactNode;
  if (g.s.phase === 'lobby') body = <Lobby g={g} engine={engine} tripId={tripId} joined={joined} />;
  else if (g.s.phase === 'over') body = <Over g={g} store={store} />;
  else if (!joined) body = <Spectator g={g} />;
  else body = <Play g={g} store={store} />;

  return (
    <View style={ui.screen}>
      <Header
        title={info.title}
        subtitle={g.s.phase === 'lobby' ? 'Lobby' : `${present(g.s).length} players · host ${g.name(g.s.host, true)}`}
        onBack={nav.pop}
        right={
          <>
            <IconButton icon="help-circle-outline" label="How to play" onPress={() => setRules(true)} />
            <IconButton icon="ellipsis-horizontal" label="More" onPress={() => setMenu(true)} />
          </>
        }
      />
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
      <Sheet visible={rules} onClose={() => setRules(false)} title={`How to play ${info.title}`}>
        <ScrollView contentContainerStyle={{ gap: space.md }}>
          {info.rules.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: info.soft, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: info.color, fontWeight: '800', fontSize: 13 }}>{i + 1}</Text>
              </View>
              <Text style={[type.bodySoft, { flex: 1 }]}>{r}</Text>
            </View>
          ))}
          <Text style={type.caption}>Secrets live on everyone’s phones and the app only shows you your own, so play fair!</Text>
        </ScrollView>
      </Sheet>
      <Sheet visible={menu} onClose={() => setMenu(false)} title="Game">
        <View>
          {g.isHost && g.s.phase !== 'over' ? <ListRow icon="stop-circle-outline" title="End game for everyone" onPress={end} destructive /> : null}
          {!g.isHost ? <ListRow icon="swap-horizontal" title="Take over as host" subtitle={`If ${g.name(g.s.host)}’s phone has left`} onPress={takeOverHost} /> : null}
          {joined ? <ListRow icon="exit-outline" title={g.isHost && g.s.phase === 'lobby' ? 'Close lobby' : 'Leave game'} onPress={leave} destructive /> : null}
        </View>
      </Sheet>
    </View>
  );
}

function Play(props: { g: GameView; store: FileStore }) {
  const { g } = props;
  switch (g.s.kind) {
    case 'mrwhite':
      return <MrWhitePlay g={g as never} />;
    case 'imposter':
      return <ImposterPlay g={g as never} />;
    case 'mafia':
      return <MafiaPlay g={g as never} />;
    default:
      return <PhotoPlay g={g as never} store={props.store} />;
  }
}

function Spectator(props: { g: GameView }) {
  return (
    <View style={{ alignItems: 'center', gap: space.md, padding: space.xl }}>
      <Ionicons name="eye-outline" size={40} color={colors.muted} />
      <Text style={[type.heading, { textAlign: 'center' }]}>This game is already underway</Text>
      <Text style={[type.bodySoft, { textAlign: 'center' }]}>
        You can join the next round. Ask {props.g.name(props.g.s.host)} to tap “Back to lobby” when this one ends.
      </Text>
    </View>
  );
}

// ------------------------------------------------------------------ lobby

export const OPTIONS: Record<string, { key: string; label: string; values: (number | boolean)[]; format: (v: number | boolean) => string }[]> = {
  mrwhite: [
    { key: 'white', label: 'Mr. White', values: [0, 1, 2], format: (v) => String(v) },
    { key: 'und', label: 'Undercover', values: [-1, 0, 1, 2, 3], format: (v) => (v === -1 ? 'Auto' : String(v)) },
  ],
  imposter: [{ key: 'minutes', label: 'Round length', values: [5, 8, 10], format: (v) => `${v} min` }],
  mafia: [
    { key: 'mafia', label: 'Mafia', values: [0, 1, 2, 3], format: (v) => (v === 0 ? 'Auto' : String(v)) },
    { key: 'doctor', label: 'Doctor', values: [true, false], format: (v) => (v ? 'On' : 'Off') },
    { key: 'detective', label: 'Detective', values: [true, false], format: (v) => (v ? 'On' : 'Off') },
  ],
  whosephoto: [{ key: 'rounds', label: 'Rounds', values: [5, 10, 15], format: (v) => String(v) }],
  wherewasthis: [{ key: 'rounds', label: 'Rounds', values: [5, 8, 12], format: (v) => String(v) }],
};

function Lobby(props: { g: GameView; engine: SyncEngine; tripId: string; joined: boolean }) {
  const { g, engine, tripId, joined } = props;
  const info = gameInfo(g.s.kind);
  const def = GAMES[g.s.kind];
  const photos = g.s.kind === 'whosephoto' || g.s.kind === 'wherewasthis' ? photoRefs(engine, tripId) : [];
  const blocker = canStart(g.s, { rng: Math.random, now: Date.now(), photos });
  const n = present(g.s).length;
  const others = Object.values(engine.getAlbum(tripId)?.members ?? {}).filter((m) => !g.s.players.includes(m.deviceId));

  return (
    <>
      <FadeIn style={{ marginHorizontal: space.lg, borderRadius: radius.xl, backgroundColor: info.soft, padding: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <GameArt kind={g.s.kind} size={64} radius={20} />
          <View style={{ flex: 1 }}>
            <Text style={type.title}>{info.title}</Text>
            <Text style={type.caption}>
              {info.players} · {info.time}
            </Text>
          </View>
        </View>
        <Text style={type.bodySoft}>{info.tagline}</Text>
      </FadeIn>

      {!joined ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title="Join game" icon="enter-outline" onPress={() => g.send({ a: 'join', name: engine.identity.name })} busy={g.pending.some((a) => a.a === 'join')} />
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Text style={[type.label, { paddingHorizontal: space.lg }]}>
          Players · {n}
          {n < def.minPlayers ? ` (need ${def.minPlayers})` : ''}
        </Text>
        {g.s.players.map((id) => (
          <PlayerRow
            key={id}
            g={g}
            id={id}
            right={
              g.isHost && id !== g.me ? (
                <IconButton icon="close" size={18} label={`Remove ${g.name(id)}`} color={colors.muted} onPress={() => g.send({ a: 'kick', who: id })} />
              ) : undefined
            }
          />
        ))}
        {others.length ? (
          <Text style={[type.caption, { paddingHorizontal: space.lg }]}>
            Not joined yet: {others.map((m) => m.name || 'Member').join(', ')}. They join from the Games tab of this trip.
          </Text>
        ) : null}
      </View>

      {OPTIONS[g.s.kind]?.length ? (
        <View style={[ui.card, { marginHorizontal: space.lg, gap: space.md }]}>
          <Text style={type.label}>Settings</Text>
          {OPTIONS[g.s.kind].map((o) => {
            const cur = g.s.options[o.key] ?? o.values[0];
            return (
              <View key={o.key} style={{ gap: 6 }}>
                <Text style={type.caption}>{o.label}</Text>
                <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                  {o.values.map((v) => (
                    <Chip key={String(v)} text={o.format(v)} selected={cur === v} onPress={g.isHost ? () => g.send({ a: 'option', key: o.key, value: v }) : undefined} />
                  ))}
                </View>
              </View>
            );
          })}
          {!g.isHost ? <Text style={type.caption}>The host chooses the settings.</Text> : null}
        </View>
      ) : null}

      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
        {g.isHost ? (
          <>
            <Button title="Start game" icon="play" disabled={!!blocker} onPress={() => g.send({ a: 'start' })} busy={g.pending.some((a) => a.a === 'start')} />
            {blocker ? <Text style={[type.caption, { textAlign: 'center' }]}>{blocker}</Text> : null}
          </>
        ) : joined ? (
          <Text style={[type.caption, { textAlign: 'center' }]}>You’re in! Waiting for {g.name(g.s.host)} to start.</Text>
        ) : null}
      </View>
    </>
  );
}

// ------------------------------------------------------------------ over

export function Over(props: { g: GameView; store: FileStore }) {
  const { g } = props;
  const info = gameInfo(g.s.kind);
  let reveal: React.ReactNode = null;
  if (g.s.games > 0) {
    switch (g.s.kind) {
      case 'mrwhite':
        reveal = <MrWhiteReveal g={g as never} />;
        break;
      case 'imposter':
        reveal = <ImposterReveal g={g as never} />;
        break;
      case 'mafia':
        reveal = <MafiaReveal g={g as never} />;
        break;
      default:
        reveal = <PhotoReveal g={g as never} />;
    }
  }
  return (
    <>
      <FadeIn style={{ alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg }}>
        <View>
          <GameArt kind={g.s.kind} size={88} radius={24} />
          <View style={{ position: 'absolute', right: -8, bottom: -8, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={g.s.ended ? 'flag' : 'trophy'} size={18} color={g.s.ended ? colors.muted : '#CA8A04'} />
          </View>
        </View>
        <Text style={[type.title, { textAlign: 'center' }]}>{g.s.ended ? 'Game ended' : 'Game over'}</Text>
        {g.s.result ? <Text style={[type.bodySoft, { textAlign: 'center' }]}>{g.s.result}</Text> : null}
      </FadeIn>
      {g.s.ended ? null : reveal}
      {g.isHost ? (
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <Button title="Play again" icon="refresh" onPress={() => g.send({ a: 'start' })} />
          <Button title="Back to lobby" kind="secondary" icon="people-outline" onPress={() => g.send({ a: 'lobby' })} />
        </View>
      ) : (
        <Text style={[type.caption, { textAlign: 'center' }]}>{g.name(g.s.host)} can start another round.</Text>
      )}
    </>
  );
}

/** A row in end-of-game reveals: avatar, name, and a role tag. */
export function RoleLine(props: { g: GameView; id: string; tag: string; color: string; note?: string; dead?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: props.dead ? 0.6 : 1 }}>
      <Avatar id={props.id} name={props.g.name(props.id)} size={28} />
      <Text style={[type.body, { flex: 1, textDecorationLine: props.dead ? 'line-through' : 'none' }]} numberOfLines={1}>
        {props.g.name(props.id, true)}
      </Text>
      {props.note ? <Text style={type.caption}>{props.note}</Text> : null}
      <View style={{ backgroundColor: props.color + '1F', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
        <Text style={{ color: props.color, fontWeight: '700', fontSize: 13 }}>{props.tag}</Text>
      </View>
    </View>
  );
}
