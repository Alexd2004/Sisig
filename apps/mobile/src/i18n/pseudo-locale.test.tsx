import { act, render, screen } from '@testing-library/react-native';
import { i18n, setAppLocale } from '@sisig/i18n';
import { Points, Price, TamaguiProvider, Theme, tamaguiConfig } from '@sisig/ui';
import { ForcedUpdateScreen } from '../components/ForcedUpdateScreen';
import { SignInRequired } from '../components/SignInRequired';
import { SessionProvider, type SessionSource } from '../session/session';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const signedOut: SessionSource = {
  restore: () => Promise.resolve('signed-out'),
  subscribe: () => () => undefined,
  signOut: () => Promise.resolve(),
};

function renderShell(): void {
  render(
    <TamaguiProvider config={tamaguiConfig} defaultTheme="light">
      <Theme name="light">
        <ForcedUpdateScreen storeUrl="https://example.com" />
        <SessionProvider source={signedOut}>
          <SignInRequired
            title={i18n.t('signInRequired.rewards.title')}
            prompt={i18n.t('signInRequired.rewards.prompt')}
            returnTo="/rewards"
          >
            {null}
          </SignInRequired>
        </SessionProvider>
        <Price cents={1499} strikethrough />
        <Points value={1250} />
      </Theme>
    </TamaguiProvider>
  );
}

// PLAT-09 AC3: running the app in the en-XA pseudo-locale (EXPO_PUBLIC_LOCALE=en-XA) shows
// accented, bracketed, ~40% longer text in the shell and the shared UI kit.
describe('pseudo-locale run', () => {
  afterEach(async () => {
    await act(async () => {
      await setAppLocale('en-CA');
    });
  });

  it('renders expanded strings in the shell and shared components', async () => {
    await act(async () => {
      await setAppLocale('en-XA');
    });
    renderShell();

    const title = await screen.findByText('[Ûþðáţé ŕéǫûîŕéð~~~~~~]');
    expect(title).toBeTruthy();
    expect(screen.getByText('[Ûþðáţé ñöŵ~~~~]')).toBeTruthy();
    expect(screen.getByText('[Šîĝñ îñ~~~]')).toBeTruthy();
    expect(screen.getByText(/^\[Šîĝñ îñ ţö šéé ýöûŕ þöîñţš/)).toBeTruthy();
    // Shared components: numbers keep en-CA formatting, units and labels are pseudo-localised.
    expect(screen.getByText('$14.99')).toBeTruthy();
    expect(screen.getByLabelText('[Ŵáš $14.99~~]')).toBeTruthy();
    expect(screen.getByText('[1,250 þţš~~]')).toBeTruthy();
  });

  it('renders the same shell in plain English by default', async () => {
    renderShell();
    expect(await screen.findByText('Update required')).toBeTruthy();
    expect(screen.getByText('Sign in')).toBeTruthy();
    expect(screen.getByLabelText('Was $14.99')).toBeTruthy();
    expect(screen.getByText('1,250 pts')).toBeTruthy();
  });
});
