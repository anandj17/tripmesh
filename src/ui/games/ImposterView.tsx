import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { ImposterState, present } from '../../core';
import { Button } from '../components';
import { colors, radius, space, type, ui } from '../theme';
import { RoleLine } from './GameScreen';
import { Countdown, GameView, HostControls, PendingNote, PhaseTitle, PlayerPicker, Progress, SecretCard, stillWaiting, VoteResults, WaitingFor } from './kit';

const BLUE = '#0891B2';
type G = GameView<ImposterState>;

export function MyCard({ g }: { g: G }) {
  const { s, me } = g;
  const imp = s.imposter === me;
  return (
    <SecretCard color={BLUE} hint="Only you should see this">
      {imp ? (
        <>
          <Text style={{ fontSize: 30, fontWeight: '800', color: colors.accent, textAlign: 'center' }}>You’re the imposter</Text>
          <Text style={[type.bodySoft, { textAlign: 'center' }]}>Blend in and work out the location from the questions.</Text>
        </>
      ) : (
        <>
          <Text style={type.label}>Location</Text>
          <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text, textAlign: 'center' }}>{s.location}</Text>
          <Text style={[type.bodySoft, { textAlign: 'center' }]}>You’re the {s.roles[me]}</Text>
        </>
      )}
    </SecretCard>
  );
}

/** The board of possible places. The imposter can tap one to guess. */
export function Places({ g, canGuess }: { g: G; canGuess: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const guess = (place: string) => {
    Alert.alert(`Guess “${place}”?`, 'This ends the game: you win if it’s right, and lose if it’s wrong.', [
      { text: 'Cancel', style: 'cancel', onPress: () => setSel(null) },
      { text: 'Guess', onPress: () => g.send({ a: 'guess', location: place }) },
    ]);
  };
  return (
    <View style={[ui.card, { marginHorizontal: space.lg, gap: space.sm }]}>
      <Text style={type.label}>{canGuess ? 'Tap the location to guess' : 'Possible locations'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {g.s.places.map((p) => (
          <Pressable
            key={p}
            disabled={!canGuess}
            onPress={() => {
              setSel(p);
              guess(p);
            }}
            style={{ backgroundColor: sel === p ? BLUE : colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: sel === p ? '#fff' : colors.textSoft }}>{p}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ImposterPlay({ g }: { g: G }) {
  const { s, me } = g;
  const players = present(s);
  const imp = s.imposter === me;

  if (s.phase === 'play') {
    return (
      <>
        <Countdown endsAt={s.endsAt} />
        <PhaseTitle title="Ask questions" body={`${g.name(s.first, true)} ${s.first === me ? 'ask' : 'asks'} the first question. Whoever answers asks next.`} />
        <MyCard g={g} />
        <Places g={g} canGuess={imp} />
        <HostControls g={g} waiting={`${g.name(s.host)} (host) starts the vote when you’re ready.`}>
          <Button title="Start the vote" icon="hand-left-outline" onPress={() => g.send({ a: 'callvote' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'vote') {
    return (
      <>
        <PhaseTitle title="Who’s the imposter?" body="Vote for who you think doesn’t know the location." icon="hand-left-outline" color={BLUE} />
        <PlayerPicker key={s.step} g={g} candidates={players.filter((p) => p !== me)} chosen={s.votes[me]} onPick={(id) => g.send({ a: 'vote', target: id })} color={BLUE} />
        <PendingNote g={g} />
        <Progress done={Object.keys(s.votes).length} total={players.length} label="voted" />
        <WaitingFor g={g} ids={stillWaiting(s, Object.keys(s.votes))} />
        {imp ? <Places g={g} canGuess /> : null}
        <HostControls g={g} waiting="The result shows once everyone has voted.">
          <Button title="Count votes now" kind="secondary" small onPress={() => g.send({ a: 'tally' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'lastguess') {
    return (
      <>
        <PhaseTitle kicker="Caught!" title={`${g.name(s.imposter, true)} ${imp ? 'were' : 'was'} the imposter`} body="One last chance: if the imposter names the location, they still win." icon="alert-circle-outline" color={colors.accent} />
        {imp ? <Places g={g} canGuess /> : <Text style={[type.caption, { textAlign: 'center' }]}>Waiting for the imposter’s guess…</Text>}
        {s.counts ? <VoteResults g={g} counts={s.counts} highlight={s.accused} /> : null}
      </>
    );
  }
  return null;
}

export function ImposterReveal({ g }: { g: G }) {
  const { s } = g;
  if (!s.roles) return null;
  return (
    <>
      <View style={[ui.card, { marginHorizontal: space.lg, gap: space.md }]}>
        <View style={{ backgroundColor: BLUE + '14', borderRadius: radius.md, padding: space.md }}>
          <Text style={[type.label, { color: BLUE }]}>The location was</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{s.location}</Text>
          {s.guess ? <Text style={type.caption}>The imposter guessed {s.guess}.</Text> : null}
        </View>
        {s.players.map((id) => (
          <RoleLine key={id} g={g} id={id} tag={id === s.imposter ? 'Imposter' : s.roles[id] || '—'} color={id === s.imposter ? colors.accent : BLUE} />
        ))}
      </View>
      {s.counts ? <VoteResults g={g} counts={s.counts} highlight={s.accused} /> : null}
    </>
  );
}
