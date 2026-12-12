import { Stack } from 'expo-router';
import { useTranslation } from '@sisig/i18n';
import { SignInRequired } from '../../../src/components/SignInRequired';
import { useStackScreenOptions } from '../../../src/navigation/stack-options';

export default function CodeLayout(): JSX.Element {
  const { t } = useTranslation();
  const screenOptions = useStackScreenOptions();

  return (
    <SignInRequired
      title={t('signInRequired.code.title')}
      prompt={t('signInRequired.code.prompt')}
      returnTo="/code"
    >
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" options={{ title: t('nav.headers.code') }} />
      </Stack>
    </SignInRequired>
  );
}
