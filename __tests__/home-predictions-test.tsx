import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import type { AuthContextValue } from '@/auth/auth-context';
import * as periodDates from '@/periods/dates';
import type { PeriodsContextValue } from '@/periods/periods-context';
import type { Period } from '@/periods/types';
import type { PredictionsContextValue } from '@/predictions/predictions-context';
import type { Prediction } from '@/predictions/types';
import * as layoutHook from '@/shell/use-shell-layout';

const MEMBERS = [
  {
    id: 'm-lyn',
    household_id: 'h-1',
    auth_user_id: 'u-1',
    display_name: 'Lyn',
    color: 'berry' as const,
    cycle_length: 26,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'm-carla',
    household_id: 'h-1',
    auth_user_id: 'u-2',
    display_name: 'Carla',
    color: 'lavender' as const,
    cycle_length: 26,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-01T00:01:00Z',
  },
  {
    id: 'm-dani',
    household_id: 'h-1',
    auth_user_id: 'u-3',
    display_name: 'Dani',
    color: 'teal' as const,
    cycle_length: 28,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-01T00:02:00Z',
  },
];

const mockAuthState: AuthContextValue = {
  status: 'ready',
  session: null,
  user: {
    id: 'u-1',
    email: 'lyn@example.test',
    app_metadata: {},
    aud: 'authenticated',
    created_at: '2026-12-01T00:00:00Z',
    user_metadata: { full_name: 'Lyn' },
  },
  household: {
    id: 'h-1',
    name: 'Dee Family',
    invite_code: 'K7M2XP',
    holiday_country: 'PH',
    created_at: '2026-12-01T00:00:00Z',
  },
  member: MEMBERS[0],
  members: MEMBERS,
  pendingInviteCode: null,
  error: null,
  setPendingInviteCode: jest.fn(async () => {}),
  signInWithGoogle: jest.fn(async () => ({ ok: true })),
  signOut: jest.fn(async () => {}),
  refreshHousehold: jest.fn(async () => {}),
  createHousehold: jest.fn(async () => {}),
  previewInvite: jest.fn(async () => ({ id: 'h-1', name: 'Dee Family', member_count: 3 })),
  joinHousehold: jest.fn(async () => {}),
  updateMemberCycleLength: jest.fn(async () => {}),
};

const PERIODS: Period[] = [
  {
    id: 'p-carla',
    member_id: 'm-carla',
    start_date: '2026-12-03',
    end_date: null,
    note: null,
    logged_by_member_id: 'm-carla',
    updated_by_member_id: 'm-carla',
    created_at: '2026-12-03T08:00:00Z',
    updated_at: '2026-12-03T08:00:00Z',
  },
  {
    id: 'p-lyn',
    member_id: 'm-lyn',
    start_date: '2026-11-14',
    end_date: '2026-11-18',
    note: null,
    logged_by_member_id: 'm-lyn',
    updated_by_member_id: 'm-lyn',
    created_at: '2026-11-14T08:00:00Z',
    updated_at: '2026-11-18T08:00:00Z',
  },
  {
    id: 'p-dani',
    member_id: 'm-dani',
    start_date: '2026-11-04',
    end_date: '2026-11-07',
    note: null,
    logged_by_member_id: 'm-lyn',
    updated_by_member_id: 'm-lyn',
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-07T08:00:00Z',
  },
];

const PREDICTIONS: Prediction[] = [
  {
    id: 'pred-lyn-1',
    member_id: 'm-lyn',
    cycle_index: 1,
    predicted_start: '2026-12-10',
    predicted_end: '2026-12-14',
    buffer_before_days: 1,
    buffer_after_days: 1,
    days_late: 0,
    confidence: null,
    predictor: 'fixed-cycle',
    predictor_version: 'v1',
    based_on_period_id: 'p-lyn',
    computed_at: '2026-12-05T00:00:00Z',
    is_active: true,
  },
  {
    id: 'pred-dani-1',
    member_id: 'm-dani',
    cycle_index: 1,
    predicted_start: '2026-12-05',
    predicted_end: '2026-12-08',
    buffer_before_days: 1,
    buffer_after_days: 1,
    days_late: 3,
    confidence: null,
    predictor: 'fixed-cycle',
    predictor_version: 'v1',
    based_on_period_id: 'p-dani',
    computed_at: '2026-12-05T00:00:00Z',
    is_active: true,
  },
];

