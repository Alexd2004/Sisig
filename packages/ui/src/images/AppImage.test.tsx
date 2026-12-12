import React from 'react';
import { AppState, AppStateStatus, PixelRatio, StyleSheet, View } from 'react-native';
import { act, fireEvent } from '@testing-library/react-native';
import Svg from 'react-native-svg';
import { darkTheme, lightTheme } from '../theme/brand';
import { renderWithTheme } from '../test-utils';
import { AppImage, IMAGE_FALLBACK_TEXT } from './AppImage';
import { ImageConfigProvider } from './ImageConfigProvider';

// expo-image is a native view; a plain View keeps its props for assertions.
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual('react');
  const { View: MockView } = jest.requireActual('react-native');
  return {
    Image: (props: Record<string, unknown>) =>
      createElement(MockView, { ...props, testID: 'expo-image' }),
  };
});

const URI = 'https://abc.supabase.co/storage/v1/object/public/menu/sisig.jpg';
const BLURHASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';
const ALL = { includeHiddenElements: true };

let ratioSpy: jest.SpyInstance;
beforeEach(() => {
  ratioSpy = jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
});
afterEach(() => ratioSpy.mockRestore());

describe('AppImage loading', () => {
  it('shows the blurhash over a muted surface while loading, with disk caching', () => {
    const { getByTestId } = renderWithTheme(
      <AppImage
        uri={URI}
        preset="thumbnail"
        blurhash={BLURHASH}
        accessibilityLabel="Pork sisig"
        testID="img"
      />
    );
    expect(getByTestId('expo-image', ALL).props).toMatchObject({
      source: { uri: URI },
      placeholder: { blurhash: BLURHASH },
      placeholderContentFit: 'cover',
      contentFit: 'cover',
      cachePolicy: 'memory-disk',
      recyclingKey: URI,
      transition: 150,
    });
    expect(StyleSheet.flatten(getByTestId('img').props.style)).toMatchObject({
      width: 72,
      height: 72,
      backgroundColor: lightTheme.surfaceMuted,
    });
  });

  it('has no placeholder prop without a blurhash and uses the dark muted surface', () => {
    const { getByTestId } = renderWithTheme(
      <AppImage uri={URI} preset="card" decorative testID="img" />,
      'dark'
    );
    expect(getByTestId('expo-image', ALL).props.placeholder).toBeUndefined();
    expect(StyleSheet.flatten(getByTestId('img', ALL).props.style)).toMatchObject({
      width: '100%',
      aspectRatio: 16 / 9,
      backgroundColor: darkTheme.surfaceMuted,
    });
  });
});

describe('AppImage fallback', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty', ''],
    ['blank', '   '],
  ])('shows the branded fallback for a %s URI', (_label, uri) => {
    const { queryByTestId, getByText, UNSAFE_getByType } = renderWithTheme(
      <AppImage uri={uri} preset="card" accessibilityLabel="Pork sisig" />
    );
    expect(queryByTestId('expo-image', ALL)).toBeNull();
    expect(getByText(IMAGE_FALLBACK_TEXT, ALL)).toBeTruthy();
    expect(UNSAFE_getByType(Svg)).toBeTruthy();
  });

  it('shows the fallback icon without the caption on a thumbnail', () => {
    const { queryByText, UNSAFE_getByType } = renderWithTheme(
      <AppImage uri={null} preset="thumbnail" accessibilityLabel="Pork sisig" />
    );
    expect(queryByText(IMAGE_FALLBACK_TEXT, ALL)).toBeNull();
    expect(UNSAFE_getByType(Svg)).toBeTruthy();
  });

  it('swaps a failed load for the fallback, and shows a new URI again', () => {
    const { getByTestId, queryByTestId, getByText, rerender } = renderWithTheme(
      <AppImage uri={URI} preset="card" accessibilityLabel="Pork sisig" />
    );
    act(() => {
      fireEvent(getByTestId('expo-image', ALL), 'error', { error: 'HTTP 404' });
    });
    expect(queryByTestId('expo-image', ALL)).toBeNull();
    expect(getByText(IMAGE_FALLBACK_TEXT, ALL)).toBeTruthy();

    const next = `${URI}?v=2`;
    rerender(<AppImage uri={next} preset="card" accessibilityLabel="Pork sisig" />);
    expect(getByTestId('expo-image', ALL).props.source).toEqual({ uri: next });
  });

  it('retries a failed image when the app returns to the foreground', () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    const remove = jest.fn();
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const { getByTestId, queryByTestId } = renderWithTheme(
      <AppImage uri={URI} preset="card" accessibilityLabel="Pork sisig" />
    );
    // Rows that have not failed do not listen.
    expect(listeners).toHaveLength(0);
    act(() => {
      fireEvent(getByTestId('expo-image', ALL), 'error', { error: 'offline' });
    });
    expect(queryByTestId('expo-image', ALL)).toBeNull();
    expect(listeners).toHaveLength(1);

    act(() => listeners[0]('background'));
    expect(queryByTestId('expo-image', ALL)).toBeNull();
    act(() => listeners[0]('active'));
    expect(getByTestId('expo-image', ALL).props.source).toEqual({ uri: URI });
    expect(remove).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('keeps the fallback content out of the accessibility tree', () => {
    const { getByText } = renderWithTheme(
      <AppImage uri={null} preset="card" accessibilityLabel="Pork sisig" />
    );
    expect(getByText(IMAGE_FALLBACK_TEXT, ALL).parent).toBeTruthy();
    // The visible caption is not announced separately; the container's label is.
    expect(() => getByText(IMAGE_FALLBACK_TEXT)).toThrow();
  });
});

