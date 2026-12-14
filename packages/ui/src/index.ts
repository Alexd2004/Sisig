// Typography
export { Text } from './Text';
export type { TextFontScale, TextProps, TextTone, TextVariant } from './Text';
export { Heading } from './components/Heading';
export type { HeadingLevel, HeadingProps } from './components/Heading';

// Layout
export { Screen } from './components/Screen';
export type { ScreenProps } from './components/Screen';
export { Card } from './components/Card';
export type { CardProps, CardVariant } from './components/Card';
export { ListItem } from './components/ListItem';
export type { ListItemProps } from './components/ListItem';
export { Divider } from './components/Divider';
export type { DividerProps } from './components/Divider';
export { SectionHeader } from './components/SectionHeader';
export type { SectionHeaderProps } from './components/SectionHeader';

// Actions
export { Button } from './Button';
export type { ButtonProps, ButtonVariant } from './Button';
export { IconButton } from './components/IconButton';
export type { IconButtonProps, IconButtonVariant } from './components/IconButton';
export type { PressHandler } from './usePressGuard';

// Badges, points and price
export { Badge, Chip } from './components/Badge';
export type { BadgeProps, BadgeTone, ChipProps } from './components/Badge';
export { Points } from './components/Points';
export type { PointsProps } from './components/Points';
export type { AmountSize } from './components/amount';
export { Price } from './components/Price';
export type { PriceProps } from './components/Price';
export { formatPoints, formatPointsSpoken, formatPointsValue, formatPrice } from './format/format';

// Forms
export { TextInput } from './TextInput';
export { Input } from './forms/Input';
export type { InputProps } from './forms/Input';
export { INPUT_PRESETS } from './forms/inputPresets';
export type { InputPreset } from './forms/inputPresets';
export { TextArea } from './forms/TextArea';
export type { TextAreaProps } from './forms/TextArea';
export { FormField } from './forms/FormField';
export type { FormFieldControlProps, FormFieldProps } from './forms/FormField';
export { Switch } from './forms/Switch';
export type { SwitchProps } from './forms/Switch';
export { Checkbox } from './forms/Checkbox';
export type { CheckboxProps } from './forms/Checkbox';

// CMS content (MORE-06)
export { CmsContent } from './cms/CmsContent';
export type { CmsContentProps } from './cms/CmsContent';
export { classifyLink, isAllowedImageSource } from './cms/links';
export type { ActionableLink, LinkTarget } from './cms/links';
export { parseMarkdown } from './cms/markdown';
export type { MdBlock, MdHeadingLevel, MdInline } from './cms/markdown';

// Overlays (THEME-04)
export { Sheet } from './overlays/Sheet';
export type { SheetProps } from './overlays/Sheet';
export { Dialog } from './overlays/Dialog';
export type { DialogProps } from './overlays/Dialog';
export { ToastProvider, useToast } from './overlays/Toast';
export type { ToastApi, ToastOptions, ToastProviderProps, ToastVariant } from './overlays/Toast';

// Feedback states (THEME-04)
export { Skeleton, SkeletonLayout } from './feedback/Skeleton';
export type {
  SkeletonLayoutProps,
  SkeletonLayoutVariant,
  SkeletonProps,
} from './feedback/Skeleton';
export { Spinner } from './feedback/Spinner';
export type { SpinnerProps } from './feedback/Spinner';
export { EmptyState } from './feedback/EmptyState';
export type { EmptyStateProps } from './feedback/EmptyState';
export type { StateAction } from './feedback/StateView';
export { ErrorState, ERROR_STATE_DEFAULTS } from './feedback/ErrorState';
export type { ErrorStateProps } from './feedback/ErrorState';
export { OfflineBanner, OFFLINE_MESSAGE } from './feedback/OfflineBanner';
export type { OfflineBannerProps } from './feedback/OfflineBanner';

// Accessibility and haptics
export { hitSlopFor, MIN_TOUCH_TARGET } from './a11y';
export { useReduceMotion } from './useReduceMotion';
export { HapticsProvider, useHaptics } from './haptics/HapticsProvider';
export type { Haptics, HapticsApi } from './haptics/HapticsProvider';
export { HAPTIC_EVENTS } from './haptics/hapticEvents';
export type { HapticEvent } from './haptics/hapticEvents';

// Theme
export { useAppColors, useThemedStyles } from './theme/hooks';
export type { AppColors } from './theme/hooks';
export {
  brandColors,
  brandFonts,
  darkTheme,
  FONT_SCALE_CAP,
  lightTheme,
  READING_FONT_SCALE_CAP,
} from './theme/brand';
export { tamaguiConfig } from './tamagui.config';
export { TamaguiProvider, Theme } from '@tamagui/core';

// Icons, images and illustrations (THEME-05)
export { Icon, ICON_SIZES } from './icons/Icon';
export type { IconProps, IconSize } from './icons/Icon';
export { TabIcon, TAB_ICON_COLORS, TAB_ICON_STROKE } from './icons/TabIcon';
export type { TabIconProps } from './icons/TabIcon';
export { ICONS, PLACEHOLDER_ICON_NAMES } from './icons/registry';
export type { IconName } from './icons/registry';
export { AppImage, IMAGE_FALLBACK_TEXT, IMAGE_PRESETS } from './images/AppImage';
export type { AppImageProps, ImagePreset } from './images/AppImage';
export { ImageConfigProvider, useImageConfig } from './images/ImageConfigProvider';
export type { ImageConfig } from './images/ImageConfigProvider';
export { storageImageUrl, toPixels } from './images/imageUrl';
export type { ImageRequestSize, ImageResize, StorageImageOptions } from './images/imageUrl';
export { Illustration, ILLUSTRATION_NAMES } from './illustrations/Illustration';
export type { IllustrationName, IllustrationProps } from './illustrations/Illustration';
