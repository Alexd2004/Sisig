import React from 'react';
import { Image, StyleSheet, Text as RNText } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { brandFonts, darkTheme, lightTheme, READING_FONT_SCALE_CAP } from '../theme/brand';
import { renderWithTheme, TestScheme } from '../test-utils';
import { CmsContent } from './CmsContent';

type ReactTestInstance = ReturnType<typeof renderWithTheme>['UNSAFE_root'];

// A CMS page as an editor would write it in CMS-04 (DATA-10 pages.body_md).
const FIXTURE = [
  '# About Sisig',
  '',
  'We cook **Filipino** street food with *care*. See [rewards](sisig://rewards) or',
  '[our story](https://sisig.test/story).',
  '',
  '## Hours',
  '',
  '- Monday to Friday',
  '- Weekends',
  '  1. Saturday',
  '  2. Sunday',
  '',
  '### Find us',
  '',
  '![The counter](https://cdn.sisig.test/counter.webp)',
  '',
  '> Quoted review',
  '',
  '---',
  '',
  'Email [us](mailto:hello@sisig.test), call [us](tel:5555550100) or [click](javascript:alert(1)).',
  '',
  '<script>alert("x")</script> <b>bold?</b>',
  '',
  '![tracker](http://insecure.test/pixel.gif)',
].join('\n');

function renderFixture(scheme: TestScheme = 'light', markdown = FIXTURE) {
  const onLinkPress = jest.fn();
  const utils = renderWithTheme(
    <CmsContent markdown={markdown} onLinkPress={onLinkPress} testID="cms" />,
    scheme
  );
  return { ...utils, onLinkPress };
}

/** Outermost host Text nodes (nested spans inherit their settings). */
function outerTextNodes(root: ReactTestInstance): ReactTestInstance[] {
  return root.findAll((node: ReactTestInstance) => node.type === RNText && !hasTextAncestor(node));
}

function hasTextAncestor(node: ReactTestInstance): boolean {
  let parent = node.parent;
  while (parent) {
    if (parent.type === RNText) {
      return true;
    }
    parent = parent.parent;
  }
  return false;
}

describe.each(['light', 'dark'] as const)('CmsContent in %s mode', (scheme) => {
  const theme = scheme === 'light' ? lightTheme : darkTheme;

  it('renders headings with the heading font and the header role', () => {
    const { getByText } = renderFixture(scheme);
    const title = getByText('About Sisig');
    expect(title.props.accessibilityRole).toBe('header');
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({
      fontFamily: brandFonts.heading,
      fontSize: 28,
      color: theme.foreground,
    });
    expect(StyleSheet.flatten(getByText('Hours').props.style)).toMatchObject({ fontSize: 22 });
    expect(StyleSheet.flatten(getByText('Find us').props.style)).toMatchObject({ fontSize: 18 });
  });

  it('renders paragraphs and list items in the body font and theme colour', () => {
    const { getByText } = renderFixture(scheme);
    expect(StyleSheet.flatten(getByText('Monday to Friday').props.style)).toMatchObject({
      fontFamily: brandFonts.body,
      color: theme.foreground,
    });
    expect(getByText('Saturday')).toBeTruthy();
    // Ordered numbers are announced; bullets are decorative.
    expect(getByText('1.')).toBeTruthy();
    expect(getByText('2.')).toBeTruthy();
    expect(() => getByText('\u2022')).toThrow();
  });

  it('styles links with the primary colour', () => {
    const { getByText } = renderFixture(scheme);
    expect(StyleSheet.flatten(getByText('rewards').props.style)).toMatchObject({
      color: theme.primary,
      textDecorationLine: 'underline',
    });
  });

  it('lets every text node scale to READING_FONT_SCALE_CAP with no fixed height or line limit', () => {
    const { UNSAFE_root } = renderFixture(scheme);
    const nodes = outerTextNodes(UNSAFE_root);
    expect(nodes.length).toBeGreaterThan(8);
    for (const node of nodes) {
      expect(node.props.allowFontScaling).not.toBe(false);
      expect(node.props.maxFontSizeMultiplier).toBe(READING_FONT_SCALE_CAP);
      expect(node.props.numberOfLines).toBeUndefined();
      expect(StyleSheet.flatten(node.props.style)?.height).toBeUndefined();
    }
  });
});

