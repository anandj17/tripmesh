import React from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { GameKind } from '../../core';
import { useSvgId } from '../svgId';

/** Square game illustrations on a 100×100 grid, in the same flat style as the trip scenes. */
export function GameArt(props: { kind: GameKind; size?: number; radius?: number }) {
  const size = props.size ?? 72;
  const clip = useSvgId('gaClip');
  const bg = useSvgId('gaBg');
  const [from, to] = BG[props.kind];
  const Art = ART[props.kind];
  const r = props.radius ?? 22;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id={clip}>
          <Rect x={0} y={0} width={100} height={100} rx={r} />
        </ClipPath>
        <LinearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <G clipPath={`url(#${clip})`}>
        <Rect x={0} y={0} width={100} height={100} fill={`url(#${bg})`} />
        <Art />
      </G>
    </Svg>
  );
}

const BG: Record<GameKind, [string, string]> = {
  mrwhite: ['#A78BFA', '#6D28D9'],
  imposter: ['#67E8F9', '#0E7490'],
  mafia: ['#312E81', '#0F172A'],
  whosephoto: ['#FDBA74', '#EA580C'],
  wherewasthis: ['#5EEAD4', '#0F766E'],
};

const SHADOW = 'rgba(15, 23, 42, 0.18)';

/** A simple person: head and shoulders. */
function Person(props: { x: number; y: number; s?: number; body: string; skin?: string; hair?: string }) {
  const s = props.s ?? 1;
  return (
    <G transform={`translate(${props.x} ${props.y}) scale(${s})`}>
      <Path d="M-15 30 Q-15 8 0 8 Q15 8 15 30 Z" fill={props.body} />
      <Circle cx={0} cy={-2} r={9} fill={props.skin ?? '#FCD9B8'} />
      {props.hair ? <Path d="M-9 -3 Q-9 -13 0 -13 Q9 -13 9 -3 Q5 -8 0 -8 Q-5 -8 -9 -3 Z" fill={props.hair} /> : null}
    </G>
  );
}

function Bubble(props: { x: number; y: number; w: number; fill: string; children?: React.ReactNode }) {
  const { x, y, w } = props;
  return (
    <G>
      <Rect x={x} y={y} width={w} height={16} rx={8} fill={props.fill} />
      <Path d={`M${x + 8} ${y + 15} L${x + 6} ${y + 21} L${x + 13} ${y + 15} Z`} fill={props.fill} />
      {props.children}
    </G>
  );
}

/** Two players with words in their bubbles, and Mr. White in the middle with only a "?". */
function MrWhite() {
  return (
    <G>
      <Circle cx={82} cy={16} r={10} fill="rgba(255,255,255,0.12)" />
      <Circle cx={14} cy={30} r={5} fill="rgba(255,255,255,0.12)" />
      <Ellipse cx={50} cy={96} rx={44} ry={8} fill={SHADOW} />
      <Person x={22} y={70} s={0.9} body="#F59E0B" hair="#7C2D12" />
      <Person x={78} y={70} s={0.9} body="#14B8A6" hair="#1F2937" />
      {/* Mr. White: all white, no face */}
      <G transform="translate(50 64)">
        <Path d="M-17 34 Q-17 8 0 8 Q17 8 17 34 Z" fill="#FFFFFF" />
        <Circle cx={0} cy={-3} r={10.5} fill="#FFFFFF" />
        <Circle cx={-3.5} cy={-4} r={1.6} fill="#6D28D9" />
        <Circle cx={3.5} cy={-4} r={1.6} fill="#6D28D9" />
      </G>
      <Bubble x={6} y={30} w={26} fill="rgba(255,255,255,0.9)">
        <Rect x={11} y={36} width={16} height={3} rx={1.5} fill="#A78BFA" />
      </Bubble>
      <Bubble x={68} y={30} w={26} fill="rgba(255,255,255,0.9)">
        <Rect x={73} y={36} width={16} height={3} rx={1.5} fill="#A78BFA" />
      </Bubble>
      <Circle cx={50} cy={27} r={11} fill="#FDE68A" />
      <SvgText x={50} y={32.5} fontSize={15} fontWeight="bold" fill="#6D28D9" textAnchor="middle">
        ?
      </SvgText>
    </G>
  );
}

