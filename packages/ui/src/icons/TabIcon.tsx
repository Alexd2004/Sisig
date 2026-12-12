import React from 'react';
import { Icon } from './Icon';
import type { IconName } from './registry';

export interface TabIconProps {
  name: IconName;
  /** The tab is selected. React Navigation passes this to `tabBarIcon`. */
  focused: boolean;
  /** pt, defaults to 24. */
  size?: number;
}

/**
 * Tab colours as semantic tokens. The tab layout sets `tabBarActiveTintColor` and
 * `tabBarInactiveTintColor` from these too, so icons and labels cannot drift apart.
 */
export const TAB_ICON_COLORS = { active: 'primary', inactive: 'foregroundMuted' } as const;

/** Selected tabs use a heavier stroke as well as colour, so colour is not the only cue. */
export const TAB_ICON_STROKE = { active: 2.5, inactive: 2 } as const;

/**
 * Tab bar icon with active and inactive styles (colours in TAB_ICON_COLORS).
 * Always decorative: the tab button carries the accessible label.
 */
export function TabIcon({ name, focused, size = 24 }: TabIconProps): JSX.Element {
  return (
    <Icon
      name={name}
      size={size}
      color={focused ? TAB_ICON_COLORS.active : TAB_ICON_COLORS.inactive}
      strokeWidth={focused ? TAB_ICON_STROKE.active : TAB_ICON_STROKE.inactive}
    />
  );
}
