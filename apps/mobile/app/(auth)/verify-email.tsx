import { useTranslation } from '@sisig/i18n';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';

export default function VerifyEmailScreen(): JSX.Element {
  const { t } = useTranslation();

  return (
    <PlaceholderScreen
      title={t('placeholder.verifyEmail.title')}
      note={t('placeholder.verifyEmail.note')}
    />
  );
}
