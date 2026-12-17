import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  View,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSvgId } from './svgId';
import { avatarColor, colors, gradient, radius, shadow, space, type, ui } from './theme';
import { initials } from './format';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

// ------------------------------------------------------------------ motion

/** A Pressable that springs down slightly while pressed. */
export function PressableScale(props: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; children: React.ReactNode }) {
  const { style, scaleTo = 0.96, children, onPressIn, onPressOut, ...rest } = props;
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, friction: 7, tension: 300, useNativeDriver: true }).start();
  // Layout props (flex: 1, alignSelf, margins…) must sit on the outer Pressable to affect placement.
  const flat = StyleSheet.flatten(style) ?? {};
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) (OUTER_KEYS.has(k) ? outer : inner)[k] = v;
  return (
    <Pressable
      {...rest}
      style={outer as ViewStyle}
      onPressIn={(e) => {
        to(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[inner as ViewStyle, outer.flex !== undefined && { flex: 1 }, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

const OUTER_KEYS = new Set([
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'position', 'top', 'left', 'right', 'bottom', 'zIndex',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'marginStart', 'marginEnd',
]);

/** Fades and slides its children in on mount; `delay` staggers lists. */
export function FadeIn(props: { children: React.ReactNode; delay?: number; from?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, delay: props.delay ?? 0, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, props.delay]);
  return (
    <Animated.View style={[props.style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [props.from ?? 14, 0] }) }] }]}>
      {props.children}
    </Animated.View>
  );
}

/** A status dot with a soft ripple, for "live" states such as connected. */
export function PulseDot(props: { color: string; size?: number }) {
  const size = props.size ?? 7;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: props.color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: props.color }} />
    </View>
  );
}

/** The brand gradient as a background layer; put it first inside a view with overflow hidden. */
/**
 * Fills its parent with the brand gradient. Measures the parent and draws at
 * that exact pixel size (percent sizes go stale on iOS), uses a unique
 * gradient id per instance (ids collide across Svgs on iOS), and paints a solid
 * colour underneath so the parent never shows a gap before the first layout.
 */
