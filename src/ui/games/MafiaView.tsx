import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { alive as aliveOf, MafiaRole, MafiaState, nightTargets, present } from '../../core';
import { Button, IconName } from '../components';
import { colors, radius, space, type, ui } from '../theme';
import { RoleLine } from './GameScreen';
import { GameView, HostControls, PendingNote, PhaseTitle, PlayerPicker, PlayerRow, Progress, SecretCard, stillWaiting, VoteResults, WaitingFor } from './kit';

const RED = '#DC2626';
const NIGHT = '#1E1B4B';
type G = GameView<MafiaState>;

export const ROLE: Record<MafiaRole, { name: string; icon: IconName; color: string; blurb: string }> = {
  mafia: { name: 'Mafia', icon: 'skull-outline', color: RED, blurb: 'Each night, choose someone to eliminate with your fellow Mafia. By day, blend in.' },
  doctor: { name: 'Doctor', icon: 'medkit-outline', color: '#059669', blurb: 'Each night, protect one person, which can be yourself. You can’t protect the same person two nights running.' },
  detective: { name: 'Detective', icon: 'search-outline', color: '#2563EB', blurb: 'Each night, check one person to learn whether they’re Mafia.' },
  villager: { name: 'Villager', icon: 'home-outline', color: colors.primary, blurb: 'Find the Mafia by talking and voting. At night, tap any name: it doesn’t count, but it hides your role.' },
};

export function RoleCard({ g }: { g: G }) {
  const { s, me } = g;
  const role = s.roles[me];
  const r = ROLE[role];
  const partners = role === 'mafia' ? s.players.filter((p) => p !== me && s.roles[p] === 'mafia') : [];
  const checks = s.checks?.[me] ?? [];
  return (
    <SecretCard color={NIGHT} hint="Your role is secret">
      <Ionicons name={r.icon} size={36} color={r.color} />
      <Text style={{ fontSize: 30, fontWeight: '800', color: r.color }}>{r.name}</Text>
      <Text style={[type.bodySoft, { textAlign: 'center' }]}>{r.blurb}</Text>
      {partners.length ? <Text style={[type.caption, { textAlign: 'center' }]}>Your fellow Mafia: {partners.map((p) => g.name(p)).join(', ')}</Text> : null}
      {checks.map((c, i) => (
        <Text key={i} style={[type.caption, { textAlign: 'center' }]}>
          Night {i + 1}: {g.name(c.target)} {c.mafia ? 'IS Mafia' : 'is not Mafia'}
        </Text>
      ))}
    </SecretCard>
  );
}

