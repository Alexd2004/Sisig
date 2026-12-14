import { Tabs } from 'expo-router';
import { useTranslation } from '@sisig/i18n';
import { TAB_ICON_COLORS, TabIcon, useAppColors } from '@sisig/ui';
import { popTabStackToRoot } from '../../src/navigation/pop-to-root';

export default function TabsLayout(): JSX.Element {
  const { t } = useTranslation();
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
          title: t('nav.tabs.home.title'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="home" focused={focused} size={size} />,
          tabBarAccessibilityLabel: t('nav.tabs.home.a11y'),
        }}
      />
      <Tabs.Screen
        name="order"
        options={{
          title: t('nav.tabs.order.title'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="order" focused={focused} size={size} />,
          tabBarAccessibilityLabel: t('nav.tabs.order.a11y'),
        }}
      />
      <Tabs.Screen
        name="rewards"
        options={{
          title: t('nav.tabs.rewards.title'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="rewards" focused={focused} size={size} />,
          tabBarAccessibilityLabel: t('nav.tabs.rewards.a11y'),
        }}
      />
      <Tabs.Screen
        name="code"
        options={{
          title: t('nav.tabs.code.title'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="qr" focused={focused} size={size} />,
          tabBarAccessibilityLabel: t('nav.tabs.code.a11y'),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('nav.tabs.more.title'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="more" focused={focused} size={size} />,
          tabBarAccessibilityLabel: t('nav.tabs.more.a11y'),
        }}
      />
    </Tabs>
  );
}