export function GradientFill(props: { from?: string; to?: string }) {
  const from = props.from ?? gradient.from;
  const to = props.to ?? gradient.to;
  const id = useSvgId('tmGrad');
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const w = Math.ceil(width);
    const h = Math.ceil(height);
    setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
  };
  return (
    <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, { backgroundColor: from }]}>
      {size && size.w > 0 && size.h > 0 ? (
        <Svg key={`${size.w}x${size.h}`} width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2={size.w} y2={size.h} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={size.w} height={size.h} fill={`url(#${id})`} />
        </Svg>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ header

export function Header(props: {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  onTitlePress?: () => void;
  right?: React.ReactNode;
  large?: boolean;
  left?: React.ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingTop: space.sm, paddingBottom: space.sm, minHeight: 52 }}>
      {props.onBack ? <IconButton icon="chevron-back" onPress={props.onBack} label="Back" /> : <View style={{ width: space.sm }} />}
      {props.left}
      <Pressable onPress={props.onTitlePress} disabled={!props.onTitlePress} style={{ flex: 1, paddingHorizontal: space.xs }}>
        {props.title ? (
          <Text style={props.large ? type.display : type.heading} numberOfLines={1}>
            {props.title}
          </Text>
        ) : null}
        {props.subtitle ? (
          <Text style={type.caption} numberOfLines={1}>
            {props.subtitle}
          </Text>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>{props.right}</View>
    </View>
  );
}

export function IconButton(props: { icon: IconName; onPress: () => void; label: string; color?: string; size?: number }) {
  return (
    <PressableScale
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      hitSlop={6}
      scaleTo={0.88}
      style={{ padding: 8, borderRadius: radius.pill }}
    >
      <Ionicons name={props.icon} size={props.size ?? 24} color={props.color ?? colors.text} />
    </PressableScale>
  );
}

// ------------------------------------------------------------------ buttons

type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button(props: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const kind = props.kind ?? 'primary';
  const bg = { primary: colors.primary, secondary: colors.card, danger: colors.negativeSoft, ghost: 'transparent' }[kind];
  const fg = { primary: colors.onPrimary, secondary: colors.text, danger: colors.negative, ghost: colors.primary }[kind];
  const gradientBg = kind === 'primary' && !props.disabled;
  return (
    <PressableScale
      accessibilityRole="button"
      onPress={props.onPress}
      disabled={props.disabled || props.busy}
      style={[
        {
          backgroundColor: bg,
          borderRadius: radius.md,
          paddingVertical: props.small ? 8 : 14,
          paddingHorizontal: props.small ? 12 : 18,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          overflow: 'hidden',
          opacity: props.disabled ? 0.45 : 1,
        },
        kind === 'secondary' && { borderWidth: 1.5, borderColor: colors.border },
        gradientBg && !props.small && shadow.card,
        props.style,
      ]}
    >
      {gradientBg ? <GradientFill /> : null}
      {props.busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {props.icon ? <Ionicons name={props.icon} size={props.small ? 16 : 18} color={fg} /> : null}
          <Text style={{ color: fg, fontSize: props.small ? 14 : 16, fontWeight: '700' }}>{props.title}</Text>
        </>
      )}
    </PressableScale>
  );
}

/** Round floating action button, bottom-right; springs in on mount. */
export function Fab(props: { icon: IconName; label: string; onPress: () => void; busy?: boolean; text?: string }) {
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(enter, { toValue: 1, friction: 6, tension: 80, delay: 150, useNativeDriver: true }).start();
  }, [enter]);
  return (
    <Animated.View style={{ position: 'absolute', right: space.lg, bottom: space.lg, opacity: enter, transform: [{ scale: enter }] }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={props.label}
        onPress={props.onPress}
        disabled={props.busy}
        scaleTo={0.92}
        style={[
          {
            height: 56,
            minWidth: 56,
            paddingHorizontal: props.text ? 20 : 0,
            borderRadius: 28,
            backgroundColor: colors.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          },
          shadow.float,
        ]}
      >
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 28, overflow: 'hidden' }}>
          <GradientFill />
        </View>
        {props.busy ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name={props.icon} size={24} color={colors.onPrimary} />}
        {props.text ? <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 16 }}>{props.text}</Text> : null}
      </PressableScale>
    </Animated.View>
  );
}

// ------------------------------------------------------------------ content

export function Avatar(props: { id: string; name: string; size?: number }) {
  const size = props.size ?? 36;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatarColor(props.id),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.4 }}>{initials(props.name)}</Text>
    </View>
  );
}

export function AvatarStack(props: { people: { id: string; name: string }[]; max?: number }) {
  const max = props.max ?? 4;
  const shown = props.people.slice(0, max);
  return (
    <View style={{ flexDirection: 'row' }}>
      {shown.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -8, borderWidth: 2, borderColor: colors.card, borderRadius: 16 }}>
          <Avatar id={p.id} name={p.name} size={26} />
        </View>
      ))}
      {props.people.length > max ? (
        <View style={{ marginLeft: -8, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSoft }}>+{props.people.length - max}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function ListRow(props: {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  icon?: IconName;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={!props.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.md,
        paddingHorizontal: space.lg,
        backgroundColor: pressed ? colors.surface : 'transparent',
      })}
    >
      {props.left ??
        (props.icon ? (
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              backgroundColor: props.destructive ? colors.negativeSoft : colors.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name={props.icon} size={20} color={props.destructive ? colors.negative : colors.primary} />
          </View>
        ) : null)}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, props.destructive && { color: colors.negative }]} numberOfLines={1}>
          {props.title}
        </Text>
        {props.subtitle ? (
          <Text style={type.caption} numberOfLines={2}>
            {props.subtitle}
          </Text>
        ) : null}
      </View>
      {props.right}
      {props.chevron ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
    </Pressable>
  );
}

