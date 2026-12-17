import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { present, WhereWasThisState, WhosePhotoState, ZOOM_MS } from '../../core';
import type { FileStore } from '../../rn/fileStore';
import { Avatar, Button, FadeIn } from '../components';
import { colors, radius, shadow, space, type, ui } from '../theme';
import { GameView, HostControls, PendingNote, PhaseTitle, Progress, stillWaiting, WaitingFor } from './kit';

type Whose = GameView<WhosePhotoState>;
type Where = GameView<WhereWasThisState>;

/** The best image this phone has for a photo: the full photo, else its preview. */
function useUri(g: GameView, store: FileStore, id: string): string | null {
  const rec = g.engine.getAlbum(g.tripId)?.records[id];
  if (rec && rec.media !== 'video' && g.engine.hasFile(g.tripId, 'full', id)) return store.uriFor(g.tripId, 'full', id);
  return g.engine.hasFile(g.tripId, 'thumb', id) ? store.uriFor(g.tripId, 'thumb', id) : null;
}

export function Photo(props: { g: GameView; store: FileStore; id: string; maxHeight?: number }) {
  const { width } = useWindowDimensions();
  const uri = useUri(props.g, props.store, props.id);
  const rec = props.g.engine.getAlbum(props.g.tripId)?.records[props.id];
  const w = width - space.lg * 2;
  const ratio = rec?.width && rec?.height ? rec.height / rec.width : 0.75;
  const h = Math.min(w * ratio, props.maxHeight ?? 420);
  return (
    <View style={[{ marginHorizontal: space.lg, height: h, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }, shadow.card]}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Missing />}
    </View>
  );
}

function Missing() {
  return (
    <View style={{ alignItems: 'center', gap: 4, padding: space.md }}>
      <Ionicons name="cloud-download-outline" size={28} color={colors.muted} />
      <Text style={[type.caption, { textAlign: 'center' }]}>This photo hasn’t reached your phone yet</Text>
    </View>
  );
}

export function PhotoPlay(props: { g: GameView; store: FileStore }) {
  return props.g.s.kind === 'whosephoto' ? <WhosePlay g={props.g as Whose} store={props.store} /> : <WherePlay g={props.g as Where} store={props.store} />;
}

// ------------------------------------------------------------------ Whose photo?

