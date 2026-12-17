import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Act, GameState, getGame, myPendingActs, present, sendAct, SyncEngine } from '../../core';
import { Avatar, Button, FadeIn, IconName } from '../components';
import { colors, radius, shadow, space, type, ui } from '../theme';
import { useEngineVersion } from '../useEngine';

export interface GameView<S = GameState> {
  engine: SyncEngine;
  tripId: string;
  gameId: string;
  s: S & GameState;
  me: string;
  isHost: boolean;
  send: (a: Act) => void;
  /** Display name for a player ("You" for this phone when `you` is set). */
  name: (id: string, you?: boolean) => string;
  /** Acts this phone sent that the host hasn't applied yet. */
  pending: Act[];
}

export function useGame(engine: SyncEngine, tripId: string, gameId: string): GameView | null {
  useEngineVersion(engine, tripId);
  const s = getGame(engine, tripId, gameId);
  if (!s) return null;
  const me = engine.identity.deviceId;
  return {
    engine,
    tripId,
    gameId,
    s,
    me,
    isHost: s.host === me,
    send: (a) => sendAct(engine, tripId, gameId, a),
    name: (id, you) => (you && id === me ? 'You' : s.names[id] || engine.memberName(tripId, id)),
    pending: myPendingActs(engine, tripId, gameId),
  };
}

// ------------------------------------------------------------------ layout

export function PhaseTitle(props: { kicker?: string; title: string; body?: string; icon?: IconName; color?: string }) {
  return (
    <FadeIn style={{ gap: 6, alignItems: 'center', paddingHorizontal: space.lg }}>
      {props.icon ? (
        <View style={{ width: 56, height: 56, borderRadius: 20, backgroundColor: (props.color ?? colors.primary) + '1F', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={props.icon} size={28} color={props.color ?? colors.primary} />
        </View>
      ) : null}
      {props.kicker ? <Text style={[type.label, { color: props.color ?? colors.muted }]}>{props.kicker}</Text> : null}
      <Text style={[type.title, { textAlign: 'center' }]}>{props.title}</Text>
      {props.body ? <Text style={[type.bodySoft, { textAlign: 'center' }]}>{props.body}</Text> : null}
    </FadeIn>
  );
}

/** "4 of 6 voted" with a thin progress bar. */
export function Progress(props: { done: number; total: number; label: string }) {
  const pct = props.total ? Math.min(1, props.done / props.total) : 0;
  return (
    <View style={{ gap: 6, paddingHorizontal: space.lg }}>
      <Text style={[type.caption, { textAlign: 'center' }]}>
        {props.done} of {props.total} {props.label}
      </Text>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ width: `${pct * 100}%`, height: 6, backgroundColor: colors.primary }} />
      </View>
    </View>
  );
}

/** Host-only buttons, or a note saying who runs the game. */
export function HostControls(props: { g: GameView; children: React.ReactNode; waiting?: string }) {
  const { g } = props;
  if (g.isHost) return <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>{props.children}</View>;
  return (
    <Text style={[type.caption, { textAlign: 'center', paddingHorizontal: space.lg }]}>
      {props.waiting ?? `Waiting for ${g.name(g.s.host)} (host) to continue`}
    </Text>
  );
}

// ------------------------------------------------------------------ secrets

/**
 * A card that shows its secret only while held down, so whoever sits next to you can't
 * read it. `hint` is shown on the cover.
 */
export function SecretCard(props: { children: React.ReactNode; hint?: string; color?: string; onSeen?: () => void }) {
  const [open, setOpen] = useState(false);
  const flip = useRef(new Animated.Value(0)).current;
  const seen = useRef(false);
  useEffect(() => {
    Animated.spring(flip, { toValue: open ? 1 : 0, friction: 8, tension: 120, useNativeDriver: true }).start();
    if (open && !seen.current) {
      seen.current = true;
      props.onSeen?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const color = props.color ?? colors.primary;
  return (
    <Pressable
      onPressIn={() => setOpen(true)}
      onPressOut={() => setOpen(false)}
      accessibilityRole="button"
      accessibilityLabel="Press and hold to see your secret"
      style={[{ marginHorizontal: space.lg, minHeight: 190, borderRadius: radius.xl, overflow: 'hidden' }, shadow.card]}
    >
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          padding: space.lg,
          opacity: flip.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        }}
      >
        <Ionicons name="finger-print-outline" size={44} color="rgba(255,255,255,0.9)" />
        <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>Press and hold to peek</Text>
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, textAlign: 'center' }}>{props.hint ?? 'Keep your screen hidden from others'}</Text>
      </Animated.View>
      <Animated.View
        style={{
          flex: 1,
          minHeight: 190,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
          padding: space.lg,
          gap: space.sm,
          opacity: flip,
          transform: [{ scale: flip.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
        }}
      >
        {open ? props.children : null}
      </Animated.View>
    </Pressable>
  );
}

// ------------------------------------------------------------------ players

export function PlayerRow(props: {
  g: GameView;
  id: string;
  right?: React.ReactNode;
  sub?: string;
  dim?: boolean;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
}) {
  const { g, id } = props;
  const sel = props.selected;
  const c = props.color ?? colors.primary;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={!props.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: 10,
        paddingHorizontal: space.md,
        marginHorizontal: space.lg,
        borderRadius: radius.md,
        backgroundColor: sel ? c + '1A' : pressed ? colors.surface : colors.card,
        borderWidth: 1.5,
        borderColor: sel ? c : colors.border,
        opacity: props.dim ? 0.45 : 1,
      })}
    >
      <Avatar id={id} name={g.name(id)} size={34} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={1}>
          {g.name(id, true)}
          {id === g.s.host ? <Text style={type.caption}>  · host</Text> : null}
        </Text>
        {props.sub ? <Text style={type.caption}>{props.sub}</Text> : null}
      </View>
      {props.right}
      {sel ? <Ionicons name="checkmark-circle" size={22} color={c} /> : null}
    </Pressable>
  );
}

