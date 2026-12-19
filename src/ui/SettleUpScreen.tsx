import React, { useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { computeBalances, pairwiseDebts, suggestTransfers, SyncEngine, Transfer } from '../core';
import { getSimplifyDebts, setSimplifyDebts } from '../rn/prefs';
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
  const [simplify, setSimplify] = useState(getSimplifyDebts);
  const trip = engine.getAlbum(tripId);
  if (!trip) return null;
  const me = engine.identity.deviceId;
  const name = (id: string) => (id === me ? 'You' : engine.memberName(tripId, id));
  const records = Object.values(trip.records);
  const balances = computeBalances(records);
  const simplified = suggestTransfers(balances);
  const direct = pairwiseDebts(records);
  const transfers = simplify ? simplified : direct;
  const saved = direct.length - simplified.length;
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
      {simplified.length === 0 && direct.length === 0 ? (
        <EmptyState icon="checkmark-done-outline" title="All settled up" body="Nobody owes anybody anything in this trip." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg }}>
            <View style={{ flex: 1 }}>
              <Text style={type.body}>Simplify debts</Text>
              <Text style={type.caption}>
                {simplify
                  ? saved > 0
                    ? `${saved} fewer payment${saved === 1 ? '' : 's'} than paying everyone back directly. People may pay someone they didn't borrow from; everyone still ends up even.`
                    : 'Combines debts into the fewest payments. Nothing to combine right now.'
                  : 'Everyone pays back exactly who they borrowed from.'}
              </Text>
            </View>
            <Switch
              value={simplify}
              onValueChange={(v) => {
                setSimplify(v);
                setSimplifyDebts(v);
              }}
              trackColor={{ true: colors.primaryBright, false: colors.surfaceAlt }}
              thumbColor="#fff"
            />
          </View>

          <Section title={simplify ? 'Suggested payments' : 'Who owes whom'}>
            {transfers.length === 0 ? (
              <Text style={[type.bodySoft, { paddingHorizontal: space.lg }]}>Everyone's debts cancel out: nobody needs to pay anything.</Text>
            ) : null}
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
