import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import type { AuthContextValue } from '@/auth/auth-context';
import type { DaysOffContextValue } from '@/days-off/days-off-context';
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
    role: 'member' as const,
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
    role: 'member' as const,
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
    role: 'member' as const,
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
  renameHousehold: jest.fn(async () => {}),
  renameSelf: jest.fn(async () => {}),
  leaveHousehold: jest.fn(async () => {}),
  updateMemberColor: jest.fn(async () => {}),
  setMemberRole: jest.fn(async () => {}),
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

// The Predictor stores 4 cycles per member. Fixtures above hold cycle 1 for Lyn and Dani;
// these add Carla's cycle 1 (from her ongoing Dec 3 period) and cycles 2–4 for everyone.
function laterCycles(first: Prediction, cycleLength: number, count: number, fromIndex: number): Prediction[] {
  return Array.from({ length: count }, (_, k) => {
    const shift = (k + fromIndex - first.cycle_index) * cycleLength;
    return {
      ...first,
      id: `${first.id.replace(/-\d+$/, '')}-${k + fromIndex}`,
      cycle_index: k + fromIndex,
      predicted_start: periodDates.shiftIsoDate(first.predicted_start, shift),
      predicted_end: periodDates.shiftIsoDate(first.predicted_end, shift),
      days_late: 0,
    };
  });
}

const CARLA_CYCLE_1: Prediction = {
  ...PREDICTIONS[0],
  id: 'pred-carla-1',
  member_id: 'm-carla',
  predicted_start: '2026-12-29',
  predicted_end: '2027-01-02',
  based_on_period_id: 'p-carla',
};

// Lyn: Dec 10–14, Jan 5–9, Jan 31–Feb 4, Feb 26–Mar 2. Dani (28-day): Dec 5–8, Jan 2–5,
// Jan 30–Feb 2, Feb 27–Mar 2. Carla: Dec 29–Jan 2, Jan 24–28, Feb 19–23, Mar 17–21.
const ALL_PREDICTIONS: Prediction[] = [
  ...PREDICTIONS,
  ...laterCycles(PREDICTIONS[0], 26, 3, 2),
  ...laterCycles(PREDICTIONS[1], 28, 3, 2),
  CARLA_CYCLE_1,
  ...laterCycles(CARLA_CYCLE_1, 26, 3, 2),
];

function makeAuthState(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    ...mockAuthState,
    ...overrides,
  };
}

jest.mock('@/lib/supabase', () => ({ getSupabase: () => null }));

const defaultPeriodsState: PeriodsContextValue = {
  periods: PERIODS,
  loading: false,
  error: null,
  refreshPeriods: jest.fn(async () => {}),
  createPeriod: jest.fn(),
  deletePeriod: jest.fn(async () => {}),
  clearPeriodDay: jest.fn(async () => {}),
  savePeriodDaySymptoms: jest.fn(async () => {}),
  deleteMyPeriodData: jest.fn(),
  updatePeriod: jest.fn(),
};

const defaultPredictionsState: PredictionsContextValue = {
  predictions: ALL_PREDICTIONS,
  loading: false,
  error: null,
  refreshPredictions: jest.fn(async () => {}),
};

const mockCurrentAuthState = { current: makeAuthState() };
const mockCurrentPeriodsState = { current: defaultPeriodsState };
const mockCurrentPredictionsState = { current: defaultPredictionsState };

// Like the real AuthProvider, screens re-render when the auth state is replaced via
// mockSetAuthState (e.g. after a refresh reloads members).
const mockAuthListeners = new Set<() => void>();
function mockSetAuthState(next: AuthContextValue) {
  mockCurrentAuthState.current = next;
  mockAuthListeners.forEach((listener) => listener());
}

jest.mock('@/auth/auth-context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () =>
    jest.requireActual<typeof import('react')>('react').useSyncExternalStore(
      (listener: () => void) => {
        mockAuthListeners.add(listener);
        return () => mockAuthListeners.delete(listener);
      },
      () => mockCurrentAuthState.current,
    ),
}));

