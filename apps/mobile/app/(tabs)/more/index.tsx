import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from '@sisig/i18n';
import { Text, useAppColors, useThemedStyles, type AppColors } from '@sisig/ui';
import { useSession } from '../../../src/session/session';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

// Labels are translation keys in the shell namespace.
const MENU_ITEMS = [
  { icon: 'history', labelKey: 'more.items.orderHistory', screen: 'order-history' },
  { icon: 'account', labelKey: 'more.items.profile', screen: 'profile' },
  { icon: 'map-marker', labelKey: 'more.items.locations', screen: 'locations' },
  { icon: 'information', labelKey: 'more.items.about', screen: 'about' },
  { icon: 'help-circle', labelKey: 'more.items.help', screen: 'help' },
  { icon: 'cog', labelKey: 'more.items.settings', screen: 'settings' },
] as const;

const APP_VERSION = '1.0.0';

const createStyles = (c: AppColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    section: {
      padding: 16,
    },
    sectionTitle: {
      fontSize: 24,
      fontWeight: 'bold',
    },
    menuItem: {
      backgroundColor: c.surface,
      marginHorizontal: 16,
      marginVertical: 6,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 8,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    menuLabel: {
      flex: 1,
      marginLeft: 16,
      fontSize: 16,
      fontWeight: '500',
    },
    footerCard: {
      alignItems: 'center',
      padding: 32,
    },
    footerText: {
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 4,
    },
    versionText: {
      fontSize: 12,
      color: c.placeholder,
      marginBottom: 8,
    },
    copyrightText: {
      fontSize: 11,
      color: c.placeholder,
    },
  });

function MenuItemCard({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}): JSX.Element {
  const colors = useAppColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable style={styles.menuItem} onPress={onPress}>
      <MaterialCommunityIcons name={icon as IconName} size={24} color={colors.primary} />
      <Text style={styles.menuLabel}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={24} color={colors.placeholder} />
    </Pressable>
  );
}

export default function MoreScreen(): JSX.Element {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { status, signOut } = useSession();
  const isSignedIn = status === 'signed-in';

  const handleSignOut = (): void => {
    signOut().catch((error: unknown) => {
      console.error('Sign out failed:', error);
    });
  };

  return (
    <ScrollView style={styles.container} testID="more-screen">
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('more.title')}</Text>
      </View>

      {MENU_ITEMS.map((item) => (
        <MenuItemCard
          key={item.screen}
          icon={item.icon}
          label={t(item.labelKey)}
          onPress={() => console.log(`Navigate to ${item.screen}`)}
        />
      ))}

      <MenuItemCard
        icon={isSignedIn ? 'logout' : 'login'}
        label={isSignedIn ? t('more.signOut') : t('more.signIn')}
        onPress={
          isSignedIn
            ? handleSignOut
            : () => router.push({ pathname: '/login', params: { returnTo: '/more' } })
        }
      />

      <View style={styles.footerCard}>
        <Text style={styles.footerText}>{t('more.footer')}</Text>
        <Text style={styles.versionText}>{t('more.version', { version: APP_VERSION })}</Text>
        <Text style={styles.copyrightText}>{t('more.copyright')}</Text>
      </View>
    </ScrollView>
  );
}
