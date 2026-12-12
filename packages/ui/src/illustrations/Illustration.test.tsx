import React from 'react';
import Svg, { Circle } from 'react-native-svg';
import { darkTheme, lightTheme } from '../theme/brand';
import { renderWithTheme } from '../test-utils';
import { Illustration, ILLUSTRATION_NAMES } from './Illustration';

const ALL = { includeHiddenElements: true };

describe('Illustration', () => {
  it('offers four empty-state illustrations', () => {
    expect(ILLUSTRATION_NAMES).toEqual(['emptyBag', 'noOrders', 'noRewards', 'noResults']);
  });

  it.each(ILLUSTRATION_NAMES)('renders %s at the default size, decorative', (name) => {
    const { getByTestId, UNSAFE_getByType, queryByRole } = renderWithTheme(
      <Illustration name={name} testID="art" />
    );
    expect(UNSAFE_getByType(Svg).props).toMatchObject({ width: 160, height: 160 });
    expect(getByTestId('art', ALL).props).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
    expect(queryByRole('image')).toBeNull();
  });

  it('can be labelled and sized', () => {
    const { getByRole, UNSAFE_getByType } = renderWithTheme(
      <Illustration name="noResults" size={96} accessibilityLabel="No results" />
    );
    expect(getByRole('image', { name: 'No results' })).toBeTruthy();
    expect(UNSAFE_getByType(Svg).props.width).toBe(96);
  });

  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)('fills with theme colours (%s)', (scheme, theme) => {
    const { UNSAFE_getAllByType } = renderWithTheme(<Illustration name="noRewards" />, scheme);
    const fills = UNSAFE_getAllByType(Circle).map((circle) => circle.props.fill);
    expect(fills).toEqual(expect.arrayContaining([theme.surfaceMuted, theme.accent]));
  });
});