jest.mock('@/periods/periods-context', () => ({
  PeriodsProvider: ({ children }: { children: ReactNode }) => children,
  usePeriods: () => mockCurrentPeriodsState.current,
}));

const defaultDaysOffState: DaysOffContextValue = {
  country: 'PH',
  holidays: [
    { country: 'PH', date: '2026-12-08', name: 'Feast of the Immaculate Conception', source: 'nager.date', imported_at: '' },
    { country: 'PH', date: '2026-12-25', name: 'Christmas Day', source: 'nager.date', imported_at: '' },
  ],
  customDaysOff: [
    {
      id: 'c-1',
      household_id: 'h-1',
      date: '2026-12-22',
      label: 'School break',
      added_by_member_id: 'm-lyn',
      created_at: '2026-12-01T00:00:00Z',
    },
  ],
  loading: false,
  error: null,
  reloadDaysOff: jest.fn(async () => {}),
  refreshHolidays: jest.fn(async () => ({ imported: 40 })),
  addCustomDayOff: jest.fn(),
  removeCustomDayOff: jest.fn(async () => {}),
};
const mockCurrentDaysOffState = { current: defaultDaysOffState };

jest.mock('@/days-off/days-off-context', () => ({
  DaysOffProvider: ({ children }: { children: ReactNode }) => children,
  useDaysOff: () => mockCurrentDaysOffState.current,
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
    mockCurrentDaysOffState.current = defaultDaysOffState;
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
    expect(screen.getAllByText(/Reminder window active until the start is logged/)).toHaveLength(1);
    expect(screen.getByText('Cycle 28 days · period ~4 days · last logged by Lyn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Log start for Dani' }));
    expect(await screen.findByRole('header', { name: 'Log a period' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Dani' }).props.accessibilityState?.checked).toBe(true);
  });

  test('offers Started on another day while reminders are active, opening the log form on yesterday', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByTestId('member-cards-phone')).toBeTruthy();
    // Only Dani is in her reminder window.
    expect(screen.queryByRole('button', { name: 'Started on another day for Lyn' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Started on another day for Dani' }));

    expect(await screen.findByRole('header', { name: 'Log a period' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Dani' }).props.accessibilityState?.checked).toBe(true);
    expect(screen.getByLabelText('Start date').props.value).toBe('2026-12-04');
  });

  test("outlines the member card a tapped reminder opens", async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/?member=m-dani' });

    expect(await screen.findByTestId('member-cards-phone')).toBeTruthy();
    expect(screen.getByTestId('member-card-m-dani').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('member-card-m-lyn').props.accessibilityState).toEqual({ selected: false });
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
    mockCurrentDaysOffState.current = defaultDaysOffState;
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

  // docs/lunari-visual.html: .day.sel outlines the day while its sheet is open;
  // closeSheet() clears selDay.
  test('outlines the tapped day while its panel is open and clears it after it closes', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByTestId('calendar-day-2026-12-12'));
    expect(
      StyleSheet.flatten(
        screen.getByTestId('calendar-day-2026-12-12', { includeHiddenElements: true }).props.style,
      ),
    ).toEqual(
      expect.objectContaining({ borderColor: '#C65F86', borderWidth: 2 }),
    );

    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));

    const cell = await screen.findByTestId('calendar-day-2026-12-12');
    expect(StyleSheet.flatten(cell.props.style).borderWidth).not.toBe(2);
  });

  test('uses larger cells on desktop', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByTestId('month-calendar-desktop')).toBeTruthy();
    const cell = screen.getByTestId('calendar-day-2026-12-05');
    expect(StyleSheet.flatten(cell.props.style)).toEqual(expect.objectContaining({ height: 84 }));
  });
});

