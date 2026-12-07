/** Shared color, font, spacing, and platform inset tokens used across the interface. */
/*
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/),
 * [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

// Ensure web custom font variables from global.css are loaded when targeting web
import '@/global.css';

import { Platform } from 'react-native';

// Core themed UI color tokens; both modes currently use a dark slate/navy base
export const Colors = {
  light: {
    text: '#F8FAFC',
    background: '#0F172A',
    backgroundElement: '#1E293B',
    backgroundSelected: '#273449',
    textSecondary: '#94A3B8',
  },
  dark: {
    text: '#F8FAFC',
    background: '#0F172A',
    backgroundElement: '#1E293B',
    backgroundSelected: '#273449',
    textSecondary: '#94A3B8',
  },
} as const;

// High-contrast outdoor/event palette for shift states, statuses, surfaces, and borders
export const OutdoorPalette = {
  asphalt: '#0F172A',
  charcoal: '#1E293B',
  raised: '#273449',
  border: '#334155',
  text: '#F8FAFC',
  secondaryText: '#94A3B8',
  mutedText: '#64748B',
  neon: '#84CC16',
  orange: '#F59E0B',
  emerald: '#84CC16',
  amber: '#F59E0B',
  slate: '#64748B',
  shiftOffSurface: '#273449',
} as const;

// Color keys shared across both light and dark theme definitions
export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

// Platform-specific font family mappings for iOS, web CSS variables, and other targets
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

// Spacing scale in density-independent pixels (dp)
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

// Extra bottom clearance reserved for the tab bar on iOS and Android (0 on other platforms)
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;

// Maximum container width for centered layouts on wide screens
export const MaxContentWidth = 800;