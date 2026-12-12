import { Tabs } from 'expo-router';
import { TAB_ICON_COLORS, TabIcon, useAppColors } from '@sisig/ui';
import { popTabStackToRoot } from '../../src/navigation/pop-to-root';

export default function TabsLayout(): JSX.Element {
  const colors = useAppColors();

  return (
    <Tabs
      screenOptions={{
        // Each tab renders its own Stack, which draws the header.
        headerShown: false,
        // Same tokens as TabIcon, so tab labels and icons always match.
        tabBarActiveTintColor: colors[TAB_ICON_COLORS.active],
        tabBarInactiveTintColor: colors[TAB_ICON_COLORS.inactive],
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingBottom: 8,
          paddingTop: 8,
          height: 60,
        },
      }}
      screenListeners={({ navigation, route }) => ({
        tabPress: () => popTabStackToRoot(navigation, route.key),
      })}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused, size }) => <TabIcon name="home" focused={focused} size={size} />,
          tabBarAccessibilityLabel: 'Home tab',
        }}
      />
      <Tabs.Screen
        name="order"
        options={{
          title: 'Order',
          tabBarIcon: ({ focused, size }) => <TabIcon name="order" focused={focused} size={size} />,
          tabBarAccessibilityLabel: 'Order tab',
        }}
      />
      <Tabs.Screen
        name="rewards"
        options={{
          title: 'Rewards',
          tabBarIcon: ({ focused, size }) => (
            <TabIcon name="rewards" focused={focused} size={size} />
          ),
          tabBarAccessibilityLabel: 'Rewards tab',
        }}
      />
      <Tabs.Screen
        name="code"
        options={{
          title: 'Code',
          tabBarIcon: ({ focused, size }) => <TabIcon name="qr" focused={focused} size={size} />,
          tabBarAccessibilityLabel: 'Code tab',
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ focused, size }) => <TabIcon name="more" focused={focused} size={size} />,
          tabBarAccessibilityLabel: 'More tab',
        }}
      />
    </Tabs>
  );
}
