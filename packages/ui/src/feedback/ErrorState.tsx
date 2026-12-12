import React, { useEffect } from 'react';
import { AccessibilityInfo, StyleProp, ViewStyle } from 'react-native';
import { PressHandler } from '../usePressGuard';
import { StateView } from './StateView';

export const ERROR_STATE_DEFAULTS = {
  title: "We couldn't load this",
  body: 'Something went wrong on our end. Please try again.',
  retryLabel: 'Try again',
} as const;

export interface ErrorStateProps {
  /** Decorative artwork (hidden from screen readers). */
  illustration?: React.ReactNode;
  /**
   * What failed, never blaming the user. Defaults to "We couldn't load this".
   * Name what happened and what to do next; avoid 'invalid', 'you failed' and
   * error codes.
   */
  title?: string;
  /** Defaults to 'Something went wrong on our end. Please try again.' */
  body?: string;
  /**
   * Required: runs when the retry button is pressed. If it returns a promise,
   * the button shows its loading state until it settles.
   */
  onRetry: PressHandler;
  /** Defaults to 'Try again'. */
  retryLabel?: string;
  /** Optional extra spoken context for the retry button. */
  retryAccessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Replaces content that failed to load, with a retry button.
 *
 * Screen readers hear the title and body when it appears, so a silent switch to
 * the error is not missed. Unlike FieldError and OfflineBanner this announces
 * on both platforms: the view is newly mounted in place of the content, so
 * there is no already-mounted live region for TalkBack to watch.
 *
 * Keep `title` and `body` stable (no counters or timestamps): a change is announced again.
 *
 * Retry is a flat `onRetry` (unlike EmptyState's `action`) because it is the
 * one action an error state always has, with a default label.
 */
export function ErrorState({
  illustration,
  title = ERROR_STATE_DEFAULTS.title,
  body = ERROR_STATE_DEFAULTS.body,
  onRetry,
  retryLabel = ERROR_STATE_DEFAULTS.retryLabel,
  retryAccessibilityHint,
  style,
  testID,
}: ErrorStateProps): JSX.Element {
  const announcement = body ? `${title}. ${body}` : title;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(announcement);
  }, [announcement]);

  return (
    <StateView
      illustration={illustration}
      title={title}
      body={body}
      actionLabel={retryLabel}
      onAction={onRetry}
      actionHint={retryAccessibilityHint}
      style={style}
      testID={testID}
    />
  );
}
