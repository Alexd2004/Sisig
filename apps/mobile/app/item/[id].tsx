import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from '@sisig/i18n';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';

/** Modal route for a menu item's detail. The real screen is built in a later ticket. */
export default function ItemDetailScreen(): JSX.Element {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <PlaceholderScreen
      title={t('placeholder.item.title')}
      note={t('placeholder.item.note', { id })}
    />
  );
}
