import type { ViewProps } from 'react-native';

/**
 * Accessibility props shared by Icon, AppImage and the illustrations (added in THEME-05).
 * Kept apart from a11y.ts so this ticket does not edit a file the parallel
 * THEME-04 work also changes; the two can be merged later.
 *
 * Decorative graphics are removed from the accessibility tree on both platforms:
 * iOS reads `accessibilityElementsHidden`, Android reads
 * `importantForAccessibility="no-hide-descendants"`, which also hides the SVG
 * children a screen reader could otherwise reach.
 */
export const decorativeA11yProps = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const satisfies ViewProps;

/** A meaningful graphic: one focusable element announced as an image with `label`. */
export function imageA11yProps(label: string): ViewProps {
  return { accessible: true, accessibilityRole: 'image', accessibilityLabel: label };
}

/** Decorative unless a non-blank label is given. */
export function graphicA11yProps(label: string | undefined): ViewProps {
  return label?.trim() ? imageA11yProps(label) : decorativeA11yProps;
}