describe('Holidays, custom days off and free days on the calendar', () => {
  const BLUSH = '#FCE8EF';

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    mockCurrentDaysOffState.current = defaultDaysOffState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function cellStyle(date: string) {
    return StyleSheet.flatten(screen.getByTestId(`calendar-day-${date}`).props.style);
  }

  test('shades free days in Blush: weekends, holidays and custom days off with nobody blocked', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });
    await screen.findByTestId('month-calendar-phone');

    expect(cellStyle('2026-12-19').backgroundColor).toBe(BLUSH); // Saturday, nobody has anything
    expect(cellStyle('2026-12-25').backgroundColor).toBe(BLUSH); // Christmas Day (Friday)
    expect(cellStyle('2026-12-22').backgroundColor).toBe(BLUSH); // custom day off (Tuesday)
    expect(cellStyle('2026-12-21').backgroundColor).toBeUndefined(); // ordinary Monday
    expect(cellStyle('2026-12-12').backgroundColor).toBeUndefined(); // Saturday, Lyn's estimate
    expect(cellStyle('2026-12-08').backgroundColor).toBeUndefined(); // holiday, Dani's estimate

    expect(within(screen.getByTestId('calendar-legend')).getByText('Free day for everyone')).toBeTruthy();
    expect(screen.getByTestId('calendar-day-2026-12-25').props.accessibilityLabel).toBe(
      'Friday, December 25, Christmas Day, free day for everyone',
    );
  });

  test('does not call days free past the end of stored estimates', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });
    await screen.findByTestId('month-calendar-phone');
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('February 2027')).toBeTruthy();
    // Lyn's and Dani's 4th stored estimates end Mar 2 with a buffer to Mar 3.
    expect(cellStyle('2027-02-13').backgroundColor).toBe(BLUSH);
    expect(cellStyle('2027-03-06').backgroundColor).toBeUndefined();

    await renderRouter(APP, { initialUrl: '/day?date=2027-03-06' });
    expect(await screen.findByText('Too far ahead to tell: estimates cover the next 4 cycles.')).toBeTruthy();
  });

  test('underlines holidays and custom days off, but not plain weekends', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });
    await screen.findByTestId('month-calendar-phone');

    const numberStyle = (date: string) =>
      StyleSheet.flatten(within(screen.getByTestId(`calendar-day-${date}`)).getByText(String(Number(date.slice(8)))).props.style);
    expect(numberStyle('2026-12-25').textDecorationLine).toBe('underline');
    expect(numberStyle('2026-12-22').textDecorationLine).toBe('underline');
    expect(numberStyle('2026-12-19').textDecorationLine).toBeUndefined();
    // Phone cells stay compact: no holiday names inside.
    expect(screen.queryByText('Christmas Day')).toBeNull();
  });

  test('desktop cells show holiday names clamped to two lines without growing the cell', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/' });
    await screen.findByTestId('month-calendar-desktop');

    const cell = screen.getByTestId('calendar-day-2026-12-08');
    const name = within(cell).getByText('Feast of the Immaculate Conception');
    expect(name.props.numberOfLines).toBe(2);
    expect(within(screen.getByTestId('calendar-day-2026-12-22')).getByText('School break')).toBeTruthy();
    expect(StyleSheet.flatten(cell.props.style)).toEqual(expect.objectContaining({ height: 84, overflow: 'hidden' }));
  });

  test('the day panel names the day off and says whether it is a free day', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');

    await renderRouter(APP, { initialUrl: '/day?date=2026-12-25' });
    expect(await screen.findByText('Christmas Day · Philippines public holiday')).toBeTruthy();
    expect(within(screen.getByTestId('day-free-status')).getByText(/Free day for everyone\./)).toBeTruthy();

    await renderRouter(APP, { initialUrl: '/day?date=2026-12-08' });
    expect(await screen.findByText('Feast of the Immaculate Conception · Philippines public holiday')).toBeTruthy();
    expect(screen.getByText('This day off has a period or buffer for someone.')).toBeTruthy();

    await renderRouter(APP, { initialUrl: '/day?date=2026-12-22' });
    expect(await screen.findByText('School break (added by Lyn)')).toBeTruthy();

    await renderRouter(APP, { initialUrl: '/day?date=2026-12-21' });
    expect(await screen.findByText('Weekday')).toBeTruthy();
    expect(screen.queryByTestId('day-free-status')).toBeNull();
  });
});

