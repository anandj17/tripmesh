import React from 'react';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';
import { useSvgId } from '../svgId';

/** Small illustrations for empty states, drawn on a 200×150 grid. */
export type SpotKind = 'trips' | 'photos' | 'wallet';

export function Spot(props: { kind: SpotKind; width?: number }) {
  const w = props.width ?? 200;
  const Art = SPOT_ART[props.kind];
  return (
    <Svg width={w} height={(w * 150) / 200} viewBox="0 0 200 150">
      <Art />
    </Svg>
  );
}

const TEAL = colors.primary;
const CORAL = colors.accent;

function Backdrop(props: { color: string }) {
  return (
    <G>
      <Circle cx={100} cy={78} r={64} fill={props.color} />
      <Circle cx={30} cy={36} r={4} fill={props.color} />
      <Circle cx={174} cy={30} r={6} fill={props.color} />
      <Circle cx={168} cy={128} r={3.5} fill={props.color} />
    </G>
  );
}

/** A folded map with a dashed route between two pins and a paper plane on its way. */
function Trips() {
  return (
    <G>
      <Backdrop color={colors.primarySoft} />
      <Path d="M28 48 L74 36 L124 50 L172 38 L172 114 L124 126 L74 112 L28 124 Z" fill="#0B3B3A" opacity={0.08} transform="translate(3 5)" />
      <Path d="M28 48 L74 36 L74 112 L28 124 Z" fill="#FFFFFF" />
      <Path d="M74 36 L124 50 L124 126 L74 112 Z" fill="#EEF5F4" />
      <Path d="M124 50 L172 38 L172 114 L124 126 Z" fill="#FFFFFF" />
      {/* land and water on the map */}
      <Path d="M34 70 Q50 58 66 66 Q72 80 58 88 Q40 92 34 82 Z" fill="#BFE6D8" />
      <Path d="M132 62 Q150 52 166 60 L166 82 Q150 90 136 82 Z" fill="#BFE6D8" />
      <Path d="M86 92 Q100 84 114 94 Q112 108 96 106 Q84 104 86 92 Z" fill="#CDEBF7" />
      {/* route */}
      <Path d="M52 102 Q70 70 100 78 Q130 86 146 62" stroke={CORAL} strokeWidth={3} fill="none" strokeDasharray="6 6" strokeLinecap="round" />
      {/* pins */}
      <G>
        <Path d="M52 104 C44 94 42 88 42 84 A10 10 0 0 1 62 84 C62 88 60 94 52 104 Z" fill={TEAL} />
        <Circle cx={52} cy={84} r={4} fill="#fff" />
      </G>
      <G>
        <Path d="M146 64 C137 53 135 46 135 42 A11 11 0 0 1 157 42 C157 46 155 53 146 64 Z" fill={CORAL} />
        <Circle cx={146} cy={42} r={4.5} fill="#fff" />
      </G>
      {/* paper plane */}
      <G transform="translate(84 22) rotate(12)">
        <Path d="M0 12 L34 0 L22 26 Z" fill="#fff" stroke={TEAL} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M34 0 L14 16 L22 26" fill="none" stroke={TEAL} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M14 16 L12 24 L18 21" fill={TEAL} />
      </G>
      <Path d="M58 34 q10 -8 22 -6" stroke={TEAL} strokeWidth={2} fill="none" strokeDasharray="2 5" strokeLinecap="round" />
    </G>
  );
}