function makeAuthState(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    ...mockAuthState,
    ...overrides,
  };
}

const defaultPeriodsState: PeriodsContextValue = {
  periods: PERIODS,
  loading: false,
  error: null,
  refreshPeriods: jest.fn(async () => {}),
  createPeriod: jest.fn(),
  updatePeriod: jest.fn(),
};

const defaultPredictionsState: PredictionsContextValue = {
  predictions: PREDICTIONS,
  loading: false,
  error: null,
  refreshPredictions: jest.fn(async () => {}),
};

const mockCurrentAuthState = { current: makeAuthState() };
const mockCurrentPeriodsState = { current: defaultPeriodsState };
const mockCurrentPredictionsState = { current: defaultPredictionsState };

jest.mock('@/auth/auth-context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => mockCurrentAuthState.current,
}));

jest.mock('@/periods/periods-context', () => ({
  PeriodsProvider: ({ children }: { children: ReactNode }) => children,
  usePeriods: () => mockCurrentPeriodsState.current,
}));

jest.mock('@/predictions/predictions-context', () => ({
  PredictionsProvider: ({ children }: { children: ReactNode }) => children,
  usePredictions: () => mockCurrentPredictionsState.current,
}));

const APP = './src/app';

describe('Home member cards and Settings cycle lengths', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('renders upcoming estimate, ongoing period, and overdue status on Home member cards', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByTestId('member-cards-phone')).toBeTruthy();
    expect(screen.getByText(/Next period in about 5 days · est\. Dec 10–14/)).toBeTruthy();
    expect(screen.getAllByText('estimate').length).toBe(2);
    expect(screen.getByText('On period · day 3 · started Dec 3')).toBeTruthy();
    expect(screen.getByText(/About 3 days past the estimate/)).toBeTruthy();
    expect(screen.getByText('Cycle 28 days · period ~4 days · last logged by Lyn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Log start for Dani' }));
    expect(await screen.findByRole('header', { name: 'Log a period' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Dani' }).props.accessibilityState?.checked).toBe(true);
  });

  test('uses the 4-column desktop container on wide screens', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByTestId('member-cards-desktop')).toBeTruthy();
  });

  test('Settings cycle lengths lets any member edit any member cycle length', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/settings' });

    expect(await screen.findByText('Cycle lengths')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: "Increase Dani's cycle length" }));

    expect(mockAuthState.updateMemberCycleLength).toHaveBeenCalledWith('m-dani', 29);
  });

  test('shows loading or unavailable status instead of No periods logged yet when periods or predictions are loading or missing', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');

    mockCurrentPeriodsState.current = { ...defaultPeriodsState, periods: [], loading: true };
    mockCurrentPredictionsState.current = { ...defaultPredictionsState, predictions: [], loading: true };
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByTestId('member-cards-phone')).toBeTruthy();
    expect(screen.queryByText('No periods logged yet')).toBeNull();
    expect(screen.getAllByText('Loading cycle status…').length).toBe(3);

    mockCurrentPeriodsState.current = { ...defaultPeriodsState, periods: [PERIODS[1]], loading: false };
    mockCurrentPredictionsState.current = {
      ...defaultPredictionsState,
      predictions: [],
      loading: false,
      error: 'Network error',
    };
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findAllByText('Estimate unavailable')).toHaveLength(3);
    expect(screen.queryByText('No periods logged yet')).toBeNull();
  });

  test('ignores stale or orphaned predictions that do not match the latest logged period', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');

    // Stale prediction for Lyn (based on p-older, while latest logged period is p-lyn)
    // and orphaned prediction for Dani (Dani has no logged periods).
    const staleLynPrediction: Prediction = {
      ...PREDICTIONS[0],
      based_on_period_id: 'p-older',
    };
    mockCurrentPeriodsState.current = { ...defaultPeriodsState, periods: [PERIODS[1]], loading: false };
    mockCurrentPredictionsState.current = {
      ...defaultPredictionsState,
      predictions: [staleLynPrediction, PREDICTIONS[1]],
      loading: false,
      error: null,
    };

    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByText('Estimate unavailable')).toBeTruthy();
    expect(screen.queryByText(/Next period in about 5 days/)).toBeNull();
    expect(screen.queryByText(/About 3 days past the estimate/)).toBeNull();
    expect(screen.getAllByText('No periods logged yet')).toHaveLength(2);

    // Even when a refresh fails and keeps prior predictions in state, stale estimates stay hidden.
    mockCurrentPredictionsState.current = {
      ...defaultPredictionsState,
      predictions: [staleLynPrediction, PREDICTIONS[1]],
      loading: false,
      error: 'Network error',
    };
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findAllByText('Estimate unavailable')).toHaveLength(3);
    expect(screen.queryByText(/Next period in about 5 days/)).toBeNull();
    expect(screen.queryByText(/About 3 days past the estimate/)).toBeNull();
  });

  test('shows overdue days when today is past predicted_start even if server days_late is still 0', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-12');
    mockCurrentPeriodsState.current = { ...defaultPeriodsState, periods: [PERIODS[1]] };
    mockCurrentPredictionsState.current = { ...defaultPredictionsState, predictions: [PREDICTIONS[0]] };

    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByText('About 2 days past the estimate')).toBeTruthy();
    expect(screen.queryByText(/Next period may start today/)).toBeNull();
  });

  test('tracks Settings cycle length saves independently per member when two updates overlap', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    let resolveLyn!: () => void;
    let resolveDani!: () => void;
    const updateMemberCycleLength = jest.fn((memberId: string) => {
      if (memberId === 'm-lyn') {
        return new Promise<void>((resolve) => {
          resolveLyn = resolve;
        });
      }
      return new Promise<void>((resolve) => {
        resolveDani = resolve;
      });
    });
    mockCurrentAuthState.current = makeAuthState({ updateMemberCycleLength });

    await renderRouter(APP, { initialUrl: '/settings' });

    const lynInc = await screen.findByRole('button', { name: "Increase Lyn's cycle length" });
    const daniInc = screen.getByRole('button', { name: "Increase Dani's cycle length" });

    await fireEvent.press(lynInc);
    expect(screen.getByRole('button', { name: "Increase Lyn's cycle length" }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByRole('button', { name: "Increase Dani's cycle length" }).props.accessibilityState?.disabled).toBe(false);

    await fireEvent.press(daniInc);
    expect(screen.getByRole('button', { name: "Increase Lyn's cycle length" }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByRole('button', { name: "Increase Dani's cycle length" }).props.accessibilityState?.disabled).toBe(true);

    await act(async () => {
      resolveLyn();
    });
    expect(screen.getByRole('button', { name: "Increase Lyn's cycle length" }).props.accessibilityState?.disabled).toBe(false);
    expect(screen.getByRole('button', { name: "Increase Dani's cycle length" }).props.accessibilityState?.disabled).toBe(true);

    await act(async () => {
      resolveDani();
    });
    expect(screen.getByRole('button', { name: "Increase Dani's cycle length" }).props.accessibilityState?.disabled).toBe(false);
  });
});