describe('CmsContent links', () => {
  it('reports internal and external links to the caller', () => {
    const { getByText, onLinkPress } = renderFixture();
    fireEvent.press(getByText('rewards'));
    expect(onLinkPress).toHaveBeenLastCalledWith({ kind: 'internal', url: 'sisig://rewards' });
    fireEvent.press(getByText('our story'));
    expect(onLinkPress).toHaveBeenLastCalledWith({
      kind: 'external',
      url: 'https://sisig.test/story',
    });
    expect(getByText('rewards').props.accessibilityRole).toBe('link');
  });

  it('renders mailto, tel and javascript links as plain text that cannot be pressed', () => {
    const { UNSAFE_root, getByText } = renderFixture();
    const paragraph = getByText(/^Email us, call us or click\.$/);
    const pressable = UNSAFE_root.findAll(
      (node: ReactTestInstance) => node.type === RNText && typeof node.props.onPress === 'function'
    );
    expect(pressable.map((node: ReactTestInstance) => node.props.children)).toEqual([
      ['rewards'],
      ['our story'],
    ]);
    expect(paragraph.props.onPress).toBeUndefined();
  });

  it('renders internal links the app cannot open as plain text', () => {
    const onLinkPress = jest.fn();
    const { getByText } = renderWithTheme(
      <CmsContent
        markdown="[offer](sisig://offers/x) and [rewards](sisig://rewards)"
        onLinkPress={onLinkPress}
        canOpenInternalLink={(url) => url === 'sisig://rewards'}
      />
    );
    expect(getByText('rewards').props.accessibilityRole).toBe('link');
    expect(() => getByText('offer')).toThrow();
    expect(getByText(/offer and/)).toBeTruthy();
  });
});

describe('CmsContent safety', () => {
  it('shows raw HTML as literal text, never as markup', () => {
    const { getByText } = renderFixture();
    expect(getByText('<script>alert("x")</script> <b>bold?</b>')).toBeTruthy();
  });

  it('loads https images with their alt text and drops non-https images', () => {
    const { UNSAFE_getAllByType } = renderFixture();
    const images = UNSAFE_getAllByType(Image);
    expect(images).toHaveLength(1);
    expect(images[0].props.source).toEqual({ uri: 'https://cdn.sisig.test/counter.webp' });
    expect(images[0].props.accessibilityLabel).toBe('The counter');
    expect(StyleSheet.flatten(images[0].props.style)).toMatchObject({
      width: '100%',
      aspectRatio: 16 / 9,
    });
  });

  it('takes the aspect ratio from the loaded image', () => {
    const { UNSAFE_getByType } = renderFixture('light', '![x](https://cdn.sisig.test/a.webp)');
    fireEvent(UNSAFE_getByType(Image), 'load', {
      nativeEvent: { source: { width: 1200, height: 600, uri: 'https://cdn.sisig.test/a.webp' } },
    });
    expect(StyleSheet.flatten(UNSAFE_getByType(Image).props.style)).toMatchObject({
      aspectRatio: 2,
    });
  });

  it('shows a linked image as its alt text inside the link', () => {
    const { getByText, onLinkPress } = renderFixture(
      'light',
      '[![Our logo](https://cdn.sisig.test/logo.png)](https://sisig.test)'
    );
    fireEvent.press(getByText('Our logo'));
    expect(onLinkPress).toHaveBeenCalledWith({ kind: 'external', url: 'https://sisig.test' });
  });

  it('hides images without alt text from screen readers', () => {
    const { UNSAFE_getByType } = renderFixture('light', '![](https://cdn.sisig.test/a.webp)');
    const image = UNSAFE_getByType(Image);
    expect(image.props.accessible).toBe(false);
    expect(image.props.accessibilityElementsHidden).toBe(true);
  });

  it('removes an image that fails to load', () => {
    const { UNSAFE_getByType, UNSAFE_queryAllByType } = renderFixture(
      'light',
      'Before ![x](https://cdn.sisig.test/missing.webp) after'
    );
    fireEvent(UNSAFE_getByType(Image), 'error');
    expect(UNSAFE_queryAllByType(Image)).toHaveLength(0);
  });

  it('renders nothing for empty content', () => {
    const { getByTestId } = renderFixture('light', '');
    expect(getByTestId('cms').children).toHaveLength(0);
  });
});