/**
 * Pick one player. `chosen` is what the host has recorded for you; a tap shows up right
 * away while it travels to the host.
 */
export function PlayerPicker(props: {
  g: GameView;
  candidates: string[];
  chosen?: string;
  onPick: (id: string) => void;
  color?: string;
  extra?: { id: string; label: string; icon: IconName }[];
}) {
  const [local, setLocal] = useState<string | undefined>(undefined);
  const value = local ?? props.chosen;
  const pick = (id: string) => {
    setLocal(id);
    props.onPick(id);
  };
  return (
    <View style={{ gap: space.sm }}>
      {props.candidates.map((id) => (
        <PlayerRow key={id} g={props.g} id={id} selected={value === id} onPress={() => pick(id)} color={props.color} />
      ))}
      {props.extra?.map((x) => (
        <Pressable
          key={x.id}
          onPress={() => pick(x.id)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            padding: space.md,
            marginHorizontal: space.lg,
            borderRadius: radius.md,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: value === x.id ? props.color ?? colors.primary : colors.border,
            backgroundColor: value === x.id ? (props.color ?? colors.primary) + '1A' : 'transparent',
          }}
        >
          <Ionicons name={x.icon} size={22} color={colors.muted} />
          <Text style={[type.body, { flex: 1, color: colors.textSoft }]}>{x.label}</Text>
          {value === x.id ? <Ionicons name="checkmark-circle" size={22} color={props.color ?? colors.primary} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Vote counts after a vote, most first. */
export function VoteResults(props: { g: GameView; counts: Record<string, number>; highlight?: string }) {
  const rows = Object.entries(props.counts).sort((a, b) => b[1] - a[1]);
  if (rows.length === 0) return null;
  return (
    <View style={[ui.card, { marginHorizontal: space.lg, gap: space.sm }]}>
      <Text style={type.label}>Votes</Text>
      {rows.map(([id, n]) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {id === 'skip' ? <Ionicons name="play-skip-forward-outline" size={22} color={colors.muted} /> : <Avatar id={id} name={props.g.name(id)} size={22} />}
          <Text style={[type.body, { flex: 1, fontWeight: id === props.highlight ? '700' : '400' }]}>{id === 'skip' ? 'Skip' : props.g.name(id, true)}</Text>
          <Text style={[type.body, { fontWeight: '700' }]}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

/** "Sending…" while this phone's move is on its way to the host. */
export function PendingNote(props: { g: GameView }) {
  if (props.g.pending.length === 0) return null;
  return (
    <Text style={[type.caption, { textAlign: 'center' }]}>
      {props.g.isHost ? 'Updating…' : `Sending to ${props.g.name(props.g.s.host)}…`}
    </Text>
  );
}

export function Countdown(props: { endsAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, props.endsAt - now);
  const m = Math.floor(left / 60000);
  const sec = Math.floor((left % 60000) / 1000);
  const done = left === 0;
  return (
    <View style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: done ? colors.accentSoft : colors.surface, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6 }}>
      <Ionicons name="time-outline" size={16} color={done ? colors.accent : colors.textSoft} />
      <Text style={{ fontSize: 16, fontWeight: '700', color: done ? colors.accent : colors.text, fontVariant: ['tabular-nums'] }}>
        {done ? 'Time’s up!' : `${m}:${String(sec).padStart(2, '0')}`}
      </Text>
    </View>
  );
}

/** The players a phase is waiting on, for the host's "continue anyway" prompts. */
export function stillWaiting(s: GameState, done: string[], among = present(s)): string[] {
  return among.filter((p) => !done.includes(p));
}

export function WaitingFor(props: { g: GameView; ids: string[] }) {
  if (props.ids.length === 0) return null;
  const names = props.ids.map((id) => props.g.name(id, true));
  return (
    <Text style={[type.caption, { textAlign: 'center', paddingHorizontal: space.lg }]}>
      Waiting for {names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')}
    </Text>
  );
}

export { Button };