function WhosePlay({ g, store }: { g: Whose; store: FileStore }) {
  const { s, me } = g;
  const item = s.items[s.round];
  const [local, setLocal] = useState<{ round: number; pick: string } | null>(null);
  if (!item) return null;
  const answerers = present(s).filter((p) => p !== item.author);
  const mine = s.answers[me] ?? (local?.round === s.round ? local.pick : undefined);
  const kicker = `Photo ${s.round + 1} of ${s.items.length}`;

  if (s.phase === 'question') {
    return (
      <>
        <PhaseTitle kicker={kicker} title="Who took this?" />
        <Photo g={g} store={store} id={item.photo} />
        {item.author === me ? (
          <View style={{ marginHorizontal: space.lg, backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: space.md }}>
            <Text style={[type.body, { textAlign: 'center', fontWeight: '600', color: colors.accent }]}>This one’s yours! Keep a straight face 🤫</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
            {item.choices.map((id) => {
              const on = mine === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => {
                    setLocal({ round: s.round, pick: id });
                    g.send({ a: 'answer', author: id });
                  }}
                  style={{
                    flexBasis: '47%',
                    flexGrow: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.sm,
                    padding: space.md,
                    borderRadius: radius.md,
                    borderWidth: 1.5,
                    borderColor: on ? colors.accent : colors.border,
                    backgroundColor: on ? colors.accentSoft : colors.card,
                  }}
                >
                  <Avatar id={id} name={g.engine.memberName(g.tripId, id)} size={30} />
                  <Text style={[type.body, { flex: 1, fontWeight: '600' }]} numberOfLines={1}>
                    {id === me ? 'You' : g.engine.memberName(g.tripId, id)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <PendingNote g={g} />
        <Progress done={Object.keys(s.answers).length} total={answerers.length} label="answered" />
        <WaitingFor g={g} ids={stillWaiting(s, Object.keys(s.answers), answerers)} />
        <HostControls g={g} waiting="The answer shows once everyone has guessed.">
          <Button title="Reveal now" kind="secondary" small onPress={() => g.send({ a: 'reveal' })} />
        </HostControls>
      </>
    );
  }

  // answer
  const right = Object.entries(s.answers)
    .filter(([, a]) => a === item.author)
    .map(([p]) => p);
  return (
    <>
      <PhaseTitle kicker={kicker} title={`${item.author === me ? 'You' : g.engine.memberName(g.tripId, item.author)} took it!`} body={right.length ? `Got it right: ${right.map((p) => g.name(p, true)).join(', ')}` : 'Nobody guessed it!'} />
      <Photo g={g} store={store} id={item.photo} maxHeight={280} />
      <Scoreboard g={g} scores={s.scores} />
      <HostControls g={g}>
        <Button title={s.round + 1 >= s.items.length ? 'See final scores' : 'Next photo'} icon="arrow-forward" onPress={() => g.send({ a: 'next' })} />
      </HostControls>
    </>
  );
}

// ------------------------------------------------------------------ Where was this?

/** A close-up that zooms out from 5x to the whole photo over ZOOM_MS. */
export function ZoomPhoto(props: { g: Where; store: FileStore; id: string; fx: number; fy: number; startedAt: number; done: boolean }) {
  const { width } = useWindowDimensions();
  const uri = useUri(props.g, props.store, props.id);
  const size = width - space.lg * 2;
  const zoom = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const elapsed = Math.min(ZOOM_MS, Date.now() - props.startedAt);
    zoom.setValue(props.done ? 1 : elapsed / ZOOM_MS);
    if (props.done) return;
    const anim = Animated.timing(zoom, { toValue: 1, duration: ZOOM_MS - elapsed, easing: Easing.out(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [props.id, props.done, props.startedAt, zoom]);
  // Scaling about the focus point: shift so (fx, fy) stays centred-ish as it zooms out.
  const scale = zoom.interpolate({ inputRange: [0, 1], outputRange: [5, 1] });
  const tx = zoom.interpolate({ inputRange: [0, 1], outputRange: [(0.5 - props.fx) * size * 5, 0] });
  const ty = zoom.interpolate({ inputRange: [0, 1], outputRange: [(0.5 - props.fy) * size * 5, 0] });
  return (
    <View style={[{ marginHorizontal: space.lg, width: size, height: size, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }, shadow.card]}>
      {uri ? (
        <Animated.Image source={{ uri }} resizeMode="cover" style={{ width: size, height: size, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }} />
      ) : (
        <Missing />
      )}
    </View>
  );
}

export function Thumb(props: { g: Where; store: FileStore; id: string; selected?: boolean; correct?: boolean; wrong?: boolean; onPress?: () => void }) {
  const uri = useUri(props.g, props.store, props.id);
  const border = props.correct ? colors.positive : props.wrong ? colors.negative : props.selected ? colors.primary : 'transparent';
  return (
    <Pressable onPress={props.onPress} disabled={!props.onPress} style={{ flexBasis: '47%', flexGrow: 1, aspectRatio: 1, borderRadius: radius.md, overflow: 'hidden', borderWidth: 3, borderColor: border, backgroundColor: colors.surfaceAlt }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Missing />}
      {props.correct ? (
        <View style={{ position: 'absolute', top: 6, right: 6 }}>
          <Ionicons name="checkmark-circle" size={26} color={colors.positive} />
        </View>
      ) : null}
    </Pressable>
  );
}

function WherePlay({ g, store }: { g: Where; store: FileStore }) {
  const { s, me } = g;
  const item = s.items[s.round];
  // When this phone first showed the round: the zoom and the answer time count from here.
  const started = useRef<{ round: number; at: number }>({ round: -1, at: 0 });
  if (started.current.round !== s.round) started.current = { round: s.round, at: Date.now() };
  const [local, setLocal] = useState<{ round: number; pick: string } | null>(null);
  if (!item) return null;
  const kicker = `Round ${s.round + 1} of ${s.items.length}`;
  const mine = s.answers[me]?.pick ?? (local?.round === s.round ? local.pick : undefined);

  if (s.phase === 'question') {
    const players = present(s);
    return (
      <>
        <PhaseTitle kicker={kicker} title="Where was this?" body={mine ? 'Locked in! Waiting for the others.' : 'Pick the photo this close-up comes from. Faster answers score more.'} />
        <ZoomPhoto g={g} store={store} id={item.photo} fx={item.fx} fy={item.fy} startedAt={started.current.at} done={false} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
          {item.choices.map((id) => (
            <Thumb
              key={id}
              g={g}
              store={store}
              id={id}
              selected={mine === id}
              onPress={
                mine
                  ? undefined
                  : () => {
                      setLocal({ round: s.round, pick: id });
                      g.send({ a: 'answer', photo: id, ms: Date.now() - started.current.at, round: s.round });
                    }
              }
            />
          ))}
        </View>
        <PendingNote g={g} />
        <Progress done={Object.keys(s.answers).length} total={players.length} label="answered" />
        <WaitingFor g={g} ids={stillWaiting(s, Object.keys(s.answers))} />
        <HostControls g={g} waiting="The answer shows once everyone has picked.">
          <Button title="Reveal now" kind="secondary" small onPress={() => g.send({ a: 'reveal' })} />
        </HostControls>
      </>
    );
  }

  const gained = s.gained[me];
  return (
    <>
      <PhaseTitle
        kicker={kicker}
        title={gained ? `+${gained} points!` : mine ? 'Not this time' : 'Time’s up'}
        body={`Taken by ${item.author === me ? 'you' : g.engine.memberName(g.tripId, item.author)}`}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
        {item.choices.map((id) => (
          <Thumb key={id} g={g} store={store} id={id} correct={id === item.photo} wrong={mine === id && id !== item.photo} />
        ))}
      </View>
      <Scoreboard g={g} scores={s.scores} gained={s.gained} />
      <HostControls g={g}>
        <Button title={s.round + 1 >= s.items.length ? 'See final scores' : 'Next round'} icon="arrow-forward" onPress={() => g.send({ a: 'next' })} />
      </HostControls>
    </>
  );
}

// ------------------------------------------------------------------ scores

export function Scoreboard(props: { g: GameView; scores: Record<string, number>; gained?: Record<string, number>; final?: boolean }) {
  const { g } = props;
  const rows = present(g.s).sort((a, b) => (props.scores[b] ?? 0) - (props.scores[a] ?? 0));
  const medal = ['#CA8A04', '#94A3B8', '#B45309'];
  return (
    <FadeIn style={[ui.card, { marginHorizontal: space.lg, gap: space.sm }]}>
      <Text style={type.label}>{props.final ? 'Final scores' : 'Scores'}</Text>
      {rows.map((id, i) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={{ width: 22, fontWeight: '800', color: i < 3 && (props.scores[id] ?? 0) > 0 ? medal[i] : colors.faint }}>{i + 1}</Text>
          <Avatar id={id} name={g.name(id)} size={26} />
          <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>
            {g.name(id, true)}
          </Text>
          {props.gained?.[id] ? <Text style={{ color: colors.positive, fontWeight: '700' }}>+{props.gained[id]}</Text> : null}
          <Text style={[type.body, { fontWeight: '800', minWidth: 36, textAlign: 'right' }]}>{props.scores[id] ?? 0}</Text>
        </View>
      ))}
    </FadeIn>
  );
}

export function PhotoReveal({ g }: { g: GameView }) {
  const s = g.s as unknown as WhosePhotoState;
  if (!s.scores) return null;
  return <Scoreboard g={g} scores={s.scores} final />;
}
