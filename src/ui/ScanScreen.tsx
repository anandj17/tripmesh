import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { decodeInvite, decodeNetInvite, SyncEngine } from '../core';
import { joinFromQr, offlineNetwork } from '../rn/offlineNetwork';
import { Banner, Button, Field, Header } from './components';
import type { Nav } from './nav';
import { colors, radius, space, type, ui } from './theme';
import { useToast } from './toast';

/** Scans a trip invite (tripmesh:1:…) or an offline network code (tripmesh-net:1:…). */
export function ScanScreen(props: { engine: SyncEngine; nav: Nav }) {
  const { engine, nav } = props;
  const toast = useToast();
  const [perm, requestPerm] = useCameraPermissions();
  const [manual, setManual] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; body?: string } | null>(null);
  const handled = useRef(false);
  const lastBad = useRef('');

  const handle = async (text: string, typed: boolean) => {
    if (handled.current) return;
    const trip = decodeInvite(text);
    const net = trip ? null : decodeNetInvite(text);
    if (!trip && !net) {
      // Don't nag for every frame the camera sees; only once per unknown code, or when typed.
      if (typed || lastBad.current !== text) {
        lastBad.current = text;
        setError({ title: 'Not a TripMesh code', body: 'Scan the code from Invite (for a trip) or from Offline network (to join a host).' });
      }
      return;
    }
    handled.current = true;
    setError(null);
    try {
      if (trip) {
        const known = !!engine.getAlbum(trip.albumId);
        const prevActive = engine.activeTripId();
        const prev = prevActive && prevActive !== trip.albumId ? engine.getAlbum(prevActive)?.name : null;
        const id = await engine.joinAlbum(trip);
        const paused = prev ? ` “${prev}” is paused.` : '';
        toast(known ? `${trip.name} is your active trip.${paused}` : `Joined ${trip.name}.${paused}`);
        nav.replace({ name: 'trip', tripId: id });
        return;
      }
      if (!offlineNetwork.canJoin()) throw new Error('This version of the app has no offline network support.');
      const { reachable, tripId } = await joinFromQr(engine, net!, setStatus);
      setStatus(null);
      const where = net!.trip ? `${net!.trip.name} on “${net!.ssid}”` : `“${net!.ssid}”`;
      toast(reachable ? `Connected to ${where}` : `Joined ${where}. Waiting for the host phone…`, reachable ? 'success' : 'info');
      nav.replace(tripId ? { name: 'trip', tripId } : { name: 'network' });
    } catch (e) {
      handled.current = false;
      setStatus(null);
      const msg = e instanceof Error ? e.message : String(e);
      setError({ title: net ? `Couldn't join “${net.ssid}”` : "Couldn't join the trip", body: msg });
    }
  };

  return (
    <View style={ui.screen}>
      <Header title="Join" onBack={nav.pop} />
      <View style={{ flex: 1, paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.lg }}>
        <Text style={type.bodySoft}>Scan a trip invite, or an offline network code from a host phone.</Text>
        {error ? <Banner tone="negative" title={error.title} body={error.body} /> : null}
        {status ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md }}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={type.body}>{status}</Text>
          </View>
        ) : !perm ? (
          <View style={{ flex: 1 }} />
        ) : perm.granted ? (
          <View style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={(r) => void handle(r.data, false)}
            />
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', gap: space.md }}>
            <Banner
              tone="info"
              title="Camera access needed"
              body={perm.canAskAgain ? 'TripMesh uses the camera only to scan codes.' : 'Camera access is off for TripMesh. Turn it on in Settings.'}
            />
            {perm.canAskAgain ? (
              <Button title="Allow camera" icon="camera-outline" onPress={requestPerm} />
            ) : (
              <Button title="Open Settings" icon="settings-outline" onPress={() => void Linking.openSettings()} />
            )}
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field
              placeholder="…or paste a code"
              value={manual}
              onChangeText={(t) => {
                setManual(t);
                setError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <Button title="Join" onPress={() => void handle(manual.trim(), true)} disabled={!manual.trim() || !!status} />
        </View>
      </View>
    </View>
  );
}
