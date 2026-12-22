import { within } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import type { AuthContextValue } from '@/auth/auth-context';
import type { PeriodsContextValue } from '@/periods/periods-context';
import type { Period } from '@/periods/types';
import * as layoutHook from '@/shell/use-shell-layout';

const MEMBERS = [
  {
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
  },
  {
    id: 'm-2',
    household_id: 'h-1',
    auth_user_id: 'u-2',
    display_name: 'Lyn',
    color: 'plum' as const,
    cycle_length: 26,
    role: 'member' as const,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-12T00:01:00Z',
  },
];

jest.mock('@/lib/supabase', () => ({ getSupabase: () => null }));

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
  member: MEMBERS[0],
  members: MEMBERS,
  pendingInviteCode: null,
  error: null,
  setPendingInviteCode: jest.fn(async () => {}),
  signInWithGoogle: jest.fn(async () => ({ ok: true })),
  signOut: jest.fn(async () => {}),
  refreshHousehold: jest.fn(async () => {}),
  createHousehold: jest.fn(async () => {}),
  previewInvite: jest.fn(async () => ({ id: 'h-1', name: 'Dee Family', member_count: 2 })),
  joinHousehold: jest.fn(async () => {}),
  updateMemberCycleLength: jest.fn(async () => {}),
  renameHousehold: jest.fn(async () => {}),
  renameSelf: jest.fn(async () => {}),
  leaveHousehold: jest.fn(async () => {}),
  updateMemberColor: jest.fn(async () => {}),
  setMemberRole: jest.fn(async () => {}),
};

const mockPeriodsState: { current: PeriodsContextValue } = {
  current: makePeriodsState(),
};

function makePeriodsState(overrides: Partial<PeriodsContextValue> = {}): PeriodsContextValue {
  return {
    periods: [],
    loading: false,
    error: null,
    refreshPeriods: jest.fn(async () => {}),
    deletePeriod: jest.fn(async () => {}),
    clearPeriodDay: jest.fn(async () => {}),
    savePeriodDaySymptoms: jest.fn(async () => {}),
    deleteMyPeriodData: jest.fn(async () => {}),
    createPeriod: jest.fn(async (input) => ({
      id: 'p-new',
      member_id: input.memberId,
      start_date: input.startDate,
      end_date: input.endDate,
      note: null,
      logged_by_member_id: 'm-1',
      updated_by_member_id: 'm-1',
      created_at: '2026-12-12T10:00:00Z',
      updated_at: '2026-12-12T10:00:00Z',
    })),
    updatePeriod: jest.fn(async (id, input) => ({
      id,
      member_id: input.memberId,
      start_date: input.startDate,
      end_date: input.endDate,
      note: null,
      logged_by_member_id: 'm-1',
      updated_by_member_id: 'm-1',
      created_at: '2026-12-09T10:00:00Z',
      updated_at: '2026-12-12T10:00:00Z',
    })),
    ...overrides,
  };
}

jest.mock('@/auth/auth-context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => mockAuthState,
}));

