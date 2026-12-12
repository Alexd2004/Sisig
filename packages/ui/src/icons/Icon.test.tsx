import React from 'react';
import Svg from 'react-native-svg';
import { darkTheme, lightTheme } from '../theme/brand';
import { renderWithTheme } from '../test-utils';
import { Icon, ICON_SIZES } from './Icon';
import { ICONS, IconName, PLACEHOLDER_ICON_NAMES } from './registry';
import { TAB_ICON_STROKE, TabIcon } from './TabIcon';

const ALL_NAMES = Object.keys(ICONS) as IconName[];

describe('Icon registry', () => {
  it.each(ALL_NAMES)('renders %s', (name) => {
    const { getByTestId, UNSAFE_getByType } = renderWithTheme(<Icon name={name} testID="icon" />);
    expect(getByTestId('icon', { includeHiddenElements: true })).toBeTruthy();
    expect(UNSAFE_getByType(Svg)).toBeTruthy();
  });

  it('marks the six custom food and loyalty icons as placeholders in the registry', () => {
    expect([...PLACEHOLDER_ICON_NAMES].sort()).toEqual(
      ['deliveryBike', 'pointsCoin', 'qr', 'receipt', 'riceBowl', 'sisigPlate'].sort()
    );
    for (const name of PLACEHOLDER_ICON_NAMES) {
      expect(ICONS[name]).toBeDefined();
    }
  });
});

describe('Icon', () => {
  it.each([
    ['home', 'light', lightTheme],
    ['home', 'dark', darkTheme],
    ['sisigPlate', 'light', lightTheme],
    ['sisigPlate', 'dark', darkTheme],
  ] as const)('draws %s in the resolved semantic colour (%s)', (name, scheme, theme) => {
    const { UNSAFE_getByType } = renderWithTheme(<Icon name={name} color="primary" />, scheme);
    expect(UNSAFE_getByType(Svg).props).toMatchObject({ stroke: theme.primary, width: 24 });
  });

  it('defaults to the foreground colour at 24pt', () => {
    const { getByTestId, UNSAFE_getByType } = renderWithTheme(
      <Icon name="receipt" testID="icon" />
    );
    expect(UNSAFE_getByType(Svg).props.stroke).toBe(lightTheme.foreground);
    expect(getByTestId('icon', { includeHiddenElements: true }).props.style).toEqual({
      width: 24,
      height: 24,
    });
  });

  it.each([
    ['sm', ICON_SIZES.sm],
    ['xl', ICON_SIZES.xl],
    [40, 40],
  ] as const)('sizes the icon from %s', (size, pt) => {
    const { getByTestId } = renderWithTheme(<Icon name="check" size={size} testID="icon" />);
    expect(getByTestId('icon', { includeHiddenElements: true }).props.style).toEqual({
      width: pt,
      height: pt,
    });
  });

  it('is hidden from screen readers when it has no label', () => {
    const { getByTestId, queryByRole } = renderWithTheme(<Icon name="time" testID="icon" />);
    expect(getByTestId('icon', { includeHiddenElements: true }).props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
    expect(queryByRole('image')).toBeNull();
  });

  it('treats a blank label as decorative', () => {
    const { getByTestId } = renderWithTheme(
      <Icon name="time" accessibilityLabel="  " testID="icon" />
    );
    expect(
      getByTestId('icon', { includeHiddenElements: true }).props.accessibilityElementsHidden
    ).toBe(true);
  });

  it('is announced as an image when it has a label', () => {
    const { getByRole } = renderWithTheme(<Icon name="pointsCoin" accessibilityLabel="Points" />);
    const icon = getByRole('image', { name: 'Points' });
    expect(icon.props.accessibilityElementsHidden).toBeUndefined();
  });
});

describe('TabIcon', () => {
  it('uses primary and a heavier stroke when focused', () => {
    const { UNSAFE_getByType } = renderWithTheme(<TabIcon name="qr" focused />);
    const glyph = UNSAFE_getByType(ICONS.qr);
    expect(glyph.props).toMatchObject({
      color: lightTheme.primary,
      strokeWidth: TAB_ICON_STROKE.active,
      size: 24,
    });
  });

  it('uses foregroundMuted and the regular stroke when not focused, and stays decorative', () => {
    const { UNSAFE_getByType, queryByRole } = renderWithTheme(
      <TabIcon name="home" focused={false} />,
      'dark'
    );
    expect(UNSAFE_getByType(ICONS.home).props).toMatchObject({
      color: darkTheme.foregroundMuted,
      strokeWidth: TAB_ICON_STROKE.inactive,
    });
    expect(queryByRole('image')).toBeNull();
  });
});
