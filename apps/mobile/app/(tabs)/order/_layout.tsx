import { Stack } from 'expo-router';
import { useTranslation } from '@sisig/i18n';
import { useStackScreenOptions } from '../../../src/navigation/stack-options';

export default function OrderLayout(): JSX.Element {
  const { t } = useTranslation();
  const screenOptions = useStackScreenOptions();

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="index" options={{ title: t('nav.headers.order') }} />
    </Stack>
  );
}