/** Two polaroids from the trip: mountains behind, a beach in front. */
function Photos() {
  const ph1 = useSvgId('spotPh');
  const ph2 = useSvgId('spotPh');
  return (
    <G>
      <Backdrop color={colors.primarySoft} />
      <Defs>
        <ClipPath id={ph1}>
          <Rect x={46} y={38} width={60} height={50} />
        </ClipPath>
        <ClipPath id={ph2}>
          <Rect x={94} y={50} width={62} height={52} />
        </ClipPath>
      </Defs>
      <G transform="rotate(-10 76 70)">
        <Rect x={40} y={32} width={72} height={78} rx={3} fill="#0B3B3A" opacity={0.08} transform="translate(3 4)" />
        <Rect x={40} y={32} width={72} height={78} rx={3} fill="#fff" />
        <G clipPath={`url(#${ph1})`}>
          <Rect x={46} y={38} width={60} height={50} fill="#9AD6EE" />
          <Circle cx={92} cy={50} r={6} fill="#FFD36E" />
          <Path d="M46 80 L64 56 L78 72 L88 62 L106 82 L106 88 L46 88 Z" fill="#4E8799" />
          <Path d="M64 56 L59 62 L64 61 L69 63 Z" fill="#fff" />
          <Path d="M46 84 Q76 74 106 84 L106 88 L46 88 Z" fill="#1F6B63" />
        </G>
      </G>
      <G transform="rotate(8 125 80)">
        <Rect x={88} y={44} width={74} height={80} rx={3} fill="#0B3B3A" opacity={0.1} transform="translate(3 4)" />
        <Rect x={88} y={44} width={74} height={80} rx={3} fill="#fff" />
        <G clipPath={`url(#${ph2})`}>
          <Rect x={94} y={50} width={62} height={52} fill="#7FD0EE" />
          <Circle cx={138} cy={74} r={9} fill="#FFB36B" />
          <Rect x={94} y={76} width={62} height={14} fill="#1BA9D6" />
          <Path d="M94 90 Q125 84 156 90 L156 102 L94 102 Z" fill="#F9D9A8" />
          <Path d="M106 96 Q104 82 112 70" stroke="#8B5E3C" strokeWidth={2.5} fill="none" strokeLinecap="round" />
          <Path d="M112 70 Q102 64 96 70 Q104 68 112 70 Z M112 70 Q122 62 128 68 Q120 67 112 70 Z" fill="#178A4C" />
        </G>
        <Rect x={100} y={108} width={34} height={4} rx={2} fill={colors.surfaceAlt} />
      </G>
      {/* sparkle */}
      <Path d="M164 34 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 Z" fill={CORAL} />
      <Path d="M36 112 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill={TEAL} opacity={0.6} />
    </G>
  );
}

/** A wallet with coins and a receipt: shared costs. */
function Wallet() {
  return (
    <G>
      <Backdrop color={colors.accentSoft} />
      {/* receipt */}
      <G transform="rotate(-8 78 60)">
        <Path d="M56 20 H100 V92 l-5.5 -5 l-5.5 5 l-5.5 -5 l-5.5 5 l-5.5 -5 l-5.5 5 l-5.5 -5 l-5.5 5 Z" fill="#fff" stroke={colors.border} strokeWidth={1.5} />
        <Rect x={64} y={32} width={28} height={4} rx={2} fill={colors.surfaceAlt} />
        <Rect x={64} y={44} width={20} height={4} rx={2} fill={colors.surfaceAlt} />
        <Rect x={64} y={56} width={24} height={4} rx={2} fill={colors.surfaceAlt} />
        <Rect x={64} y={70} width={28} height={5} rx={2.5} fill={CORAL} opacity={0.7} />
      </G>
      {/* wallet */}
      <Rect x={58} y={60} width={92} height={62} rx={12} fill="#0B3B3A" opacity={0.08} transform="translate(3 5)" />
      <Rect x={58} y={60} width={92} height={62} rx={12} fill={TEAL} />
      <Path d="M58 74 Q58 60 72 60 H138 Q150 60 150 72 V76 H58 Z" fill={colors.primaryDark} />
      <Rect x={118} y={82} width={38} height={24} rx={8} fill={colors.primaryBright} />
      <Circle cx={130} cy={94} r={5} fill="#fff" />
      {/* coins */}
      <G>
        <Circle cx={160} cy={110} r={14} fill="#E9A31B" />
        <Circle cx={160} cy={108} r={14} fill="#FFC93C" />
        <Circle cx={160} cy={108} r={9} fill="none" stroke="#E9A31B" strokeWidth={2} />
        <Circle cx={176} cy={92} r={10} fill="#E9A31B" />
        <Circle cx={176} cy={90} r={10} fill="#FFC93C" />
      </G>
    </G>
  );
}

const SPOT_ART: Record<SpotKind, React.ComponentType> = { trips: Trips, photos: Photos, wallet: Wallet };
