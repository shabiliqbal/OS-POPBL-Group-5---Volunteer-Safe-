/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#FFFFFF',
    background: '#121417',
    backgroundElement: '#1E2228',
    backgroundSelected: '#30363D',
    textSecondary: '#A8B0B8',
  },
  dark: {
    text: '#FFFFFF',
    background: '#121417',
    backgroundElement: '#1E2228',
    backgroundSelected: '#30363D',
    textSecondary: '#A8B0B8',
  },
} as const;

export const OutdoorPalette = {
  asphalt: '#121417',
  charcoal: '#1E2228',
  raised: '#252A31',
  border: '#343A42',
  text: '#FFFFFF',
  secondaryText: '#A8B0B8',
  mutedText: '#77818D',
  neon: '#CCFF00',
  orange: '#FF5722',
  emerald: '#00E676',
  amber: '#FFC107',
  slate: '#64748B',
  shiftOffSurface: '#2B3038',
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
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

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