export function Section(props: { title?: string; children: React.ReactNode; style?: StyleProp<ViewStyle>; action?: React.ReactNode }) {
  return (
    <View style={[{ gap: space.sm }, props.style]}>
      {props.title || props.action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg }}>
          {props.title ? <Text style={type.label}>{props.title}</Text> : <View />}
          {props.action}
        </View>
      ) : null}
      {props.children}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.border, marginLeft: space.lg }} />;
}

/** Gently bobs its child up and down. */
function Float(props: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }] }}>{props.children}</Animated.View>;
}

export function EmptyState(props: { icon: IconName; title: string; body: string; action?: React.ReactNode; tone?: 'primary' | 'accent'; /** An illustration shown instead of the icon. */ art?: React.ReactNode }) {
  const accent = props.tone === 'accent';
  return (
    <FadeIn style={{ alignItems: 'center', paddingHorizontal: space.xxl, paddingVertical: props.art ? space.xl : 48, gap: space.md }}>
      <Float>
        {props.art ?? <View
          style={{
            width: 84,
            height: 84,
            borderRadius: 28,
            backgroundColor: accent ? colors.accentSoft : colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            transform: [{ rotate: '-6deg' }],
          }}
        >
          <Ionicons name={props.icon} size={38} color={accent ? colors.accent : colors.primary} style={{ transform: [{ rotate: '6deg' }] }} />
        </View>}
      </Float>
      <Text style={[type.title, { textAlign: 'center', fontSize: 20 }]}>{props.title}</Text>
      <Text style={[type.bodySoft, { textAlign: 'center' }]}>{props.body}</Text>
      {props.action}
    </FadeIn>
  );
}

// ------------------------------------------------------------------ status

export type Tone = 'neutral' | 'positive' | 'negative' | 'warning' | 'info' | 'primary' | 'accent';

const TONES: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: colors.textSoft, bg: colors.surface },
  positive: { fg: colors.positive, bg: colors.positiveSoft },
  negative: { fg: colors.negative, bg: colors.negativeSoft },
  warning: { fg: colors.warning, bg: colors.warningSoft },
  info: { fg: colors.info, bg: colors.infoSoft },
  primary: { fg: colors.primary, bg: colors.primarySoft },
  accent: { fg: colors.accent, bg: colors.accentSoft },
};

/** Spins its child continuously (for "sync" icons). */
function Spin(props: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>{props.children}</Animated.View>;
}

export function Chip(props: { text: string; tone?: Tone; icon?: IconName; dot?: boolean; onPress?: () => void; selected?: boolean }) {
  const t = TONES[props.selected ? 'primary' : props.tone ?? 'neutral'];
  const live = props.dot && props.tone === 'positive';
  const icon = props.icon ? <Ionicons name={props.icon} size={14} color={t.fg} /> : null;
  return (
    <PressableScale
      onPress={props.onPress}
      disabled={!props.onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        alignSelf: 'flex-start',
        backgroundColor: t.bg,
        borderRadius: radius.pill,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderWidth: props.selected ? 1 : 0,
        borderColor: colors.primary,
      }}
    >
      {props.dot ? live ? <PulseDot color={t.fg} /> : <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.fg }} /> : null}
      {props.icon === 'sync' ? <Spin>{icon}</Spin> : icon}
      <Text style={{ fontSize: 13, fontWeight: '600', color: t.fg }}>{props.text}</Text>
    </PressableScale>
  );
}

export interface BannerAction {
  label: string;
  onPress: () => void;
}