jest.mock('@/periods/periods-context', () => ({
  PeriodsProvider: ({ children }: { children: ReactNode }) => children,
  usePeriods: () => mockPeriodsState.current,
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

const APP = './src/app';

describe('period logging and History screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPeriodsState.current = makePeriodsState();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('phone log screen opens as a bottom sheet, defaults to signed-in member, and logs for another member', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/log' });

    expect(await screen.findByTestId('log-bottom-sheet')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Errol (You)' }).props.accessibilityState?.checked).toBe(true);

    await fireEvent.press(screen.getByRole('radio', { name: 'Lyn' }));
    await fireEvent.changeText(screen.getByLabelText('Start date'), '2026-12-09');
    await fireEvent.press(screen.getByRole('button', { name: 'Save period' }));

    expect(mockPeriodsState.current.createPeriod).toHaveBeenCalledWith({
      memberId: 'm-2',
      startDate: '2026-12-09',
      endDate: null,
    });
  });

  test('desktop log screen opens as a centred dialog and rejects end date before start date', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/log' });

    expect(await screen.findByTestId('log-dialog')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Start date'), '2026-12-10');
    await fireEvent(screen.getByLabelText('Still going'), 'valueChange', false);
    await fireEvent.changeText(screen.getByLabelText('End date'), '2026-12-08');
    await fireEvent.press(screen.getByRole('button', { name: 'Save period' }));

    expect(await screen.findByText('End date cannot be before start date.')).toBeTruthy();
    expect(mockPeriodsState.current.createPeriod).not.toHaveBeenCalled();
  });

  test('deleting an existing period names the member and date, supports cancel, and allows retry after an error', async () => {
    const deletePeriod = jest.fn().mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValueOnce(undefined);
    mockPeriodsState.current = Object.assign(makePeriodsState({
      periods: [{
        id: 'p-delete', member_id: 'm-2', start_date: '2026-12-09', end_date: '2026-12-12',
        note: null, logged_by_member_id: 'm-1', updated_by_member_id: null,
        created_at: '2026-12-09T08:00:00Z', updated_at: '2026-12-09T08:00:00Z',
      }],
    }), { deletePeriod });
    await renderRouter(APP, { initialUrl: '/log?periodId=p-delete' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Delete period' }));
    expect(screen.getByText(/Delete Lyn.s period starting Dec 9/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(deletePeriod).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Edit period' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Delete period' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete period' }));
    expect(await screen.findByText('Network unavailable')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete period' }));
    expect(deletePeriod).toHaveBeenCalledTimes(2);
    expect(deletePeriod).toHaveBeenLastCalledWith('p-delete');
    expect(mockPeriodsState.current.updatePeriod).not.toHaveBeenCalled();
  });

  test('Delete, Save, Cancel and errors stay in view outside the scrolling fields', async () => {
    mockPeriodsState.current = makePeriodsState({
      periods: [{
        id: 'p-edit', member_id: 'm-2', start_date: '2026-12-09', end_date: '2026-12-12',
        note: null, logged_by_member_id: 'm-1', updated_by_member_id: null,
        created_at: '2026-12-09T08:00:00Z', updated_at: '2026-12-09T08:00:00Z',
      }],
      updatePeriod: jest.fn().mockRejectedValue(new Error('Network unavailable')),
    });
    await renderRouter(APP, { initialUrl: '/log?periodId=p-edit' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Network unavailable')).toBeTruthy();

    const fields = within(screen.getByTestId('log-fields'));
    expect(fields.getByLabelText('Start date')).toBeTruthy();
    for (const name of ['Delete period', 'Save changes', 'Cancel']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
      expect(fields.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(fields.queryByText('Network unavailable')).toBeNull();
    expect(fields.queryByRole('alert')).toBeNull();
  });

  test('a new period has nothing to delete', async () => {
    await renderRouter(APP, { initialUrl: '/log' });
    expect(await screen.findByRole('button', { name: 'Save period' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete period' })).toBeNull();
  });

  test('clearing a day names the member and date, only clears that date, and handles server errors', async () => {
    const clearPeriodDay = jest.fn().mockRejectedValueOnce(new Error('Could not clear this day.')).mockResolvedValueOnce(undefined);
    mockPeriodsState.current = Object.assign(makePeriodsState({
      periods: [{
        id: 'p-clear', member_id: 'm-2', start_date: '2026-12-09', end_date: '2026-12-12',
        note: 'Keep this note', logged_by_member_id: 'm-1', updated_by_member_id: null,
        created_at: '2026-12-09T08:00:00Z', updated_at: '2026-12-09T08:00:00Z',
        period_days: [{ date: '2026-12-09', flow: 'light' }, { date: '2026-12-10', flow: 'medium' }],
      }],
    }), { clearPeriodDay });
    await renderRouter(APP, { initialUrl: '/day?date=2026-12-10' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Clear this day' }));
    expect(screen.getByText(/Clear Lyn.s log for Dec 10/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(clearPeriodDay).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Clear this day' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Clear this day' }));
    expect(await screen.findByText('Could not clear this day.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear this day' }));
    expect(clearPeriodDay).toHaveBeenCalledTimes(2);
    expect(clearPeriodDay).toHaveBeenLastCalledWith('p-clear', '2026-12-10');
    expect(mockPeriodsState.current.deletePeriod).not.toHaveBeenCalled();
  });

  test('the day screen edits symptoms for the selected date without changing period-wide tags', async () => {
    const savePeriodDaySymptoms = jest.fn(async () => {});
    mockPeriodsState.current = makePeriodsState({
      savePeriodDaySymptoms,
      periods: [{
        id: 'p-symptoms', member_id: 'm-2', start_date: '2026-12-09', end_date: '2026-12-12',
        note: null, logged_by_member_id: 'm-1', updated_by_member_id: null,
        created_at: '2026-12-09T08:00:00Z', updated_at: '2026-12-09T08:00:00Z',
        period_symptoms: [{ tag: 'Acne' }],
        period_day_symptoms: [{ date: '2026-12-10', tag: 'Tired' }, { date: '2026-12-11', tag: 'Cramps' }],
      }],
    });
    await renderRouter(APP, { initialUrl: '/day?date=2026-12-10' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit symptoms' }));
    expect(screen.getByRole('checkbox', { name: 'Tired' }).props.accessibilityState.checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Acne' }).props.accessibilityState.checked).toBe(false);
    expect(screen.getByRole('checkbox', { name: 'Cramps' }).props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Headache' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save symptoms' }));
    expect(savePeriodDaySymptoms).toHaveBeenCalledWith('p-symptoms', '2026-12-10', ['Tired', 'Headache']);
  });

  test('History shows periods newest first with logged-by info and edits an ongoing period to add end date', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    const periods: Period[] = [
      {
        id: 'p-ongoing',
        member_id: 'm-2',
        start_date: '2026-12-09',
        end_date: null,
        note: 'Busy month at work',
        period_days: [
          { date: '2026-12-09', flow: 'heavy' },
          { date: '2026-12-12', flow: 'light' },
        ],
        period_symptoms: [{ tag: 'Cramps' }, { tag: 'Tired' }],
        logged_by_member_id: 'm-1',
        updated_by_member_id: 'm-1',
        created_at: '2026-12-09T08:00:00Z',
        updated_at: '2026-12-09T08:00:00Z',
      },
      {
        id: 'p-past',
        member_id: 'm-1',
        start_date: '2026-11-12',
        end_date: '2026-11-16',
        note: null,
        logged_by_member_id: 'm-1',
        updated_by_member_id: 'm-2',
        created_at: '2026-11-12T08:00:00Z',
        updated_at: '2026-11-16T08:00:00Z',
      },
    ];
    mockPeriodsState.current = makePeriodsState({ periods });

    await renderRouter(APP, { initialUrl: '/history' });

    expect(await screen.findByText('Dec 9, 2026 – ongoing')).toBeTruthy();
    expect(screen.getByText('still going · logged by Errol')).toBeTruthy();
    expect(screen.getByText('Flow: Dec 9 Heavy, Dec 12 Light')).toBeTruthy();
    expect(screen.getByText('Cramps, Tired')).toBeTruthy();
    expect(screen.getByText('“Busy month at work”')).toBeTruthy();
    expect(screen.getByText('Nov 12 – Nov 16, 2026')).toBeTruthy();
    expect(screen.getByText('5 days · logged by Errol · updated by Lyn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Log end for Lyn' }));
    expect(await screen.findByRole('header', { name: 'Edit period' })).toBeTruthy();

    await fireEvent(screen.getByLabelText('Still going'), 'valueChange', false);
    await fireEvent.changeText(screen.getByLabelText('End date'), '2026-12-10');
    expect(screen.getByText('Visible to everyone in the household, like the dates.')).toBeTruthy();
    const heavy = { name: 'Heavy flow on Wed, Dec 9' };
    expect(screen.getByRole('button', { ...heavy, selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', heavy));
    expect(screen.getByRole('button', { ...heavy, selected: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Medium flow on Thu, Dec 10' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Cramps', checked: true }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bloating', checked: false }));
    await fireEvent.changeText(screen.getByLabelText('Note (optional)'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(mockPeriodsState.current.updatePeriod).toHaveBeenCalledWith('p-ongoing', {
      memberId: 'm-2',
      startDate: '2026-12-09',
      endDate: '2026-12-10',
      details: {
        flows: [{ date: '2026-12-10', flow: 'medium' }],
        symptoms: ['Tired', 'Bloating'],
        note: '',
      },
    });
  });

  test('reopening a period keeps recorded flow editable and saves only changed details', async () => {
    const period: Period = {
      id: 'p-future',
      member_id: 'm-2',
      start_date: '2099-12-08',
      end_date: '2099-12-09',
      note: null,
      period_days: [{ date: '2099-12-09', flow: 'heavy' }],
      period_symptoms: [{ tag: 'Tired' }],
      logged_by_member_id: 'm-1',
      updated_by_member_id: 'm-1',
      created_at: '2099-12-09T08:00:00Z',
      updated_at: '2099-12-09T08:00:00Z',
    };
    mockPeriodsState.current = makePeriodsState({ periods: [period] });

    await renderRouter(APP, { initialUrl: '/log?periodId=p-future' });
    await fireEvent(screen.getByLabelText('Still going'), 'valueChange', true);
    expect(screen.getByRole('button', { name: /Heavy flow on .* Dec 9/, selected: true })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Note (optional)'), 'Updated note');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(mockPeriodsState.current.updatePeriod).toHaveBeenCalledWith('p-future', {
      memberId: 'm-2',
      startDate: '2099-12-08',
      endDate: null,
      details: { note: 'Updated note' },
    });
  });

  test('renders not-found or retry view for missing periodId instead of create mode, and hides create mode while loading', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');

    mockPeriodsState.current = makePeriodsState({ loading: true, periods: [] });
    await renderRouter(APP, { initialUrl: '/log?periodId=p-missing' });
    expect(screen.queryByRole('header', { name: 'Log a period' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save period' })).toBeNull();

    mockPeriodsState.current = makePeriodsState({ loading: false, periods: [] });
    await renderRouter(APP, { initialUrl: '/log?periodId=p-missing' });
    expect(await screen.findByRole('header', { name: 'Period not found' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save period' })).toBeNull();

    const refreshPeriods = jest.fn(async () => {});
    mockPeriodsState.current = makePeriodsState({
      loading: false,
      error: 'Network timeout',
      refreshPeriods,
    });
    await renderRouter(APP, { initialUrl: '/log?periodId=p-missing' });
    expect(await screen.findByRole('header', { name: 'Could not load period' })).toBeTruthy();
    expect(screen.getByText('Network timeout')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(refreshPeriods).toHaveBeenCalledTimes(1);
  });

  test('pre-selects memberId query param when valid and falls back to signed-in member otherwise', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/log?memberId=m-2' });

    expect(await screen.findByTestId('log-bottom-sheet')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Lyn' }).props.accessibilityState?.checked).toBe(true);
    expect(screen.getByRole('radio', { name: 'Errol (You)' }).props.accessibilityState?.checked).toBe(false);
  });

  test('disables backdrop, close icon, and cancel while submitting so modal only closes once on completion', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    let resolveCreate!: (period: Period) => void;
    const createPeriod = jest.fn(
      () =>
        new Promise<Period>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    mockPeriodsState.current = makePeriodsState({ createPeriod });

    await renderRouter(APP, { initialUrl: '/log' });
    const canGoBackSpy = jest.spyOn(router, 'canGoBack').mockReturnValue(true);
    const backSpy = jest.spyOn(router, 'back').mockImplementation(() => {});

    await fireEvent.press(await screen.findByRole('button', { name: 'Save period' }));

    expect(screen.getByRole('button', { name: 'Dismiss' }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Close' }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Cancel' }).props.accessibilityState?.disabled).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Dismiss' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(backSpy).not.toHaveBeenCalled();

    await act(async () => {
      resolveCreate({
        id: 'p-new',
        member_id: 'm-1',
        start_date: '2026-12-13',
        end_date: null,
        note: null,
        logged_by_member_id: 'm-1',
        updated_by_member_id: 'm-1',
        created_at: '2026-12-13T00:00:00Z',
        updated_at: '2026-12-13T00:00:00Z',
      });
    });

    expect(canGoBackSpy).toHaveBeenCalledTimes(1);
    expect(backSpy).toHaveBeenCalledTimes(1);
  });

  test('quick-adjust date chips clear validation errors on start and end dates', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/log' });

    await fireEvent.changeText(await screen.findByLabelText('Start date'), '2026-12-10');
    await fireEvent(screen.getByLabelText('Still going'), 'valueChange', false);
    await fireEvent.changeText(screen.getByLabelText('End date'), '2026-12-09');
    await fireEvent.press(screen.getByRole('button', { name: 'Save period' }));

    expect(await screen.findByText('End date cannot be before start date.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'End date: +1 day' }));
    expect(screen.queryByText('End date cannot be before start date.')).toBeNull();
    expect(screen.getByLabelText('End date').props.value).toBe('2026-12-10');

    await fireEvent.changeText(screen.getByLabelText('Start date'), '2026-12-12');
    await fireEvent.press(screen.getByRole('button', { name: 'Save period' }));
    expect(await screen.findByText('End date cannot be before start date.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Start date: −1 day' }));
    expect(screen.queryByText('End date cannot be before start date.')).toBeNull();
    expect(screen.getByLabelText('Start date').props.value).toBe('2026-12-11');
  });
});