/** A spy in hat and shades, peeking from behind a location pin. */
function Imposter() {
  return (
    <G>
      {/* a little map */}
      <Path d="M0 74 Q30 64 50 72 Q72 80 100 70 L100 100 L0 100 Z" fill="rgba(255,255,255,0.18)" />
      <Path d="M8 88 Q30 78 52 86 Q70 92 92 84" stroke="rgba(255,255,255,0.55)" strokeWidth={2.5} strokeDasharray="4 4" fill="none" strokeLinecap="round" />
      {/* pin */}
      <G transform="translate(70 26)">
        <Path d="M0 36 C-12 22 -15 14 -15 9 A15 15 0 0 1 15 9 C15 14 12 22 0 36 Z" fill="#F26B3A" />
        <Circle cx={0} cy={8} r={6} fill="#fff" />
      </G>
      {/* spy */}
      <G transform="translate(38 58)">
        <Path d="M-22 42 Q-22 10 0 10 Q22 10 22 42 Z" fill="#334155" />
        <Path d="M-6 10 L0 24 L6 10 Z" fill="#E2E8F0" />
        <Path d="M0 18 L-3 26 L0 34 L3 26 Z" fill="#DC2626" />
        <Circle cx={0} cy={-4} r={13} fill="#FCD9B8" />
        <Rect x={-12} y={-8} width={10} height={6} rx={3} fill="#0F172A" />
        <Rect x={2} y={-8} width={10} height={6} rx={3} fill="#0F172A" />
        <Rect x={-3} y={-6.5} width={6} height={1.6} fill="#0F172A" />
        {/* hat */}
        <Ellipse cx={0} cy={-14} rx={20} ry={4} fill="#1E293B" />
        <Path d="M-11 -14 Q-11 -28 0 -28 Q11 -28 11 -14 Z" fill="#1E293B" />
        <Rect x={-11} y={-17} width={22} height={3} fill="#F26B3A" />
      </G>
    </G>
  );
}

/** A sleeping village under the moon, with a fedora in the shadows. */
function Mafia() {
  return (
    <G>
      {[
        [14, 14, 1.2],
        [30, 26, 0.8],
        [88, 40, 1],
        [58, 10, 0.9],
        [44, 34, 0.7],
      ].map(([x, y, r], i) => (
        <Circle key={i} cx={x} cy={y} r={r} fill="#E0E7FF" />
      ))}
      <Path d="M72.34 9.11 A13 13 0 1 0 86.38 25.96 A11 11 0 0 1 72.34 9.11 Z" fill="#FDE68A" />
      {/* hills and houses */}
      <Path d="M0 70 Q30 58 60 66 Q82 72 100 62 L100 100 L0 100 Z" fill="#1E1B4B" />
      <G>
        <Rect x={10} y={58} width={20} height={18} fill="#334155" />
        <Path d="M7 59 L20 47 L33 59 Z" fill="#475569" />
        <Rect x={17} y={63} width={6} height={6} fill="#FDE68A" />
      </G>
      <G>
        <Rect x={64} y={56} width={22} height={20} fill="#334155" />
        <Path d="M61 57 L75 44 L89 57 Z" fill="#475569" />
        <Rect x={68} y={62} width={5} height={5} fill="#1E1B4B" />
        <Rect x={77} y={62} width={5} height={5} fill="#FDE68A" />
      </G>
      {/* the fedora and a pair of eyes */}
      <G transform="translate(45 80)">
        <Path d="M-20 20 Q-20 4 0 4 Q20 4 20 20 Z" fill="#0B0A1F" />
        <Circle cx={0} cy={-6} r={10} fill="#0B0A1F" />
        <Ellipse cx={0} cy={-13} rx={16} ry={3.5} fill="#111827" />
        <Path d="M-9 -13 Q-9 -25 0 -25 Q9 -25 9 -13 Z" fill="#111827" />
        <Rect x={-9} y={-16} width={18} height={3} fill="#DC2626" />
        <Ellipse cx={-4} cy={-5} rx={2.2} ry={1.3} fill="#F87171" />
        <Ellipse cx={4} cy={-5} rx={2.2} ry={1.3} fill="#F87171" />
      </G>
    </G>
  );
}

