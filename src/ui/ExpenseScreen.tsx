import React from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { percentToInput, recordKind, SyncEngine } from '../core';
import { Avatar, Button, Divider, EmptyState, Header, ListRow, Section } from './components';
import { money, shortDate } from './format';
import type { Nav } from './nav';
import { colors, space, type, ui } from './theme';
import { useToast } from './toast';
import { useEngineVersion } from './useEngine';

/** Details of an expense or a settlement. */
export function ExpenseScreen(props: { engine: SyncEngine; tripId: string; expenseId: string; nav: Nav }) {
  const { engine, tripId, nav } = props;
  useEngineVersion(engine, tripId);
  const toast = useToast();
  const rec = engine.getAlbum(tripId)?.records[props.expenseId];
  const me = engine.identity.deviceId;
  const name = (id: string) => (id === me ? 'You' : engine.memberName(tripId, id));

  if (!rec || rec.deleted) {
    return (
      <View style={ui.screen}>
        <Header onBack={nav.pop} />
        <EmptyState icon="trash-outline" title="This was deleted" body="Someone in the trip deleted or edited this item." />
      </View>
    );
  }

  const remove = () =>
    Alert.alert(
      recordKind(rec) === 'settlement' ? 'Delete this payment?' : 'Delete this expense?',
      'It will be removed for everyone in the trip.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await engine.deleteRecord(tripId, rec.id);
            toast('Deleted');
            nav.pop();
          },
        },
      ],
    );

  const footer = `Added by ${rec.author === me ? 'you' : rec.authorName || engine.memberName(tripId, rec.author)} · ${shortDate(rec.createdAt)}`;

  if (recordKind(rec) === 'settlement' && rec.settlement) {
    const s = rec.settlement;
    return (
      <View style={ui.screen}>
        <Header title="Payment" onBack={nav.pop} />
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl }}>
          <View style={{ alignItems: 'center', gap: space.sm }}>
            <Text style={[type.display, { color: colors.positive }]}>{money(s.amount, s.currency)}</Text>
            <Text style={type.bodySoft}>
              {name(s.from)} paid {name(s.to)} · {shortDate(s.date)}
            </Text>
          </View>
          <Text style={[type.caption, { textAlign: 'center' }]}>{footer}</Text>
          <Button title="Delete payment" kind="danger" icon="trash-outline" onPress={remove} />
        </ScrollView>
      </View>
    );
  }

  const e = rec.expense!;
  const shares = Object.entries(e.split).sort((a, b) => b[1] - a[1]);
  return (
    <View style={ui.screen}>
      <Header
        title="Expense"
        onBack={nav.pop}
        right={<Button title="Edit" kind="ghost" small icon="create-outline" onPress={() => nav.replace({ name: 'expenseEdit', tripId, expenseId: rec.id })} />}
      />
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
        <View style={{ alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg }}>
          <Text style={[type.title, { textAlign: 'center' }]}>{e.title || 'Expense'}</Text>
          <Text style={type.display}>{money(e.amount, e.currency)}</Text>
          <Text style={type.bodySoft}>
            {name(e.paidBy)} paid · {shortDate(e.date)}
          </Text>
        </View>
        <Section
          title={
            e.splitMode === 'equal' ? `Split equally between ${shares.length}` : e.splitMode === 'percent' ? 'Split by percentage' : 'Split by exact amounts'
          }
        >
          <View>
            {shares.map(([id, share], i) => (
              <React.Fragment key={id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  left={<Avatar id={id} name={engine.memberName(tripId, id)} size={32} />}
                  title={name(id)}
                  subtitle={
                    (e.splitMode === 'percent' && e.percents?.[id] ? `${percentToInput(e.percents[id])}% · ` : '') +
                    (id === e.paidBy ? `paid ${money(e.amount, e.currency)}` : `owes ${name(e.paidBy).replace(/^You$/, 'you')}`)
                  }
                  right={<Text style={[type.body, { fontWeight: '600' }]}>{money(share, e.currency)}</Text>}
                />
              </React.Fragment>
            ))}
          </View>
        </Section>
        <Text style={[type.caption, { textAlign: 'center' }]}>{footer}</Text>
        <View style={{ paddingHorizontal: space.lg }}>
          <Button title="Delete expense" kind="danger" icon="trash-outline" onPress={remove} />
        </View>
      </ScrollView>
    </View>
  );
}
