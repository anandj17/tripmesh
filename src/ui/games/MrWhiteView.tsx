import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { MrWhiteRole, MrWhiteState, present } from '../../core';
import { Avatar, Button, Field } from '../components';
import { colors, radius, space, type, ui } from '../theme';
import { RoleLine } from './GameScreen';
import { GameView, HostControls, PendingNote, PhaseTitle, PlayerPicker, PlayerRow, Progress, SecretCard, stillWaiting, VoteResults, WaitingFor } from './kit';

const PURPLE = '#7C3AED';
type G = GameView<MrWhiteState>;

const inGame = (s: MrWhiteState) => present(s).filter((p) => !s.out.includes(p));

export function MyWord(props: { g: G; onSeen?: () => void }) {
  const { s, me } = props.g;
  const role = s.roles[me];
  const word = role === 'civ' ? s.civWord : role === 'und' ? s.undWord : null;
  return (
    <SecretCard color={PURPLE} onSeen={props.onSeen} hint="Hold it close: your word is secret">
      {word ? (
        <>
          <Text style={type.label}>Your word</Text>
          <Text style={{ fontSize: 34, fontWeight: '800', color: colors.text, textAlign: 'center' }}>{word}</Text>
          <Text style={[type.caption, { textAlign: 'center' }]}>Others might have a slightly different word. Listen closely!</Text>
        </>
      ) : (
        <>
          <Text style={{ fontSize: 34, fontWeight: '800', color: PURPLE }}>You’re Mr. White</Text>
          <Text style={[type.bodySoft, { textAlign: 'center' }]}>You have no word. Listen to the clues, blend in, and work out the word.</Text>
        </>
      )}
    </SecretCard>
  );
}

