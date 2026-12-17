import { StyleSheet } from 'react-native';

/**
 * TripMesh palette: deep lagoon teal as the brand, a warm coral accent, cool greys with a hint
 * of teal, and semantic colors for money and status. Text on `primary` meets WCAG AA.
 */
export const colors = {
  /** Screen background (a soft off-white so white cards lift off it). */
  bg: '#F4F7F8',
  /** Cards, sheets, bars. */
  card: '#FFFFFF',
  surface: '#EBF0F2',
  surfaceAlt: '#E1E8EB',
  border: '#DFE6E9',
  text: '#0B1F26',
  textSoft: '#3D535B',
  muted: '#5B7179',
  faint: '#98A9AF',
  primary: '#0F766E',
  primaryDark: '#0B5C56',
  primaryBright: '#14B8A6',
  primarySoft: '#E3F4F1',
  onPrimary: '#FFFFFF',
  accent: '#F26B3A',
  accentSoft: '#FFEEE6',
  positive: '#0E8A5F',
  positiveSoft: '#E6F6EE',
  negative: '#D63A3A',
  negativeSoft: '#FDEDED',
  warning: '#B45309',
  warningSoft: '#FFF6E5',
  info: '#0369A1',
  infoSoft: '#E6F3FB',
  overlay: 'rgba(11, 31, 38, 0.5)',
};

/** Brand gradient, top-left to bottom-right (logo, hero, primary FAB). */
export const gradient = { from: '#0F766E', to: '#0891B2' };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 };

/** Soft, tinted elevation for cards and floating elements. */
export const shadow = {
  card: { shadowColor: '#0B3B3A', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  float: { shadowColor: '#0B3B3A', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
};

export const type = StyleSheet.create({
  display: { fontSize: 32, fontWeight: '800', color: colors.text, letterSpacing: -0.8 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text, letterSpacing: -0.1 },
  body: { fontSize: 16, color: colors.text },
  bodySoft: { fontSize: 15, color: colors.textSoft, lineHeight: 21 },
  caption: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 },
});

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, ...shadow.card },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.card,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
});

/** Stable, pleasant avatar colors per person. */
const AVATAR = ['#0F766E', '#0891B2', '#F26B3A', '#7C3AED', '#DB2777', '#CA8A04', '#2563EB', '#059669'];
export function avatarColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR[h % AVATAR.length];
}
