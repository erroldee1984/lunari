import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import * as layoutHook from '@/shell/use-shell-layout';

jest.mock('@/auth/auth-context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    status: 'ready',
    session: null,
    user: { id: 'u-1', email: 'errol@example.test' },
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
        period_length_override: null,
        reminder_time: '08:00',
        timezone: 'Asia/Manila',
        created_at: '2026-12-12T00:00:00Z',
      },
    ],
    pendingInviteCode: null,
    error: null,
    setPendingInviteCode: jest.fn(),
    signInWithGoogle: jest.fn(),
    signOut: jest.fn(),
    refreshHousehold: jest.fn(),
    createHousehold: jest.fn(),
    previewInvite: jest.fn(),
    joinHousehold: jest.fn(),
    updateMemberCycleLength: jest.fn(),
    updateMemberColor: jest.fn(),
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
    refreshPredictions: jest.fn(),
  }),
}));

jest.mock('@/periods/periods-context', () => ({
  PeriodsProvider: ({ children }: { children: ReactNode }) => children,
  usePeriods: () => ({
    periods: [],
    loading: false,
    error: null,
    refreshPeriods: jest.fn(),
    createPeriod: jest.fn(),
    updatePeriod: jest.fn(),
  }),
}));

// Drive the real route tree in src/app.
const APP = './src/app';

describe('app shell', () => {
  afterEach(() => jest.restoreAllMocks());

  test('opens on Home and navigates to each section from the phone tab bar', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Home' })).toBeTruthy();
    for (const name of ['Planner', 'History', 'Settings', 'Home']) {
      await fireEvent.press(screen.getByRole('tab', { name }));
      expect(await screen.findByRole('header', { name })).toBeTruthy();
    }
  });

  test('the log action opens the log screen', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Log a period' }));
    expect(await screen.findByRole('header', { name: 'Log a period' })).toBeTruthy();
  });

  test('wide screens get the sidebar with the brand', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/planner' });

    expect(await screen.findByRole('header', { name: 'Planner' })).toBeTruthy();
    expect(screen.getByText('Lunari')).toBeTruthy();
  });
});
