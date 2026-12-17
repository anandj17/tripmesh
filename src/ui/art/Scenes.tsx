import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSvgId } from '../svgId';

/**
 * Illustrated travel scenes used as "photos" for trips: trip cards, the trip header and the
 * onboarding hero. Each is drawn on a 400×200 grid and covers whatever box it is given
 * (cropped from the centre, like a photo). Clouds drift and stars twinkle on a separate layer
 * driven natively, so scenes stay cheap in lists.
 */
export type SceneKind = 'beach' | 'mountains' | 'city' | 'desert' | 'forest' | 'night';

export const SCENES: SceneKind[] = ['beach', 'mountains', 'city', 'desert', 'forest', 'night'];

const KEYWORDS: [SceneKind, RegExp][] = [
  ['beach', /beach|goa|bali|maldiv|island|coast|sea|ocean|phuket|andaman|gokarna|pondi|varkala|lakshadweep|hawaii|thailand|krabi|cruise/i],
  ['mountains', /manali|himalay|trek|ladakh|leh|shimla|spiti|kashmir|alps|hill|mountain|everest|nepal|switzerland|ski|snow|kasol|mussoorie|darjeeling|sikkim|uttarakhand|rishikesh|kedar/i],
  ['desert', /desert|rajasthan|jaisalmer|jodhpur|sahara|egypt|safari|dune|udaipur|bikaner|kutch|oman/i],
  ['forest', /forest|jungle|kerala|coorg|munnar|wayanad|lake|meghalaya|national park|waterfall|valley|chikmagalur|ooty|kodai/i],
  ['night', /camp|night|stars|road ?trip|bonfire|weekend/i],
  ['city', /city|paris|london|dubai|york|nyc|tokyo|mumbai|delhi|bangalore|bengaluru|singapore|rome|berlin|europe|hong ?kong|seoul|vegas|amsterdam|barcelona/i],
];

/** A scene that fits the trip's name ("Goa 2026" → beach), else a stable pick from its id. */
export function sceneFor(name: string, id: string): SceneKind {
  for (const [kind, re] of KEYWORDS) if (re.test(name)) return kind;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return SCENES[h % SCENES.length];
}

/** Measures its box, so the SVG is sized in points (percentages misbehave on iOS). */
function useBox(): [{ width: number; height: number }, (e: { nativeEvent: { layout: { width: number; height: number } } }) => void] {
  const [box, setBox] = useState({ width: 0, height: 0 });
  return [box, (e) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((b) => (b.width === width && b.height === height ? b : { width, height }));
  }];
}

function loop(v: Animated.Value, ms: number, delay = 0) {
  return Animated.loop(
    Animated.sequence([
      Animated.delay(delay),
      Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]),
  );
}

export function TravelScene(props: { kind: SceneKind; animated?: boolean; style?: StyleProp<ViewStyle> }) {
  const [box, onLayout] = useBox();
  const id = useSvgId('sc');
  const drift = useRef(new Animated.Value(0)).current;
  const twinkle = useRef(new Animated.Value(0)).current;
  const night = props.kind === 'night';

  useEffect(() => {
    if (!props.animated) return;
    const a = loop(drift, 7000);
    const b = loop(twinkle, 1500, 300);
    a.start();
    if (night) b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [props.animated, night, drift, twinkle]);

  const Body = BODIES[props.kind];
  const svgProps = { width: box.width, height: box.height, viewBox: '0 0 400 200', preserveAspectRatio: 'xMidYMid slice' as const };
  return (
    <View style={[StyleSheet.absoluteFill, props.style]} onLayout={onLayout} pointerEvents="none">
      {box.width > 0 ? (
        <>
          <Svg {...svgProps}>
            <Body id={id} />
          </Svg>
          {night ? (
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }]}>
              <Svg {...svgProps}>
                {STARS.map(([x, y, r], i) => (
                  <Circle key={i} cx={x} cy={y} r={r} fill="#fff" />
                ))}
              </Svg>
            </Animated.View>
          ) : (
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-box.width * 0.04, box.width * 0.04] }) }] }]}>
              <Svg {...svgProps}>
                <Cloud x={CLOUD_POS[props.kind][0]} y={CLOUD_POS[props.kind][1]} s={1} />
                <Cloud x={CLOUD_POS[props.kind][2]} y={CLOUD_POS[props.kind][3]} s={0.7} />
              </Svg>
            </Animated.View>
          )}
        </>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ pieces