export function MrWhitePlay({ g }: { g: G }) {
  const { s, me } = g;
  const alive = inGame(s);
  const amIn = alive.includes(me);

  if (s.phase === 'reveal') {
    const ready = s.ready.includes(me) || g.pending.some((a) => a.a === 'ready');
    return (
      <>
        <PhaseTitle kicker="Round 1" title="Your secret word" body="Hold the card to see your word. Don’t show anyone!" />
        <MyWord g={g} />
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title={ready ? 'Ready!' : 'I’ve seen it'} icon="checkmark" disabled={ready} onPress={() => g.send({ a: 'ready' })} />
        </View>
        <Progress done={s.ready.length} total={alive.length} label="ready" />
        <HostControls g={g}>
          <Button title="Everyone’s ready: start clues" kind="secondary" small onPress={() => g.send({ a: 'next' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'clues') {
    return (
      <>
        <PhaseTitle kicker={`Round ${s.round}`} title="Give your clues" body="Go in this order. Each person says one word or a short clue about their word, out loud." />
        {amIn ? <MyWord g={g} /> : <OutNote g={g} />}
        <View style={[ui.card, { marginHorizontal: space.lg, gap: space.sm }]}>
          <Text style={type.label}>Speaking order</Text>
          {s.order.map((id, i) => (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: i === 0 ? PURPLE : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: i === 0 ? '#fff' : colors.textSoft, fontWeight: '700', fontSize: 12 }}>{i + 1}</Text>
              </View>
              <Avatar id={id} name={g.name(id)} size={26} />
              <Text style={[type.body, { flex: 1 }]}>{g.name(id, true)}</Text>
              {i === 0 ? <Text style={[type.caption, { color: PURPLE }]}>starts</Text> : null}
            </View>
          ))}
        </View>
        <HostControls g={g}>
          <Button title="Everyone’s spoken: vote" icon="hand-left-outline" onPress={() => g.send({ a: 'next' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'vote') {
    const candidates = (s.runoff ?? alive).filter((p) => p !== me);
    return (
      <>
        <PhaseTitle
          kicker={`Round ${s.round}`}
          title={s.runoff ? 'Tie! Vote again' : 'Who’s the infiltrator?'}
          body={s.runoff ? 'Choose between the tied players.' : 'Vote for the player you think has a different word, or no word at all.'}
          icon="hand-left-outline"
          color={PURPLE}
        />
        {amIn ? (
          <PlayerPicker key={`${s.step}-${s.runoff?.join()}`} g={g} candidates={candidates} chosen={s.votes[me]} onPick={(id) => g.send({ a: 'vote', target: id })} color={PURPLE} />
        ) : (
          <OutNote g={g} />
        )}
        <PendingNote g={g} />
        <Progress done={Object.keys(s.votes).length} total={alive.length} label="voted" />
        <WaitingFor g={g} ids={stillWaiting(s, Object.keys(s.votes), alive)} />
        <HostControls g={g} waiting="The votes are counted once everyone has voted.">
          <Button title="Count votes now" kind="secondary" small onPress={() => g.send({ a: 'tally' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'guess') {
    const who = s.last?.who!;
    return (
      <>
        <PhaseTitle kicker="Caught!" title={`${g.name(who, true)} ${who === me ? 'are' : 'is'} Mr. White`} body="One last chance: guess the civilians’ word to win." icon="eye-off-outline" color={PURPLE} />
        {who === me ? <GuessBox g={g} /> : <Text style={[type.caption, { textAlign: 'center' }]}>Waiting for Mr. White’s guess…</Text>}
        {s.last ? <VoteResults g={g} counts={s.last.counts} highlight={who} /> : null}
      </>
    );
  }

  if (s.phase === 'out') {
    const last = s.last;
    return (
      <>
        {last?.who ? (
          <PhaseTitle
            kicker={`Round ${s.round} result`}
            title={`${g.name(last.who, true)} ${last.who === me ? 'are' : 'is'} out`}
            body={roleLine(last.role!, s, last.who === me) + (s.guess && last.role === 'white' ? ` Their guess “${s.guess}” was wrong.` : '')}
            icon="exit-outline"
            color={last.role === 'civ' ? colors.muted : PURPLE}
          />
        ) : (
          <PhaseTitle kicker={`Round ${s.round} result`} title="Nobody is out" body="Another tie, so everyone stays in this round." icon="git-compare-outline" />
        )}
        {last ? <VoteResults g={g} counts={last.counts} highlight={last.who} /> : null}
        <View style={{ gap: space.sm }}>
          <Text style={[type.label, { paddingHorizontal: space.lg }]}>Still in · {alive.length}</Text>
          {alive.map((id) => (
            <PlayerRow key={id} g={g} id={id} />
          ))}
        </View>
        <HostControls g={g}>
          <Button title="Next round" icon="arrow-forward" onPress={() => g.send({ a: 'next' })} />
        </HostControls>
      </>
    );
  }
  return null;
}

function roleLine(role: MrWhiteRole, s: MrWhiteState, you: boolean): string {
  if (role === 'white') return you ? 'You were Mr. White.' : 'They were Mr. White.';
  if (role === 'und') return `${you ? 'You were' : 'They were'} undercover, with the word “${s.undWord}”.`;
  return `${you ? 'You were' : 'They were'} a civilian.`;
}

function OutNote({ g }: { g: G }) {
  return (
    <View style={{ marginHorizontal: space.lg, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md }}>
      <Text style={[type.bodySoft, { textAlign: 'center' }]}>You’re out, but keep watching! Don’t give anything away.</Text>
      {g.s.roles[g.me] !== 'white' ? (
        <Text style={[type.caption, { textAlign: 'center' }]}>Your word was “{g.s.roles[g.me] === 'und' ? g.s.undWord : g.s.civWord}”.</Text>
      ) : null}
    </View>
  );
}

export function GuessBox({ g }: { g: G }) {
  const [word, setWord] = useState('');
  const sent = g.pending.some((a) => a.a === 'guess');
  return (
    <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
      <Field label="Your guess" value={word} onChangeText={setWord} placeholder="The civilians’ word" autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
      <Button title="Guess" icon="sparkles-outline" disabled={!word.trim() || sent} busy={sent} onPress={() => g.send({ a: 'guess', word: word.trim() })} />
    </View>
  );
}

export function MrWhiteReveal({ g }: { g: G }) {
  const { s } = g;
  if (!s.roles) return null;
  const tag = (r: MrWhiteRole) => (r === 'white' ? 'Mr. White' : r === 'und' ? 'Undercover' : 'Civilian');
  const color = (r: MrWhiteRole) => (r === 'white' ? PURPLE : r === 'und' ? colors.accent : colors.primary);
  const order = [...s.players].sort((a, b) => (s.roles[a] === s.roles[b] ? 0 : s.roles[a] === 'civ' ? 1 : -1));
  return (
    <View style={[ui.card, { marginHorizontal: space.lg, gap: space.md }]}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <WordBox label="Civilians" word={s.civWord ?? ''} color={colors.primary} />
        {Object.values(s.roles).includes('und') ? <WordBox label="Undercover" word={s.undWord ?? ''} color={colors.accent} /> : null}
      </View>
      {order.map((id) => (
        <RoleLine key={id} g={g} id={id} tag={tag(s.roles[id])} color={color(s.roles[id])} dead={s.out.includes(id)} />
      ))}
      {s.guess ? <Text style={type.caption}>Mr. White guessed “{s.guess}”.</Text> : null}
    </View>
  );
}

function WordBox(props: { label: string; word: string; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: props.color + '14', borderRadius: radius.md, padding: space.md, gap: 2 }}>
      <Text style={[type.label, { color: props.color }]}>{props.label}</Text>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{props.word}</Text>
    </View>
  );
}
