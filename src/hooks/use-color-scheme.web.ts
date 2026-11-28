/** Web color-scheme hook with a stable server snapshot for static rendering. */
import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

const subscribe = () => () => {};

/**
 * To support static rendering, this value needs to be re-calculated on the client side for web
 */
export function useColorScheme() {
  const colorScheme = useRNColorScheme() ?? 'light';
  return useSyncExternalStore(subscribe, () => colorScheme, () => 'light');
}