describe('Settings › Days off', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    mockCurrentDaysOffState.current = defaultDaysOffState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('lists the holiday country with imported years and the custom days off', async () => {
    mockCurrentDaysOffState.current = {
      ...defaultDaysOffState,
      holidays: [
        ...defaultDaysOffState.holidays,
        { country: 'PH', date: '2027-01-01', name: "New Year's Day", source: 'nager.date', imported_at: '' },
      ],
    };
    await renderRouter(APP, { initialUrl: '/settings' });

    const section = await screen.findByTestId('settings-days-off');
    expect(within(section).getByText('Public holidays')).toBeTruthy();
    expect(within(section).getByText('Philippines · 2026–2027')).toBeTruthy();
    expect(within(section).getByText('Tue, Dec 22')).toBeTruthy();
    expect(within(section).getByText('School break')).toBeTruthy();
    expect(within(section).getByText('added by Lyn')).toBeTruthy();
  });

  test('says when holidays have not been imported yet', async () => {
    mockCurrentDaysOffState.current = { ...defaultDaysOffState, holidays: [] };
    await renderRouter(APP, { initialUrl: '/settings' });

    expect(await screen.findByText('Philippines · not imported yet')).toBeTruthy();
  });

  test('refreshes public holidays on request', async () => {
    await renderRouter(APP, { initialUrl: '/settings' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Refresh public holidays' }));
    expect(defaultDaysOffState.refreshHolidays).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Imported 40 public holidays.')).toBeTruthy();
  });

  test('shows an error when the refresh fails', async () => {
    mockCurrentDaysOffState.current = {
      ...defaultDaysOffState,
      refreshHolidays: jest.fn(async () => {
        throw new Error('Could not refresh public holidays right now. Please try again later.');
      }),
    };
    await renderRouter(APP, { initialUrl: '/settings' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Refresh public holidays' }));
    expect(await screen.findByText('Could not refresh public holidays right now. Please try again later.')).toBeTruthy();
  });

  test('adds a custom day off with a date and label', async () => {
    const addCustomDayOff = jest.fn(async (input: { date: string; label: string }) => ({
      id: 'c-2',
      household_id: 'h-1',
      date: input.date,
      label: input.label,
      added_by_member_id: 'm-lyn',
      created_at: '',
    }));
    mockCurrentDaysOffState.current = { ...defaultDaysOffState, addCustomDayOff };
    await renderRouter(APP, { initialUrl: '/settings' });

    await fireEvent.press(await screen.findByRole('button', { name: '+ Add a day off' }));
    await fireEvent.changeText(screen.getByLabelText('Day off date'), '2027-01-04');
    await fireEvent.changeText(screen.getByLabelText('Day off label'), '  Leave day ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save day off' }));

    expect(addCustomDayOff).toHaveBeenCalledWith({ date: '2027-01-04', label: 'Leave day' });
    expect(screen.queryByLabelText('Day off label')).toBeNull();
  });

  test('rejects a day off without a label or with an invalid date', async () => {
    await renderRouter(APP, { initialUrl: '/settings' });

    await fireEvent.press(await screen.findByRole('button', { name: '+ Add a day off' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save day off' }));
    expect(screen.getByText('Add a short label, like "School break".')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Day off label'), 'Leave day');
    await fireEvent.changeText(screen.getByLabelText('Day off date'), '2027-02-30');
    await fireEvent.press(screen.getByRole('button', { name: 'Save day off' }));
    expect(screen.getByText('Enter a valid date (YYYY-MM-DD).')).toBeTruthy();
    expect(defaultDaysOffState.addCustomDayOff).not.toHaveBeenCalled();
  });

  test('removes a custom day off', async () => {
    await renderRouter(APP, { initialUrl: '/settings' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Remove day off School break on Tue, Dec 22' }));
    expect(defaultDaysOffState.removeCustomDayOff).toHaveBeenCalledWith('c-1');
  });
});

describe('Planner › Free days', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    mockCurrentDaysOffState.current = defaultDaysOffState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('defaults to everyone and lists the next 8 free days with weekday and label', async () => {
    await renderRouter(APP, { initialUrl: '/planner' });

    for (const name of ['Lyn', 'Carla', 'Dani']) {
      expect((await screen.findByRole('checkbox', { name })).props.accessibilityState?.checked).toBe(true);
    }
    const list = screen.getByTestId('planner-free-days');
    // Worked by hand from the fixtures: Dec 5–8 and 12–13 are blocked by someone's period,
    // estimate or buffer.
    expect(within(list).getAllByTestId(/^planner-free-day-/).map((row) => row.props.testID)).toEqual([
      'planner-free-day-2026-12-19',
      'planner-free-day-2026-12-20',
      'planner-free-day-2026-12-22',
      'planner-free-day-2026-12-25',
      'planner-free-day-2026-12-26',
      'planner-free-day-2026-12-27',
      // Jan 2/3 are Carla's and Dani's estimates or buffers; Jan 9/10 are Lyn's.
      'planner-free-day-2027-01-16',
      'planner-free-day-2027-01-17',
    ]);

    const first = within(screen.getByTestId('planner-free-day-2026-12-19'));
    expect(first.getByText('Dec')).toBeTruthy();
    expect(first.getByText('19')).toBeTruthy();
    expect(first.getByText('Saturday · Weekend')).toBeTruthy();
    expect(first.getByText('Everyone free · next day free too')).toBeTruthy();
    expect(within(screen.getByTestId('planner-free-day-2026-12-22')).getByText('Tuesday · School break')).toBeTruthy();
    expect(within(screen.getByTestId('planner-free-day-2026-12-25')).getByText('Friday · Christmas Day')).toBeTruthy();
    expect(screen.getByText(/Based on estimates\./)).toBeTruthy();
  });

  test('only the members coming count', async () => {
    await renderRouter(APP, { initialUrl: '/planner' });

    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Carla' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Dani' }));
    expect(screen.getByRole('checkbox', { name: 'Dani' }).props.accessibilityState?.checked).toBe(false);

    const rows = within(screen.getByTestId('planner-free-days')).getAllByTestId(/^planner-free-day-/);
    expect(rows[0].props.testID).toBe('planner-free-day-2026-12-05');
    expect(within(rows[0]).getByText('Lyn free · next day free too')).toBeTruthy();
  });

  test('asks for at least one person when nobody is coming', async () => {
    await renderRouter(APP, { initialUrl: '/planner' });

    for (const name of ['Lyn', 'Carla', 'Dani']) {
      await fireEvent.press(await screen.findByRole('checkbox', { name }));
    }
    expect(screen.getByText('Pick at least one person.')).toBeTruthy();
    expect(screen.queryByTestId('planner-free-days')).toBeNull();
  });

  test('says so when there is no free day in the next 4 months', async () => {
    mockCurrentPeriodsState.current = {
      ...defaultPeriodsState,
      periods: [{ ...PERIODS[1], start_date: '2026-11-30', end_date: '2027-06-30' }],
    };
    await renderRouter(APP, { initialUrl: '/planner' });

    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Carla' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Dani' }));
    expect(screen.getByText('No free weekend or holiday days in the next 4 months.')).toBeTruthy();
  });

  test('quick picks name the Plan, and free text works too', async () => {
    await renderRouter(APP, { initialUrl: '/planner' });

    const nameInput = await screen.findByLabelText('Plan name');
    expect(nameInput.props.value).toBe('Swimming');
    await fireEvent.press(screen.getByRole('button', { name: 'Hiking' }));
    expect(screen.getByLabelText('Plan name').props.value).toBe('Hiking');
    expect(screen.getByRole('button', { name: 'Hiking' }).props.accessibilityState?.selected).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Plan name'), 'Cousin visit');
    expect(screen.getByLabelText('Plan name').props.value).toBe('Cousin visit');
    expect(screen.getByRole('button', { name: 'Hiking' }).props.accessibilityState?.selected).toBe(false);
  });

  test('desktop puts the Plan on the left and results on the right', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/planner' });

    const layout = await screen.findByTestId('planner-layout-desktop');
    expect(StyleSheet.flatten(layout.props.style).flexDirection).toBe('row');
  });
});

