import { StyleSheet, View } from 'react-native';
import { useTranslation } from '@sisig/i18n';
import { Button, Text, useThemedStyles, type AppColors } from '@sisig/ui';
import { openStoreUrl } from '../config/store-link';

interface ForcedUpdateScreenProps {
  storeUrl: string;
}

const createStyles = (c: AppColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.background,
      padding: 24,
    },
    title: {
      fontSize: 24,
      fontWeight: '600',
      marginBottom: 12,
      textAlign: 'center',
    },
    body: {
      fontSize: 15,
      color: c.foregroundMuted,
      textAlign: 'center',
      marginBottom: 24,
    },
    button: {
      paddingHorizontal: 32,
    },
  });

/**
 * Blocking update screen (PLAT-06). The root layout renders it instead of the navigator when
 * the installed version is below the minimum, so there is nothing to dismiss or go back to.
 */
export function ForcedUpdateScreen({ storeUrl }: ForcedUpdateScreenProps): JSX.Element {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      <Text style={styles.title} accessibilityRole="header">
        {t('forcedUpdate.title')}
      </Text>
      <Text style={styles.body}>{t('forcedUpdate.body')}</Text>
      <Button
        title={t('forcedUpdate.button')}
        accessibilityHint={t('forcedUpdate.hint')}
        onPress={() => openStoreUrl(storeUrl)}
        style={styles.button}
      />
    </View>
  );
}
