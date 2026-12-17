import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import type { SyncEngine } from '../core';
import type { FileStore } from '../rn/fileStore';
import { Button, Divider, Header, ListRow, Section } from './components';
import type { Nav } from './nav';
import { bytes } from './SyncProgress';
import { space, type, ui } from './theme';
import { useToast } from './toast';
import { useEngineVersion } from './useEngine';

/** Space used per trip, plus temporary files. */
export function StorageScreen(props: { engine: SyncEngine; store: FileStore; nav: Nav }) {
  const { engine, store, nav } = props;
  const version = useEngineVersion(engine);
  const toast = useToast();
  const trips = engine.getAlbums();
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [cache, setCache] = useState(0);

  useEffect(() => {
    let alive = true;
    void Promise.all(trips.map(async (t) => [t.id, await engine.storageUsage(t.id).then((u) => u.thumbBytes + u.fullBytes, () => 0)] as const)).then(
      (entries) => alive && setSizes(Object.fromEntries(entries)),
    );
    setCache(store.cacheSize());
    return () => {
      alive = false;
    };
  }, [engine, store, version, trips.length]);

  const total = Object.values(sizes).reduce((a, b) => a + b, 0);

  const clearCache = () =>
    Alert.alert('Clear temporary files?', 'Removes leftover copies from adding photos. Your trips are not touched.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        onPress: () => {
          const freed = store.clearCache();
          setCache(store.cacheSize());
          toast(`Freed ${bytes(freed)}`);
        },
      },
    ]);

  return (
    <View style={ui.screen}>
      <Header title="Storage" onBack={nav.pop} />
      <ScrollView contentContainerStyle={{ paddingVertical: space.lg, gap: space.xl }}>
        <View style={[ui.card, { marginHorizontal: space.lg, gap: 4 }]}>
          <Text style={type.caption}>TripMesh uses</Text>
          <Text style={type.title}>{bytes(total + cache)}</Text>
          <Text style={type.caption}>Each person chooses what to keep. Removing things here never affects others.</Text>
        </View>
        <Section title="Trips">
          <View>
            {trips.length === 0 ? <Text style={[type.caption, { paddingHorizontal: space.lg }]}>No trips on this phone.</Text> : null}
            {trips.map((t, i) => (
              <React.Fragment key={t.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  icon="airplane-outline"
                  title={t.name}
                  right={<Text style={type.caption}>{sizes[t.id] !== undefined ? bytes(sizes[t.id]) : '…'}</Text>}
                  chevron
                  onPress={() => nav.push({ name: 'tripStorage', tripId: t.id })}
                />
              </React.Fragment>
            ))}
          </View>
        </Section>
        <Section title="Temporary files">
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.md }}>
            <Text style={[type.body, { flex: 1 }]}>{bytes(cache)}</Text>
            <Button title="Clear" kind="secondary" small onPress={clearCache} disabled={cache === 0} />
          </View>
        </Section>
      </ScrollView>
    </View>
  );
}