describe('Planner › Vacation finder', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    mockCurrentDaysOffState.current = defaultDaysOffState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function openFinder(from: string, to: string) {
    await renderRouter(APP, { initialUrl: '/planner' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Vacation finder' }));
    await fireEvent.changeText(screen.getByLabelText('Vacation from'), from);
    await fireEvent.changeText(screen.getByLabelText('Vacation to'), to);
  }

  test('ranks 4-day windows for everyone coming and names each clash', async () => {
    await openFinder('2026-12-18', '2026-12-30');
    expect(screen.getByTestId('planner-trip-length')).toHaveTextContent('4 days');

    // Worked by hand: Dec 18–27 is clash-free for everyone; Carla has a buffer day on
    // Dec 28 and her estimate starts Dec 29. Days off: weekends, Dec 22 (School break),
    // Dec 25 (Christmas). Clash-free windows with 3 days off start Dec 19 and 24; Dec 22
    // is next (2 off), then Dec 26 (1.5: Carla's buffer + 1 estimate day). Other starts
    // fall within a day of a better window.
    const windows = within(screen.getByTestId('planner-vacation-windows')).getAllByTestId(/^planner-window-/);
    expect(windows.map((w) => w.props.testID)).toEqual([
      'planner-window-2026-12-19',
      'planner-window-2026-12-24',
      'planner-window-2026-12-22',
      'planner-window-2026-12-26',
    ]);

    const best = within(windows[0]);
    expect(best.getByText('#1')).toBeTruthy();
    expect(best.getByText('Sat, Dec 19 – Tue, Dec 22')).toBeTruthy();
    expect(best.getByText('Everyone free')).toBeTruthy();
    expect(best.getByText('3 weekend/holiday days')).toBeTruthy();
    expect(best.getByText('1 leave day needed')).toBeTruthy();
    expect(best.getByText('No conflicts.')).toBeTruthy();

    const clash = within(windows[3]);
    expect(clash.getByText('1 period day + 1 buffer')).toBeTruthy();
    expect(clash.getByText('Carla: Dec 28, Dec 29 · estimated period')).toBeTruthy();
    expect(StyleSheet.flatten(clash.getByText('Carla').props.style).fontFamily).toContain('Inter_700Bold');
    expect(screen.getByText(/Based on estimates, which can shift\./)).toBeTruthy();
  });

  test('leaving a member out removes their clashes', async () => {
    await openFinder('2026-12-18', '2026-12-30');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Carla' }));

    expect(screen.queryByText(/Carla:/)).toBeNull();
    expect(screen.queryByText('1 period day + 1 buffer')).toBeNull();
  });

  test('the trip-length stepper stays within 1–21 days and the range must fit the trip', async () => {
    await openFinder('2026-12-18', '2026-12-28');

    for (let i = 0; i < 25; i++) await fireEvent.press(screen.getByRole('button', { name: 'Longer trip' }));
    expect(screen.getByTestId('planner-trip-length')).toHaveTextContent('21 days');
    expect(screen.getByRole('button', { name: 'Longer trip' }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByText('The range is shorter than the trip.')).toBeTruthy();
    expect(screen.queryByTestId('planner-vacation-windows')).toBeNull();

    for (let i = 0; i < 25; i++) await fireEvent.press(screen.getByRole('button', { name: 'Shorter trip' }));
    expect(screen.getByTestId('planner-trip-length')).toHaveTextContent('1 day');
    expect(screen.getByTestId('planner-vacation-windows')).toBeTruthy();
  });

  test('says when the range is past the stored estimates', async () => {
    // Lyn's and Dani's last stored estimates end Mar 2 with a 1-day buffer.
    await openFinder('2027-04-01', '2027-04-30');
    expect(screen.getByText('Too far ahead to tell: estimates cover up to Wed, Mar 3.')).toBeTruthy();
  });

  test('works in the desktop layout', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await openFinder('2026-12-18', '2026-12-30');

    expect(screen.getByTestId('planner-layout-desktop')).toBeTruthy();
    expect(screen.getByTestId('planner-window-2026-12-19')).toBeTruthy();
  });
});

describe('Member colours', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentAuthState.current = makeAuthState();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    mockCurrentDaysOffState.current = defaultDaysOffState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const swatch = (memberId: string, name: string | RegExp) =>
    within(screen.getByTestId(`color-swatches-${memberId}`)).getByRole('radio', { name });

  test('Settings › Members & colours shows 8 swatches per member, marks the current one and greys out taken ones', async () => {
    await renderRouter(APP, { initialUrl: '/settings' });
    await screen.findByText('Members & colours');

    // Carla is Lavender; Lyn uses Berry and Dani uses Teal.
    const carla = within(screen.getByTestId('color-swatches-m-carla'));
    expect(carla.getAllByRole('radio')).toHaveLength(8);
    const checked = carla.getAllByRole('radio').filter((r) => r.props.accessibilityState?.checked);
    expect(checked.map((r) => r.props.accessibilityLabel)).toEqual(['Lavender']);
    expect(swatch('m-carla', 'Berry, used by Lyn').props.accessibilityState?.disabled).toBe(true);
    expect(swatch('m-carla', 'Teal, used by Dani').props.accessibilityState?.disabled).toBe(true);
    expect(swatch('m-carla', 'Gold').props.accessibilityState?.disabled).toBe(false);
  });

  test("anyone can change anyone's colour from Settings", async () => {
    await renderRouter(APP, { initialUrl: '/settings' });
    await screen.findByText('Members & colours');

    await fireEvent.press(swatch('m-dani', 'Gold'));
    expect(mockAuthState.updateMemberColor).toHaveBeenCalledWith('m-dani', 'gold');
    expect(await screen.findByText('Dani is now Gold.')).toBeTruthy();

    // Taken colours can't be picked.
    await fireEvent.press(swatch('m-dani', 'Berry, used by Lyn'));
    expect(mockAuthState.updateMemberColor).toHaveBeenCalledTimes(1);
  });

  test('explains when another device took the colour first', async () => {
    const updateMemberColor = jest.fn(async () => {
      throw { code: '23505', message: 'duplicate key value violates unique constraint "members_household_id_color_key"' };
    });
    mockCurrentAuthState.current = makeAuthState({ updateMemberColor });
    await renderRouter(APP, { initialUrl: '/settings' });
    await screen.findByText('Members & colours');

    await fireEvent.press(swatch('m-carla', 'Coral'));
    expect(
      await screen.findByText('Someone else in your household just took that colour. Pick another one.'),
    ).toBeTruthy();
  });

  test('a colour changed on another device shows after refresh', async () => {
    // The refresh reloads members from the server, where Carla is now Sage.
    const refreshHousehold = jest.fn(async () => {
      mockSetAuthState(
        makeAuthState({
          refreshHousehold,
          members: MEMBERS.map((m) => (m.id === 'm-carla' ? { ...m, color: 'sage' as const } : m)),
        }),
      );
    });
    mockCurrentAuthState.current = makeAuthState({ refreshHousehold });
    await renderRouter(APP, { initialUrl: '/settings' });
    expect(within(await screen.findByTestId('settings-member-m-carla')).getByText('· Lavender')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Refresh members' }));

    expect(within(screen.getByTestId('settings-member-m-carla')).getByText('· Sage')).toBeTruthy();
    expect(swatch('m-dani', 'Sage, used by Carla').props.accessibilityState?.disabled).toBe(true);
  });

  test("tapping a member's ring on Home opens the same picker", async () => {
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: "Change Carla's colour" }));
    const sheet = within(await screen.findByTestId('colour-bottom-sheet'));
    expect(sheet.getByText("Carla's colour")).toBeTruthy();
    expect(sheet.getAllByRole('radio')).toHaveLength(8);

    await fireEvent.press(sheet.getByRole('radio', { name: 'Sky' }));
    expect(mockAuthState.updateMemberColor).toHaveBeenCalledWith('m-carla', 'sky');
    expect(await screen.findByText('Carla is now Sky.')).toBeTruthy();
  });

  test('the picker opens as a dialog on desktop', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/colour?memberId=m-dani' });

    expect(within(await screen.findByTestId('colour-dialog')).getByText("Dani's colour")).toBeTruthy();
  });
});

