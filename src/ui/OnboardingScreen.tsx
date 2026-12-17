import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Scrim, TravelScene } from './art/Scenes';
import { Ionicons } from '@expo/vector-icons';
import { Button, FadeIn, Field, IconName } from './components';
import { LogoMark, Wordmark } from './Logo';
import { colors, radius, space, type, ui } from './theme';

export function OnboardingScreen(props: { onDone: (name: string) => void }) {
  const [name, setName] = useState('');
  const ok = name.trim().length > 0;
  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ height: 260, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}>
          <TravelScene kind="beach" animated />
          <Scrim from={0} to={0.18} />
          <FlyingPlane />
        </View>
        <View style={{ padding: space.xl, paddingTop: 0, gap: space.xl, flexGrow: 1, justifyContent: 'center' }}>
        <View style={{ gap: space.md, marginTop: -38 }}>
          <View style={{ alignSelf: 'flex-start', borderRadius: 24, borderWidth: 4, borderColor: colors.bg, backgroundColor: colors.bg }}>
            <LogoMark size={76} animated />
          </View>
          <FadeIn delay={200}>
            <Wordmark size={38} />
          </FadeIn>
          <FadeIn delay={300}>
            <Text style={[type.bodySoft, { fontSize: 17 }]}>Your group's trip, on everyone's phone.</Text>
          </FadeIn>
        </View>
        <View style={{ gap: space.md }}>
          <Point delay={400} icon="images-outline" text="Share photos with everyone on the trip" />
          <Point delay={480} icon="cloud-offline-outline" text="Works offline. Phones sync directly, no accounts or cloud" />
          <Point delay={560} icon="wallet-outline" text="Split expenses and settle up" soon />
        </View>
        <FadeIn delay={650} style={{ gap: space.md }}>
          <Field
            label="Your name"
            placeholder="How your friends know you"
            value={name}
            onChangeText={setName}
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={() => ok && props.onDone(name)}
          />
          <Button title="Get started" icon="arrow-forward" disabled={!ok} onPress={() => props.onDone(name)} />
        </FadeIn>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Point(props: { icon: IconName; text: string; delay: number; soon?: boolean }) {
  const tint = props.soon ? colors.accent : colors.primary;
  return (
    <FadeIn delay={props.delay} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ width: 38, height: 38, borderRadius: radius.md, backgroundColor: props.soon ? colors.accentSoft : colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={props.icon} size={20} color={tint} />
      </View>
      <Text style={[type.body, { flex: 1 }]}>
        {props.text}
        {props.soon ? <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{'  '}SOON</Text> : null}
      </Text>
    </FadeIn>
  );
}

/** A paper plane gliding across the hero with a dashed trail, on a loop. */
function FlyingPlane() {
  const { width } = useWindowDimensions();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([Animated.timing(t, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.delay(1200)]),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 54,
        left: 0,
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-150, width + 20] }) },
          { translateY: t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [40, 10, 24, 0, 14] }) },
          { rotate: t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: ['-12deg', '-4deg', '-10deg', '-2deg', '-8deg'] }) },
        ],
      }}
    >
      <Svg width={150} height={40} viewBox="0 0 150 40">
        <Path d="M2 30 Q40 6 80 22 T110 20" stroke="#fff" strokeWidth={2.5} strokeDasharray="4 7" strokeLinecap="round" fill="none" opacity={0.9} />
        <Path d="M112 18 L148 4 L134 34 Z" fill="#fff" />
        <Path d="M148 4 L124 22 L134 34" fill="none" stroke={colors.primary} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M124 22 L122 31 L129 28 Z" fill={colors.primary} />
      </Svg>
    </Animated.View>
  );
}
