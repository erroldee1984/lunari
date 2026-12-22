import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SettingsScreen from '@/app/(tabs)/settings';
import type { AuthContextValue } from '@/auth/auth-context';
import * as dataRightsApi from '@/data-rights/api';
import * as saveCsv from '@/data-rights/save-csv';
import type { Member } from '@/household/types';
import * as supabaseModule from '@/lib/supabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const ALICE: Member = {
  id: 'm-1',
  household_id: 'h-1',
  auth_user_id: 'u-1',
  display_name: 'Alice',
  color: 'berry',
  cycle_length: 26,
  role: 'member' as const,
  period_length_override: null,
  reminder_time: '08:00',
  timezone: 'Asia/Manila',
  created_at: '2026-12-12T00:00:00Z',
};

const BEA: Member = {
  ...ALICE,
  id: 'm-2',
  auth_user_id: 'u-2',
  display_name: 'Bea',
  color: 'plum',
};

const mockAuthState: { current: AuthContextValue } = {
  current: makeAuthState(),
};

function makeAuthState(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'ready',
    session: null,
    user: {
      id: 'u-1',
      email: 'alice@example.test',
      app_metadata: {},
      aud: 'authenticated',
      created_at: '2026-12-12T00:00:00Z',
      user_metadata: { full_name: 'Alice' },
    },
    household: {
      id: 'h-1',
      name: 'Dee Family',
      invite_code: 'K7M2XP',
      holiday_country: 'PH',
      created_at: '2026-12-12T00:00:00Z',
    },
    member: ALICE,
    members: [ALICE, BEA],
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
    ...overrides,
  };
}

jest.mock('@/auth/auth-context', () => ({
  useAuth: () => mockAuthState.current,
}));

jest.mock('@/periods/periods-context', () => ({
  usePeriods: () => ({ periods: [], deleteMyPeriodData: jest.fn(async () => {}) }),
}));

jest.mock('@/days-off/days-off-section', () => ({
  DaysOffSection: () => null,
}));

jest.mock('@/reminders/reminders-section', () => ({
  RemindersSection: () => null,
}));

jest.mock('@/data-rights/your-data-section', () => ({
  YourDataSection: () => null,
}));

jest.mock('@/updates/version-footer', () => ({
  VersionFooter: () => null,
}));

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

describe('Leave household in Settings (Issue #45)', () => {
  beforeEach(() => {
    mockAuthState.current = makeAuthState();
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue({} as SupabaseClient);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('opens confirmation with deletion warning and closes on Cancel without leaving', async () => {
    const leaveHousehold = jest.fn(async () => {});
    mockAuthState.current = makeAuthState({ leaveHousehold });

    await renderSettings();

    expect(screen.getByLabelText('Sign out')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Leave household'));

    expect(screen.getByText('Leave Dee Family?')).toBeTruthy();
    expect(
      screen.getByText(
        'Your periods, day logs, predictions, and reminder settings will be deleted. This can’t be undone.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Export my data')).toBeTruthy();
    expect(screen.queryByText(/last person here/i)).toBeNull();

    await fireEvent.press(screen.getByLabelText('Cancel leaving household'));
    expect(screen.queryByText('Leave Dee Family?')).toBeNull();
    expect(leaveHousehold).not.toHaveBeenCalled();
  });

  test('warns the last person that leaving also deletes the household', async () => {
    mockAuthState.current = makeAuthState({ members: [ALICE] });

    await renderSettings();
    await fireEvent.press(screen.getByLabelText('Leave household'));

    expect(
      screen.getByText(
        'You are the last person here, so this household, its invite code, and its custom days off will also be deleted.',
      ),
    ).toBeTruthy();
  });

  test('offers Export my data before leaving and handles export success and error', async () => {
    const exportSpy = jest
      .spyOn(dataRightsApi, 'exportMyPeriods')
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('Network error'));
    const saveSpy = jest.spyOn(saveCsv, 'savePeriodCsv').mockResolvedValue('saved');

    await renderSettings();
    await fireEvent.press(screen.getByLabelText('Leave household'));

    await fireEvent.press(screen.getByLabelText('Export my data'));
    await waitFor(() => {
      expect(screen.getByText('CSV saved.')).toBeTruthy();
    });
    expect(exportSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Leave Dee Family?')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Export my data'));
    await waitFor(() => {
      expect(screen.getByText('Could not export your data. Try again.')).toBeTruthy();
    });
    expect(screen.getByText('Leave Dee Family?')).toBeTruthy();
  });

  test('confirms leaving on success and shows an alert on failure so the member can retry', async () => {
    const leaveHousehold = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('Could not reach server'))
      .mockResolvedValueOnce();
    mockAuthState.current = makeAuthState({ leaveHousehold });

    await renderSettings();
    await fireEvent.press(screen.getByLabelText('Leave household'));

    await fireEvent.press(screen.getByLabelText('Confirm leaving household'));
    await waitFor(() => {
      expect(screen.getByText('Could not reach server')).toBeTruthy();
    });
    expect(leaveHousehold).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText('Confirm leaving household'));
    await waitFor(() => {
      expect(leaveHousehold).toHaveBeenCalledTimes(2);
    });
  });
});
