import { fireEvent, render, screen } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { TamaguiProvider, Theme, tamaguiConfig } from '@sisig/ui';
import { AppCmsContent } from './AppCmsContent';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const MARKDOWN =
  'See [rewards](sisig://rewards), [an offer](sisig://offers/abc) and [our story](https://sisig.test/story).';

function renderContent(): void {
  render(
    <TamaguiProvider config={tamaguiConfig} defaultTheme="light">
      <Theme name="light">
        <AppCmsContent markdown={MARKDOWN} />
      </Theme>
    </TamaguiProvider>
  );
}

describe('AppCmsContent', () => {
  it('navigates in-app for internal links', () => {
    renderContent();
    fireEvent.press(screen.getByText('rewards'));
    expect(router.push).toHaveBeenCalledWith('/rewards');
  });

  it('opens external links with expo-web-browser', () => {
    renderContent();
    fireEvent.press(screen.getByText('our story'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://sisig.test/story');
  });

  it('renders internal links without a screen as plain text', () => {
    renderContent();
    expect(screen.queryByText('an offer')).toBeNull();
    expect(screen.getByText(/an offer and/)).toBeTruthy();
  });
});