describe('Home month calendar and day details', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('renders the current month above the member cards with a dot per member and a legend', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    const calendar = await screen.findByTestId('month-calendar-phone');
    expect(within(calendar).getByText('December 2026')).toBeTruthy();

    // Calendar comes first on Home, member cards below.
    const json = JSON.stringify(screen.toJSON());
    expect(json.indexOf('month-calendar-phone')).toBeLessThan(json.indexOf('member-cards-phone'));

    const today = screen.getByTestId('calendar-day-2026-12-05');
    expect(today.props.accessibilityLabel).toMatch(/^Saturday, December 5, today/);
    // Carla: ongoing logged; Dani: overdue estimate held at today.
    expect(within(today).getByTestId('calendar-dot-m-carla-logged')).toBeTruthy();
    expect(within(today).getByTestId('calendar-dot-m-dani-predicted')).toBeTruthy();
    expect(within(today).queryByTestId(/calendar-dot-m-lyn/)).toBeNull();

    const dec9 = screen.getByTestId('calendar-day-2026-12-09');
    expect(within(dec9).getByTestId('calendar-dot-m-lyn-buffer')).toBeTruthy();
    expect(within(dec9).getByTestId('calendar-dot-m-dani-buffer')).toBeTruthy();
    expect(within(screen.getByTestId('calendar-day-2026-12-12')).getByTestId('calendar-dot-m-lyn-predicted')).toBeTruthy();

    const legend = screen.getByTestId('calendar-legend');
    for (const label of ['Logged', 'Estimate', 'Buffer day', 'Lyn', 'Carla', 'Dani']) {
      expect(within(legend).getByText(label)).toBeTruthy();
    }
  });

  test('navigates between months', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Next month' }));
    expect(screen.getByText('January 2027')).toBeTruthy();
    expect(screen.queryByTestId('calendar-day-2027-01-15')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(within(screen.getByTestId('calendar-day-2026-11-15')).getByTestId('calendar-dot-m-lyn-logged')).toBeTruthy();
  });

  test('tapping a day lists every member status and logs a period starting that day', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByTestId('calendar-day-2026-12-12'));

    expect(await screen.findByRole('header', { name: 'Saturday, December 12' })).toBeTruthy();
    expect(screen.getByTestId('day-bottom-sheet')).toBeTruthy();
    expect(screen.getByText('Weekend')).toBeTruthy();
    expect(within(screen.getByTestId('day-status-m-lyn')).getByText('Estimated period (Dec 10–14)')).toBeTruthy();
    expect(within(screen.getByTestId('day-status-m-carla')).getByText('No period')).toBeTruthy();
    expect(within(screen.getByTestId('day-status-m-dani')).getByText('No period')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Log period on this day' }));
    expect(await screen.findByRole('header', { name: 'Log a period' })).toBeTruthy();
    expect(screen.getByLabelText('Start date').props.value).toBe('2026-12-12');
  });

  test('day details show logged day numbers for an ongoing period', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/day?date=2026-12-04' });

    expect(await screen.findByTestId('day-dialog')).toBeTruthy();
    expect(screen.getByText('Weekday')).toBeTruthy();
    expect(within(screen.getByTestId('day-status-m-carla')).getByText('Logged period · day 2 (ongoing)')).toBeTruthy();
    expect(within(screen.getByTestId('day-status-m-dani')).getByText('Buffer day next to an estimate')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByTestId('month-calendar-desktop')).toBeTruthy();
  });

  test('keeps the tapped day highlighted after the panel closes', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByTestId('calendar-day-2026-12-12'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));

    const cell = await screen.findByTestId('calendar-day-2026-12-12');
    expect(StyleSheet.flatten(cell.props.style)).toEqual(
      expect.objectContaining({ borderColor: '#C65F86', borderWidth: 2 }),
    );
  });

  test('uses larger cells on desktop', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByTestId('month-calendar-desktop')).toBeTruthy();
    const cell = screen.getByTestId('calendar-day-2026-12-05');
    expect(StyleSheet.flatten(cell.props.style)).toEqual(expect.objectContaining({ height: 84 }));
  });
});