const CLOUD_POS: Record<SceneKind, [number, number, number, number]> = {
  beach: [120, 42, 210, 62],
  mountains: [80, 40, 200, 28],
  city: [90, 36, 330, 52],
  desert: [250, 40, 340, 64],
  forest: [110, 38, 300, 30],
  night: [0, 0, 0, 0],
};

function Cloud(props: { x: number; y: number; s: number }) {
  const { x, y, s } = props;
  return (
    <G opacity={0.92}>
      <Ellipse cx={x} cy={y} rx={30 * s} ry={9 * s} fill="#fff" />
      <Ellipse cx={x - 12 * s} cy={y - 7 * s} rx={15 * s} ry={10 * s} fill="#fff" />
      <Ellipse cx={x + 10 * s} cy={y - 9 * s} rx={17 * s} ry={12 * s} fill="#fff" />
    </G>
  );
}

const STARS: [number, number, number][] = [
  [30, 24, 1.3], [72, 50, 1], [110, 18, 1.6], [150, 44, 1], [190, 22, 1.2], [232, 58, 0.9], [262, 16, 1.4],
  [372, 26, 1.2], [352, 80, 1], [60, 86, 0.9], [130, 76, 1.1], [205, 84, 0.8], [392, 60, 1], [12, 60, 1],
];

