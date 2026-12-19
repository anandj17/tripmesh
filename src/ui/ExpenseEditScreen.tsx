import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { amountToInput, ExpenseData, FULL_PERCENT, parseAmount, parsePercent, percentToInput, splitByPercent, splitEqual, SyncEngine } from '../core';
import { defaultCurrency, rememberCurrency } from '../rn/prefs';
import { Avatar, Banner, Button, Checkbox, Chip, Field, Header, Section, Segmented, Sheet } from './components';
import { money } from './format';
import type { Nav } from './nav';
import { colors, radius, space, type, ui } from './theme';
import { useToast } from './toast';

const COMMON_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'AUD', 'CAD', 'SGD', 'THB', 'JPY', 'IDR', 'MYR', 'LKR', 'NPR', 'VND', 'CHF'];

export function ExpenseEditScreen(props: { engine: SyncEngine; tripId: string; expenseId?: string; nav: Nav }) {
  const { engine, tripId, nav } = props;
  const toast = useToast();
  const me = engine.identity.deviceId;
  const trip = engine.getAlbum(tripId);
  const existing = props.expenseId ? trip?.records[props.expenseId]?.expense : undefined;

  // Everyone in the trip, you first; plus anyone named in the expense being edited.
  const people = useMemo(() => {
    const ids = new Set(Object.keys(trip?.members ?? {}));
    ids.add(me);
    if (existing) {
      ids.add(existing.paidBy);
      Object.keys(existing.split).forEach((id) => ids.add(id));
    }
    return [...ids]
      .map((id) => {
        const plain = id === me ? engine.identity.name : engine.memberName(tripId, id);
        return { id, plain, name: id === me ? `${plain} (you)` : plain };
      })
      .sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)));
  }, [trip, existing, me, engine, tripId]);

  const [amountText, setAmountText] = useState(existing ? amountToInput(existing.amount) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? defaultCurrency());
  const [title, setTitle] = useState(existing?.title ?? '');
  const [paidBy, setPaidBy] = useState(existing?.paidBy ?? me);
  type Mode = 'equal' | 'exact' | 'percent';
  const initialMode: Mode =
    existing?.splitMode === 'exact' || (existing?.splitMode === 'percent' && existing.percents) ? existing.splitMode : 'equal';
  const [mode, setMode] = useState<Mode>(initialMode);
  const [included, setIncluded] = useState<Set<string>>(
    new Set(existing && existing.splitMode === 'equal' ? Object.keys(existing.split) : people.map((p) => p.id)),
  );
  const [exact, setExact] = useState<Record<string, string>>(() =>
    existing && existing.splitMode === 'exact'
      ? Object.fromEntries(Object.entries(existing.split).map(([id, v]) => [id, v ? amountToInput(v) : '']))
      : {},
  );
  const [percentText, setPercentText] = useState<Record<string, string>>(() =>
    existing?.splitMode === 'percent' && existing.percents
      ? Object.fromEntries(Object.entries(existing.percents).map(([id, bp]) => [id, bp ? percentToInput(bp) : '']))
      : {},
  );
  const [pickCurrency, setPickCurrency] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const amount = parseAmount(amountText);
  const order = people.map((p) => p.id).filter((id) => included.has(id));
  const equalShares = amount ? splitEqual(amount, order) : {};
  const exactParsed = Object.fromEntries(people.map((p) => [p.id, exact[p.id]?.trim() ? parseAmount(exact[p.id]) : 0]));
  const exactBad = people.filter((p) => exactParsed[p.id] === null).map((p) => p.id);
  const exactSum = Object.values(exactParsed).reduce<number>((a, b) => a + (b ?? 0), 0);
  const remaining = (amount ?? 0) - exactSum;
  const percentParsed = Object.fromEntries(people.map((p) => [p.id, percentText[p.id]?.trim() ? parsePercent(percentText[p.id]) : 0]));
  const percentBad = people.filter((p) => percentParsed[p.id] === null).map((p) => p.id);
  const percentSum = Object.values(percentParsed).reduce<number>((a, b) => a + (b ?? 0), 0);
  const percentLeft = FULL_PERCENT - percentSum;
  const percentClean = Object.fromEntries(Object.entries(percentParsed).filter(([, v]) => (v ?? 0) > 0) as [string, number][]);
  const percentShares = amount && percentLeft === 0 && !percentBad.length ? splitByPercent(amount, percentClean) : {};
  /** Fill everyone's percentage in evenly (the first people get the odd 0.01%s). */
  const percentEvenly = () => {
    const ids = people.map((p) => p.id);
    setPercentText(Object.fromEntries(Object.entries(splitEqual(FULL_PERCENT, ids)).map(([id, bp]) => [id, percentToInput(bp)])));
  };

  const errors = {
    amount: !amountText.trim() ? 'Enter an amount' : amount === null || amount === 0 ? 'Enter a valid amount, like 250 or 99.50' : null,
    title: !title.trim() ? 'Add a short description' : null,
    split:
      mode === 'equal'
        ? order.length === 0
          ? 'Pick at least one person to split with'
          : null
        : mode === 'percent'
          ? percentBad.length
            ? 'Percentages must be numbers from 0 to 100'
            : percentLeft !== 0
              ? percentLeft > 0
                ? `${percentToInput(percentLeft)}% left to assign`
                : `${percentToInput(-percentLeft)}% too much assigned`
              : null
          : exactBad.length
          ? 'Some amounts are not valid numbers'
          : amount && remaining !== 0
            ? remaining > 0
              ? `${money(remaining, currency)} left to assign`
              : `${money(-remaining, currency)} too much assigned`
            : null,
  };
  const valid = !errors.amount && !errors.title && !errors.split;

  const save = () => {
    if (!valid || !amount) {
      setShowErrors(true);
      return;
    }
    const split =
      mode === 'equal'
        ? equalShares
        : mode === 'percent'
          ? percentShares
          : Object.fromEntries(Object.entries(exactParsed).filter(([, v]) => (v ?? 0) > 0) as [string, number][]);
    const data: ExpenseData = {
      title: title.trim().slice(0, 200),
      amount,
      currency,
      paidBy,
      split,
      splitMode: mode,
      ...(mode === 'percent' ? { percents: percentClean } : {}),
      date: existing?.date ?? Date.now(),
    };
    try {
      if (props.expenseId && existing) engine.replaceExpense(tripId, props.expenseId, data);
      else engine.addRecord(tripId, 'expense', data);
      rememberCurrency(currency);
      toast(existing ? 'Expense updated' : 'Expense added');
      nav.pop();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save the expense", 'error');
    }
  };

  const err = (e: string | null) => (showErrors ? e : null);

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header
        title={existing ? 'Edit expense' : 'Add expense'}
        onBack={nav.pop}
        right={<Button title="Save" small onPress={save} style={{ marginRight: space.sm }} />}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48, gap: space.xl }}>
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Pressable
              onPress={() => setPickCurrency(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 12 }}
            >
              <Text style={[type.heading, { fontSize: 16 }]}>{currency}</Text>
              <Ionicons name="chevron-down" size={16} color={colors.muted} />
            </Pressable>
            <TextInput
              value={amountText}
              onChangeText={setAmountText}
              placeholder="0"
              placeholderTextColor={colors.faint}
              keyboardType="decimal-pad"
              autoFocus={!existing}
              style={{ flex: 1, fontSize: 40, fontWeight: '700', color: colors.text, paddingVertical: 4 }}
            />
          </View>
          {err(errors.amount) ? <Text style={{ color: colors.negative, fontSize: 13 }}>{errors.amount}</Text> : null}
          <Field placeholder="What was it for? e.g. Dinner at the beach shack" value={title} onChangeText={setTitle} maxLength={200} error={err(errors.title)} />
        </View>

        <Section title="Paid by">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
            {people.map((p) => (
              <Chip key={p.id} text={p.id === me ? 'You' : p.name} selected={paidBy === p.id} onPress={() => setPaidBy(p.id)} />
            ))}
          </View>
        </Section>

        <Section title="Split">
          <View style={{ paddingHorizontal: space.lg }}>
            <Segmented
              options={[
                { value: 'equal', label: 'Equally' },
                { value: 'exact', label: 'Exact' },
                { value: 'percent', label: 'Percent' },
              ]}
              value={mode}
              onChange={setMode}
            />
          </View>
          <View>
            {people.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 8 }}>
                {mode === 'equal' ? (
                  <Pressable
                    onPress={() => {
                      const next = new Set(included);
                      if (next.has(p.id)) next.delete(p.id);
                      else next.add(p.id);
                      setIncluded(next);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1 }}
                  >
                    <Checkbox checked={included.has(p.id)} />
                    <Avatar id={p.id} name={p.plain} size={32} />
                    <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={[type.bodySoft, !included.has(p.id) && { color: colors.faint }]}>
                      {included.has(p.id) && amount ? money(equalShares[p.id] ?? 0, currency) : '—'}
                    </Text>
                  </Pressable>
                ) : mode === 'percent' ? (
                  <>
                    <Avatar id={p.id} name={p.plain} size={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={type.body} numberOfLines={1}>
                        {p.name}
                      </Text>
                      {percentShares[p.id] ? <Text style={type.caption}>{money(percentShares[p.id], currency)}</Text> : null}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TextInput
                        value={percentText[p.id] ?? ''}
                        onChangeText={(t) => setPercentText({ ...percentText, [p.id]: t })}
                        placeholder="0"
                        placeholderTextColor={colors.faint}
                        keyboardType="decimal-pad"
                        style={[ui.input, { width: 90, textAlign: 'right', paddingVertical: 8 }, percentBad.includes(p.id) && { borderColor: colors.negative }]}
                      />
                      <Text style={type.bodySoft}>%</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <Avatar id={p.id} name={p.plain} size={32} />
                    <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <TextInput
                      value={exact[p.id] ?? ''}
                      onChangeText={(t) => setExact({ ...exact, [p.id]: t })}
                      placeholder="0"
                      placeholderTextColor={colors.faint}
                      keyboardType="decimal-pad"
                      style={[ui.input, { width: 120, textAlign: 'right', paddingVertical: 8 }, exactBad.includes(p.id) && { borderColor: colors.negative }]}
                    />
                  </>
                )}
              </View>
            ))}
          </View>
          {mode === 'exact' && amount ? (
            <Text style={{ paddingHorizontal: space.lg, fontSize: 14, fontWeight: '600', color: remaining === 0 ? colors.positive : colors.warning }}>
              {remaining === 0 ? 'Adds up to the total' : remaining > 0 ? `${money(remaining, currency)} left to assign` : `${money(-remaining, currency)} too much`}
            </Text>
          ) : null}
          {mode === 'percent' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: percentLeft === 0 ? colors.positive : colors.warning }}>
                {percentLeft === 0 ? 'Adds up to 100%' : percentLeft > 0 ? `${percentToInput(percentLeft)}% left` : `${percentToInput(-percentLeft)}% too much`}
              </Text>
              <Button title="Split evenly" kind="ghost" small onPress={percentEvenly} />
            </View>
          ) : null}
          {showErrors && errors.split && !(mode === 'exact' && amount && !exactBad.length) && !(mode === 'percent' && !percentBad.length) ? (
            <Banner tone="negative" title={errors.split} style={{ marginHorizontal: space.lg }} />
          ) : null}
        </Section>

        {people.length <= 1 ? (
          <Banner
            tone="info"
            title="Only you are in this trip"
            body="Invite people to split expenses with them. Expenses you add now stay and can be edited later."
            style={{ marginHorizontal: space.lg }}
          />
        ) : null}

        <View style={{ paddingHorizontal: space.lg }}>
          <Button title={existing ? 'Save changes' : 'Add expense'} onPress={save} />
        </View>
      </ScrollView>

      <Sheet visible={pickCurrency} onClose={() => setPickCurrency(false)} title="Currency">
        <ScrollView style={{ maxHeight: 420 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {[...new Set([defaultCurrency(), currency, ...COMMON_CURRENCIES])].map((c) => (
              <Chip
                key={c}
                text={c}
                selected={c === currency}
                onPress={() => {
                  setCurrency(c);
                  setPickCurrency(false);
                }}
              />
            ))}
          </View>
        </ScrollView>
      </Sheet>
    </KeyboardAvoidingView>
  );
}
