import { useTranslation } from '@sisig/i18n';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';

export default function ResetPasswordScreen(): JSX.Element {
  const { t } = useTranslation();

  return (
    <PlaceholderScreen
      title={t('placeholder.resetPassword.title')}
      note={t('placeholder.resetPassword.note')}
    />
  );
}