export function MafiaPlay({ g }: { g: G }) {
  const { s, me } = g;
  const living = aliveOf(s);
  const amAlive = living.includes(me);

  if (s.phase === 'roles') {
    const ready = s.ready.includes(me) || g.pending.some((a) => a.a === 'ready');
    return (
      <>
        <PhaseTitle title="Your secret role" body="Hold the card to see it. Don’t let anyone see your screen." />
        <RoleCard g={g} />
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title={ready ? 'Ready!' : 'Got it'} icon="checkmark" disabled={ready} onPress={() => g.send({ a: 'ready' })} />
        </View>
        <Progress done={s.ready.length} total={present(s).length} label="ready" />
        <HostControls g={g}>
          <Button title="Start the night now" kind="secondary" small onPress={() => g.send({ a: 'next' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'night') {
    const targets = nightTargets(s, me);
    const r = s.roles[me];
    const prompt = r === 'mafia' ? 'Who will the Mafia eliminate?' : r === 'doctor' ? 'Who will you protect?' : r === 'detective' ? 'Who will you check?' : 'You’re asleep. Tap anyone below. It doesn’t count, but it hides your role.';
    return (
      <>
        <View style={{ marginHorizontal: space.lg, borderRadius: radius.xl, backgroundColor: NIGHT, padding: space.lg, alignItems: 'center', gap: space.sm }}>
          <Ionicons name="moon" size={36} color="#FDE68A" />
          <Text style={{ fontSize: 24, fontWeight: '800', color: '#fff' }}>Night {s.day + 1}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.8)', textAlign: 'center' }}>Everyone looks at their phone. Keep quiet and keep your screen hidden.</Text>
        </View>
        {!amAlive ? (
          <Text style={[type.bodySoft, { textAlign: 'center', paddingHorizontal: space.lg }]}>You’re out. Watch quietly!</Text>
        ) : (
          <SecretCard color={NIGHT} hint="Hold to see your night move">
            <Text style={[type.heading, { textAlign: 'center' }]}>{prompt}</Text>
          </SecretCard>
        )}
        {amAlive ? (
          <PlayerPicker key={s.step} g={g} candidates={targets} chosen={s.night[me]} onPick={(id) => g.send({ a: 'night', target: id })} color={NIGHT} />
        ) : null}
        <PendingNote g={g} />
        <Progress done={Object.keys(s.night).length} total={living.length} label="done" />
        <HostControls g={g} waiting="Morning comes once everyone is done.">
          <Button title="End the night now" kind="secondary" small onPress={() => g.send({ a: 'resolve' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'morning') {
    const k = s.dawn?.killed;
    return (
      <>
        <PhaseTitle
          kicker={`Day ${s.day + 1}`}
          title={k ? `${g.name(k, true)} ${k === me ? 'were' : 'was'} eliminated` : 'Everyone survived the night'}
          body={k ? `${k === me ? 'You were' : 'They were'} ${article(s.dawn!.role!)} ${ROLE[s.dawn!.role!].name}.` : 'The Doctor must have been busy.'}
          icon={k ? 'skull-outline' : 'sunny-outline'}
          color={k ? RED : '#CA8A04'}
        />
        {amAlive ? <RoleCard g={g} /> : null}
        <Alive g={g} />
        <HostControls g={g}>
          <Button title="Discussion over: vote" icon="hand-left-outline" onPress={() => g.send({ a: 'next' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'vote') {
    return (
      <>
        <PhaseTitle kicker={`Day ${s.day}`} title="Who goes?" body="Vote someone out, or skip. Skipping wins a tie." icon="hand-left-outline" color={RED} />
        {amAlive ? (
          <PlayerPicker
            key={s.step}
            g={g}
            candidates={living.filter((p) => p !== me)}
            chosen={s.votes[me]}
            onPick={(id) => g.send({ a: 'vote', target: id })}
            color={RED}
            extra={[{ id: 'skip', label: 'Skip: nobody goes today', icon: 'play-skip-forward-outline' }]}
          />
        ) : (
          <Text style={[type.bodySoft, { textAlign: 'center' }]}>You’re out, so you can’t vote.</Text>
        )}
        <PendingNote g={g} />
        <Progress done={Object.keys(s.votes).length} total={living.length} label="voted" />
        <WaitingFor g={g} ids={stillWaiting(s, Object.keys(s.votes), living)} />
        <HostControls g={g} waiting="The result shows once everyone has voted.">
          <Button title="Count votes now" kind="secondary" small onPress={() => g.send({ a: 'tally' })} />
        </HostControls>
      </>
    );
  }

  if (s.phase === 'verdict') {
    const v = s.verdict;
    return (
      <>
        <PhaseTitle
          kicker={`Day ${s.day} verdict`}
          title={v?.out ? `${g.name(v.out, true)} ${v.out === me ? 'are' : 'is'} out` : 'Nobody was voted out'}
          body={v?.out ? `${v.out === me ? 'You were' : 'They were'} ${article(v.role!)} ${ROLE[v.role!].name}.` : 'The town couldn’t agree.'}
          icon={v?.out ? 'exit-outline' : 'git-compare-outline'}
          color={v?.out && v.role === 'mafia' ? RED : colors.muted}
        />
        {v ? <VoteResults g={g} counts={v.counts} highlight={v.out} /> : null}
        <HostControls g={g}>
          <Button title="Night falls" icon="moon-outline" onPress={() => g.send({ a: 'next' })} />
        </HostControls>
      </>
    );
  }
  return null;
}

const article = (r: MafiaRole) => (r === 'villager' ? 'a' : r === 'mafia' ? 'in the' : 'the');

export function Alive({ g }: { g: G }) {
  const { s } = g;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[type.label, { paddingHorizontal: space.lg }]}>Still in · {aliveOf(s).length}</Text>
      {s.players.map((id) => (
        <PlayerRow key={id} g={g} id={id} dim={s.dead.includes(id) || s.left.includes(id)} sub={s.dead.includes(id) ? `Out · ${ROLE[s.roles[id]].name}` : undefined} />
      ))}
    </View>
  );
}

export function MafiaReveal({ g }: { g: G }) {
  const { s } = g;
  if (!s.roles) return null;
  const order: MafiaRole[] = ['mafia', 'detective', 'doctor', 'villager'];
  const sorted = [...s.players].sort((a, b) => order.indexOf(s.roles[a]) - order.indexOf(s.roles[b]));
  return (
    <View style={[ui.card, { marginHorizontal: space.lg, gap: space.md }]}>
      <Text style={type.label}>Everyone’s roles</Text>
      {sorted.map((id) => (
        <RoleLine key={id} g={g} id={id} tag={ROLE[s.roles[id]].name} color={ROLE[s.roles[id]].color} dead={s.dead.includes(id)} />
      ))}
    </View>
  );
}
