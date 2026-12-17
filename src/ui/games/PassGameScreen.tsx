import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Act,
  alive as mafiaAlive,
  canStart,
  cryptoRng,
  GameKind,
  GameState,
  ImposterState,
  MafiaState,
  MrWhiteState,
  newPassGame,
  nightTargets,
  PASS_HOST,
  passAct,
  photoRefs,
  present,
  randomId,
  SyncEngine,
  WhereWasThisState,
  WhosePhotoState,
} from '../../core';
import type { FileStore } from '../../rn/fileStore';
import { Avatar, Button, Chip, Field, Header, IconButton, ListRow, Sheet } from '../components';
import type { Nav } from '../nav';
import { colors, radius, space, type, ui } from '../theme';
import { gameInfo } from './catalog';
import { GameArt } from '../art/GameArt';
import { OPTIONS, Over } from './GameScreen';
import { MyCard, Places } from './ImposterView';
import { Countdown, GameView, PhaseTitle, PlayerRow, SecretCard } from './kit';
import { MafiaPlay, ROLE, RoleCard } from './MafiaView';
import { GuessBox, MrWhitePlay, MyWord } from './MrWhiteView';
import { Photo, Scoreboard, Thumb, ZoomPhoto } from './PhotoGamesView';

// ------------------------------------------------------------------ the game on this phone

/** Pass-the-phone games live in memory, one per trip, so leaving the screen doesn't lose them. */
const games = new Map<string, GameState>();
/** The names typed in last time, per trip, to fill in the next game. */
const lastNames = new Map<string, { id: string; name: string }[]>();

export function passGameFor(tripId: string): GameState | null {
  return games.get(tripId) ?? null;
}

/** Moves the phone itself makes, as opposed to a player holding it. */
const HOST_ACTS = new Set(['start', 'lobby', 'end', 'option', 'next', 'callvote', 'accuse', 'eliminate', 'reveal', 'tally', 'resolve']);

export function PassGameScreen(props: { engine: SyncEngine; store: FileStore; tripId: string; kind: GameKind; nav: Nav }) {
  const { engine, store, tripId, kind, nav } = props;
  const [s, setS] = useState<GameState>(() => {
    const cur = games.get(tripId);
    if (cur && cur.kind === kind) return cur;
    const fresh = newPassGame(kind, lastNames.get(tripId) ?? defaultPlayers(engine, tripId));
    games.set(tripId, fresh);
    return fresh;
  });
  const [rules, setRules] = useState(false);
  const [menu, setMenu] = useState(false);
  const info = gameInfo(kind);

  const update = (next: GameState) => {
    games.set(tripId, next);
    setS(next);
  };
  const ctx = () => ({ rng: cryptoRng, now: Date.now(), photos: kind === 'whosephoto' || kind === 'wherewasthis' ? photoRefs(engine, tripId) : [] });
  /** A view of the game as `holder` sees it (the phone itself when nobody in particular holds it). */
  const view = (holder: string = PASS_HOST): GameView => ({
    engine,
    tripId,
    gameId: 'pass',
    s,
    me: holder,
    isHost: true,
    send: (a: Act) => update(passAct(s, a, ctx(), HOST_ACTS.has(a.a) ? PASS_HOST : holder)),
    name: (id, you) => (you && id === holder && holder !== PASS_HOST ? 'You' : s.names[id] ?? 'Player'),
    pending: [],
  });

  const quit = () => {
    setMenu(false);
    Alert.alert('End this game?', 'The game stops for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End game',
        style: 'destructive',
        onPress: () => {
          games.delete(tripId);
          nav.pop();
        },
      },
    ]);
  };

  let body: React.ReactNode;
  if (s.phase === 'lobby') body = <Setup s={s} engine={engine} tripId={tripId} update={update} ctx={ctx} view={view} />;
  else if (s.phase === 'over') body = <Over g={view()} store={store} />;
  else if (kind === 'mrwhite') body = <PassMrWhite s={s as MrWhiteState & GameState} view={view} />;
  else if (kind === 'imposter') body = <PassImposter s={s as ImposterState & GameState} view={view} onRevealed={() => update({ ...s, passRevealed: s.games })} />;
  else if (kind === 'mafia') body = <PassMafia s={s as MafiaState & GameState} view={view} />;
  else body = <PassPhotos s={s} view={view} store={store} />;

  return (
    <View style={ui.screen}>
      <Header
        title={info.title}
        subtitle={s.phase === 'lobby' ? 'One phone · set up' : `One phone · ${present(s).length} players`}
        onBack={nav.pop}
        right={
          <>
            <IconButton icon="help-circle-outline" label="How to play" onPress={() => setRules(true)} />
            {s.phase !== 'lobby' ? <IconButton icon="ellipsis-horizontal" label="More" onPress={() => setMenu(true)} /> : null}
          </>
        }
      />
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
      <Sheet visible={rules} onClose={() => setRules(false)} title={`How to play ${info.title}`}>
        <ScrollView contentContainerStyle={{ gap: space.md }}>
          <Text style={[type.bodySoft, { fontWeight: '600' }]}>With one phone, the app tells you when to pass it on. Private steps (your word, your role, night moves) happen with the phone in your hands only. Votes happen out loud, and the phone records the result.</Text>
          {info.rules.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: info.soft, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: info.color, fontWeight: '800', fontSize: 13 }}>{i + 1}</Text>
              </View>
              <Text style={[type.bodySoft, { flex: 1 }]}>{r}</Text>
            </View>
          ))}
        </ScrollView>
      </Sheet>
      <Sheet visible={menu} onClose={() => setMenu(false)} title="Game">
        <View>
          {s.phase !== 'over' ? (
            <ListRow
              icon="flag-outline"
              title="Finish and show results"
              onPress={() => {
                setMenu(false);
                update(passAct(s, { a: 'end' }, ctx()));
              }}
            />
          ) : null}
          <ListRow icon="exit-outline" title="Quit game" onPress={quit} destructive />
        </View>
      </Sheet>
    </View>
  );
}