export function Banner(props: { tone: 'negative' | 'warning' | 'info'; title: string; body?: string; action?: BannerAction; style?: StyleProp<ViewStyle> }) {
  const t = TONES[props.tone];
  const icon: IconName = props.tone === 'negative' ? 'alert-circle' : props.tone === 'warning' ? 'warning-outline' : 'information-circle-outline';
  return (
    <FadeIn
      from={-8}
      style={[{ flexDirection: 'row', gap: space.md, backgroundColor: t.bg, borderRadius: radius.md, padding: space.md, alignItems: 'flex-start', borderLeftWidth: 3, borderLeftColor: t.fg }, props.style]}
    >
      <Ionicons name={icon} size={20} color={t.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: t.fg }}>{props.title}</Text>
        {props.body ? <Text style={{ fontSize: 14, color: colors.textSoft }}>{props.body}</Text> : null}
        {props.action ? (
          <Pressable onPress={props.action.onPress} hitSlop={8} style={{ marginTop: 6 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: t.fg }}>{props.action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </FadeIn>
  );
}

// ------------------------------------------------------------------ inputs

export function Field(props: TextInputProps & { label?: string; error?: string | null; hint?: string }) {
  const { label, error, hint, style, onFocus, onBlur, ...rest } = props;
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={type.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        selectionColor={colors.primary}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[ui.input, focused && { borderColor: colors.primary }, error ? { borderColor: colors.negative } : null, style]}
      />
      {error ? <Text style={{ fontSize: 13, color: colors.negative }}>{error}</Text> : hint ? <Text style={type.caption}>{hint}</Text> : null}
    </View>
  );
}

/** Two or more options in a pill track, with a thumb that slides to the selected one. */
export function Segmented<T extends string>(props: { options: { value: T; label: string; icon?: IconName; badge?: string }[]; value: T; onChange: (v: T) => void }) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, props.options.findIndex((o) => o.value === props.value));
  const x = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: index, friction: 9, tension: 90, useNativeDriver: true }).start();
  }, [index, x]);
  const segW = width > 0 ? (width - 6) / props.options.length : 0;
  // Narrow tabs (three or more on a phone) drop their icons so labels and badges fit.
  const compact = segW > 0 && segW < 132 && props.options.some((o) => o.badge || o.label.length > 8);
  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 3 }}>
      {segW > 0 ? (
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 3,
              bottom: 3,
              left: 3,
              width: segW,
              borderRadius: radius.sm + 2,
              backgroundColor: colors.card,
              transform: [{ translateX: Animated.multiply(x, segW) }],
            },
            shadow.card,
          ]}
        />
      ) : null}
      {props.options.map((o) => {
        const on = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => props.onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, minWidth: 0, flexDirection: 'row', gap: compact ? 4 : 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, paddingHorizontal: 4 }}
          >
            {o.icon && !compact ? <Ionicons name={o.icon} size={16} color={on ? colors.primary : colors.muted} /> : null}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1, fontSize: 14, fontWeight: '700', color: on ? colors.text : colors.muted }}>
              {o.label}
            </Text>
            {o.badge ? (
              <View style={{ backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: compact ? 4 : 6, paddingVertical: 1, flexShrink: 0 }}>
                <Text style={{ fontSize: compact ? 9 : 10, fontWeight: '800', color: colors.accent, letterSpacing: 0.3 }}>{o.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Checkbox(props: { checked: boolean }) {
  const v = useRef(new Animated.Value(props.checked ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: props.checked ? 1 : 0, friction: 5, tension: 200, useNativeDriver: true }).start();
  }, [props.checked, v]);
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 6,
        borderWidth: props.checked ? 0 : 2,
        borderColor: colors.faint,
        backgroundColor: props.checked ? colors.primary : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {props.checked ? (
        <Animated.View style={{ transform: [{ scale: v }] }}>
          <Ionicons name="checkmark" size={16} color="#fff" />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Bottom sheet built on Modal: the backdrop fades while the panel springs up (and slides away on close). */
export function Sheet(props: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(props.visible);
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (props.visible) {
      setMounted(true);
      Animated.spring(v, { toValue: 1, friction: 10, tension: 70, useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(v, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.visible]);

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={props.onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.overlay, opacity: v }}>
          <Pressable style={{ flex: 1 }} onPress={props.onClose} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          style={{
            backgroundColor: colors.card,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            padding: space.lg,
            paddingBottom: space.xxl,
            gap: space.lg,
            maxHeight: '85%',
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [600, 0] }) }],
          }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.surfaceAlt }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={type.title}>{props.title}</Text>
            <IconButton icon="close" label="Close" onPress={props.onClose} />
          </View>
          {props.children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
