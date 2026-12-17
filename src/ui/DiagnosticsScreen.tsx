import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, Share, Text, View } from 'react-native';
import type { SyncEngine } from '../core';
import { diag } from '../rn/diagnostics';
import { offlineNetwork } from '../rn/offlineNetwork';
import { checkLocalNetwork } from '../rn/service';
import { Button, Header } from './components';
import { colors, type, ui } from './theme';
import { useEngineVersion } from './useEngine';

export function DiagnosticsScreen(props: { engine: SyncEngine; onBack: () => void }) {
  const { engine } = props;
  useEngineVersion(engine);
  const [, setTick] = useState(0);
  useEffect(() => {
    const unsub = diag.subscribe(() => setTick((t) => t + 1));
    const timer = setInterval(() => setTick((t) => t + 1), 2000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  const info = engine.debugInfo();
  const myTags = new Set(info.albums.map((a) => a.tag));
  const short = (id: string) => `${id.slice(0, 6)}…`;

  const report = () =>
    [
      `TripMesh diagnostics (${Platform.OS} ${Platform.Version})`,
      `device ${engine.identity.deviceId} "${engine.identity.name}"`,
      `engine ${info.running ? 'running' : 'stopped'}, port ${info.port}`,
      `transports: ${diag.transports.join(', ')}`,
      `offline network: ${offlineNetwork.state.mode}${'ssid' in offlineNetwork.state ? ` (${offlineNetwork.state.ssid})` : ''}`,
      `bonjour published: ${diag.published}`,
      `local network: ${diag.localNetwork}`,
      `albums: ${info.albums.map((a) => `${a.name} [${a.tag}]`).join(', ') || 'none'}`,
      `peers: ${info.peers.map((p) => `${short(p.deviceId)} ${p.via ?? 'tcp'} ${p.host}:${p.port} [${p.tags.join(',')}]`).join('; ') || 'none'}`,
      `sessions: ${info.sessions.map((s) => `${short(s.peerId)}/${short(s.albumId)}`).join(', ') || 'none'}`,
      '',
      ...diag.lines(),
    ].join('\n');

  return (
    <View style={ui.screen}>
      <Header title="Diagnostics" onBack={props.onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Section title="This phone">
          <Row k="Device" v={`${short(engine.identity.deviceId)} (${engine.identity.name})`} />
          <Row k="Engine" v={info.running ? `running, TCP port ${info.port}` : 'stopped'} bad={!info.running} />
          <Row k="Transports" v={diag.transports.map((t) => (t === 'mpc' ? 'iPhone peer-to-peer' : 'Wi-Fi')).join(' + ')} />
          <Row
            k="Offline net"
            v={'ssid' in offlineNetwork.state ? `${offlineNetwork.state.mode} “${offlineNetwork.state.ssid}”` : 'not in use'}
          />
          <Row k="Bonjour" v={diag.published} bad={diag.published.startsWith('FAILED')} />
          {Platform.OS === 'ios' && (
            <Row k="Local Network" v={diag.localNetwork} bad={diag.localNetwork === 'denied'} />
          )}
        </Section>

        <Section title={`Albums (${info.albums.length})`}>
          {info.albums.length === 0 && <Text style={type.caption}>No albums. Create or join one first.</Text>}
          {info.albums.map((a) => (
            <Row key={a.id} k={a.name} v={`id ${short(a.id)} · tag ${a.tag}`} />
          ))}
        </Section>

        <Section title={`Phones found on this network (${info.peers.length})`}>
          {info.peers.length === 0 && (
            <Text style={type.caption}>
              None. Check that both phones have the app open on the same Wi-Fi, Local Network access is allowed on
              iPhone, and the network doesn't isolate clients. Try a phone hotspot.
            </Text>
          )}
          {info.peers.map((p) => {
            const shared = p.tags.filter((t) => myTags.has(t)).length;
            return (
              <Row
                key={`${p.via ?? 'tcp'}${p.deviceId}`}
                k={short(p.deviceId)}
                v={`${(p.via ?? 'tcp') === 'mpc' ? 'peer-to-peer' : `${p.host}:${p.port}`} · ${shared} shared album${shared === 1 ? '' : 's'}${shared === 0 ? ' (not in the same album)' : ''}`}
                bad={shared === 0}
              />
            );
          })}
        </Section>

        <Section title={`Connected (${info.sessions.length})`}>
          {info.sessions.length === 0 && (
            <Text style={type.caption}>{info.pendingDials > 0 ? `Connecting (${info.pendingDials})…` : 'No open connections.'}</Text>
          )}
          {info.sessions.map((s) => (
            <Row key={`${s.peerId}${s.albumId}`} k={short(s.peerId)} v={`album ${short(s.albumId)}`} />
          ))}
        </Section>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Share report" onPress={() => Share.share({ message: report() })} style={{ flex: 1 }} />
          {Platform.OS === 'ios' && (
            <Button title="Check permission" kind="secondary" onPress={() => void checkLocalNetwork()} style={{ flex: 1 }} />
          )}
        </View>

        <Section title="Log">
          <Text selectable style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 11, color: colors.text }}>
            {diag.lines().slice(-120).join('\n') || 'Nothing logged yet.'}
          </Text>
        </Section>
      </ScrollView>
    </View>
  );
}

function Section(props: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[type.body, { fontWeight: '700' }]}>{props.title}</Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 10, padding: 12, gap: 6 }}>{props.children}</View>
    </View>
  );
}

function Row(props: { k: string; v: string; bad?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text style={[type.caption, { width: 110 }]} numberOfLines={1}>
        {props.k}
      </Text>
      <Text style={{ flex: 1, fontSize: 14, color: props.bad ? colors.negative : colors.text }}>{props.v}</Text>
    </View>
  );
}