/** A polaroid of the trip with a "who?" badge, and a camera. */
function WhosePhoto() {
  return (
    <G>
      <Circle cx={18} cy={18} r={6} fill="rgba(255,255,255,0.2)" />
      <G transform="rotate(-8 46 54)">
        <Rect x={18} y={22} width={56} height={62} rx={3} fill={SHADOW} transform="translate(2 3)" />
        <Rect x={18} y={22} width={56} height={62} rx={3} fill="#fff" />
        <Rect x={23} y={27} width={46} height={40} fill="#9AD6EE" />
        <Circle cx={58} cy={36} r={5} fill="#FFD36E" />
        <Path d="M23 61 L37 44 L47 55 L54 48 L69 62 L69 67 L23 67 Z" fill="#0F766E" />
        <Path d="M37 44 L33 49 L37 48 L41 50 Z" fill="#fff" />
      </G>
      {/* camera */}
      <G transform="translate(62 62)">
        <Rect x={0} y={4} width={32} height={22} rx={5} fill="#1F2937" />
        <Rect x={7} y={0} width={10} height={6} rx={2} fill="#1F2937" />
        <Circle cx={16} cy={15} r={7.5} fill="#E5E7EB" />
        <Circle cx={16} cy={15} r={4.5} fill="#2563EB" />
        <Circle cx={14.5} cy={13.5} r={1.4} fill="#fff" />
        <Circle cx={27} cy={9} r={1.6} fill="#F87171" />
      </G>
      {/* who? */}
      <Circle cx={76} cy={24} r={13} fill="#fff" />
      <SvgText x={76} y={29.5} fontSize={16} fontWeight="bold" fill="#EA580C" textAnchor="middle">
        ?
      </SvgText>
    </G>
  );
}

/** A magnifying glass bringing a corner of a landscape into focus. */
function WhereWasThis() {
  const lens = useSvgId('gaLens');
  return (
    <G>
      <Defs>
        <ClipPath id={lens}>
          <Circle cx={44} cy={46} r={21} />
        </ClipPath>
      </Defs>
      {/* the faint landscape */}
      <Circle cx={80} cy={20} r={7} fill="rgba(255,255,255,0.35)" />
      <Path d="M0 70 L22 46 L38 60 L56 38 L82 64 L100 52 L100 100 L0 100 Z" fill="rgba(255,255,255,0.22)" />
      <Path d="M0 84 Q30 74 56 82 Q78 88 100 80 L100 100 L0 100 Z" fill="rgba(255,255,255,0.15)" />
      {/* the lens: the same place, up close and in colour */}
      <G clipPath={`url(#${lens})`}>
        <Rect x={20} y={20} width={50} height={50} fill="#BAE6FD" />
        <Circle cx={52} cy={36} r={6} fill="#FFD36E" />
        <Path d="M18 70 L36 44 L46 54 L58 36 L74 62 L74 72 L18 72 Z" fill="#0F766E" />
        <Path d="M58 36 L53 43 L58 42 L63 44 Z" fill="#fff" />
        <Path d="M20 64 Q34 58 46 62 Q58 66 72 60 L72 72 L20 72 Z" fill="#14B8A6" />
      </G>
      <Circle cx={44} cy={46} r={21} fill="none" stroke="#fff" strokeWidth={6} />
      <Path d="M60 62 L82 84" stroke="#fff" strokeWidth={9} strokeLinecap="round" />
      <Path d="M62 64 L80 82" stroke="#F26B3A" strokeWidth={5} strokeLinecap="round" />
      <Path d="M30 36 Q34 30 41 29" stroke="rgba(255,255,255,0.8)" strokeWidth={2.5} fill="none" strokeLinecap="round" />
    </G>
  );
}

const ART: Record<GameKind, () => React.ReactElement> = {
  mrwhite: MrWhite,
  imposter: Imposter,
  mafia: Mafia,
  whosephoto: WhosePhoto,
  wherewasthis: WhereWasThis,
};
