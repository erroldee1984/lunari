import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { AuthContextValue } from '@/auth/auth-context';
import SettingsScreen from '@/app/(tabs)/settings';
import * as layoutHook from '@/shell/use-shell-layout';
import * as apkReleaseCheck from '@/updates/apk-release-check';
import {
  formatUpdatedDate,
  formatVersionLine,
  readAppVersionInfo,
} from '@/updates/app-version';
import { resetApkReleaseCheckForTests } from '@/updates/use-new-apk-notice';

const mockNativeApplicationVersion = { current: '1.2.3' as string | null };
const mockExpoConfig = {
  current: {
    version: '1.0.0',
    extra: { builtAt: '2026-12-19T06:00:00.000Z' },
  } as { version?: string; extra?: Record<string, unknown> } | null,
};
const mockUpdatesState = {
  current: {
    currentlyRunning: {
      isEmbeddedLaunch: true,
      createdAt: undefined as Date | undefined,
    },
    isUpdatePending: false,
  },
};
const mockUseUpdates = jest.fn(() => mockUpdatesState.current);
const mockReloadAsync = jest.fn(async () => {});

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-application', () => ({
  get nativeApplicationVersion() {
    return mockNativeApplicationVersion.current;
  },
}));

jest.mock('expo-updates', () => ({
  useUpdates: () => mockUseUpdates(),
  reloadAsync: () => mockReloadAsync(),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockExpoConfig.current;
    },
  },
}));

const MEMBER = {
  id: 'm-1',
  household_id: 'h-1',
  auth_user_id: 'u-1',
  display_name: 'Errol',
  color: 'berry' as const,
  cycle_length: 26,
  role: 'member' as const,
  period_length_override: null,
  reminder_time: '08:00',
  timezone: 'Asia/Manila',
  created_at: '2026-12-12T00:00:00Z',
};

const mockAuthState: AuthContextValue = {
  status: 'ready',
  session: null,
  user: {
    id: 'u-1',
    email: 'errol@example.test',
    app_metadata: {},
    aud: 'authenticated',
    created_at: '2026-12-12T00:00:00Z',
    user_metadata: { full_name: 'Errol' },
  },
  household: {
    id: 'h-1',
    name: 'Dee Family',
    invite_code: 'K7M2XP',
    holiday_country: 'PH',
    created_at: '2026-12-12T00:00:00Z',
  },
  member: MEMBER,
  members: [MEMBER],
  pendingInviteCode: null,
  error: null,
  setPendingInviteCode: jest.fn(async () => {}),
  signInWithGoogle: jest.fn(async () => ({ ok: true })),
  signOut: jest.fn(async () => {}),
  refreshHousehold: jest.fn(async () => {}),
  createHousehold: jest.fn(async () => {}),
  previewInvite: jest.fn(async () => ({ id: 'h-1', name: 'Dee Family', member_count: 1 })),
  joinHousehold: jest.fn(async () => {}),
  updateMemberCycleLength: jest.fn(async () => {}),
  renameHousehold: jest.fn(async () => {}),
  renameSelf: jest.fn(async () => {}),
  leaveHousehold: jest.fn(async () => {}),
  updateMemberColor: jest.fn(async () => {}),
  setMemberRole: jest.fn(async () => {}),
};

jest.mock('@/auth/auth-context', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/periods/periods-context', () => ({
  usePeriods: () => ({
    periods: [],
    loading: false,
    error: null,
    refreshPeriods: jest.fn(async () => {}),
    createPeriod: jest.fn(),
    updatePeriod: jest.fn(),
    deletePeriod: jest.fn(async () => {}),
    clearPeriodDay: jest.fn(async () => {}),
    savePeriodDaySymptoms: jest.fn(async () => {}),
    deleteMyPeriodData: jest.fn(),
  }),
}));

