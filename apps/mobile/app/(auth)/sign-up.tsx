import { useTranslation } from '@sisig/i18n';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';

export default function SignUpScreen(): JSX.Element {
  const { t } = useTranslation();

  return (
    <PlaceholderScreen title={t('placeholder.signUp.title')} note={t('placeholder.signUp.note')} />
  );
}
