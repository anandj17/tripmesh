import React from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { computeBalances, suggestTransfers, SyncEngine, Transfer } from '../core';
import { Avatar, Button, Divider, EmptyState, Header, ListRow, Section } from './components';
import { money } from './format';
import type { Nav } from './nav';
import { colors, space, type, ui } from './theme';
import { useToast } from './toast';
import { useEngineVersion } from './useEngine';

export function SettleUpScreen(props: { engine: SyncEngine; tripId: string; nav: Nav }) {
  const { engine, tripId, nav } = props;
  useEngineVersion(engine, tripId);
  const toast = useToast();
  const trip = engine.getAlbum(tripId);
  if (!trip) return null;
  const me = engine.identity.deviceId;
  const name = (id: string) => (id === me ? 'You' : engine.memberName(tripId, id));
  const balances = computeBalances(Object.values(trip.records));
  const transfers = suggestTransfers(balances);
  const currencies = Object.keys(balances).sort();

  const record = (t: Transfer) =>
    Alert.alert(
      'Record payment?',
      `${name(t.from)} paid ${name(t.to)} ${money(t.amount, t.currency)}. Record this only once the money has actually changed hands.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Record',
          onPress: () => {
            try {
              engine.addRecord(tripId, 'settlement', { from: t.from, to: t.to, amount: t.amount, currency: t.currency, date: Date.now() });
              toast('Payment recorded');
            } catch (e) {
              toast(e instanceof Error ? e.message : "Couldn't record the payment", 'error');
            }
          },
        },
      ],
    );

  return (
    <View style={ui.screen}>
      <Header title="Settle up" onBack={nav.pop} />
      {transfers.length === 0 ? (
        <EmptyState icon="checkmark-done-outline" title="All settled up" body="Nobody owes anybody anything in this trip." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
          <Section title="Suggested payments">
            <Text style={[type.caption, { paddingHorizontal: space.lg }]}>The fewest payments that settle everyone up.</Text>
            <View>
              {transfers.map((t, i) => (
                <React.Fragment key={`${t.from}${t.to}${t.currency}`}>
                  {i > 0 ? <Divider /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
                    <Avatar id={t.from} name={engine.memberName(tripId, t.from)} size={32} />
                    <Ionicons name="arrow-forward" size={16} color={colors.faint} />
                    <Avatar id={t.to} name={engine.memberName(tripId, t.to)} size={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={type.body} numberOfLines={1}>
                        {name(t.from)} → {name(t.to)}
                      </Text>
                      <Text style={[type.heading, { fontSize: 16 }]}>{money(t.amount, t.currency)}</Text>
                    </View>
                    <Button title="Record" kind="secondary" small onPress={() => record(t)} />
                  </View>
                </React.Fragment>
              ))}
            </View>
          </Section>

          {currencies.map((cur) => (
            <Section key={cur} title={`Balances${currencies.length > 1 ? ` · ${cur}` : ''}`}>
              <View>
                {Object.entries(balances[cur])
                  .sort((a, b) => b[1] - a[1])
                  .map(([id, v], i) => (
                    <React.Fragment key={id}>
                      {i > 0 ? <Divider /> : null}
                      <ListRow
                        left={<Avatar id={id} name={engine.memberName(tripId, id)} size={32} />}
                        title={name(id)}
                        subtitle={v > 0 ? 'gets back' : 'owes'}
                        right={<Text style={{ fontSize: 16, fontWeight: '600', color: v > 0 ? colors.positive : colors.negative }}>{money(Math.abs(v), cur)}</Text>}
                      />
                    </React.Fragment>
                  ))}
              </View>
            </Section>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
