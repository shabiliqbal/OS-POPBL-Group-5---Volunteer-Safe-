/** Browser-specific tab navigation implementation for the application. */
import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { useEffect, useState } from 'react';
import { Animated, Image, Pressable, View, StyleSheet, useWindowDimensions, type ImageStyle } from 'react-native';

import { OutdoorPalette, Spacing } from '@/constants/theme';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

// Switch between a floating bottom bar on smaller viewports and a left sidebar on desktop
const DESKTOP_BREAKPOINT = 900;

// Web-only image blend and selection styles cast for React Native's ImageStyle type
const runnerBlendStyle = { mixBlendMode: 'lighten', userSelect: 'none' } as unknown as ImageStyle;

/**
 * Renders the web tab shell with responsive navigation (`Profile` and `Dashboard`)
 * and an active route content slot.
 */
export default function AppTabs() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  return (
    <Tabs style={[styles.shell, isDesktop && styles.desktopShell]}>
      <TabList asChild>
        <CustomTabList isDesktop={isDesktop}>
          <TabTrigger name="index" href="/" asChild>
            <TabButton isDesktop={isDesktop}>Profile</TabButton>
          </TabTrigger>
          <TabTrigger name="dashboard" href="/dashboard" asChild>
            <TabButton isDesktop={isDesktop}>Dashboard</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
      {/* Active route screen renders inside this slot */}
      <TabSlot style={styles.slot} />
    </Tabs>
  );
}

/**
 * Renders a single tab button with spring scale feedback on focus and press.
 */
export function TabButton({ children, isFocused, isDesktop, ...props }: TabTriggerSlotProps & { isDesktop: boolean }) {
  // Strip `ref` before spreading props onto `Pressable` so the animated wrapper manages layout cleanly
  const { ref: _ref, ...pressableProps } = props;
  const [scale] = useState(() => new Animated.Value(1));

  // Subtle scale boost when a tab becomes active
  useEffect(() => {
    Animated.spring(scale, { toValue: isFocused ? 1.015 : 1, damping: 16, stiffness: 190, useNativeDriver: false }).start();
  }, [isFocused, scale]);

  // Animate press-in / press-out feedback while preserving the focused scale state
  function animatePress(toValue: number) {
    Animated.spring(scale, { toValue, damping: 14, stiffness: 230, useNativeDriver: false }).start();
  }

  return (
    <Pressable {...pressableProps} onPressIn={() => animatePress(0.97)} onPressOut={() => animatePress(isFocused ? 1.015 : 1)} style={[styles.buttonPressable, isDesktop && styles.desktopButton]}>
      <Animated.View style={[styles.animatedButton, isDesktop && styles.desktopButton, { transform: [{ scale }] }]}>
        <ThemedView
          type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
          style={[styles.tabButtonView, isDesktop && styles.desktopTabButton, isFocused && styles.tabButtonSelected]}>
          <View style={styles.tabLabelRow}>
            <ThemedText type="smallBold" themeColor={isFocused ? 'text' : 'textSecondary'} style={isFocused && styles.tabButtonSelectedText}>
              {children}
            </ThemedText>
            {/* Indicator dot shown on the active tab in desktop sidebar mode */}
            {isFocused && isDesktop ? <View style={styles.activeMark} /> : null}
          </View>
        </ThemedView>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Renders the responsive navigation container: a full-height sidebar with branding,
 * decorative runner artwork, and live status on desktop, or a compact floating bar on mobile.
 */
export function CustomTabList(props: TabListProps & { isDesktop: boolean }) {
  const { isDesktop, ...tabListProps } = props;
  return (
    <View {...tabListProps} style={[styles.tabListContainer, isDesktop ? styles.desktopNav : styles.mobileNav]}>
      <ThemedView type="backgroundElement" style={[styles.innerContainer, isDesktop ? styles.desktopInner : styles.mobileInner]}>
        {/* Desktop-only brand header */}
        {isDesktop ? <View style={styles.brand}>
          <View style={styles.brandMark}><Image source={require('../../public/runner-bg.jpg')} resizeMode="cover" style={styles.brandLogo} /></View>
          <ThemedText type="smallBold" style={styles.brandText}>VOLUNTEER SAFE</ThemedText>
        </View> : null}

        <View style={[styles.links, isDesktop ? styles.desktopLinks : styles.mobileLinks]}>{tabListProps.children}</View>

        {/* Desktop-only decorative artwork space between links and footer indicator */}
        {isDesktop ? <View style={styles.runnerSpace}>
          <Image
            source={{ uri: '/runner-bg.jpg' }}
            resizeMode="contain"
            pointerEvents="none"
            accessible={false}
            style={[styles.runnerImage, runnerBlendStyle]}
          />
        </View> : null}

        {/* Desktop-only event status badge pinned to the bottom of the sidebar */}
        {isDesktop ? <View style={[styles.liveIndicator, styles.desktopLiveIndicator]}>
          <View style={styles.liveDot} />
          <ThemedText type="small" themeColor="textSecondary">LIVE EVENT</ThemedText>
        </View> : null}
      </ThemedView>
    </View>
  );
}

// Responsive layout and styling for the web tab shell, sidebar, and floating mobile bar
const styles = StyleSheet.create({
  shell: { flex: 1, minHeight: '100%', backgroundColor: OutdoorPalette.asphalt },
  desktopShell: { flexDirection: 'row' },
  slot: { flex: 1, minWidth: 0, height: '100%' },
  tabListContainer: { zIndex: 10, alignItems: 'center' },
  desktopNav: { width: 244, height: '100%', flexShrink: 0, padding: Spacing.three, borderRightWidth: 1, borderRightColor: OutdoorPalette.border, overflow: 'hidden' },
  mobileNav: { position: 'absolute', left: 0, right: 0, bottom: 8, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  innerContainer: { backgroundColor: OutdoorPalette.charcoal, borderColor: OutdoorPalette.border, borderWidth: 1 },
  desktopInner: { flex: 1, width: '100%', borderRadius: 20, padding: Spacing.three, alignItems: 'stretch', overflow: 'hidden' },
  mobileInner: { width: '100%', maxWidth: 600, minHeight: 66, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  brand: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 },
  brandMark: { width: 30, height: 30, borderRadius: 10, backgroundColor: OutdoorPalette.asphalt, overflow: 'hidden' },
  brandLogo: { width: '100%', height: '100%' },
  brandText: { color: OutdoorPalette.text, fontSize: 11, fontWeight: '900', letterSpacing: 1.1 },
  links: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  desktopLinks: { flexDirection: 'column', alignItems: 'stretch', marginTop: 24, gap: 8 },
  mobileLinks: { flex: 1, justifyContent: 'space-around', gap: 4 },
  runnerSpace: { flex: 1, minHeight: 0, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  runnerImage: { width: '100%', height: '100%', maxHeight: 380, opacity: 0.75 },
  buttonPressable: { minWidth: 100 },
  animatedButton: { width: '100%' },
  desktopButton: { width: '100%' },
  tabButtonView: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 13 },
  desktopTabButton: { alignItems: 'flex-start', paddingHorizontal: 13 },
  tabLabelRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activeMark: { width: 7, height: 7, borderRadius: 4, backgroundColor: OutdoorPalette.asphalt },
  tabButtonSelected: { backgroundColor: OutdoorPalette.neon },
  tabButtonSelectedText: { color: OutdoorPalette.asphalt },
  pressed: { opacity: 0.72 },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  desktopLiveIndicator: { marginTop: 'auto', justifyContent: 'flex-start', paddingHorizontal: 8, paddingVertical: 12 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: OutdoorPalette.neon },
});
