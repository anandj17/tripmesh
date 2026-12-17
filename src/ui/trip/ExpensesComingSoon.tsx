import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spot } from '../art/Spots';
import { EmptyState, FadeIn, IconName } from '../components';
import { colors, radius, space, type, ui } from '../theme';

/**
 * Shown in place of the Expenses tab until the feature launches. The expense engine and
 * screens (ExpensesTab, ExpenseEditScreen, SettleUpScreen) stay in the codebase; to turn the
 * feature on, point the 'expenses' entry in features.tsx back at ExpensesTab.
 */
export function ExpensesComingSoon() {
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
      <EmptyState
        icon="wallet-outline"
        tone="accent"
        art={<Spot kind="wallet" width={220} />}
        title="Expenses are coming soon"
        body="Split costs with your group and settle up in a tap, synced phone to phone like your photos. No internet needed."
      />
      <View style={[ui.card, { marginHorizontal: space.lg, gap: space.lg }]}>
        <Text style={type.label}>What's coming</Text>
        <Feature delay={150} icon="receipt-outline" title="Add what you spend" body="In any currency, split equally or your way." />
        <Feature delay={250} icon="swap-horizontal" title="See who owes whom" body="Everyone sees the same balances, even offline." />
        <Feature delay={350} icon="checkmark-done-outline" title="Settle up simply" body="The fewest payments to square everyone up." />
      </View>
    </ScrollView>
  );
}

function Feature(props: { icon: IconName; title: string; body: string; delay: number }) {
  return (
    <FadeIn delay={props.delay} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
      <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={props.icon} size={20} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '600' }]}>{props.title}</Text>
        <Text style={type.caption}>{props.body}</Text>
      </View>
    </FadeIn>
  );
}
