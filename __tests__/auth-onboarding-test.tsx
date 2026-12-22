import { within } from '@testing-library/react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Platform, Share } from 'react-native';

import type { AuthContextValue } from '@/auth/auth-context';
import { FULL_SHARING_NOTICE } from '@/household/invite';
import * as supabaseModule from '@/lib/supabase';
import { getReminderPermission, openReminderBatterySettings, requestReminderPermission } from '@/reminders/device';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockAuthState: { current: AuthContextValue } = {
  current: makeAuthState(),
};

function makeAuthState(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'signed-out',
    session: null,
    user: null,
    household: null,
    member: null,
    members: [],
    pendingInviteCode: null,
    error: null,
    setPendingInviteCode: jest.fn(async (code: string | null) => {
      mockAuthState.current.pendingInviteCode = code;
    }),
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
    ...overrides,
  };
}

jest.mock('@/auth/auth-context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => mockAuthState.current,
}));

jest.mock('@/periods/periods-context', () => ({
  PeriodsProvider: ({ children }: { children: ReactNode }) => children,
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
  DaysOffProvider: ({ children }: { children: ReactNode }) => children,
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

jest.mock('@/predictions/predictions-context', () => ({
  PredictionsProvider: ({ children }: { children: ReactNode }) => children,
  usePredictions: () => ({
    predictions: [],
    loading: false,
    error: null,
    refreshPredictions: jest.fn(async () => {}),
  }),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
}));

jest.mock('@/reminders/device', () => ({
  getReminderPermission: jest.fn(async () => false),
  requestReminderPermission: jest.fn(async () => true),
  openReminderBatterySettings: jest.fn(async () => {}),
}));

const APP = './src/app';

describe('auth, onboarding, and settings flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(null);
    mockAuthState.current = makeAuthState();
  });
  afterEach(() => jest.restoreAllMocks());

  test('redirects signed-out users to Sign in with Google', async () => {
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Welcome to Lunari' })).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Continue with Google' });
    await fireEvent.press(button);
    expect(mockAuthState.current.signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  function makeJoiningAuthState() {
    return makeAuthState({
      status: 'needs-household',
      user: {
        id: 'u-2',
        email: 'lyn@example.test',
        app_metadata: {},
        aud: 'authenticated',
        created_at: '2026-12-12T00:00:00Z',
        user_metadata: { full_name: 'Lyn' },
      },
      pendingInviteCode: 'K7M2XP',
    });
  }

  test.each([
    [/^I track my cycle\./, 'member'],
    [/^I’m just planning\./, 'planner'],
  ] as const)('joining needs the sharing notice and a role: %s joins as a %s', async (choice, role) => {
    mockAuthState.current = makeJoiningAuthState();
    await renderRouter(APP, { initialUrl: '/onboarding' });

    expect(await screen.findByText(FULL_SHARING_NOTICE)).toBeTruthy();
    expect(await screen.findByText(/Joining Dee Family/)).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();

    const joinDisabled = () =>
      screen.getByRole('button', { name: 'Join household' }).props.accessibilityState?.disabled;
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'I understand everything in this household is shared' }),
    );
    expect(joinDisabled()).toBe(true);

    await fireEvent.press(screen.getByRole('radio', { name: choice }));
    expect(screen.getByRole('radio', { checked: true, name: choice })).toBeTruthy();
    expect(joinDisabled()).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Join household' }));

    expect(mockAuthState.current.joinHousehold).toHaveBeenCalledTimes(1);
    expect(mockAuthState.current.joinHousehold).toHaveBeenCalledWith({
      inviteCode: 'K7M2XP',
      displayName: 'Lyn',
      role,
    });
  });

  test('choosing a role is not enough to join without accepting the sharing notice', async () => {
    mockAuthState.current = makeJoiningAuthState();
    await renderRouter(APP, { initialUrl: '/onboarding' });

    await fireEvent.press(await screen.findByRole('radio', { name: /^I’m just planning/ }));
    const joinButton = screen.getByRole('button', { name: 'Join household' });
    expect(joinButton.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(joinButton);
    expect(mockAuthState.current.joinHousehold).not.toHaveBeenCalled();
  });

  test('creating a household does not ask for a role', async () => {
    mockAuthState.current = makeAuthState({ status: 'needs-household' });
    await renderRouter(APP, { initialUrl: '/onboarding' });

    expect(await screen.findByLabelText('Household name')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  test('Android onboarding offers notification permission and battery settings before joining', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockAuthState.current = makeAuthState({ status: 'needs-household' });
    await renderRouter(APP, { initialUrl: '/onboarding' });

    const allow = await screen.findByRole('button', { name: 'Allow notifications' });
    expect(allow.props.accessibilityState?.disabled).toBe(false);
    await fireEvent.press(allow);
    expect(await screen.findByText('Notifications allowed on this phone')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Allow notifications' }).props.accessibilityState?.disabled).toBe(true);
    expect(requestReminderPermission).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Battery settings' }));
    await waitFor(() => {
      expect(openReminderBatterySettings).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('button', { name: 'Create household' })).toBeTruthy();
  });

  test('Android shows notifications as allowed and disables the button when permission was already granted', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(getReminderPermission).mockResolvedValueOnce(true);
    mockAuthState.current = makeAuthState({ status: 'needs-household' });
    await renderRouter(APP, { initialUrl: '/onboarding' });

    expect(await screen.findByText('Notifications allowed on this phone')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Allow notifications' }).props.accessibilityState?.disabled).toBe(true);
    expect(requestReminderPermission).not.toHaveBeenCalled();
  });

  test('invite link saves pending code before redirecting signed-out users to sign in', async () => {
    await renderRouter(APP, { initialUrl: '/join/3K3FWF' });

    expect(await screen.findByRole('header', { name: 'Welcome to Lunari' })).toBeTruthy();
    expect(mockAuthState.current.setPendingInviteCode).toHaveBeenCalledWith('3K3FWF');
    expect(screen.getByText('3K3FWF')).toBeTruthy();
  });

  function makeReadyAuthState() {
    return makeAuthState({
      status: 'ready',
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
      member: {
        id: 'm-1',
        household_id: 'h-1',
        auth_user_id: 'u-1',
        display_name: 'Errol',
        color: 'berry',
        cycle_length: 26,
        role: 'member' as const,
        period_length_override: null,
        reminder_time: '08:00',
        timezone: 'Asia/Manila',
        created_at: '2026-12-12T00:00:00Z',
      },
      members: [
        {
          id: 'm-1',
          household_id: 'h-1',
          auth_user_id: 'u-1',
          display_name: 'Errol',
          color: 'berry',
          cycle_length: 26,
          role: 'member' as const,
          period_length_override: null,
          reminder_time: '08:00',
          timezone: 'Asia/Manila',
          created_at: '2026-12-12T00:00:00Z',
        },
        {
          id: 'm-2',
          household_id: 'h-1',
          auth_user_id: 'u-2',
          display_name: 'Lyn',
          color: 'plum',
          cycle_length: 26,
          role: 'member' as const,
          period_length_override: null,
          reminder_time: '08:00',
          timezone: 'Asia/Manila',
          created_at: '2026-12-12T00:01:00Z',
        },
      ],
    });
  }

  test('Settings displays the household invite code and all household members with their colours', async () => {
    mockAuthState.current = makeReadyAuthState();

    await renderRouter(APP, { initialUrl: '/settings' });

    expect(await screen.findByText('K7M2XP')).toBeTruthy();
    expect(screen.getAllByText('Errol').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Lyn').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Members & colours')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share link' })).toBeTruthy();
  });

  test.each([
    ['Rename household', 'Household name', 'renameHousehold', 'Dee Family', 'The Dee Home'],
    ['Edit name', 'Your name', 'renameSelf', 'Errol', 'Errol Dee'],
  ] as const)('Settings %s validates and saves a trimmed name', async (button, label, action, currentName, nextName) => {
    const rename = jest.fn(async () => {});
    mockAuthState.current = Object.assign(makeReadyAuthState(), { [action]: rename });
    await renderRouter(APP, { initialUrl: '/settings' });

    const ownRow = await screen.findByTestId('settings-member-m-1');
    expect(within(ownRow).getByRole('button', { name: 'Edit name' })).toBeTruthy();
    expect(within(screen.getByTestId('settings-member-m-2')).queryByRole('button', { name: 'Edit name' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: button }));
    const input = screen.getByLabelText(label);
    expect(input.props.value).toBe(currentName);

    for (const invalid of ['   ', 'x'.repeat(81)]) {
      await fireEvent.changeText(input, invalid);
      await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
      expect(screen.getByText('Enter a name with 1 to 80 characters.')).toBeTruthy();
      expect(rename).not.toHaveBeenCalled();
    }

    await fireEvent.changeText(input, `  ${nextName}  `);
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
    expect(rename).toHaveBeenCalledWith(nextName);
    await waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
  });

  test('renders error screen with retry and sign out when household fetch fails', async () => {
    mockAuthState.current = makeAuthState({
      status: 'error',
      error: 'Network timeout',
    });

    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Could not load your household' })).toBeTruthy();
    expect(screen.getByText('Network timeout')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockAuthState.current.refreshHousehold).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(mockAuthState.current.signOut).toHaveBeenCalledTimes(1);
  });

  test('displays error on sign-in screen when signInWithGoogle rejects', async () => {
    mockAuthState.current = makeAuthState({
      status: 'signed-out',
      signInWithGoogle: jest.fn(async () => {
        throw new Error('Browser launch failed');
      }),
    });

    await renderRouter(APP, { initialUrl: '/sign-in' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByText('Browser launch failed')).toBeTruthy();
  });

  test('handles clipboard and share failures in Settings without unhandled rejections', async () => {
    mockAuthState.current = makeAuthState({
      status: 'ready',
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
      member: {
        id: 'm-1',
        household_id: 'h-1',
        auth_user_id: 'u-1',
        display_name: 'Errol',
        color: 'berry',
        cycle_length: 26,
        role: 'member' as const,
        period_length_override: null,
        reminder_time: '08:00',
        timezone: 'Asia/Manila',
        created_at: '2026-12-12T00:00:00Z',
      },
      members: [],
    });

    (Clipboard.setStringAsync as jest.Mock).mockRejectedValue(new Error('Clipboard unavailable'));
    const shareSpy = jest.spyOn(Share, 'share').mockRejectedValue(new Error('Share cancelled'));

    await renderRouter(APP, { initialUrl: '/settings' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Copy code' }));
    expect(await screen.findByText('Could not copy to clipboard')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Share link' }));
    expect(await screen.findByText('Could not copy to clipboard')).toBeTruthy();

    shareSpy.mockRestore();
  });

  test('native auth callback uses route search params even when getInitialURL points elsewhere', async () => {
    const exchangeCodeForSession = jest.fn(async () => ({ error: null }));
    const supabaseSpy = jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue({
      auth: { exchangeCodeForSession },
    } as unknown as SupabaseClient);
    const initialUrlSpy = jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('lunari://join/K7M2XP');

    await renderRouter(APP, { initialUrl: '/auth/callback?code=pkce-warm-999' });

    await waitFor(() => {
      expect(exchangeCodeForSession).toHaveBeenCalledWith('pkce-warm-999');
    });

    supabaseSpy.mockRestore();
    initialUrlSpy.mockRestore();
  });
});
