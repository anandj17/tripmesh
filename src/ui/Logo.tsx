import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors, gradient } from './theme';
import { useSvgId } from './svgId';

/**
 * The TripMesh mark: friends' phones as nodes of a mesh, every one linked to "you"
 * (the coral centre) and to their neighbours. Drawn on a 100×100 grid; the app icons in
 * assets/ are rendered from the same geometry (scripts/make-icons.py).
 */
export const MESH = {
  nodes: [
    [50, 21],
    [24, 39],
    [76, 39],
    [31, 73],
    [69, 73],
  ] as const,
  center: [50, 50] as const,
  ring: [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 4],
    [3, 4],
  ] as const,
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function LogoMark(props: { size?: number; animated?: boolean }) {
  const size = props.size ?? 56;
  const bgId = useSvgId('tmBg');
  const pulse = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(props.animated ? 0 : 1)).current;

  useEffect(() => {
    if (!props.animated) return;
    Animated.spring(enter, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: false }),
        Animated.delay(500),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [props.animated, pulse, enter]);

  const [cx, cy] = MESH.center;
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        opacity: enter,
        transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }, { rotate: enter.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '0deg'] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={gradient.from} />
            <Stop offset="1" stopColor={gradient.to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" rx="26" fill={`url(#${bgId})`} />
        {MESH.ring.map(([a, b]) => (
          <Line key={`r${a}${b}`} x1={MESH.nodes[a][0]} y1={MESH.nodes[a][1]} x2={MESH.nodes[b][0]} y2={MESH.nodes[b][1]} stroke="#fff" strokeOpacity={0.45} strokeWidth={3.5} strokeLinecap="round" />
        ))}
        {MESH.nodes.map(([x, y], i) => (
          <Line key={`s${i}`} x1={cx} y1={cy} x2={x} y2={y} stroke="#fff" strokeOpacity={0.8} strokeWidth={3.5} strokeLinecap="round" />
        ))}
        {props.animated ? (
          <AnimatedCircle
            cx={cx}
            cy={cy}
            r={pulse.interpolate({ inputRange: [0, 1], outputRange: [9, 24] })}
            fill={colors.accent}
            fillOpacity={pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] })}
          />
        ) : null}
        {MESH.nodes.map(([x, y], i) => (
          <Circle key={`n${i}`} cx={x} cy={y} r={6.5} fill="#fff" />
        ))}
        <Circle cx={cx} cy={cy} r={9.5} fill={colors.accent} stroke="#fff" strokeWidth={3.5} />
      </Svg>
    </Animated.View>
  );
}

/** "TripMesh" set in two weights: Trip in ink, Mesh in brand teal. */
export function Wordmark(props: { size?: number; light?: boolean }) {
  const size = props.size ?? 28;
  return (
    <Text style={{ fontSize: size, fontWeight: '800', letterSpacing: -size * 0.03, color: props.light ? '#fff' : colors.text }}>
      Trip<Text style={{ color: props.light ? '#B6F0E6' : colors.primary }}>Mesh</Text>
    </Text>
  );
}

export function Logo(props: { size?: number; animated?: boolean }) {
  const size = props.size ?? 40;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }}>
      <LogoMark size={size} animated={props.animated} />
      <Wordmark size={size * 0.62} />
    </View>
  );
}
