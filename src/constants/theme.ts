/**
 * Kombi design system. Light + dark palettes plus brand accents
 * inspired by Arequipa's volcanic landscape and combi paint jobs.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Brand = {
  primary: '#FF6A3D',
  primaryDark: '#E0532A',
  primarySoft: '#FFE3D6',
  secondary: '#1F2A44',
  accent: '#2BC4B4',
  warning: '#F2C744',
  danger: '#E74C5E',
  success: '#2ECC71',
} as const;

export const Colors = {
  light: {
    text: '#0F1623',
    textSecondary: '#5A6478',
    textMuted: '#94A0B5',
    background: '#FFFFFF',
    backgroundElement: '#F4F6FB',
    backgroundSelected: '#E6ECF7',
    surface: '#FFFFFF',
    border: '#E3E7F0',
    overlay: 'rgba(15, 22, 35, 0.45)',
    accent: Brand.primary,
    accentSoft: Brand.primarySoft,
    onAccent: '#FFFFFF',
  },
  dark: {
    text: '#F4F6FB',
    textSecondary: '#B0B8CC',
    textMuted: '#7C849A',
    background: '#0B1020',
    backgroundElement: '#161C2E',
    backgroundSelected: '#1F2740',
    surface: '#141A2C',
    border: '#222B43',
    overlay: 'rgba(0, 0, 0, 0.55)',
    accent: Brand.primary,
    accentSoft: '#3A2418',
    onAccent: '#FFFFFF',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const Shadows = {
  card: {
    shadowColor: '#0F1623',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  floating: {
    shadowColor: '#0F1623',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

/** Arequipa, Peru — Plaza de Armas */
export const AREQUIPA_CENTER = { latitude: -16.39889, longitude: -71.535 } as const;
