import { useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from '@sisig/i18n';
import { Button, Text, useThemedStyles, type AppColors } from '@sisig/ui';

// Placeholder until the real counter code (an identifier, not translatable text) is built.
const SAMPLE_CUSTOMER_CODE = 'SISIG-2024-ABC123';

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
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 8,
    },
    description: {
      fontSize: 14,
      color: c.foregroundMuted,
    },
    codeCard: {
      backgroundColor: c.surface,
      marginHorizontal: 16,
      marginVertical: 12,
      padding: 24,
      borderRadius: 12,
      alignItems: 'center',
      borderWidth: 2,
      borderColor: c.primary,
    },
    qrPlaceholder: {
      width: 200,
      height: 200,
      backgroundColor: c.background,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    qrText: {
      fontSize: 32,
      marginBottom: 8,
    },
    qrSubtext: {
      fontSize: 12,
      color: c.foregroundMuted,
    },
    codeText: {
      fontSize: 18,
      fontWeight: 'bold',
      color: c.primary,
      letterSpacing: 2,
    },
    lockedCard: {
      backgroundColor: c.surface,
      marginHorizontal: 16,
      marginVertical: 12,
      padding: 24,
      borderRadius: 12,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    lockedText: {
      fontSize: 16,
      marginBottom: 16,
    },
    signInButton: {
      width: '80%',
    },
    featureList: {
      marginTop: 12,
    },
    feature: {
      fontSize: 14,
      marginVertical: 6,
    },
    toggleButton: {
      marginHorizontal: 16,
      marginVertical: 24,
    },
  });

export default function CodeScreen(): JSX.Element {
  const { t } = useTranslation();
  const [showCode, setShowCode] = useState(false);
  const styles = useThemedStyles(createStyles);

  return (
    <ScrollView style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('code.title')}</Text>
        <Text style={styles.description}>{t('code.description')}</Text>
      </View>

      {showCode ? (
        <View style={styles.codeCard}>
          <View style={styles.qrPlaceholder}>
            <Text style={styles.qrText}>{t('code.qr')}</Text>
            <Text style={styles.qrSubtext}>{t('code.qrSubtext')}</Text>
          </View>
          <Text style={styles.codeText}>{SAMPLE_CUSTOMER_CODE}</Text>
        </View>
      ) : (
        <View style={styles.lockedCard}>
          <Text style={styles.lockedText}>{t('code.locked')}</Text>
          <Button title={t('code.signIn')} onPress={() => {}} style={styles.signInButton} />
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('code.aboutTitle')}</Text>
        <Text style={styles.description}>{t('code.aboutBody')}</Text>

        <View style={styles.featureList}>
          <Text style={styles.feature}>{t('code.features.track')}</Text>
          <Text style={styles.feature}>{t('code.features.earn')}</Text>
          <Text style={styles.feature}>{t('code.features.redeem')}</Text>
          <Text style={styles.feature}>{t('code.features.offers')}</Text>
        </View>
      </View>

      <Button
        title={showCode ? t('code.hide') : t('code.show')}
        onPress={() => setShowCode(!showCode)}
        style={styles.toggleButton}
      />
    </ScrollView>
  );
}
