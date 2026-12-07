/** Native tab navigation implementation for iOS and Android. */
import { NativeTabs } from 'expo-router/native-tabs';
import { useColorScheme } from 'react-native';

import { Colors, OutdoorPalette } from '@/constants/theme';

/**
 * Renders the bottom native tab bar for iOS and Android with `Profile` and `Dashboard` tabs.
 */
export default function AppTabs() {
  // Resolve active theme colors (currently mapped to dark/light tokens in theme.ts)
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={OutdoorPalette.neon}
      labelStyle={{ selected: { color: OutdoorPalette.asphalt } }}>
      {/* Primary volunteer profile and shift check-in tab (`src/app/index.tsx`) */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        {/* `renderingMode="template"` lets the native tab bar tint the icon for active/inactive states */}
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      {/* Live team and shift overview tab (`src/app/dashboard.tsx`) */}
      <NativeTabs.Trigger name="dashboard">
        <NativeTabs.Trigger.Label>Dashboard</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/explore.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}