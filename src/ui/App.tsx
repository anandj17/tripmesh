import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import type { Identity } from '../core';
import { createIdentity, loadIdentity } from '../rn/identity';
import { Services, startServices } from '../rn/service';
import { Banner } from './components';
import { DiagnosticsScreen } from './DiagnosticsScreen';
import { ExpenseEditScreen } from './ExpenseEditScreen';
import { ExpenseScreen } from './ExpenseScreen';
import { GameScreen } from './games/GameScreen';
import { PassGameScreen } from './games/PassGameScreen';
import { InviteScreen } from './InviteScreen';
import { LogoMark } from './Logo';
import type { Nav, Route } from './nav';
import { NetworkScreen } from './NetworkScreen';
import { OnboardingScreen } from './OnboardingScreen';
import { ScanScreen } from './ScanScreen';
import { SettingsScreen } from './SettingsScreen';
import { StorageScreen } from './StorageScreen';
import { TripStorageScreen } from './TripStorageScreen';
import { SettleUpScreen } from './SettleUpScreen';
import { colors, space, ui } from './theme';
import { ToastProvider } from './toast';
import { TripInfoScreen } from './TripInfoScreen';
import { TripScreen } from './TripScreen';
import { TripsScreen } from './TripsScreen';
import { TroubleshootScreen } from './TroubleshootScreen';
import { ViewerScreen } from './ViewerScreen';

export default function App() {
  const [identity, setIdentity] = useState<Identity | null | undefined>(undefined);
  const [services, setServices] = useState<Services | null>(null);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [stack, setStack] = useState<Route[]>([{ name: 'trips' }]);
  // Load the icon font up front so icons don't pop in; carry on even if it fails.
  const [fontsLoaded, fontError] = useFonts(Ionicons.font);
  /** 1 = pushed (slide in from the right), -1 = popped (from the left). */
  const direction = useRef(1);

  useEffect(() => {
    setIdentity(loadIdentity());
  }, []);

  useEffect(() => {
    if (!identity) return;
    startServices(identity).then(setServices, (e) => setStartupError(e instanceof Error ? e.message : String(e)));
  }, [identity]);

  const nav = useMemo<Nav>(
    () => ({
      push: (r) => {
        direction.current = 1;
        setStack((s) => [...s, r]);
      },
      pop: () => {
        direction.current = -1;
        setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
      },
      replace: (r) => setStack((s) => [...s.slice(0, -1), r]),
      popTo: (name) =>
        setStack((s) => {
          direction.current = -1;
          const i = s.map((r) => r.name).lastIndexOf(name);
          return i >= 0 ? s.slice(0, i + 1) : s.slice(0, 1);
        }),
    }),
    [],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false;
      nav.pop();
      return true;
    });
    return () => sub.remove();
  }, [stack.length, nav]);

  let content: React.ReactNode;
  if (startupError) {
    content = (
      <View style={[ui.screen, { justifyContent: 'center', padding: space.xl }]}>
        <Banner tone="negative" title="TripMesh couldn't start" body={`${startupError}\n\nClose the app completely and open it again. Your trips are safe on this phone.`} />
      </View>
    );
  } else if (identity === undefined || (identity && !services) || (!fontsLoaded && !fontError)) {
    content = (
      <View style={[ui.screen, { justifyContent: 'center', alignItems: 'center', gap: space.lg }]}>
        <LogoMark size={72} animated />
        <Text style={{ color: colors.muted }}>Opening your trips…</Text>
      </View>
    );
  } else if (identity === null) {
    content = <OnboardingScreen onDone={(name) => setIdentity(createIdentity(name))} />;
  } else {
    const route = stack[stack.length - 1];
    // Same key across tab switches (replace) so only real navigation animates.
    const key = `${stack.length}:${route.name}:${'tripId' in route ? route.tripId : ''}`;
    content = (
      <ScreenTransition key={key} direction={direction.current}>
        {renderRoute(route, services!, nav)}
      </ScreenTransition>
    );
  }

  return (
    <SafeAreaProvider>
      <ToastProvider>
        <SafeAreaView style={ui.screen} edges={['top', 'bottom']}>
          <StatusBar style="dark" />
          {content}
        </SafeAreaView>
      </ToastProvider>
    </SafeAreaProvider>
  );
}

/** Slides and fades a screen in on mount. */
function ScreenTransition(props: { direction: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View style={{ flex: 1, opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [props.direction * 36, 0] }) }] }}>
      {props.children}
    </Animated.View>
  );
}

function renderRoute(route: Route, { engine, store, background, nearby }: Services, nav: Nav): React.ReactNode {
  switch (route.name) {
    case 'trips':
      return <TripsScreen engine={engine} nav={nav} />;
    case 'trip':
      return <TripScreen engine={engine} store={store} tripId={route.tripId} tab={route.tab} nav={nav} />;
    case 'tripInfo':
      return <TripInfoScreen engine={engine} tripId={route.tripId} nav={nav} />;
    case 'invite':
      return <InviteScreen engine={engine} tripId={route.tripId} nav={nav} />;
    case 'scan':
      return <ScanScreen engine={engine} nav={nav} />;
    case 'viewer':
      return <ViewerScreen engine={engine} store={store} tripId={route.tripId} photoId={route.photoId} nav={nav} />;
    case 'expenseEdit':
      return <ExpenseEditScreen key={route.expenseId ?? 'new'} engine={engine} tripId={route.tripId} expenseId={route.expenseId} nav={nav} />;
    case 'expense':
      return <ExpenseScreen engine={engine} tripId={route.tripId} expenseId={route.expenseId} nav={nav} />;
    case 'settle':
      return <SettleUpScreen engine={engine} tripId={route.tripId} nav={nav} />;
    case 'game':
      return <GameScreen engine={engine} store={store} tripId={route.tripId} gameId={route.gameId} nav={nav} />;
    case 'passGame':
      return <PassGameScreen engine={engine} store={store} tripId={route.tripId} kind={route.kind} nav={nav} />;
    case 'tripStorage':
      return <TripStorageScreen engine={engine} tripId={route.tripId} nav={nav} />;
    case 'storage':
      return <StorageScreen engine={engine} store={store} nav={nav} />;
    case 'network':
      return <NetworkScreen engine={engine} nav={nav} />;
    case 'settings':
      return <SettingsScreen engine={engine} nav={nav} background={background} nearby={nearby} />;
    case 'diagnostics':
      return <DiagnosticsScreen engine={engine} onBack={nav.pop} />;
    case 'troubleshoot':
      return <TroubleshootScreen engine={engine} nav={nav} tripId={route.tripId} />;
  }
}
