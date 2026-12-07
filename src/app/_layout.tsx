/** Root tab layout: applies the app theme, splash overlay, and platform tab navigator. */
import { DarkTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';

// Keep the native splash screen visible until the app/overlay finishes initializing
SplashScreen.preventAutoHideAsync();

// Wraps tab navigation in a dark theme and renders the animated splash overlay above tabs
export default function TabLayout() {
  return (
    <ThemeProvider value={DarkTheme}>
      <AnimatedSplashOverlay />
      <AppTabs />
    </ThemeProvider>
  );
}
