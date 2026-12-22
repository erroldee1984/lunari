import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { formatPeriodCsv } from '@/data-rights/period-csv';
import { savePeriodCsv } from '@/data-rights/save-csv';
import * as layoutHook from '@/shell/use-shell-layout';

const mockRpc = jest.fn(async (_name: string, _params?: object): Promise<{ data: unknown; error: null }> => ({ data: null, error: null }));
const mockDeleteMyPeriodData = jest.fn(async () => {});

jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
jest.mock('@/data-rights/save-csv', () => ({ savePeriodCsv: jest.fn(async () => 'saved') }));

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
        id: 'm-2', household_id: 'h-1', auth_user_id: 'u-2', display_name: 'Lyn',
        color: 'plum', cycle_length: 26, role: 'member' as const, period_length_override: null,
        reminder_time: '08:00', timezone: 'Asia/Manila', created_at: '2026-12-12T00:00:00Z',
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
    renameHousehold: jest.fn(async () => {}),
    renameSelf: jest.fn(async () => {}),
    updateMemberColor: jest.fn(),
    setMemberRole: jest.fn(),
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
    deletePeriod: jest.fn(async () => {}),
    clearPeriodDay: jest.fn(async () => {}),
    savePeriodDaySymptoms: jest.fn(async () => {}),
    deleteMyPeriodData: mockDeleteMyPeriodData,
  }),
}));

// Drive the real route tree in src/app.
const APP = './src/app';

describe('app shell', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockReset().mockResolvedValue({ data: null, error: null });
  });
  afterEach(() => jest.restoreAllMocks());

  test('period CSV includes dated symptoms even on a date with no flow', () => {
    expect(formatPeriodCsv([{
      id: 'period-1', start_date: '2026-12-10', end_date: null, note: null,
      period_days: [{ date: '2026-12-10', flow: 'heavy' }],
      period_symptoms: [{ tag: 'Tired' }],
      period_day_symptoms: [{ date: '2026-12-11', tag: 'Cramps' }],
    }])).toBe(
      'period_id,start_date,end_date,flow_date,flow,symptoms,note,day_symptoms\r\n' +
      'period-1,2026-12-10,,2026-12-10,heavy,Tired,,\r\n' +
      'period-1,2026-12-10,,2026-12-11,,Tired,,Cramps\r\n',
    );
  });

  test('Settings exposes backup failures, downloads a CSV, and confirms deletion', async () => {
    mockRpc.mockImplementation(async (name) => name === 'get_backup_status' ? ({
      data: { last_attempt_succeeded: false, last_success_at: '2026-12-13T12:00:00Z' },
      error: null,
    }) : name === 'export_my_period_data' ? ({
      data: [{
        id: 'period-1', start_date: '2026-12-10', end_date: null,
        period_days: [{ date: '2026-12-10', flow: 'heavy' }],
        period_symptoms: [{ tag: 'Cramps' }, { tag: 'Tired' }], note: '=1+1, "test"',
      }, {
        id: 'period-2', start_date: '2026-11-15', end_date: '2026-11-18',
        period_days: [], period_symptoms: [], note: null,
      }],
      error: null,
    }) : { data: null, error: null });
    await renderRouter(APP, { initialUrl: '/settings' });

    expect(await screen.findByText('The latest backup failed.')).toBeTruthy();
    expect(screen.getByText(/Last backup Dec/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Export my data (CSV)' }));
    expect(mockRpc).toHaveBeenCalledWith('export_my_period_data');
    expect(savePeriodCsv).toHaveBeenCalledWith(
      'period_id,start_date,end_date,flow_date,flow,symptoms,note\r\n' +
      'period-1,2026-12-10,,2026-12-10,heavy,Cramps; Tired,"\'=1+1, ""test"""\r\n' +
      'period-2,2026-11-15,2026-11-18,,,,\r\n',
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Delete my data' }));
    expect(mockDeleteMyPeriodData).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockDeleteMyPeriodData).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my data' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm deletion' }));
    expect(mockDeleteMyPeriodData).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Your period data was deleted.')).toBeTruthy();
  });

  test('Settings renders every section without duplicate React keys', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await renderRouter(APP, { initialUrl: '/settings' });
      expect(await screen.findByText('Always on')).toBeTruthy();
      expect(screen.getByText('Your data')).toBeTruthy();
      const duplicateKeyWarnings = consoleError.mock.calls.filter((args) =>
        args.some((arg) => typeof arg === 'string' && arg.includes('two children with the same key')),
      );
      expect(duplicateKeyWarnings).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });

  test('Settings saves a reminder time and follows or unfollows a housemate', async () => {
    await renderRouter(APP, { initialUrl: '/settings' });
    expect(await screen.findByText('Always on')).toBeTruthy();

    const time = screen.getByLabelText('Reminder time (24-hour)');
    await fireEvent.changeText(time, '25:00');
    await fireEvent.press(screen.getByRole('button', { name: 'Save time' }));
    expect(screen.getByText('Enter a time in 24-hour format, such as 08:00.')).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalledWith('set_my_reminder_time', expect.anything());
    await fireEvent.changeText(time, '07:45');
    await fireEvent.press(screen.getByRole('button', { name: 'Save time' }));
    expect(mockRpc).toHaveBeenCalledWith('set_my_reminder_time', { p_time: '07:45' });
    expect(await screen.findByText('Saved. Reminders now come at 07:45.')).toBeTruthy();
    // Editing the time again clears the confirmation until it is saved.
    await fireEvent.changeText(time, '07:50');
    expect(screen.queryByText('Saved. Reminders now come at 07:45.')).toBeNull();

    await fireEvent(screen.getByRole('switch', { name: 'Follow Lyn' }), 'valueChange', true);
    expect(mockRpc).toHaveBeenCalledWith('set_my_reminder_follow', { p_followed_id: 'm-2', p_follow: true });
    expect(screen.getByRole('switch', { name: 'Follow Lyn' }).props.value).toBe(true);
    await fireEvent(screen.getByRole('switch', { name: 'Follow Lyn' }), 'valueChange', false);
    expect(mockRpc).toHaveBeenCalledWith('set_my_reminder_follow', { p_followed_id: 'm-2', p_follow: false });
    expect(screen.getByRole('switch', { name: 'Follow Lyn' }).props.value).toBe(false);
  });

  test('opens on Home and navigates to each section from the phone tab bar', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    // Home's title is the app name, as in docs/lunari-visual.html.
    const headerFor = (tab: string) => (tab === 'Home' ? 'Lunari' : tab);
    expect(await screen.findByRole('header', { name: 'Lunari' })).toBeTruthy();
    for (const name of ['Planner', 'History', 'Settings', 'Home']) {
      await fireEvent.press(screen.getByRole('tab', { name }));
      expect(await screen.findByRole('header', { name: headerFor(name) })).toBeTruthy();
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
