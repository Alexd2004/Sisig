import type { ReactNode } from 'react';
import { HapticsProvider } from '@sisig/ui';
import { expoHaptics } from './expoHaptics';

/** Plugs the expo-haptics implementation into the @sisig/ui haptics seam (UXQ-08). */
export function AppHapticsProvider({ children }: { children: ReactNode }): JSX.Element {
  return <HapticsProvider value={expoHaptics}>{children}</HapticsProvider>;
}
