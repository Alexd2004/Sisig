import { View, ScrollView, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useFormat, useTranslation } from '@sisig/i18n';
import { Button, Text, useThemedStyles, type AppColors } from '@sisig/ui';

// Sample rewards until RWD-01. Names are translation keys; costs are integer points.
const SAMPLE_REWARDS = [
  { id: 'drink', nameKey: 'rewards.samples.drink', points: 500 },
  { id: 'combo', nameKey: 'rewards.samples.combo', points: 750 },
  { id: 'discount', nameKey: 'rewards.samples.discount', points: 1000 },
] as const;

const createStyles = (c: AppColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    pointsCard: {
      backgroundColor: c.primary,
      margin: 16,
      padding: 24,
      borderRadius: 12,
      alignItems: 'center',
    },
    pointsLabel: {
      color: c.primaryForeground,
      fontSize: 14,
      marginBottom: 8,
    },
    pointsAmount: {
      color: c.primaryForeground,
      fontSize: 48,
      fontWeight: 'bold',
      marginBottom: 8,
    },
    pointsSubtext: {
      // No opacity: a faded foreground drops below WCAG AA on the primary fill.
      color: c.primaryForeground,
      fontSize: 12,
    },
    section: {
      paddingHorizontal: 16,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 12,
    },
    rewardCard: {
      backgroundColor: c.surface,
      padding: 16,
      borderRadius: 8,
      marginBottom: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    rewardInfo: {
      flex: 1,
    },
    rewardName: {
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 4,
    },
    rewardCost: {
      fontSize: 14,
      color: c.foregroundMuted,
    },
    infoCard: {
      backgroundColor: c.surface,
      margin: 16,
      padding: 16,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
    },
    infoTitle: {
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 8,
    },
    infoText: {
      fontSize: 13,
      color: c.foregroundMuted,
      lineHeight: 20,
    },
  });

export default function RewardsScreen(): JSX.Element {
  const { t } = useTranslation();
  const { formatPointsSpoken, formatPointsValue } = useFormat();
  const styles = useThemedStyles(createStyles);

  return (
    <ScrollView style={styles.container}>
      <View style={styles.pointsCard}>
        <Text style={styles.pointsLabel}>{t('rewards.pointsLabel')}</Text>
        <Text style={styles.pointsAmount}>{formatPointsValue(0)}</Text>
        <Text style={styles.pointsSubtext}>{t('rewards.pointsSubtext')}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('rewards.available')}</Text>

        {SAMPLE_REWARDS.map((reward) => (
          <View key={reward.id} style={styles.rewardCard}>
            <View style={styles.rewardInfo}>
              <Text style={styles.rewardName}>{t(reward.nameKey)}</Text>
              <Text style={styles.rewardCost}>{formatPointsSpoken(reward.points)}</Text>
            </View>
            <Button title={t('rewards.redeem')} onPress={() => router.push('/redeem-confirm')} />
          </View>
        ))}
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>{t('rewards.howTitle')}</Text>
        <Text style={styles.infoText}>{t('rewards.howBody')}</Text>
      </View>
    </ScrollView>
  );
}
