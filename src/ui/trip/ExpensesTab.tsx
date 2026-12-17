import React from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { balanceFor, computeBalances, recordKind, TripRecord } from '../../core';
import { Avatar, Button, EmptyState, Fab } from '../components';
import { money, shortDate } from '../format';
import { colors, radius, space, type, ui } from '../theme';
import { useEngineVersion } from '../useEngine';
import type { TabProps } from './features';

export function ExpensesTab({ engine, tripId, nav }: TabProps) {
  useEngineVersion(engine, tripId);
  const trip = engine.getAlbum(tripId);
  if (!trip) return null;
  const me = engine.identity.deviceId;
  const all = Object.values(trip.records);
  const items = all
    .filter((r) => !r.deleted && (recordKind(r) === 'expense' || recordKind(r) === 'settlement'))
    .sort((a, b) => dateOf(b) - dateOf(a) || b.createdAt - a.createdAt);
  const balances = computeBalances(all);
  const mine = balanceFor(balances, me);
  const memberCount = Object.keys(trip.members).length;
  const name = (id: string) => (id === me ? 'You' : engine.memberName(tripId, id));

  const add = () => nav.push({ name: 'expenseEdit', tripId });

  if (items.length === 0) {
    return (
      <EmptyState
        icon="wallet-outline"
        title="No expenses yet"
        body={
          memberCount > 1
            ? 'Add what you spend and TripMesh works out who owes whom. Everyone sees the same books.'
            : "Add what you spend and TripMesh works out who owes whom. Invite your group first so you can split with them."
        }
        action={
          <View style={{ gap: space.sm, alignSelf: 'stretch', marginTop: space.sm }}>
            <Button title="Add expense" icon="add" onPress={add} />
            {memberCount <= 1 ? (
              <Button title="Invite people" kind="secondary" icon="person-add-outline" onPress={() => nav.push({ name: 'invite', tripId })} />
            ) : null}
          </View>
        }
      />
    );
  }

  const sections: { title: string; data: TripRecord[] }[] = [];
  for (const r of items) {
    const title = shortDate(dateOf(r));
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.data.push(r);
    else sections.push({ title, data: [r] });
  }

  return (
    <View style={{ flex: 1 }}>
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: 110 }}
        ListHeaderComponent={
          <View style={[ui.card, { marginHorizontal: space.lg, marginBottom: space.md, gap: space.md }]}>
            {mine.length === 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Ionicons name="checkmark-circle" size={22} color={colors.positive} />
                <Text style={type.heading}>You're all settled up</Text>
              </View>
            ) : (
              mine.map((b) => (
                <View key={b.currency}>
                  <Text style={type.caption}>{b.amount > 0 ? 'You are owed' : 'You owe'}</Text>
                  <Text style={[type.title, { color: b.amount > 0 ? colors.positive : colors.negative }]}>
                    {money(Math.abs(b.amount), b.currency)}
                  </Text>
                </View>
              ))
            )}
            <Button
              title={Object.keys(balances).length ? 'Settle up' : 'Balances'}
              kind="secondary"
              icon="swap-horizontal"
              small
              onPress={() => nav.push({ name: 'settle', tripId })}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text style={[type.label, { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs }]}>{section.title}</Text>
        )}
        renderItem={({ item }) =>
          recordKind(item) === 'settlement' && item.settlement ? (
            <Row
              left={
                <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.positiveSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="cash-outline" size={20} color={colors.positive} />
                </View>
              }
              title={`${name(item.settlement.from)} paid ${name(item.settlement.to)}`}
              subtitle="Settlement"
              right={<Text style={[type.body, { fontWeight: '600' }]}>{money(item.settlement.amount, item.settlement.currency)}</Text>}
              onPress={() => nav.push({ name: 'expense', tripId, expenseId: item.id })}
            />
          ) : item.expense ? (
            <Row
              left={<Avatar id={item.expense.paidBy} name={engine.memberName(tripId, item.expense.paidBy)} size={40} />}
              title={item.expense.title || 'Expense'}
              subtitle={`${name(item.expense.paidBy)} paid ${money(item.expense.amount, item.expense.currency)}`}
              right={<MyShare paidBy={item.expense.paidBy} split={item.expense.split} amount={item.expense.amount} currency={item.expense.currency} me={me} />}
              onPress={() => nav.push({ name: 'expense', tripId, expenseId: item.id })}
            />
          ) : null
        }
      />
      <Fab icon="add" label="Add expense" onPress={add} text="Expense" />
    </View>
  );
}

function dateOf(r: TripRecord): number {
  return r.expense?.date ?? r.settlement?.date ?? r.createdAt;
}

function Row(props: { left: React.ReactNode; title: string; subtitle: string; right: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, backgroundColor: pressed ? colors.surface : 'transparent' })}
    >
      {props.left}
      <View style={{ flex: 1 }}>
        <Text style={type.body} numberOfLines={1}>
          {props.title}
        </Text>
        <Text style={type.caption} numberOfLines={1}>
          {props.subtitle}
        </Text>
      </View>
      {props.right}
    </Pressable>
  );
}

/** "you lent ₹2,000" / "you borrowed ₹1,000" / "not involved" */
function MyShare(props: { paidBy: string; split: Record<string, number>; amount: number; currency: string; me: string }) {
  const share = props.split[props.me] ?? 0;
  const net = (props.paidBy === props.me ? props.amount : 0) - share;
  if (net === 0) {
    return <Text style={[type.caption, { color: colors.faint }]}>{share ? 'your share' : 'not involved'}</Text>;
  }
  const lent = net > 0;
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text style={{ fontSize: 12, color: lent ? colors.positive : colors.negative }}>{lent ? 'you lent' : 'you borrowed'}</Text>
      <Text style={{ fontSize: 15, fontWeight: '600', color: lent ? colors.positive : colors.negative }}>{money(Math.abs(net), props.currency)}</Text>
    </View>
  );
}
