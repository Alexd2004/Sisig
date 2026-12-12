import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../Button';
import { Text } from '../Text';
import { AppColors, useThemedStyles } from '../theme/hooks';
import { useAnnounce } from '../useAnnounce';
import { PressHandler } from '../usePressGuard';
import { ERROR_STATE_DEFAULTS } from './ErrorState';

export const OFFLINE_MESSAGE = "You're offline. We'll reconnect when your connection is back.";

export interface OfflineBannerProps {
  /** Whether the device is offline. The caller (PLAT-07) owns connectivity detection. */
  visible: boolean;
  /** Defaults to OFFLINE_MESSAGE. */
  message?: string;
  /** Optional manual retry, for example refetching the current screen. */
  onRetry?: PressHandler;
  /** Defaults to 'Try again'. */
  retryLabel?: string;
  testID?: string;
}

/**
 * Banner shown while the device is offline. Presentational only: PLAT-07
 * decides when it shows. Screen readers hear the message when it appears (a
 * polite live region on Android, announceForAccessibility on iOS).
 */
export function OfflineBanner({
  visible,
  message = OFFLINE_MESSAGE,
  onRetry,
  retryLabel = ERROR_STATE_DEFAULTS.retryLabel,
  testID,
}: OfflineBannerProps): JSX.Element {
  const styles = useThemedStyles(createStyles);
  useAnnounce(visible ? message : undefined);

  // The container stays mounted so TalkBack's live region exists before the message.
  return (
    <View accessibilityLiveRegion="polite">
      {visible && (
        <View testID={testID} style={styles.banner}>
          <Text style={styles.text}>{message}</Text>
          {onRetry !== undefined && (
            <Button
              variant="secondary"
              title={retryLabel}
              onPress={onRetry}
              style={styles.retry}
              testID={testID ? `${testID}-retry` : undefined}
            />
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 8,
      paddingHorizontal: 16,
      backgroundColor: colors.warning,
    },
    text: {
      flex: 1,
      color: colors.warningForeground,
    },
    retry: {
      marginLeft: 12,
      paddingHorizontal: 16,
    },
  });
