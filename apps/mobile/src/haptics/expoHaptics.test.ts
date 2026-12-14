import * as ExpoHaptics from 'expo-haptics';
import type { AppStateStatus } from 'react-native';
import type { Haptics } from '@sisig/ui';
import { createExpoHaptics } from './expoHaptics';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

const mocked = ExpoHaptics as jest.Mocked<typeof ExpoHaptics>;

function create(
  currentState: AppStateStatus = 'active',
  platform: 'ios' | 'android' | 'web' = 'ios'
) {
  return createExpoHaptics({ appState: { currentState }, platform });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('createExpoHaptics (UXQ-08)', () => {
  describe.each(['ios', 'android'] as const)('on %s', (platform) => {
    it.each<[keyof Haptics, () => void]>([
      ['selection', () => expect(mocked.selectionAsync).toHaveBeenCalledWith()],
      ['impactLight', () => expect(mocked.impactAsync).toHaveBeenCalledWith('light')],
      [
        'notificationSuccess',
        () => expect(mocked.notificationAsync).toHaveBeenCalledWith('success'),
      ],
      [
        'notificationWarning',
        () => expect(mocked.notificationAsync).toHaveBeenCalledWith('warning'),
      ],
      ['notificationError', () => expect(mocked.notificationAsync).toHaveBeenCalledWith('error')],
    ])('%s calls the matching expo-haptics API', (method, assertCalled) => {
      create('active', platform)[method]();
      assertCalled();
      const total =
        mocked.selectionAsync.mock.calls.length +
        mocked.impactAsync.mock.calls.length +
        mocked.notificationAsync.mock.calls.length;
      expect(total).toBe(1);
    });
  });

  it.each<AppStateStatus>(['background', 'inactive'])(
    'never fires while the app is %s',
    (state) => {
      const haptics = create(state);
      haptics.selection();
      haptics.impactLight();
      haptics.notificationSuccess();
      haptics.notificationWarning();
      haptics.notificationError();
      expect(mocked.selectionAsync).not.toHaveBeenCalled();
      expect(mocked.impactAsync).not.toHaveBeenCalled();
      expect(mocked.notificationAsync).not.toHaveBeenCalled();
    }
  );

  it('reads the app state at call time', () => {
    const appState: { currentState: AppStateStatus } = { currentState: 'background' };
    const haptics = createExpoHaptics({ appState, platform: 'ios' });
    haptics.impactLight();
    appState.currentState = 'active';
    haptics.impactLight();
    expect(mocked.impactAsync).toHaveBeenCalledTimes(1);
  });

  it('does nothing on web', () => {
    create('active', 'web').notificationSuccess();
    expect(mocked.notificationAsync).not.toHaveBeenCalled();
  });

  it('swallows rejections and synchronous throws', async () => {
    mocked.impactAsync.mockRejectedValueOnce(new Error('no vibrator'));
    mocked.selectionAsync.mockImplementationOnce(() => {
      throw new Error('native module missing');
    });
    const haptics = create();
    expect(() => haptics.impactLight()).not.toThrow();
    expect(() => haptics.selection()).not.toThrow();
    // Let the rejection settle; an unhandled rejection would fail the test run.
    await new Promise((resolve) => setImmediate(resolve));
  });

  it('is frozen, so the provider value is stable and cannot be patched', () => {
    expect(Object.isFrozen(create())).toBe(true);
  });
});