function Sky(props: { id: string; top: string; bottom: string; mid?: string }) {
  return (
    <>
      <Defs>
        <LinearGradient id={`${props.id}s`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={props.top} />
          <Stop offset="0.55" stopColor={props.mid ?? props.bottom} />
          <Stop offset="1" stopColor={props.bottom} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="400" height="200" fill={`url(#${props.id}s)`} />
    </>
  );
}

function Sun(props: { x: number; y: number; r: number; color: string }) {
  return (
    <G>
      <Circle cx={props.x} cy={props.y} r={props.r * 1.7} fill={props.color} opacity={0.18} />
      <Circle cx={props.x} cy={props.y} r={props.r * 1.3} fill={props.color} opacity={0.28} />
      <Circle cx={props.x} cy={props.y} r={props.r} fill={props.color} />
    </G>
  );
}

function Pine(props: { x: number; y: number; h: number; color: string }) {
  const { x, y, h, color } = props;
  const w = h * 0.55;
  return (
    <G>
      <Rect x={x - h * 0.04} y={y - h * 0.12} width={h * 0.08} height={h * 0.14} fill="#4A3426" />
      <Path d={`M${x} ${y - h} L${x - w * 0.36} ${y - h * 0.55} L${x + w * 0.36} ${y - h * 0.55} Z`} fill={color} />
      <Path d={`M${x} ${y - h * 0.78} L${x - w * 0.5} ${y - h * 0.1} L${x + w * 0.5} ${y - h * 0.1} Z`} fill={color} />
    </G>
  );
}

function Birds(props: { x: number; y: number; color: string }) {
  const { x, y, color } = props;
  const bird = (bx: number, by: number, s: number) => `M${bx - 6 * s} ${by} Q${bx - 3 * s} ${by - 4 * s} ${bx} ${by} Q${bx + 3 * s} ${by - 4 * s} ${bx + 6 * s} ${by}`;
  return <Path d={`${bird(x, y, 1)} ${bird(x + 18, y - 8, 0.8)} ${bird(x + 32, y + 2, 0.65)}`} stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round" />;
}

// ------------------------------------------------------------------ scenes

function Beach({ id }: { id: string }) {
  return (
    <G>
      <Sky id={id} top="#5CC8F0" mid="#A8E2F4" bottom="#FFE3B3" />
      <Sun x={300} y={112} r={30} color="#FFB36B" />
      <Defs>
        <LinearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#1BA9D6" />
          <Stop offset="1" stopColor="#0B6E9C" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="118" width="400" height="60" fill={`url(#${id}w)`} />
      <Path d="M250 124 h100 M268 131 h64 M286 138 h30" stroke="#FFD7A8" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
      <Path d="M20 134 q10 -4 20 0 t20 0 M150 146 q10 -4 20 0 t20 0 t20 0 M60 156 q10 -4 20 0 t20 0" stroke="#fff" strokeWidth={1.8} fill="none" opacity={0.55} strokeLinecap="round" />
      {/* sailboat */}
      <Path d="M196 122 L218 122 L214 128 L200 128 Z" fill="#fff" />
      <Path d="M207 120 L207 96 L221 118 Z" fill="#FFF7ED" />
      <Path d="M205 120 L205 102 L195 118 Z" fill="#F26B3A" />
      {/* sand */}
      <Path d="M0 166 Q90 150 190 162 T400 156 V200 H0 Z" fill="#F9D9A8" />
      <Path d="M0 186 Q140 172 400 188 V200 H0 Z" fill="#F2C384" />
      {/* palm */}
      <Path d="M70 186 Q62 140 92 96" stroke="#8B5E3C" strokeWidth={7} fill="none" strokeLinecap="round" />
      <Path d="M70 186 Q62 140 92 96" stroke="#A97448" strokeWidth={7} fill="none" strokeLinecap="round" strokeDasharray="3 7" />
      <G fill="#178A4C">
        <Path d="M92 96 Q62 76 34 96 Q64 88 92 96 Z" />
        <Path d="M92 96 Q120 72 150 88 Q118 86 92 96 Z" />
        <Path d="M92 96 Q78 66 92 50 Q92 74 92 96 Z" />
      </G>
      <G fill="#22A85E">
        <Path d="M92 96 Q66 92 50 122 Q70 102 92 96 Z" />
        <Path d="M92 96 Q122 96 132 126 Q114 104 92 96 Z" />
        <Path d="M92 96 Q104 66 128 62 Q106 78 92 96 Z" />
      </G>
      <Circle cx={88} cy={100} r={3.5} fill="#6B4226" />
      <Circle cx={95} cy={102} r={3.5} fill="#5A3720" />
      {/* towel + umbrella */}
      <Path d="M300 182 l40 -6 l6 10 l-40 6 Z" fill="#F26B3A" />
      <Path d="M306 181 l40 -6" stroke="#fff" strokeWidth={2} />
      <Path d="M328 178 L336 136" stroke="#5B4636" strokeWidth={2} />
      <Path d="M306 140 Q336 116 366 132 Z" fill="#0F766E" />
      <Path d="M321 133 Q336 118 351 130 Z" fill="#fff" opacity={0.9} />
    </G>
  );
}

function Mountains({ id }: { id: string }) {
  return (
    <G>
      <Sky id={id} top="#7CC4E8" mid="#C4E6F5" bottom="#F1FAFD" />
      <Sun x={318} y={58} r={20} color="#FFD36E" />
      <Birds x={220} y={48} color="#2E4756" />
      <Path d="M0 128 L46 92 L84 112 L148 56 L196 102 L246 70 L304 108 L356 78 L400 98 V200 H0 Z" fill="#A9C9DA" />
      <Path d="M0 152 L68 94 L118 134 L180 80 L238 138 L298 98 L360 146 L400 122 V200 H0 Z" fill="#4E8799" />
      <G fill="#fff">
        <Path d="M68 94 L56 105 L63 103 L68 109 L73 103 L81 106 Z" />
        <Path d="M180 80 L166 93 L174 91 L180 98 L186 91 L195 94 Z" />
        <Path d="M298 98 L286 108 L293 107 L298 112 L303 106 L310 109 Z" />
        <Path d="M148 56 L140 64 L146 63 L150 67 L153 62 L157 64 Z" opacity={0.85} />
      </G>
      <Path d="M0 176 Q90 144 200 168 T400 160 V200 H0 Z" fill="#1F6B63" />
      <Path d="M0 192 Q160 172 400 190 V200 H0 Z" fill="#164F49" />
      {[[22, 178, 30], [44, 174, 38], [64, 180, 26], [300, 172, 34], [322, 168, 42], [346, 174, 30], [372, 170, 36]].map(([x, y, h], i) => (
        <Pine key={i} x={x} y={y} h={h} color={i % 2 ? '#0F4740' : '#135A50'} />
      ))}
      {/* trail */}
      <Path d="M140 200 Q170 184 196 182 Q228 180 240 170" stroke="#F3E3C3" strokeWidth={3} fill="none" strokeDasharray="5 5" strokeLinecap="round" />
    </G>
  );
}

const CITY_BACK: [number, number, number][] = [[0, 96, 34], [30, 80, 26], [54, 104, 30], [86, 70, 22], [106, 92, 36], [144, 60, 24], [166, 86, 30], [198, 100, 28], [228, 74, 24], [252, 90, 34], [288, 66, 26], [316, 96, 30], [348, 80, 28], [376, 100, 24]];
const CITY_FRONT: [number, number, number][] = [[-4, 124, 40], [38, 110, 30], [70, 134, 26], [98, 100, 34], [134, 128, 30], [166, 116, 24], [194, 92, 36], [232, 126, 30], [264, 108, 28], [294, 132, 34], [330, 104, 30], [362, 122, 42]];

function City({ id }: { id: string }) {
  return (
    <G>
      <Sky id={id} top="#F7A4B8" mid="#FFC59A" bottom="#FFE8B8" />
      <Sun x={210} y={110} r={38} color="#FF9F5A" />
      <Birds x={92} y={44} color="#7A4A5A" />
      {CITY_BACK.map(([x, y, w], i) => (
        <Rect key={`b${i}`} x={x} y={y} width={w} height={200 - y} fill="#C98AA0" opacity={0.7} />
      ))}
      <Path d="M150 60 L156 30 L162 60 Z" fill="#C98AA0" opacity={0.7} />
      {CITY_FRONT.map(([x, y, w], i) => (
        <G key={`f${i}`}>
          <Rect x={x} y={y} width={w} height={200 - y} fill={i % 2 ? '#3B3552' : '#463E5E'} />
          {Array.from({ length: Math.floor((190 - y) / 12) }).map((_, r) =>
            Array.from({ length: Math.floor((w - 6) / 9) }).map((__, c) =>
              (r * 7 + c * 3 + i) % 3 === 0 ? <Rect key={`${r}-${c}`} x={x + 5 + c * 9} y={y + 7 + r * 12} width={4} height={5} fill="#FFD98A" /> : null,
            ),
          )}
        </G>
      ))}
      <Rect x="0" y="188" width="400" height="12" fill="#2A2540" />
    </G>
  );
}

function Desert({ id }: { id: string }) {
  return (
    <G>
      <Sky id={id} top="#FFB27A" mid="#FFD9A0" bottom="#FFF3DA" />
      <Sun x={112} y={86} r={30} color="#FF8A4C" />
      <Birds x={196} y={62} color="#8A4B2A" />
      <Path d="M0 124 Q70 104 150 122 T300 116 T400 120 V200 H0 Z" fill="#F7C978" />
      {/* fort / palace silhouette */}
      <G fill="#D9975A">
        <Rect x="270" y="96" width="70" height="26" />
        <Rect x="262" y="86" width="14" height="36" />
        <Rect x="334" y="86" width="14" height="36" />
        <Path d="M290 96 Q305 76 320 96 Z" />
        <Circle cx={269} cy={84} r={6} />
        <Circle cx={341} cy={84} r={6} />
      </G>
      <Path d="M0 150 Q90 120 190 146 T400 138 V200 H0 Z" fill="#EFA94E" />
      <Path d="M0 178 Q120 150 250 172 T400 168 V200 H0 Z" fill="#DB8B36" />
      {/* camels */}
      <G fill="#6B3E1F">
        <Path d="M120 144 q4 -10 12 -6 q6 -8 12 0 q6 0 8 -8 l4 0 l-2 10 q-2 6 -8 6 l0 10 l-2 0 l0 -8 l-14 0 l0 8 l-2 0 l0 -10 q-8 0 -8 -2 Z" />
        <Path d="M160 140 q3 -8 9 -5 q5 -6 9 0 q5 0 6 -6 l3 0 l-1 8 q-2 5 -6 5 l0 8 l-2 0 l0 -6 l-11 0 l0 6 l-2 0 l0 -8 q-6 0 -6 -2 Z" opacity={0.85} />
      </G>
      {/* cactus */}
      <G fill="#4F7A28">
        <Rect x="44" y="148" width="10" height="40" rx="5" />
        <Rect x="32" y="158" width="8" height="18" rx="4" />
        <Rect x="32" y="170" width="16" height="7" rx="3.5" />
        <Rect x="58" y="152" width="8" height="16" rx="4" />
        <Rect x="50" y="162" width="16" height="7" rx="3.5" />
      </G>
    </G>
  );
}

function Forest({ id }: { id: string }) {
  return (
    <G>
      <Sky id={id} top="#8EDBD2" mid="#C8F0E4" bottom="#F0FBF4" />
      <Sun x={86} y={60} r={18} color="#FFE07A" />
      <Path d="M0 118 Q80 80 170 108 T340 96 T400 104 V200 H0 Z" fill="#8CCFA4" />
      <Path d="M0 130 Q100 104 210 126 T400 118 V200 H0 Z" fill="#4FAF7E" />
      {/* lake with reflections */}
      <Path d="M0 150 Q200 136 400 150 V200 H0 Z" fill="#3BAFD9" />
      <Path d="M40 162 h60 M150 170 h90 M280 160 h70 M90 182 h50 M220 186 h80" stroke="#fff" strokeWidth={2} opacity={0.5} strokeLinecap="round" />
      {[[12, 150, 44], [36, 152, 58], [60, 150, 40], [330, 150, 50], [356, 152, 64], [384, 150, 46], [140, 136, 28], [160, 134, 34], [250, 132, 30]].map(([x, y, h], i) => (
        <Pine key={i} x={x} y={y} h={h} color={i % 2 ? '#14532D' : '#166B3A'} />
      ))}
      {/* canoe */}
      <Path d="M180 166 Q206 176 232 166 Z" fill="#F26B3A" />
      <Path d="M200 166 L212 154" stroke="#5B4636" strokeWidth={2} strokeLinecap="round" />
      <Circle cx={204} cy={160} r={3.5} fill="#0F766E" />
    </G>
  );
}

function Night({ id }: { id: string }) {
  return (
    <G>
      <Sky id={id} top="#141A46" mid="#2C2F7A" bottom="#5B4DA8" />
      <Circle cx={322} cy={48} r={30} fill="#FFF1C9" opacity={0.08} />
      <Path d="M323.4 28 A20 20 0 1 1 305 58.6 A18 18 0 0 0 323.4 28 Z" fill="#FFF1C9" />
      <Path d="M0 140 Q80 104 170 132 T340 120 T400 126 V200 H0 Z" fill="#2B2668" />
      <Path d="M0 166 Q110 140 230 160 T400 156 V200 H0 Z" fill="#1A1745" />
      {[[30, 168, 40], [52, 166, 52], [74, 170, 34], [340, 160, 46], [364, 162, 58], [388, 164, 40]].map(([x, y, h], i) => (
        <Pine key={i} x={x} y={y} h={h} color="#100E30" />
      ))}
      {/* campfire glow, tent */}
      <Circle cx={240} cy={176} r={30} fill="#FF9F5A" opacity={0.18} />
      <Circle cx={240} cy={176} r={16} fill="#FFB36B" opacity={0.3} />
      <Path d="M150 182 L186 132 L222 182 Z" fill="#F26B3A" />
      <Path d="M186 132 L176 182 L196 182 Z" fill="#FFC58A" />
      <Path d="M232 182 l16 -6 M232 176 l16 6" stroke="#6B4226" strokeWidth={3} strokeLinecap="round" />
      <Path d="M240 176 Q234 166 240 156 Q246 166 240 176 Z" fill="#FFB020" />
      <Path d="M240 176 Q237 170 240 164 Q243 170 240 176 Z" fill="#FFF1A8" />
    </G>
  );
}

const BODIES: Record<SceneKind, React.ComponentType<{ id: string }>> = {
  beach: Beach,
  mountains: Mountains,
  city: City,
  desert: Desert,
  forest: Forest,
  night: Night,
};

/** A scene as plain SVG content (no animation), for drawing into another <Svg> at 400×200. */
export function SceneArt(props: { kind: SceneKind; id: string }) {
  const Body = BODIES[props.kind];
  const c = CLOUD_POS[props.kind];
  return (
    <G>
      <Body id={props.id} />
      {props.kind === 'night' ? (
        STARS.map(([x, y, r], i) => <Circle key={i} cx={x} cy={y} r={r} fill="#fff" />)
      ) : (
        <>
          <Cloud x={c[0]} y={c[1]} s={1} />
          <Cloud x={c[2]} y={c[3]} s={0.7} />
        </>
      )}
    </G>
  );
}

/** Vertical scrim so white text stays readable over a scene. */
export function Scrim(props: { from?: number; to?: number; color?: string }) {
  const id = useSvgId('scrim');
  const [box, onLayout] = useBox();
  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {box.width > 0 ? (
        <Svg width={box.width} height={box.height}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={props.color ?? '#06161A'} stopOpacity={props.from ?? 0} />
              <Stop offset="1" stopColor={props.color ?? '#06161A'} stopOpacity={props.to ?? 0.65} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={box.width} height={box.height} fill={`url(#${id})`} />
        </Svg>
      ) : null}
    </View>
  );
}