describe('AppImage accessibility', () => {
  it('is one image element announced with its label', () => {
    const { getByRole } = renderWithTheme(
      <AppImage uri={URI} preset="thumbnail" accessibilityLabel="Pork sisig" />
    );
    expect(getByRole('image', { name: 'Pork sisig' })).toBeTruthy();
  });

  it('is hidden from screen readers when decorative', () => {
    const { getByTestId, queryByRole } = renderWithTheme(
      <AppImage uri={URI} preset="card" decorative testID="img" />
    );
    expect(queryByRole('image')).toBeNull();
    expect(getByTestId('img', ALL).props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
    expect(getByTestId('expo-image', ALL).props.accessible).toBe(false);
  });

  it('treats a blank label as decorative instead of an unnamed image', () => {
    const { getByTestId, queryByRole } = renderWithTheme(
      <AppImage uri={URI} preset="thumbnail" accessibilityLabel="  " testID="img" />
    );
    expect(queryByRole('image')).toBeNull();
    expect(getByTestId('img', ALL).props.accessibilityElementsHidden).toBe(true);
  });

  it('keeps the same source object across re-renders', () => {
    const { getByTestId, rerender } = renderWithTheme(
      <AppImage uri={URI} preset="thumbnail" accessibilityLabel="Pork sisig" />
    );
    const first = getByTestId('expo-image', ALL).props.source;
    rerender(<AppImage uri={URI} preset="thumbnail" accessibilityLabel="Pork sisig" />);
    expect(getByTestId('expo-image', ALL).props.source).toBe(first);
  });

  it('requires a label or an explicit decorative flag (type check)', () => {
    // @ts-expect-error neither accessibilityLabel nor decorative
    const missing = <AppImage uri={URI} preset="card" />;
    // @ts-expect-error a decorative image cannot also have a label
    const both = <AppImage uri={URI} preset="card" decorative accessibilityLabel="x" />;
    expect([missing, both]).toHaveLength(2);
  });
});

describe('AppImage sized requests', () => {
  it('requests a thumbnail at 72pt x 3 = 216px when Storage transformations are on', () => {
    const { getByTestId } = renderWithTheme(
      <ImageConfigProvider value={{ storageTransforms: true }}>
        <AppImage uri={URI} preset="thumbnail" accessibilityLabel="Pork sisig" />
      </ImageConfigProvider>
    );
    expect(getByTestId('expo-image', ALL).props.source).toEqual({
      uri:
        'https://abc.supabase.co/storage/v1/render/image/public/menu/sisig.jpg' +
        '?width=216&height=216&quality=70&resize=cover',
    });
    // Unchanged cache identity for recycled rows.
    expect(getByTestId('expo-image', ALL).props.recyclingKey).toBe(URI);
  });

  it('requests the card preset at its pixel size and fit', () => {
    ratioSpy.mockReturnValue(2);
    const { getByTestId } = renderWithTheme(
      <ImageConfigProvider value={{ storageTransforms: true }}>
        <AppImage uri={URI} preset="card" contentFit="contain" decorative />
      </ImageConfigProvider>
    );
    expect(getByTestId('expo-image', ALL).props.source.uri).toMatch(
      /\?width=800&height=450&quality=70&resize=contain$/
    );
  });

  it('requests the original URI by default (transformations off)', () => {
    const { getByTestId } = renderWithTheme(
      <View>
        <AppImage uri={URI} preset="thumbnail" accessibilityLabel="Pork sisig" />
      </View>
    );
    expect(getByTestId('expo-image', ALL).props.source).toEqual({ uri: URI });
  });
});