jest.mock('@/days-off/days-off-context', () => ({
  useDaysOff: () => ({
    country: 'PH',
    holidays: [],
    customDaysOff: [],
    loading: false,
    error: null,
    reloadDaysOff: jest.fn(),
    refreshHolidays: jest.fn(),
    addCustomDayOff: jest.fn(),
    removeCustomDayOff: jest.fn(),
  }),
}));

jest.mock('@/reminders/reminders-section', () => ({
  RemindersSection: () => null,
}));

jest.mock('@/data-rights/your-data-section', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    YourDataSection: () => <Text>Your data</Text>,
  };
});

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderSettings() {
  return render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <SettingsScreen />
    </SafeAreaProvider>,
  );
}

describe('app version formatting and reading', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    resetApkReleaseCheckForTests();
    jest.spyOn(apkReleaseCheck, 'checkForNewerApk').mockResolvedValue(null);
    mockNativeApplicationVersion.current = '1.2.3';
    mockExpoConfig.current = {
      version: '1.0.0',
      extra: { builtAt: '2026-12-19T06:00:00.000Z' },
    };
    mockUpdatesState.current = {
      currentlyRunning: {
        isEmbeddedLaunch: true,
        createdAt: undefined,
      },
      isUpdatePending: false,
    };
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalPlatform, configurable: true });
    jest.restoreAllMocks();
  });

  test('formats ISO timestamps and Date instances as calendar dates', () => {
    expect(formatUpdatedDate('2026-12-19T12:00:00.000Z')).toBe('Dec 19, 2026');
    expect(formatUpdatedDate(new Date(2026, 11, 19, 9, 30))).toBe('Dec 19, 2026');
    expect(formatUpdatedDate('')).toBeNull();
    expect(formatUpdatedDate('not-a-date')).toBeNull();
    expect(formatUpdatedDate(null)).toBeNull();
  });

  test('formats the quiet footer line with version and updated date', () => {
    expect(
      formatVersionLine({ version: '1.1.0', updatedAt: '2026-12-19T12:00:00.000Z' }),
    ).toBe('Lunari 1.1.0 · Updated Dec 19, 2026');
    expect(formatVersionLine({ version: '1.1.0', updatedAt: null })).toBe('Lunari 1.1.0');
    expect(
      formatVersionLine({ version: null, updatedAt: '2026-12-19T12:00:00.000Z' }),
    ).toBe('Lunari · Updated Dec 19, 2026');
    expect(formatVersionLine({ version: '  ', updatedAt: 'bad' })).toBe('Lunari');
  });

  test('reads nativeApplicationVersion on Android and app config version on web', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    expect(readAppVersionInfo()).toEqual({
      version: '1.2.3',
      updatedAt: '2026-12-19T06:00:00.000Z',
    });

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    expect(readAppVersionInfo()).toEqual({
      version: '1.0.0',
      updatedAt: '2026-12-19T06:00:00.000Z',
    });
  });

  test('falls back to app config version on Android when nativeApplicationVersion is null', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockNativeApplicationVersion.current = null;
    expect(readAppVersionInfo()).toEqual({
      version: '1.0.0',
      updatedAt: '2026-12-19T06:00:00.000Z',
    });
  });

  test('returns null updatedAt when extra.builtAt is missing or blank', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    mockExpoConfig.current = { version: '1.0.0', extra: { builtAt: '  ' } };
    expect(readAppVersionInfo()).toEqual({
      version: '1.0.0',
      updatedAt: null,
    });
  });

  test('renders Settings on Android phone with the APK version and build date below Your data', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    mockNativeApplicationVersion.current = '1.1.0';
    mockExpoConfig.current = {
      version: '1.0.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };

    const { toJSON } = await renderSettings();

    expect(screen.getByText('Lunari 1.1.0 · Updated Dec 19, 2026')).toBeTruthy();
    const serialized = JSON.stringify(toJSON());
    expect(serialized.indexOf('Your data')).toBeGreaterThan(-1);
    expect(serialized.indexOf('settings-version-footer')).toBeGreaterThan(
      serialized.indexOf('Your data'),
    );
  });

  test('renders Settings on desktop web with the app config version and build date below Your data without calling expo-updates', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    mockNativeApplicationVersion.current = '9.9.9';
    mockExpoConfig.current = {
      version: '1.0.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };
    mockUpdatesState.current = {
      currentlyRunning: {
        isEmbeddedLaunch: false,
        createdAt: new Date(2026, 11, 25, 10, 0),
      },
      isUpdatePending: true,
    };

    const { toJSON } = await renderSettings();

    expect(screen.getByText('Lunari 1.0.0 · Updated Dec 19, 2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update ready · Restart' })).toBeNull();
    expect(mockUseUpdates).not.toHaveBeenCalled();
    const serialized = JSON.stringify(toJSON());
    expect(serialized.indexOf('Your data')).toBeGreaterThan(-1);
    expect(serialized.indexOf('settings-version-footer')).toBeGreaterThan(
      serialized.indexOf('Your data'),
    );
  });

  test('renders OTA publish time when running an OTA update on Android', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    mockNativeApplicationVersion.current = '1.1.0';
    mockExpoConfig.current = {
      version: '1.1.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };
    mockUpdatesState.current = {
      currentlyRunning: {
        isEmbeddedLaunch: false,
        createdAt: new Date(2026, 11, 22, 9, 0),
      },
      isUpdatePending: false,
    };

    await renderSettings();

    expect(screen.getByText('Lunari 1.1.0 · Updated Dec 22, 2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update ready · Restart' })).toBeNull();
  });

  test('renders Update ready · Restart when an OTA update is pending and calls reloadAsync on press', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    mockNativeApplicationVersion.current = '1.1.0';
    mockExpoConfig.current = {
      version: '1.1.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };
    mockUpdatesState.current = {
      currentlyRunning: {
        isEmbeddedLaunch: true,
        createdAt: new Date(2026, 11, 25, 9, 0),
      },
      isUpdatePending: true,
    };

    await renderSettings();

    // Embedded launch still uses the APK build time, not currentlyRunning.createdAt.
    expect(screen.getByText('Lunari 1.1.0 · Updated Dec 19, 2026')).toBeTruthy();
    const restartButton = screen.getByRole('button', { name: 'Update ready · Restart' });
    await fireEvent.press(restartButton);
    expect(mockReloadAsync).toHaveBeenCalledTimes(1);
  });

  test('guards rapid restart presses with a ref, updates accessibility label, and recovers on error', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    mockNativeApplicationVersion.current = '1.1.0';
    mockExpoConfig.current = {
      version: '1.1.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };
    mockUpdatesState.current = {
      currentlyRunning: {
        isEmbeddedLaunch: true,
        createdAt: new Date(2026, 11, 25, 9, 0),
      },
      isUpdatePending: true,
    };

    let rejectReload!: (reason?: unknown) => void;
    mockReloadAsync.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectReload = reject;
        }),
    );

    await renderSettings();

    const restartButton = screen.getByRole('button', { name: 'Update ready · Restart' });
    // RNTL v14 wraps every fireEvent.press in async act(), so calling two in
    // Promise.all overlaps React 19 act() scopes. Invoke the Pressable's own
    // onPress handler twice synchronously inside one act() to hit the pre-rerender race.
    let fiber = (
      restartButton as unknown as {
        unstable_fiber?: {
          memoizedProps?: { onPress?: () => unknown };
          return?: unknown;
        } | null;
      }
    ).unstable_fiber;
    let onPress: (() => unknown) | undefined;
    while (fiber) {
      if (typeof fiber.memoizedProps?.onPress === 'function') {
        onPress = fiber.memoizedProps.onPress;
        break;
      }
      fiber = fiber.return as typeof fiber;
    }
    expect(onPress).toBeDefined();
    if (!onPress) {
      throw new Error('Expected Pressable onPress handler');
    }

    await act(async () => {
      onPress();
      onPress();
    });

    expect(mockReloadAsync).toHaveBeenCalledTimes(1);
    const restartingButton = screen.getByRole('button', { name: 'Restarting…' });
    expect(restartingButton.props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByText('Restarting…')).toBeTruthy();

    await act(async () => {
      rejectReload(new Error('reload failed'));
    });

    const recoveredButton = screen.getByRole('button', { name: 'Update ready · Restart' });
    expect(recoveredButton.props.accessibilityState?.disabled).toBeFalsy();
    await fireEvent.press(recoveredButton);
    expect(mockReloadAsync).toHaveBeenCalledTimes(2);
  });

  test('renders New version available · Download on Android and opens stable APK link on press', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    jest.spyOn(apkReleaseCheck, 'checkForNewerApk').mockResolvedValue('1.2.0');
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    mockNativeApplicationVersion.current = '1.1.0';
    mockExpoConfig.current = {
      version: '1.1.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };

    await renderSettings();

    const downloadLink = await screen.findByRole('link', {
      name: 'New version 1.2.0 available · Download',
    });
    expect(downloadLink).toBeTruthy();
    await fireEvent.press(downloadLink);
    expect(openUrlSpy).toHaveBeenCalledWith(
      'https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk',
    );
  });

  test('renders Update ready · Restart before New version available · Download when both exist', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    jest.spyOn(apkReleaseCheck, 'checkForNewerApk').mockResolvedValue('1.2.0');
    mockNativeApplicationVersion.current = '1.1.0';
    mockExpoConfig.current = {
      version: '1.1.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };
    mockUpdatesState.current = {
      currentlyRunning: { isEmbeddedLaunch: true, createdAt: undefined },
      isUpdatePending: true,
    };

    const { toJSON } = await renderSettings();

    expect(screen.getByRole('button', { name: 'Update ready · Restart' })).toBeTruthy();
    expect(
      await screen.findByRole('link', { name: 'New version 1.2.0 available · Download' }),
    ).toBeTruthy();

    const serialized = JSON.stringify(toJSON());
    const restartIdx = serialized.indexOf('Update ready · Restart');
    const downloadIdx = serialized.indexOf('New version 1.2.0 available · Download');
    expect(restartIdx).toBeGreaterThan(-1);
    expect(downloadIdx).toBeGreaterThan(restartIdx);
  });

  test('never checks GitHub releases or shows Download notice on web', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    const checkSpy = jest.spyOn(apkReleaseCheck, 'checkForNewerApk').mockResolvedValue('2.0.0');
    mockExpoConfig.current = {
      version: '1.0.0',
      extra: { builtAt: '2026-12-19T12:00:00.000Z' },
    };

    await renderSettings();

    expect(checkSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /New version .* available · Download/ })).toBeNull();
  });
});

describe('app.config.js build timestamp', () => {
  const originalGoogleServices = process.env.GOOGLE_SERVICES_JSON;

  afterEach(() => {
    if (originalGoogleServices === undefined) delete process.env.GOOGLE_SERVICES_JSON;
    else process.env.GOOGLE_SERVICES_JSON = originalGoogleServices;
  });

  test('stamps extra.builtAt while preserving existing extra and android config', () => {
    delete process.env.GOOGLE_SERVICES_JSON;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appConfig = require('../app.config.js');
    const result = appConfig({
      config: {
        name: 'Lunari',
        version: '1.0.0',
        android: { package: 'io.github.erroldee1984.lunari' },
        extra: { eas: { projectId: 'test-id' } },
      },
    });

    expect(result.extra.eas).toEqual({ projectId: 'test-id' });
    expect(typeof result.extra.builtAt).toBe('string');
    expect(Number.isNaN(new Date(result.extra.builtAt).getTime())).toBe(false);
    expect(result.android).toEqual({ package: 'io.github.erroldee1984.lunari' });
  });
});