describe('A Planner is not tracked (Issue #47)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentPeriodsState.current = defaultPeriodsState;
    mockCurrentPredictionsState.current = defaultPredictionsState;
    mockCurrentDaysOffState.current = defaultDaysOffState;
    jest.spyOn(periodDates, 'getTodayIsoDate').mockReturnValue('2026-12-05');
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** The household with one person made a Planner; Lyn is signed in. */
  function withPlanner(id: string) {
    const members = MEMBERS.map((m) => (m.id === id ? { ...m, role: 'planner' as const } : m));
    mockCurrentAuthState.current = makeAuthState({ member: members[0], members });
  }

  test('Home has no card for them and does not count them as a member', async () => {
    withPlanner('m-dani');
    await renderRouter(APP, { initialUrl: '/' });
    expect(await screen.findByText('Dee Family · 2 members · 1 Planner')).toBeTruthy();
    expect(screen.getByTestId('member-card-m-carla')).toBeTruthy();
    expect(screen.queryByTestId('member-card-m-dani')).toBeNull();
    // Neither a card nor the calendar legend names them.
    expect(screen.queryByText('Dani')).toBeNull();
  });

  test('the day panel leaves them out', async () => {
    withPlanner('m-dani');
    await renderRouter(APP, { initialUrl: '/day?date=2026-12-06' });
    expect(await screen.findByTestId('day-status-m-carla')).toBeTruthy();
    expect(screen.queryByTestId('day-status-m-dani')).toBeNull();
  });

  test('a Plan cannot include them, and their estimates no longer block Free days', async () => {
    withPlanner('m-dani');
    await renderRouter(APP, { initialUrl: '/planner' });
    expect(await screen.findByRole('checkbox', { name: 'Carla' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Dani' })).toBeNull();
    // Dec 8 (a holiday) is blocked only by Dani's estimate, which ends that day.
    const rows = within(screen.getByTestId('planner-free-days')).getAllByTestId(/^planner-free-day-/);
    expect(rows[0].props.testID).toBe('planner-free-day-2026-12-08');
    expect(within(rows[0]).getByText(/^Everyone free/)).toBeTruthy();
  });

  test('their estimates do not count against vacation windows', async () => {
    withPlanner('m-carla');
    await renderRouter(APP, { initialUrl: '/planner' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Vacation finder' }));
    await fireEvent.changeText(screen.getByLabelText('Vacation from'), '2026-12-18');
    await fireEvent.changeText(screen.getByLabelText('Vacation to'), '2026-12-30');
    expect(screen.getByTestId('planner-vacation-windows')).toBeTruthy();
    expect(screen.queryByText(/Carla/)).toBeNull();
  });

  test('nobody can log for them or follow them', async () => {
    withPlanner('m-dani');
    await renderRouter(APP, { initialUrl: '/log?memberId=m-dani' });
    expect((await screen.findByRole('radio', { name: /Lyn/ })).props.accessibilityState?.checked).toBe(true);
    expect(screen.queryByRole('radio', { name: /Dani/ })).toBeNull();
    await screen.unmount();

    await renderRouter(APP, { initialUrl: '/settings' });
    expect(await screen.findByLabelText('Follow Carla')).toBeTruthy();
    expect(screen.queryByLabelText('Follow Dani')).toBeNull();
    expect(screen.getByText('My own period')).toBeTruthy();
  });

  test('a Planner has no reminders of their own but can follow Members', async () => {
    withPlanner('m-lyn');
    await renderRouter(APP, { initialUrl: '/settings' });
    expect(await screen.findByLabelText('Follow Dani')).toBeTruthy();
    expect(screen.queryByText('My own period')).toBeNull();
  });
});
