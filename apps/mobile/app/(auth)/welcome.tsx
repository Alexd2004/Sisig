import { router } from 'expo-router';
import { useTranslation } from '@sisig/i18n';
import { Button } from '@sisig/ui';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';
import { Wordmark } from '../../src/components/Wordmark';

export default function WelcomeScreen(): JSX.Element {
  const { t } = useTranslation();

  return (
    <PlaceholderScreen
      hero={<Wordmark decorative />}
      title={t('placeholder.welcome.title')}
      note={t('placeholder.welcome.note')}
    >
      <Button title={t('placeholder.welcome.login')} onPress={() => router.push('/login')} />
      <Button title={t('placeholder.welcome.signUp')} onPress={() => router.push('/sign-up')} />
      <Button title={t('placeholder.welcome.guest')} onPress={() => router.replace('/home')} />
    </PlaceholderScreen>
  );
}
