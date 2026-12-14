import { useTranslation } from '@sisig/i18n';
import { useRemoteConfig } from './remote-config';

/** Features that the restaurant can switch off remotely (public.app_config kill switches). */
export type Feature = 'ordering' | 'receiptScan';

/** While a feature is off, `message` is what to tell the customer. */
export type FeatureState = { enabled: true; message: null } | { enabled: false; message: string };

/**
 * Whether a feature is on. Feature screens use it to hide or disable their entry points.
 * Values come from the remote config, so they change within 5 minutes or on the next foreground.
 * The default paused messages come from the shell translations (featurePaused.*, PLAT-09);
 * a custom ordering_paused_message from the remote config is shown as written.
 */
export function useFeature(feature: Feature): FeatureState {
  const { t } = useTranslation();
  const { config } = useRemoteConfig();

  if (feature === 'ordering') {
    return config.ordering_enabled
      ? { enabled: true, message: null }
      : {
          enabled: false,
          message: config.ordering_paused_message ?? t('featurePaused.ordering'),
        };
  }

  return config.receipt_scan_enabled
    ? { enabled: true, message: null }
    : { enabled: false, message: t('featurePaused.receiptScan') };
}
