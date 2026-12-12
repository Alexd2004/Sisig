import { View, ScrollView, StyleSheet } from 'react-native';
import { useFormat, useTranslation } from '@sisig/i18n';
import { Text, useThemedStyles, type AppColors } from '@sisig/ui';
import { AnnouncementBanner } from '../../../src/components/AnnouncementBanner';
import { UpdateBanner } from '../../../src/components/UpdateBanner';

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
      marginBottom: 8,
    },
    description: {
      fontSize: 14,
      color: c.foregroundMuted,
    },
    card: {
      backgroundColor: c.surface,
      marginHorizontal: 16,
      marginVertical: 8,
      padding: 16,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 8,
    },
    cardText: {
      fontSize: 14,
      marginVertical: 4,
    },
    cardSubtext: {
      fontSize: 12,
      color: c.placeholder,
      marginTop: 8,
    },
  });

export default function HomeScreen(): JSX.Element {
  const { t } = useTranslation();
  const { formatPointsSpoken } = useFormat();
  const styles = useThemedStyles(createStyles);

  return (
    <ScrollView style={styles.container} testID="home-screen">
      <UpdateBanner />
      <AnnouncementBanner />
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('home.title')}</Text>
        <Text style={styles.description}>{t('home.description')}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('home.specialsTitle')}</Text>
        <Text style={styles.cardText}>{t('home.specialsSample')}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('home.pointsTitle')}</Text>
        <Text style={styles.cardText}>
          {t('home.pointsBalance', { points: formatPointsSpoken(0) })}
        </Text>
        <Text style={styles.cardSubtext}>{t('home.pointsHint')}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('home.quickLinksTitle')}</Text>
        <Text style={styles.cardText}>{t('home.quickLinks.menu')}</Text>
        <Text style={styles.cardText}>{t('home.quickLinks.track')}</Text>
        <Text style={styles.cardText}>{t('home.quickLinks.redeem')}</Text>
      </View>
    </ScrollView>
  );
}
