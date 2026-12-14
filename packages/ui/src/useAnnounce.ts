import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Announces `message` to VoiceOver when it appears or changes (the same rule
 * FieldError uses). iOS only: VoiceOver has no live regions and does not read
 * newly mounted views. On Android the caller renders an always-mounted
 * container with `accessibilityLiveRegion`, so TalkBack reads it once and not
 * twice.
 */
export function useAnnounce(message: string | undefined): void {
  const announced = useRef<string | undefined>(undefined);
  const hasMessage = message !== undefined && message !== '';

  useEffect(() => {
    if (hasMessage && message !== announced.current && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(message);
    }
    announced.current = hasMessage ? message : undefined;
  }, [hasMessage, message]);
}
