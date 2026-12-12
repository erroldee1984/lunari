import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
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
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-12T00:01:00Z',
  },
];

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

  test('History shows periods newest first with logged-by info and edits an ongoing period to add end date', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    const periods: Period[] = [
      {
        id: 'p-ongoing',
        member_id: 'm-2',
        start_date: '2026-12-09',
        end_date: null,
        note: null,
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
    expect(screen.getByText('Ongoing')).toBeTruthy();
    expect(screen.getByText('Logged by Errol')).toBeTruthy();
    expect(screen.getByText('Nov 12 – Nov 16, 2026')).toBeTruthy();
    expect(screen.getByText('5 days')).toBeTruthy();
    expect(screen.getByText('Logged by Errol · updated by Lyn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Log end for Lyn' }));
    expect(await screen.findByRole('header', { name: 'Edit period' })).toBeTruthy();

    await fireEvent(screen.getByLabelText('Still going'), 'valueChange', false);
    await fireEvent.changeText(screen.getByLabelText('End date'), '2026-12-13');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(mockPeriodsState.current.updatePeriod).toHaveBeenCalledWith('p-ongoing', {
      memberId: 'm-2',
      startDate: '2026-12-09',
      endDate: '2026-12-13',
    });
  });
});