function defaultPlayers(engine: SyncEngine, tripId: string): { id: string; name: string }[] {
  const me = engine.identity.deviceId;
  const members = Object.values(engine.getAlbum(tripId)?.members ?? {}).sort((a, b) => (a.deviceId === me ? -1 : b.deviceId === me ? 1 : 0));
  return members.map((m) => ({ id: `p${randomId(4)}`, name: (m.deviceId === me ? engine.identity.name : m.name) || 'Player' }));
}

// ------------------------------------------------------------------ setup

function Setup(props: {
  s: GameState;
  engine: SyncEngine;
  tripId: string;
  update: (s: GameState) => void;
  ctx: () => { rng: () => number; now: number; photos: { id: string; author: string }[] };
  view: (holder?: string) => GameView;
}) {
  const { s, update, tripId } = props;
  const [name, setName] = useState('');
  const info = gameInfo(s.kind);
  const people = s.players.map((id) => ({ id, name: s.names[id] }));
  const setPeople = (list: { id: string; name: string }[]) => {
    lastNames.set(tripId, list);
    update({ ...s, players: list.map((p) => p.id), names: Object.fromEntries(list.map((p) => [p.id, p.name])) });
  };
  const add = () => {
    const n = name.trim().slice(0, 30);
    if (!n) return;
    setPeople([...people, { id: `p${randomId(4)}`, name: n }]);
    setName('');
  };
  const blocker = canStart(s, props.ctx());

  return (
    <>
      <View style={{ marginHorizontal: space.lg, borderRadius: radius.xl, backgroundColor: info.soft, padding: space.lg, gap: space.sm, flexDirection: 'row', alignItems: 'center' }}>
        <GameArt kind={s.kind} size={56} radius={18} />
        <Text style={[type.bodySoft, { flex: 1 }]}>Everyone plays on this phone. The app tells you who to pass it to next.</Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Text style={[type.label, { paddingHorizontal: space.lg }]}>Players · {people.length}</Text>
        {people.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, padding: space.sm, paddingLeft: space.md, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.border }}>
            <Avatar id={p.id} name={p.name} size={30} />
            <Text style={[type.body, { flex: 1 }]}>{p.name}</Text>
            <IconButton icon="close" size={18} color={colors.muted} label={`Remove ${p.name}`} onPress={() => setPeople(people.filter((x) => x.id !== p.id))} />
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field value={name} onChangeText={setName} placeholder="Add a player’s name" onSubmitEditing={add} returnKeyType="done" autoCapitalize="words" blurOnSubmit={false} />
          </View>
          <Button title="Add" icon="add" onPress={add} disabled={!name.trim()} style={{ paddingVertical: 13 }} />
        </View>
      </View>

      {OPTIONS[s.kind]?.length ? (
        <View style={[ui.card, { marginHorizontal: space.lg, gap: space.md }]}>
          <Text style={type.label}>Settings</Text>
          {OPTIONS[s.kind].map((o) => {
            const cur = s.options[o.key] ?? o.values[0];
            return (
              <View key={o.key} style={{ gap: 6 }}>
                <Text style={type.caption}>{o.label}</Text>
                <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                  {o.values.map((v) => (
                    <Chip key={String(v)} text={o.format(v)} selected={cur === v} onPress={() => update({ ...s, options: { ...s.options, [o.key]: v } })} />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
        <Button title="Start game" icon="play" disabled={!!blocker} onPress={() => props.view().send({ a: 'start' })} />
        {blocker ? <Text style={[type.caption, { textAlign: 'center' }]}>{blocker}</Text> : null}
      </View>
    </>
  );
}

// ------------------------------------------------------------------ passing the phone

/** "Pass the phone to Ann": a full stop between players so nobody sees the last person's secret. */
function PassGate(props: { name: string; id: string; note?: string; onReady: () => void; step?: string }) {
  return (
    <View style={{ alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl, paddingVertical: space.xl }}>
      {props.step ? <Text style={type.label}>{props.step}</Text> : null}
      <Avatar id={props.id} name={props.name} size={88} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={[type.caption, { fontSize: 15 }]}>Pass the phone to</Text>
        <Text style={[type.display, { textAlign: 'center' }]}>{props.name}</Text>
        <Text style={[type.bodySoft, { textAlign: 'center' }]}>{props.note ?? 'Everyone else, look away!'}</Text>
      </View>
      <Button title={`I’m ${props.name}`} icon="hand-right-outline" onPress={props.onReady} style={{ alignSelf: 'stretch' }} />
    </View>
  );
}

/**
 * Hands the phone to each of `ids` in turn: a gate, then their private screen. `children`
 * renders the private screen and calls `done` to move on. Starts over when `resetKey` changes.
 */
function PassAround(props: {
  ids: string[];
  names: Record<string, string>;
  resetKey: string;
  label: string;
  children: (id: string, done: () => void) => React.ReactNode;
  onAllDone: () => void;
  allDoneTitle: string;
  allDoneButton: string;
}) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const key = useRef(props.resetKey);
  useEffect(() => {
    if (key.current !== props.resetKey) {
      key.current = props.resetKey;
      setI(0);
      setOpen(false);
    }
  }, [props.resetKey]);
  if (i >= props.ids.length) {
    return (
      <View style={{ alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl, paddingVertical: space.xl }}>
        <Ionicons name="people-outline" size={48} color={colors.primary} />
        <Text style={[type.title, { textAlign: 'center' }]}>{props.allDoneTitle}</Text>
        <Text style={[type.bodySoft, { textAlign: 'center' }]}>Put the phone where everyone can see it.</Text>
        <Button title={props.allDoneButton} icon="arrow-forward" onPress={props.onAllDone} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }
  const id = props.ids[i];
  if (!open) return <PassGate id={id} name={props.names[id]} step={`${props.label} · ${i + 1} of ${props.ids.length}`} onReady={() => setOpen(true)} />;
  return (
    <>
      {props.children(id, () => {
        setOpen(false);
        setI(i + 1);
      })}
    </>
  );
}

/** Pick one player, then confirm (votes are made out loud; the phone records the outcome). */
function GroupPick(props: { g: GameView; candidates: string[]; title: string; body: string; confirm: (id: string) => string; onConfirm: (id: string) => void; skip?: string; color?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  return (
    <>
      <PhaseTitle title={props.title} body={props.body} icon="hand-left-outline" color={props.color} />
      <View style={{ gap: space.sm }}>
        {props.candidates.map((id) => (
          <PlayerRow key={id} g={props.g} id={id} selected={sel === id} onPress={() => setSel(id)} color={props.color} />
        ))}
        {props.skip ? (
          <Pressable onPress={() => setSel('skip')} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: sel === 'skip' ? props.color ?? colors.primary : colors.border }}>
            <Ionicons name="play-skip-forward-outline" size={22} color={colors.muted} />
            <Text style={[type.body, { flex: 1, color: colors.textSoft }]}>{props.skip}</Text>
            {sel === 'skip' ? <Ionicons name="checkmark-circle" size={22} color={props.color ?? colors.primary} /> : null}
          </Pressable>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: space.lg }}>
        <Button title={sel ? props.confirm(sel) : 'Choose one'} disabled={!sel} onPress={() => sel && props.onConfirm(sel)} />
      </View>
    </>
  );
}

const doneButton = (done: () => void, title = 'Done: hide and pass on') => (
  <View style={{ paddingHorizontal: space.lg }}>
    <Button title={title} icon="eye-off-outline" onPress={done} />
  </View>
);

// ------------------------------------------------------------------ Mr. White

function PassMrWhite({ s, view }: { s: MrWhiteState & GameState; view: (h?: string) => GameView }) {
  const g = view();
  const alive = present(s).filter((p) => !s.out.includes(p));
  if (s.phase === 'reveal') {
    return (
      <PassAround ids={s.players} names={s.names} resetKey={`${s.games}`} label="Secret words" allDoneTitle="Everyone has their word" allDoneButton="Start the clues" onAllDone={() => g.send({ a: 'next' })}>
        {(id, done) => (
          <>
            <PhaseTitle title={`${s.names[id]}, your word`} body="Hold the card to see it." />
            <MyWord g={view(id) as never} />
            {doneButton(done)}
          </>
        )}
      </PassAround>
    );
  }
  if (s.phase === 'clues') {
    return (
      <>
        <PhaseTitle kicker={`Round ${s.round}`} title="Give your clues" body="Go in this order. Each person says one word or a short clue about their word, out loud." />
        <View style={[ui.card, { marginHorizontal: space.lg, gap: space.sm }]}>
          {s.order.map((id, i) => (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text style={{ width: 22, fontWeight: '800', color: i === 0 ? '#7C3AED' : colors.faint }}>{i + 1}</Text>
              <Avatar id={id} name={s.names[id]} size={26} />
              <Text style={[type.body, { flex: 1 }]}>{s.names[id]}</Text>
            </View>
          ))}
        </View>
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title="Everyone’s spoken: vote" icon="hand-left-outline" onPress={() => g.send({ a: 'next' })} />
        </View>
      </>
    );
  }
  if (s.phase === 'vote') {
    return (
      <GroupPick
        key={s.step}
        g={g}
        candidates={alive}
        color="#7C3AED"
        title="Vote out loud"
        body="Count down from 3, and everyone points at the infiltrator. Then tap who has the most votes. If there’s a tie, vote again between the tied players."
        confirm={(id) => `${s.names[id]} is out`}
        onConfirm={(id) => g.send({ a: 'eliminate', who: id })}
      />
    );
  }
  if (s.phase === 'guess') {
    const who = s.last!.who!;
    return <Gate key={s.step} id={who} name={s.names[who]} note={`${s.names[who]} was Mr. White! One guess at the word.`}>{() => <GuessBox g={view(who) as never} />}</Gate>;
  }
  // out: the shared result screen works from the phone's point of view
  return <MrWhitePlay g={g as never} />;
}

/** A single handoff: the gate, then `children`. */
function Gate(props: { id: string; name: string; note?: string; children: () => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? <>{props.children()}</> : <PassGate id={props.id} name={props.name} note={props.note} onReady={() => setOpen(true)} />;
}

// ------------------------------------------------------------------ Imposter

function PassImposter({ s, view, onRevealed }: { s: ImposterState & GameState; view: (h?: string) => GameView; onRevealed: () => void }) {
  const g = view();
  const [guessing, setGuessing] = useState(false);
  // Kept on the game (this phone only), so leaving the screen doesn't restart the cards.
  if (s.phase === 'play' && s.passRevealed !== s.games) {
    return (
      <PassAround ids={s.players} names={s.names} resetKey={`${s.games}`} label="Secret cards" allDoneTitle="Everyone has seen their card" allDoneButton="Start asking questions" onAllDone={onRevealed}>
        {(id, done) => (
          <>
            <PhaseTitle title={`${s.names[id]}, your card`} body="Hold to see it." />
            <MyCard g={view(id) as never} />
            {doneButton(done)}
          </>
        )}
      </PassAround>
    );
  }
  if ((s.phase === 'play' && guessing) || s.phase === 'lastguess') {
    return (
      <Gate key={`${s.step}-${guessing}`} id={s.imposter} name={s.names[s.imposter]} note={s.phase === 'lastguess' ? 'Caught! One last guess at the location.' : 'The imposter wants to guess the location.'}>
        {() => (
          <>
            <PhaseTitle title="Where are we?" body="Tap the location. Get it right and you win." />
            <Places g={view(s.imposter) as never} canGuess />
            {s.phase === 'play' ? <Button title="Never mind" kind="ghost" onPress={() => setGuessing(false)} /> : null}
          </>
        )}
      </Gate>
    );
  }
  if (s.phase === 'play') {
    return (
      <>
        <Countdown endsAt={s.endsAt} />
        <PhaseTitle title="Ask questions" body={`${s.names[s.first]} asks the first question. Whoever answers asks the next one.`} />
        <Places g={g as never} canGuess={false} />
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <Button title="Start the vote" icon="hand-left-outline" onPress={() => g.send({ a: 'callvote' })} />
          <Button title="The imposter wants to guess" kind="secondary" icon="help-buoy-outline" onPress={() => setGuessing(true)} />
        </View>
      </>
    );
  }
  // vote
  return (
    <GroupPick
      key={s.step}
      g={g}
      candidates={present(s)}
      color="#0891B2"
      title="Who’s the imposter?"
      body="Discuss, then point on the count of 3. Tap the player most people accused."
      confirm={(id) => `Accuse ${s.names[id]}`}
      onConfirm={(id) => g.send({ a: 'accuse', who: id })}
    />
  );
}

// ------------------------------------------------------------------ Mafia

function PassMafia({ s, view }: { s: MafiaState & GameState; view: (h?: string) => GameView }) {
  const g = view();
  if (s.phase === 'roles') {
    return (
      <PassAround ids={s.players} names={s.names} resetKey={`${s.games}`} label="Secret roles" allDoneTitle="Everyone knows their role" allDoneButton="Night falls" onAllDone={() => g.send({ a: 'next' })}>
        {(id, done) => (
          <>
            <PhaseTitle title={`${s.names[id]}, your role`} body="Hold to see it." />
            <RoleCard g={view(id) as never} />
            {doneButton(done)}
          </>
        )}
      </PassAround>
    );
  }
  if (s.phase === 'night') {
    // Everyone takes the phone, villagers too, so nobody can tell who has a night role.
    return (
      <PassAround ids={mafiaAlive(s)} names={s.names} resetKey={`${s.step}`} label={`Night ${s.day + 1}`} allDoneTitle="Morning is coming" allDoneButton="See what happened" onAllDone={() => g.send({ a: 'resolve' })}>
        {(id, done) => <NightTurn key={id} s={s} id={id} view={view} onDone={done} />}
      </PassAround>
    );
  }
  if (s.phase === 'vote') {
    return (
      <GroupPick
        key={s.step}
        g={g}
        candidates={mafiaAlive(s)}
        color="#DC2626"
        title="The town votes"
        body="Discuss, then vote out loud. Tap who the town voted out, or skip if there’s no majority."
        skip="Nobody goes today"
        confirm={(id) => (id === 'skip' ? 'Nobody goes' : `${s.names[id]} is out`)}
        onConfirm={(id) => g.send({ a: 'eliminate', who: id })}
      />
    );
  }
  // morning and verdict: public announcements
  return <MafiaPlay g={g as never} />;
}

/** One player's night with the phone: their prompt and choice; detectives see their answer. */
function NightTurn(props: { s: MafiaState & GameState; id: string; view: (h?: string) => GameView; onDone: () => void }) {
  const { s, id } = props;
  const [pick, setPick] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const role = s.roles[id];
  const r = ROLE[role];
  const targets = nightTargets(s, id);
  const prompt = role === 'mafia' ? 'Who will the Mafia eliminate?' : role === 'doctor' ? 'Who will you protect?' : role === 'detective' ? 'Who will you check?' : 'You’re asleep. Tap anyone: it doesn’t count, but it hides your role.';
  const partners = role === 'mafia' ? s.players.filter((p) => p !== id && s.roles[p] === 'mafia' && !s.dead.includes(p)) : [];
  const finish = () => {
    props.view(id).send({ a: 'night', target: pick! });
    props.onDone();
  };
  if (shown && pick) {
    const isMafia = s.roles[pick] === 'mafia';
    return (
      <>
        <SecretCard color="#1E1B4B" hint="Hold to see what you learned">
          <Ionicons name="search-outline" size={36} color="#2563EB" />
          <Text style={[type.title, { textAlign: 'center' }]}>
            {s.names[pick]} {isMafia ? 'IS in the Mafia' : 'is not in the Mafia'}
          </Text>
        </SecretCard>
        {doneButton(finish)}
      </>
    );
  }
  return (
    <>
      <View style={{ marginHorizontal: space.lg, borderRadius: radius.xl, backgroundColor: '#1E1B4B', padding: space.lg, gap: space.sm, alignItems: 'center' }}>
        <Ionicons name={r.icon} size={30} color="#FDE68A" />
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>
          {props.s.names[id]}: {r.name}
        </Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)', textAlign: 'center' }}>{prompt}</Text>
        {partners.length ? <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>Fellow Mafia: {partners.map((p) => s.names[p]).join(', ')}</Text> : null}
      </View>
      <View style={{ gap: space.sm }}>
        {targets.map((t) => (
          <PlayerRow key={t} g={props.view(id)} id={t} selected={pick === t} onPress={() => setPick(t)} color="#1E1B4B" />
        ))}
      </View>
      {role === 'detective' ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title="Check" icon="search-outline" disabled={!pick} onPress={() => setShown(true)} />
        </View>
      ) : pick ? (
        doneButton(finish)
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ photo games

function PassPhotos({ s, view, store }: { s: GameState; view: (h?: string) => GameView; store: FileStore }) {
  const g = view();
  const whose = s.kind === 'whosephoto';
  const ws = s as WhosePhotoState & GameState;
  const wh = s as WhereWasThisState & GameState;
  const item = whose ? ws.items[ws.round] : wh.items[wh.round];
  const [right, setRight] = useState<string[]>([]);
  const started = useRef<{ round: number; at: number }>({ round: -1, at: 0 });
  if (started.current.round !== s.round) started.current = { round: s.round, at: Date.now() };
  useEffect(() => setRight([]), [s.round]);
  if (!item) return null;
  const kicker = `${whose ? 'Photo' : 'Round'} ${s.round + 1} of ${s.items.length}`;
  const author = g.engine.memberName(g.tripId, item.author);

  if (s.phase === 'question') {
    return (
      <>
        <PhaseTitle kicker={kicker} title={whose ? 'Who took this?' : 'Where was this?'} body={whose ? 'Everyone calls out a guess. Remember who said what!' : 'Shout it out as soon as you know which photo this close-up comes from.'} />
        {whose ? (
          <Photo g={g} store={store} id={item.photo} />
        ) : (
          <>
            <ZoomPhoto g={g as never} store={store} id={item.photo} fx={wh.items[wh.round].fx} fy={wh.items[wh.round].fy} startedAt={started.current.at} done={false} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
              {wh.items[wh.round].choices.map((id, i) => (
                <View key={id} style={{ flexBasis: '47%', flexGrow: 1 }}>
                  <Thumb g={g as never} store={store} id={id} />
                  <Text style={[type.label, { textAlign: 'center', marginTop: 4 }]}>{String.fromCharCode(65 + i)}</Text>
                </View>
              ))}
            </View>
          </>
        )}
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title="Reveal the answer" icon="eye-outline" onPress={() => g.send({ a: 'reveal' })} />
        </View>
      </>
    );
  }

  const toggle = (id: string) => setRight((r) => (r.includes(id) ? r.filter((x) => x !== id) : whose ? [...r, id] : [id]));
  return (
    <>
      <PhaseTitle kicker={kicker} title={whose ? `${author} took it!` : 'This one!'} body={whose ? undefined : `Taken by ${author}`} />
      {whose ? (
        <Photo g={g} store={store} id={item.photo} maxHeight={260} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
          {wh.items[wh.round].choices.map((id) => (
            <Thumb key={id} g={g as never} store={store} id={id} correct={id === item.photo} />
          ))}
        </View>
      )}
      <View style={[ui.card, { marginHorizontal: space.lg, gap: space.sm }]}>
        <Text style={type.label}>{whose ? 'Who guessed right? (a point each)' : 'Who got it first? (1 point)'}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {present(s).map((id) => (
            <Chip key={id} text={s.names[id]} selected={right.includes(id)} onPress={() => toggle(id)} />
          ))}
        </View>
      </View>
      <Scoreboard g={g} scores={s.scores} />
      <View style={{ paddingHorizontal: space.lg }}>
        <Button title={s.round + 1 >= s.items.length ? 'See final scores' : 'Next'} icon="arrow-forward" onPress={() => g.send({ a: 'next', award: right })} />
      </View>
    </>
  );
}
