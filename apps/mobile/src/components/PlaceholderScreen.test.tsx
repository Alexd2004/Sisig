import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { TamaguiProvider, Theme, tamaguiConfig } from '@sisig/ui';
import { PlaceholderScreen } from './PlaceholderScreen';

function renderThemed(ui: ReactElement): void {
  render(
    <TamaguiProvider config={tamaguiConfig} defaultTheme="light">
      <Theme name="light">{ui}</Theme>
    </TamaguiProvider>
  );
}

describe('PlaceholderScreen', () => {
  it('renders the hero when given', () => {
    renderThemed(<PlaceholderScreen hero={<Text>Hero art</Text>} title="Title" note="Note" />);
    expect(screen.getByText('Hero art')).toBeTruthy();
    expect(screen.getByText('Title')).toBeTruthy();
  });

  it('renders without a hero', () => {
    renderThemed(<PlaceholderScreen title="Title" note="Note" />);
    expect(screen.queryByText('Hero art')).toBeNull();
    expect(screen.getByText('Note')).toBeTruthy();
  });
});
