import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { act, render, waitFor } from '@testing-library/react-native';

import { AuthProvider, useAuth, type AuthContextValue } from '@/auth/auth-context';
import * as householdApi from '@/household/api';
import * as pendingInviteStorage from '@/household/pending-invite-storage';
import type { HouseholdState } from '@/household/types';
import * as supabaseModule from '@/lib/supabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function makeSession(userId: string): Session {
  return {
    access_token: `at-${userId}`,
    refresh_token: `rt-${userId}`,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      email: `${userId}@example.test`,
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-12-12T00:00:00Z',
    },
  };
}

function makeHouseholdState(userId: string, name: string): HouseholdState {
  return {
    household: {
      id: `h-${userId}`,
      name,
      invite_code: 'K7M2XP',
      holiday_country: 'PH',
      created_at: '2026-12-12T00:00:00Z',
    },
    member: {
      id: `m-${userId}`,
      household_id: `h-${userId}`,
      auth_user_id: userId,
      display_name: name,
      color: 'berry',
      cycle_length: 26,
      role: 'member' as const,
      period_length_override: null,
      reminder_time: '08:00',
      timezone: 'Asia/Manila',
      created_at: '2026-12-12T00:00:00Z',
    },
    members: [],
  };
}

describe('AuthProvider state transitions and concurrency guards', () => {
  let latestAuth: AuthContextValue;
  let authListener: ((event: string, session: Session | null) => void) | null = null;
  let getSessionMock: jest.Mock;
  let signOutMock: jest.Mock;

  function Consumer() {
    latestAuth = useAuth();
    return null;
  }

  function setupSupabase(initialSession: Session | null) {
    getSessionMock = jest.fn(async () => ({ data: { session: initialSession }, error: null }));
    signOutMock = jest.fn(async () => ({ error: null }));
    const mockClient = {
      auth: {
        getSession: getSessionMock,
        signOut: signOutMock,
        onAuthStateChange: jest.fn((cb: (event: string, session: Session | null) => void) => {
          authListener = cb;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        }),
      },
    } as unknown as SupabaseClient;

    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
  }

  afterEach(() => {
    authListener = null;
    jest.restoreAllMocks();
  });

  test('sign-out revokes only the current session so other devices can keep receiving reminders', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();
    jest.spyOn(householdApi, 'fetchHouseholdState').mockResolvedValue(makeHouseholdState('u-1', 'Dee Family'));

    await render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => { expect(latestAuth.status).toBe('ready'); });
    await act(async () => { await latestAuth.signOut(); });

    expect(signOutMock).toHaveBeenCalledWith({ scope: 'local' });
  });

  test('classifies household fetch failure as error instead of needs-household and recovers on retry', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();

    const fetchSpy = jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce(makeHouseholdState('u-1', 'Dee Family'));

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('error');
    });
    expect(latestAuth.error).toBe('Network timeout');

    await act(async () => {
      await latestAuth.refreshHousehold();
    });

    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Dee Family');
    expect(latestAuth.error).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('preserves ready status and sets error when refreshHousehold fails', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);

    jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce(makeHouseholdState('u-1', 'Dee Family'))
      .mockRejectedValueOnce(new Error('Temporary outage'));

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await latestAuth.refreshHousehold();
    });

    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Dee Family');
    expect(latestAuth.error).toBe('Temporary outage');
  });

  test('shares saved names with consumers even if the following refresh fails', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const initial = makeHouseholdState('u-1', 'Original');
    const otherMember = makeHouseholdState('u-2', 'Other').member;
    jest.spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce({ ...initial, members: [initial.member, otherMember] })
      .mockRejectedValue(new Error('Temporary outage'));
    const saveHousehold = jest.spyOn(householdApi, 'updateHouseholdNameRow').mockResolvedValue('Dee Home');
    const saveMember = jest.spyOn(householdApi, 'updateMemberNameRow').mockResolvedValue('Errol Dee');

    await render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(latestAuth.status).toBe('ready'));
    await act(async () => {
      await latestAuth.renameHousehold('Dee Home');
      await latestAuth.renameSelf('Errol Dee');
    });

    expect(saveHousehold).toHaveBeenCalledWith(expect.anything(), 'h-u-1', 'Dee Home');
    expect(saveMember).toHaveBeenCalledWith(expect.anything(), 'm-u-1', 'Errol Dee');
    expect(latestAuth.household?.name).toBe('Dee Home');
    expect(latestAuth.member?.display_name).toBe('Errol Dee');
    expect(latestAuth.members.map((item) => item.display_name)).toEqual(['Errol Dee', 'Other']);
  });

  test('a delayed colour save keeps the name saved while it was in flight', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const initial = makeHouseholdState('u-1', 'Original');
    const renamed = { ...initial.member, display_name: 'Errol Dee' };
    jest.spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce({ ...initial, members: [initial.member] })
      .mockResolvedValue({ ...initial, member: renamed, members: [renamed] });
    jest.spyOn(householdApi, 'updateMemberNameRow').mockResolvedValue('Errol Dee');
    let finishColor!: (value: HouseholdState['member']) => void;
    jest.spyOn(householdApi, 'updateMemberColorRow').mockImplementation(
      () => new Promise((resolve) => { finishColor = resolve; }),
    );

    await render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(latestAuth.status).toBe('ready'));
    await act(async () => {
      const pendingColor = latestAuth.updateMemberColor(initial.member.id, 'teal');
      await latestAuth.renameSelf('Errol Dee');
      finishColor({ ...initial.member, color: 'teal' });
      await pendingColor;
    });

    expect(latestAuth.member).toMatchObject({ display_name: 'Errol Dee', color: 'teal' });
    expect(latestAuth.members[0]).toMatchObject({ display_name: 'Errol Dee', color: 'teal' });
  });

  test.each(['household', 'self'] as const)(
    'a pending %s rename refresh cannot undo shared member saves', async (kind) => {
      setupSupabase(makeSession('u-1'));
      jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
      const initial = makeHouseholdState('u-1', 'Original');
      const state = { ...initial, members: [initial.member] };
      let finishRefresh!: (value: HouseholdState) => void;
      const savedMember = { ...initial.member, color: 'teal' as const, cycle_length: 30, role: 'member' as const, reminder_time: '09:00', display_name: kind === 'self' ? 'New Name' : 'Original' };
      const savedState = { ...state, household: { ...state.household, name: kind === 'household' ? 'Home' : 'Original' }, member: savedMember, members: [savedMember] };
      jest.spyOn(householdApi, 'fetchHouseholdState')
        .mockResolvedValueOnce(state)
        .mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve; }))
        .mockResolvedValueOnce(savedState);
      jest.spyOn(householdApi, 'updateHouseholdNameRow').mockResolvedValue('Home');
      jest.spyOn(householdApi, 'updateMemberNameRow').mockResolvedValue('New Name');
      jest.spyOn(householdApi, 'updateMemberColorRow').mockResolvedValue({ ...initial.member, color: 'teal' });
      jest.spyOn(householdApi, 'updateMemberCycleLengthRow').mockResolvedValue({ ...initial.member, cycle_length: 30 });

      await render(<AuthProvider><Consumer /></AuthProvider>);
      await waitFor(() => expect(latestAuth.status).toBe('ready'));
      await act(async () => {
        const pendingRename = kind === 'household' ? latestAuth.renameHousehold('Home') : latestAuth.renameSelf('New Name');
        await waitFor(() => expect(finishRefresh).toBeDefined());
        await latestAuth.updateMemberColor(initial.member.id, 'teal');
        await latestAuth.updateMemberCycleLength(initial.member.id, 30);
        finishRefresh(state);
        await pendingRename;
      });
      expect(latestAuth.member).toMatchObject({ color: 'teal', cycle_length: 30 });
      expect(latestAuth.members[0]).toMatchObject({ color: 'teal', cycle_length: 30, role: 'member' as const, reminder_time: '09:00' });
      expect(latestAuth.member?.reminder_time).toBe('09:00');
      if (kind === 'household') expect(latestAuth.household?.name).toBe('Home');
      else expect(latestAuth.member?.display_name).toBe('New Name');
    },
  );

  test('gates initial load on pending invite storage, transitions signed-out to loading on sign-in, and drops stale fetch results', async () => {
    setupSupabase(null);

    let resolvePendingInvite!: (code: string | null) => void;
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePendingInvite = resolve;
        }),
    );
    jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();

    let rejectUser1!: (err: Error) => void;
    let resolveUser2!: (state: HouseholdState) => void;
    const fetchSpy = jest.spyOn(householdApi, 'fetchHouseholdState').mockImplementation((_client, userId) => {
      if (userId === 'u-1') {
        return new Promise((_, reject) => {
          rejectUser1 = reject;
        });
      }
      return new Promise((resolve) => {
        resolveUser2 = resolve;
      });
    });

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    // INITIAL_SESSION arrives before readPendingInviteCode finishes; status stays loading.
    await act(async () => {
      authListener?.('INITIAL_SESSION', null);
    });
    expect(latestAuth.status).toBe('loading');

    // Setting a newer invite code before storage read settles prevents stale overwrite.
    await act(async () => {
      await latestAuth.setPendingInviteCode('3K3FWF');
      resolvePendingInvite('OLD999');
    });

    await waitFor(() => {
      expect(latestAuth.status).toBe('signed-out');
    });
    expect(latestAuth.pendingInviteCode).toBe('3K3FWF');

    // Signing in transitions signed-out -> loading while fetching household state.
    await act(async () => {
      authListener?.('SIGNED_IN', makeSession('u-1'));
    });
    expect(latestAuth.status).toBe('loading');

    // A newer session for u-2 supersedes u-1's in-flight request.
    await act(async () => {
      authListener?.('SIGNED_IN', makeSession('u-2'));
    });

    await act(async () => {
      resolveUser2(makeHouseholdState('u-2', 'Newer Family'));
    });

    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Newer Family');

    // Rejecting the stale u-1 request must not overwrite u-2's ready state.
    await act(async () => {
      rejectUser1(new Error('Stale error'));
    });

    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Newer Family');
    expect(latestAuth.error).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('leaveHousehold clears household state, routes to needs-household while signed in, and allows creating a household again', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const writePendingSpy = jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();
    const initial = makeHouseholdState('u-1', 'Dee Family');
    const recreated = makeHouseholdState('u-1', 'Fresh Family');
    jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(recreated);
    const leaveSpy = jest
      .spyOn(householdApi, 'leaveHouseholdRpc')
      .mockResolvedValue({ household_deleted: false });
    const createSpy = jest.spyOn(householdApi, 'createHouseholdRpc').mockResolvedValue({
      household: recreated.household,
      member: recreated.member,
    });

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await latestAuth.leaveHousehold();
    });

    expect(leaveSpy).toHaveBeenCalledTimes(1);
    expect(writePendingSpy).toHaveBeenCalledWith(null);
    expect(latestAuth.status).toBe('needs-household');
    expect(latestAuth.user?.id).toBe('u-1');
    expect(latestAuth.household).toBeNull();
    expect(latestAuth.member).toBeNull();
    expect(latestAuth.members).toEqual([]);

    await act(async () => {
      await latestAuth.createHousehold({ householdName: 'Fresh Family', displayName: 'Alice' });
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Fresh Family');
  });

  test('setMemberRole shares the new role, and reloads the household when it is refused', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const state = makeHouseholdState('u-1', 'Dee Family');
    state.members = [state.member];
    const fetchSpy = jest.spyOn(householdApi, 'fetchHouseholdState').mockResolvedValue(state);
    const roleSpy = jest.spyOn(householdApi, 'setMemberRoleRpc').mockResolvedValue();

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );
    await waitFor(() => expect(latestAuth.status).toBe('ready'));

    await act(async () => latestAuth.setMemberRole('m-u-1', 'planner'));
    expect(roleSpy).toHaveBeenCalledWith(expect.anything(), 'm-u-1', 'planner');
    expect(latestAuth.member?.role).toBe('planner');
    expect(latestAuth.members[0].role).toBe('planner');

    roleSpy.mockRejectedValue(new Error('refused'));
    fetchSpy.mockClear();
    await act(async () => {
      await expect(latestAuth.setMemberRole('m-u-1', 'member')).rejects.toThrow('refused');
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(latestAuth.status).toBe('ready');
  });

  test('leaveHousehold keeps household state intact when the RPC fails', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();
    jest.spyOn(householdApi, 'fetchHouseholdState').mockResolvedValue(makeHouseholdState('u-1', 'Dee Family'));
    jest.spyOn(householdApi, 'leaveHouseholdRpc').mockRejectedValue(new Error('Network error'));

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await expect(latestAuth.leaveHousehold()).rejects.toThrow('Network error');
    });

    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Dee Family');
    expect(latestAuth.member?.id).toBe('m-u-1');
  });

  test('leaveHousehold still transitions to needs-household when clearing pending invite storage fails, and allows joining another household', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    jest
      .spyOn(pendingInviteStorage, 'writePendingInviteCode')
      .mockRejectedValueOnce(new Error('Storage unavailable'))
      .mockResolvedValueOnce();
    const joined = makeHouseholdState('u-1', 'Joined Family');
    jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce(makeHouseholdState('u-1', 'Dee Family'))
      .mockResolvedValueOnce(joined);
    jest.spyOn(householdApi, 'leaveHouseholdRpc').mockResolvedValue({ household_deleted: true });
    const joinSpy = jest.spyOn(householdApi, 'joinHouseholdRpc').mockResolvedValue({
      household: joined.household,
      member: joined.member,
    });

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await latestAuth.leaveHousehold();
    });

    expect(latestAuth.status).toBe('needs-household');
    expect(latestAuth.household).toBeNull();
    expect(latestAuth.member).toBeNull();

    await act(async () => {
      await latestAuth.joinHousehold({ inviteCode: 'K7M2XP', displayName: 'Alice', role: 'planner' });
    });

    expect(joinSpy).toHaveBeenCalledTimes(1);
    expect(joinSpy.mock.calls[0][1]).toEqual({ inviteCode: 'K7M2XP', displayName: 'Alice', role: 'planner' });
    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Joined Family');
  });

  test('leaveHousehold treats server-confirmed not_in_household on retry as already left even if clearing pending invite storage fails', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const writePendingSpy = jest
      .spyOn(pendingInviteStorage, 'writePendingInviteCode')
      .mockRejectedValueOnce(new Error('Storage unavailable'));
    const initial = makeHouseholdState('u-1', 'Dee Family');
    jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce({ ...initial, members: [initial.member] });
    jest
      .spyOn(householdApi, 'leaveHouseholdRpc')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockRejectedValueOnce({ code: '42501', message: 'not_in_household' });

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await expect(latestAuth.leaveHousehold()).rejects.toThrow('Network error');
    });

    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Dee Family');

    await act(async () => {
      await latestAuth.leaveHousehold();
    });

    expect(writePendingSpy).toHaveBeenCalledWith(null);
    expect(latestAuth.status).toBe('needs-household');
    expect(latestAuth.user?.id).toBe('u-1');
    expect(latestAuth.household).toBeNull();
    expect(latestAuth.member).toBeNull();
    expect(latestAuth.members).toEqual([]);
    expect(latestAuth.error).toBeNull();
  });

  test('leaveHousehold reloads the household when refused with last_member', async () => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const writePendingSpy = jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();
    const initial = makeHouseholdState('u-1', 'Dee Family');
    const beth = makeHouseholdState('u-2', 'Beth').member;
    const staleMembers = [initial.member, beth];
    const updatedMembers = [initial.member, { ...beth, role: 'planner' as const }];
    const fetchSpy = jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce({ ...initial, members: staleMembers })
      .mockResolvedValueOnce({ ...initial, members: updatedMembers });
    const lastMemberErr = {
      code: '23514',
      details: 'last_member',
      message: 'You’re the only Member here. Make someone else a Member before you leave.',
    };
    jest.spyOn(householdApi, 'leaveHouseholdRpc').mockRejectedValueOnce(lastMemberErr);

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await expect(latestAuth.leaveHousehold()).rejects.toEqual(lastMemberErr);
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(writePendingSpy).not.toHaveBeenCalled();
    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.members.find((m) => m.id === 'm-u-2')?.role).toBe('planner');
  });

  test.each([
    { code: '42501', message: 'not_authenticated' },
    { code: '42501', message: 'member_not_in_household' },
    { code: '08006', message: 'not_in_household' },
  ])('leaveHousehold keeps household state intact for non-matching error %o', async (err) => {
    setupSupabase(makeSession('u-1'));
    jest.spyOn(pendingInviteStorage, 'readPendingInviteCode').mockResolvedValue(null);
    const writePendingSpy = jest.spyOn(pendingInviteStorage, 'writePendingInviteCode').mockResolvedValue();
    const initial = makeHouseholdState('u-1', 'Dee Family');
    jest
      .spyOn(householdApi, 'fetchHouseholdState')
      .mockResolvedValueOnce({ ...initial, members: [initial.member] });
    jest.spyOn(householdApi, 'leaveHouseholdRpc').mockRejectedValueOnce(err);

    await render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(latestAuth.status).toBe('ready');
    });

    await act(async () => {
      await expect(latestAuth.leaveHousehold()).rejects.toEqual(err);
    });

    expect(writePendingSpy).not.toHaveBeenCalled();
    expect(latestAuth.status).toBe('ready');
    expect(latestAuth.household?.name).toBe('Dee Family');
    expect(latestAuth.member?.id).toBe('m-u-1');
    expect(latestAuth.members).toHaveLength(1);
  });
});
