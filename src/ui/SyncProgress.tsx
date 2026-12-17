import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SyncEngine } from '../core';
import { colors, radius, space, type } from './theme';
import { useEngineVersion } from './useEngine';

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** Download rate from the engine's byte counter, sampled every second. */
function useRate(engine: SyncEngine, tripId: string): number {
  const [rate, setRate] = useState(0);
  const last = useRef<{ t: number; b: number } | null>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const b = engine.getProgress(tripId).bytesIn;
      const t = Date.now();
      if (last.current) {
        const r = ((b - last.current.b) * 1000) / Math.max(1, t - last.current.t);
        setRate((prev) => (r === 0 ? 0 : prev ? prev * 0.5 + r * 0.5 : r));
      }
      last.current = { t, b };
    }, 1000);
    return () => clearInterval(timer);
  }, [engine, tripId]);
  return rate;
}

/** A slim progress panel; hidden when there's nothing to say. */
export function SyncProgress(props: { engine: SyncEngine; tripId: string }) {
  const { engine, tripId } = props;
  useEngineVersion(engine, tripId);
  const rate = useRate(engine, tripId);
  const p = engine.getProgress(tripId);
  const active = p.downloading.length > 0;
  const wantedTotal = p.photos - p.fullSkipped;

  let title: string | null = null;
  let detail: string | null = null;
  let fraction: number | null = null;
  let icon: React.ComponentProps<typeof Ionicons>['name'] = 'cloud-download-outline';

  if (active && p.thumbsMissing > 0) {
    title = 'Getting previews';
    fraction = (p.photos - p.thumbsMissing) / Math.max(1, p.photos);
    detail = `${p.photos - p.thumbsMissing} of ${p.photos}`;
  } else if (active) {
    title = 'Getting full-size photos';
    fraction = (wantedTotal - p.fullMissing) / Math.max(1, wantedTotal);
    const cur = p.downloading.find((d) => d.kind === 'full');
    const file = cur?.total ? ` · this photo ${bytes(cur.received)} of ${bytes(cur.total)}` : '';
    detail = `${wantedTotal - p.fullMissing} of ${wantedTotal}${rate > 1024 ? ` · ${bytes(rate)}/s` : ''}${file}`;
  } else if (p.uploading > 0) {
    title = 'Sending photos to others';
    icon = 'cloud-upload-outline';
    detail = 'Keep TripMesh open until it finishes';
  } else if (p.fullMissing > 0 || p.thumbsMissing > 0) {
    const n = Math.max(p.fullMissing, p.thumbsMissing);
    title = `${n} photo${n === 1 ? '' : 's'} waiting`;
    icon = 'time-outline';
    detail = 'They download when someone who has them is nearby';
  }
  if (!title) return null;

  return (
    <View style={{ marginHorizontal: space.lg, gap: 6, backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Ionicons name={icon} size={16} color={active ? colors.primary : colors.muted} />
        <Text style={[type.body, { fontWeight: '600', flex: 1, fontSize: 14 }]}>{title}</Text>
        {fraction !== null ? <Text style={[type.caption, { fontWeight: '600' }]}>{Math.floor(fraction * 100)}%</Text> : null}
      </View>
      {fraction !== null || p.uploading > 0 ? (
        <Bar fraction={fraction} />
      ) : null}
      {detail ? <Text style={type.caption}>{detail}</Text> : null}
    </View>
  );
}

/** Progress bar that glides to each new value; with no fraction it shows a sliding stripe. */
function Bar(props: { fraction: number | null }) {
  const [width, setWidth] = useState(0);
  const fill = useRef(new Animated.Value(props.fraction ?? 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const indeterminate = props.fraction === null;

  useEffect(() => {
    if (props.fraction !== null) {
      Animated.timing(fill, { toValue: Math.max(0.04, Math.min(1, props.fraction)), duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    }
  }, [props.fraction, fill]);

  useEffect(() => {
    if (!indeterminate) return;
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [indeterminate, sweep]);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' }}>
      {indeterminate ? (
        <Animated.View
          style={{
            width: '35%',
            height: 6,
            borderRadius: 3,
            backgroundColor: colors.primaryBright,
            transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-0.35 * width, width] }) }],
          }}
        />
      ) : (
        <Animated.View
          style={{ width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), height: 6, borderRadius: 3, backgroundColor: colors.primary }}
        />
      )}
    </View>
  );
}
