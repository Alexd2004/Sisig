import { useTranslation } from '@sisig/i18n';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';

export default function LoginScreen(): JSX.Element {
  const { t } = useTranslation();

  return (
    <PlaceholderScreen title={t('placeholder.login.title')} note={t('placeholder.login.note')} />
  );
}
