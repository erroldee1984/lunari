import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { ReactNode } from 'react';

import type { AuthContextValue } from '@/auth/auth-context';
import type { Member, MemberRole } from '@/household/types';
import type { Period } from '@/periods/types';
import * as layoutHook from '@/shell/use-shell-layout';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/supabase', () => ({ getSupabase: () => null }));

function person(id: string, name: string, color: Member['color'], role: MemberRole): Member {
  return {
    id,
    household_id: 'h-1',
    auth_user_id: `u-${id}`,
    display_name: name,
    role,
    color,
    cycle_length: 26,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-01T00:00:00Z',
  };
}

const LYN = person('m-lyn', 'Lyn', 'berry', 'member');
const CARLA = person('m-carla', 'Carla', 'lavender', 'member');
const PIA = person('m-pia', 'Pia', 'teal', 'planner');

const mockSetMemberRole = jest.fn<Promise<void>, [string, MemberRole]>(async () => {});
const mockLeaveHousehold = jest.fn(async () => {});
const mockAuth: { current: Partial<AuthContextValue> } = { current: {} };

function signInAs(member: Member, members: Member[]) {
  mockAuth.current = {
    status: 'ready',
    session: null,
    user: null,
    household: {
      id: 'h-1',
      name: 'Dee Family',
      invite_code: 'K7M2XP',
      holiday_country: 'PH',
      created_at: '2026-12-01T00:00:00Z',
    },
    member,
    members,
    error: null,
    refreshHousehold: jest.fn(async () => {}),
    leaveHousehold: mockLeaveHousehold,
    setMemberRole: mockSetMemberRole,
  };
}

jest.mock('@/auth/auth-context', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => mockAuth.current,
}));

const mockPeriods: Period[] = [
  {
    id: 'p-carla',
    member_id: 'm-carla',
    start_date: '2026-12-03',
    end_date: '2026-12-06',
    note: null,
    logged_by_member_id: 'm-carla',
    updated_by_member_id: 'm-carla',
    created_at: '2026-12-03T08:00:00Z',
    updated_at: '2026-12-03T08:00:00Z',
    period_days: [{ date: '2026-12-03', flow: 'medium' }],
    period_symptoms: [],
    period_day_symptoms: [],
  },
];

jest.mock('@/periods/periods-context', () => ({
  PeriodsProvider: ({ children }: { children: ReactNode }) => children,
  usePeriods: () => ({ periods: mockPeriods, loading: false, error: null, refreshPeriods: jest.fn() }),
}));
jest.mock('@/days-off/days-off-context', () => ({
  DaysOffProvider: ({ children }: { children: ReactNode }) => children,
  useDaysOff: () => ({ country: 'PH', holidays: [], customDaysOff: [], loading: false, error: null }),
}));
jest.mock('@/predictions/predictions-context', () => ({
  PredictionsProvider: ({ children }: { children: ReactNode }) => children,
  usePredictions: () => ({ predictions: [], loading: false, error: null, refreshPredictions: jest.fn() }),
}));
jest.mock('@/reminders/reminders-section', () => ({ RemindersSection: () => null }));
jest.mock('@/data-rights/your-data-section', () => ({ YourDataSection: () => null }));
jest.mock('@/updates/version-footer', () => ({ VersionFooter: () => null }));

const open = (initialUrl: string) => renderRouter('./src/app', { initialUrl });

