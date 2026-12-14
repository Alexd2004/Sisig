import { View, ScrollView, FlatList, StyleSheet } from 'react-native';
import { useFormat, useTranslation } from '@sisig/i18n';
import { Button, Text, useThemedStyles, type AppColors } from '@sisig/ui';
import { OrderingPausedCard } from '../../../src/components/OrderingPausedCard';
import { useFeature } from '../../../src/config/useFeature';

// Sample menu until the menu screens land. Names are translation keys; prices are integer cents.
const SAMPLE_ITEMS = [
  { id: '1', nameKey: 'order.samples.burger', cents: 1299 },
  { id: '2', nameKey: 'order.samples.sisigBowl', cents: 1099 },
  { id: '3', nameKey: 'order.samples.fries', cents: 599 },
] as const;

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
    itemCard: {
      backgroundColor: c.surface,
      marginHorizontal: 16,
      marginVertical: 8,
      padding: 16,
      borderRadius: 8,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    itemInfo: {
      flex: 1,
    },
    itemName: {
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 4,
    },
    itemPrice: {
      fontSize: 14,
      color: c.primary,
      fontWeight: '500',
    },
    cartSection: {
      padding: 16,
    },
    cartTitle: {
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 12,
    },
    checkoutButton: {
      width: '100%',
    },
  });

export default function OrderScreen(): JSX.Element {
  const { t } = useTranslation();
  const { formatPrice } = useFormat();
  const styles = useThemedStyles(createStyles);
  const ordering = useFeature('ordering');

  // Kill switch (PLAT-06): while ordering is off, hide the menu and checkout entry points.
  if (!ordering.enabled) {
    return (
      <ScrollView style={styles.container}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('order.title')}</Text>
        </View>
        <OrderingPausedCard message={ordering.message} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('order.title')}</Text>
      </View>

      <FlatList
        scrollEnabled={false}
        data={SAMPLE_ITEMS}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.itemCard}>
            <View style={styles.itemInfo}>
              <Text style={styles.itemName}>{t(item.nameKey)}</Text>
              <Text style={styles.itemPrice}>{formatPrice(item.cents)}</Text>
            </View>
            <Button title={t('order.add')} onPress={() => {}} />
          </View>
        )}
      />

      <View style={styles.cartSection}>
        <Text style={styles.cartTitle}>{t('order.cartTotal', { total: formatPrice(0) })}</Text>
        <Button title={t('order.checkout')} onPress={() => {}} style={styles.checkoutButton} />
      </View>
    </ScrollView>
  );
}
