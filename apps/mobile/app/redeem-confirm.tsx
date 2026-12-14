import { useTranslation } from '@sisig/i18n';
import { PlaceholderScreen } from '../src/components/PlaceholderScreen';

/** Modal route for confirming a reward redemption. The real flow is built in a later ticket. */
export default function RedeemConfirmScreen(): JSX.Element {
  const { t } = useTranslation();

  return (
    <PlaceholderScreen title={t('placeholder.redeem.title')} note={t('placeholder.redeem.note')} />
  );
}
