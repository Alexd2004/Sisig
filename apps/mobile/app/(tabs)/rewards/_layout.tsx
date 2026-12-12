import { Stack } from 'expo-router';
import { useTranslation } from '@sisig/i18n';
import { SignInRequired } from '../../../src/components/SignInRequired';
import { useStackScreenOptions } from '../../../src/navigation/stack-options';

export default function RewardsLayout(): JSX.Element {
  const { t } = useTranslation();
  const screenOptions = useStackScreenOptions();

  return (
    <SignInRequired
      title={t('signInRequired.rewards.title')}
      prompt={t('signInRequired.rewards.prompt')}
      returnTo="/rewards"
    >
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" options={{ title: t('nav.headers.rewards') }} />
      </Stack>
    </SignInRequired>
  );
}