describe('household roles (Issue #46)', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  describe('a Planner', () => {
    beforeEach(() => signInAs(PIA, [LYN, CARLA, PIA]));

    test.each(['phone', 'desktop'] as const)('%s Home is view only, without their own card or a log button', async (layout) => {
      jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue(layout);
      await open('/');

      expect(await screen.findByText('Planner · view only')).toBeTruthy();
      expect(screen.getByTestId('member-card-m-carla')).toBeTruthy();
      expect(screen.queryByTestId('member-card-m-pia')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Log a period' })).toBeNull();
      expect(screen.queryByRole('button', { name: / for (Lyn|Carla)$/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /colour/i })).toBeNull();
      expect(screen.getAllByRole('tab')).toHaveLength(4);
    });

    test('History lists periods without edit controls', async () => {
      await open('/history');
      expect(await screen.findByText('1 period logged')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /edit|log/i })).toBeNull();
    });

    test('the day panel shows the log without edit controls', async () => {
      await open('/day?date=2026-12-03');
      const row = await screen.findByTestId('day-status-m-carla');
      expect(within(row).getByText('Medium')).toBeTruthy();
      expect(screen.queryByText(/log symptoms|edit symptoms|clear this day|log period/i)).toBeNull();
      expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    });

    test.each(['/log', '/log?periodId=p-carla', '/colour?memberId=m-carla'])('%s explains instead of offering a form', async (url) => {
      await open(url);
      expect(await screen.findByText(/Planners can see everything here but not change it/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /save|delete period/i })).toBeNull();
      expect(screen.queryByRole('radio')).toBeNull();
    });

    test('Settings shows roles but no way to change them, colours or cycle lengths', async () => {
      await open('/settings');
      expect(within(await screen.findByTestId('settings-member-m-lyn')).getByText('Member')).toBeTruthy();
      expect(within(screen.getByTestId('settings-member-m-pia')).getByText('Planner')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /role/i })).toBeNull();
      expect(screen.queryByRole('radio')).toBeNull();
      expect(screen.queryByRole('button', { name: /cycle length/i })).toBeNull();

      expect(screen.getByRole('button', { name: 'Rename household' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Edit name' })).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Leave household' }));
      expect(screen.getByText('Leave Dee Family?')).toBeTruthy();
    });
  });

  describe('a Member', () => {
    test('ignores rapid repeat taps on a role chip while the first change is in flight', async () => {
      let finishRoleSwitch!: () => void;
      mockSetMemberRole.mockImplementationOnce(
        () => new Promise<void>((resolve) => { finishRoleSwitch = resolve; }),
      );
      signInAs(LYN, [LYN, CARLA, PIA]);
      await open('/settings');

      const lynChip = await screen.findByRole('button', { name: "Lyn's role: Member. Make a Planner" });
      let fiber = (
        lynChip as unknown as {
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
      if (!onPress) throw new Error('Expected Pressable onPress handler');

      await act(async () => {
        onPress();
        onPress();
      });

      expect(mockSetMemberRole).toHaveBeenCalledTimes(1);
      expect(mockSetMemberRole).toHaveBeenCalledWith('m-lyn', 'planner');
      expect(screen.getByRole('button', { name: "Lyn's role: Member. Make a Planner" }).props.accessibilityState?.disabled).toBe(true);

      await act(async () => {
        finishRoleSwitch();
      });

      expect(screen.getByRole('button', { name: "Lyn's role: Member. Make a Planner" }).props.accessibilityState?.disabled).toBeFalsy();
      await fireEvent.press(screen.getByRole('button', { name: "Pia's role: Planner. Make a Member" }));
      expect(mockSetMemberRole).toHaveBeenCalledTimes(2);
      expect(mockSetMemberRole).toHaveBeenLastCalledWith('m-pia', 'member');
    });

    test('switches anyone between roles from their chip, including themselves', async () => {
      signInAs(LYN, [LYN, CARLA, PIA]);
      await open('/settings');

      await fireEvent.press(await screen.findByRole('button', { name: 'Pia\'s role: Planner. Make a Member' }));
      expect(mockSetMemberRole).toHaveBeenLastCalledWith('m-pia', 'member');
      await fireEvent.press(screen.getByRole('button', { name: 'Lyn\'s role: Member. Make a Planner' }));
      expect(mockSetMemberRole).toHaveBeenLastCalledWith('m-lyn', 'planner');
    });

    test('sees no swatches or cycle stepper for a Planner', async () => {
      signInAs(LYN, [LYN, PIA]);
      await open('/settings');
      expect(await screen.findByTestId('color-swatches-m-lyn')).toBeTruthy();
      expect(screen.queryByTestId('color-swatches-m-pia')).toBeNull();
      expect(screen.getByRole('button', { name: "Increase Lyn's cycle length" })).toBeTruthy();
      expect(screen.queryByRole('button', { name: "Increase Pia's cycle length" })).toBeNull();
    });

    test('is told why the last Member cannot be demoted', async () => {
      signInAs(LYN, [LYN, PIA]);
      const reason = 'A household needs at least one Member. Make someone else a Member first.';
      mockSetMemberRole.mockRejectedValueOnce({ code: '23514', message: reason, details: 'last_member' });
      await open('/settings');
      await fireEvent.press(await screen.findByRole('button', { name: /^Lyn's role/ }));
      await waitFor(() => expect(screen.getByText(reason)).toBeTruthy());
    });

    test('cannot leave as the last Member while Planners remain', async () => {
      signInAs(LYN, [LYN, PIA]);
      await open('/settings');
      await fireEvent.press(await screen.findByRole('button', { name: 'Leave household' }));
      expect(screen.getByText(/Make someone else a Member before you leave/)).toBeTruthy();
      expect(screen.queryByText('Leave Dee Family?')).toBeNull();
      expect(mockLeaveHousehold).not.toHaveBeenCalled();
      // The list may be out of date, so it is reloaded.
      expect(mockAuth.current.refreshHousehold).toHaveBeenCalledTimes(1);
    });

    test('keeps the log button and their own card', async () => {
      signInAs(LYN, [LYN, PIA]);
      await open('/');
      expect(await screen.findByRole('button', { name: 'Log a period' })).toBeTruthy();
      expect(screen.getByTestId('member-card-m-lyn')).toBeTruthy();
      expect(screen.getByRole('button', { name: / for Lyn$/ })).toBeTruthy();
      expect(screen.queryByText('Planner · view only')).toBeNull();
    });
  });
});
