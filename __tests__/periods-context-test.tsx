import type { SupabaseClient } from '@supabase/supabase-js';
import { act, render, waitFor } from '@testing-library/react-native';

import * as authModule from '@/auth/auth-context';
import type { AuthContextValue } from '@/auth/auth-context';
import type { Member, MemberRole } from '@/household/types';
import * as supabaseModule from '@/lib/supabase';
import * as periodsApi from '@/periods/api';
import { PeriodsProvider, usePeriods, type PeriodsContextValue } from '@/periods/periods-context';
import type { Period } from '@/periods/types';
import * as predictionsApi from '@/predictions/api';
import { PredictionsProvider, usePredictions } from '@/predictions/predictions-context';
import type { Prediction } from '@/predictions/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function makeAuthState(householdId: string | null): AuthContextValue {
  return {
    status: householdId ? 'ready' : 'needs-household',
    session: null,
    user: null,
    household: householdId
      ? {
          id: householdId,
          name: `Household ${householdId}`,
          invite_code: 'K7M2XP',
          holiday_country: 'PH',
          created_at: '2026-12-12T00:00:00Z',
        }
      : null,
    member: null,
    members: [],
    pendingInviteCode: null,
    error: null,
    setPendingInviteCode: jest.fn(async () => {}),
    signInWithGoogle: jest.fn(async () => ({ ok: true })),
    signOut: jest.fn(async () => {}),
    refreshHousehold: jest.fn(async () => {}),
    createHousehold: jest.fn(async () => {}),
    previewInvite: jest.fn(async () => ({ id: 'h-1', name: 'Household', member_count: 1 })),
    joinHousehold: jest.fn(async () => {}),
    updateMemberCycleLength: jest.fn(async () => {}),
    renameHousehold: jest.fn(async () => {}),
    renameSelf: jest.fn(async () => {}),
    leaveHousehold: jest.fn(async () => {}),
    updateMemberColor: jest.fn(async () => {}),
    setMemberRole: jest.fn(async () => {}),
  };
}

function makePeriod(id: string, startDate: string, endDate: string | null = null): Period {
  return {
    id,
    member_id: 'm-1',
    start_date: startDate,
    end_date: endDate,
    note: null,
    logged_by_member_id: 'm-1',
    updated_by_member_id: 'm-1',
    created_at: `${startDate}T08:00:00Z`,
    updated_at: `${startDate}T08:00:00Z`,
  };
}

describe('PeriodsProvider loading and concurrency guards', () => {
  let latestPeriods: PeriodsContextValue;
  const mockClient = {} as SupabaseClient;

  function Consumer() {
    latestPeriods = usePeriods();
    return null;
  }

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('a deletion requested during a save stays applied after both writes settle', async () => {
    const period = makePeriod('p-1', '2026-12-10');
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    jest.spyOn(authModule, 'useAuth').mockReturnValue(makeAuthState('h-1'));
    jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockResolvedValue([period]);
    let finishSave!: (saved: Period) => void;
    jest.spyOn(periodsApi, 'updatePeriodRow').mockImplementation(() => new Promise((resolve) => {
      finishSave = resolve;
    }));
    const deleteRow = jest.spyOn(periodsApi, 'deletePeriodRow').mockResolvedValue();
    await render(<PeriodsProvider><Consumer /></PeriodsProvider>);
    await waitFor(() => expect(latestPeriods.periods).toEqual([period]));

    await act(async () => {
      const saving = latestPeriods.updatePeriod(period.id, {
        memberId: period.member_id, startDate: period.start_date, endDate: period.end_date,
      });
      const deleting = latestPeriods.deletePeriod(period.id);
      expect(deleteRow).not.toHaveBeenCalled();
      finishSave({ ...period, note: 'Edited while deleting' });
      await Promise.all([saving, deleting]);
    });

    expect(deleteRow).toHaveBeenCalledWith(mockClient, period.id);
    expect(latestPeriods.periods).toEqual([]);
  });

  test('an edit refused because the person is now a Planner reloads the household', async () => {
    const period = makePeriod('p-1', '2026-12-10');
    const auth = makeAuthState('h-1');
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    jest.spyOn(authModule, 'useAuth').mockReturnValue(auth);
    jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockResolvedValue([period]);
    const deleteRow = jest.spyOn(periodsApi, 'deletePeriodRow').mockRejectedValueOnce({ message: 'offline' });
    await render(<PeriodsProvider><Consumer /></PeriodsProvider>);
    await waitFor(() => expect(latestPeriods.periods).toEqual([period]));

    await act(async () => {
      await expect(latestPeriods.deletePeriod(period.id)).rejects.toMatchObject({ message: 'offline' });
    });
    expect(auth.refreshHousehold).not.toHaveBeenCalled();

    deleteRow.mockRejectedValueOnce({ code: '42501', message: 'View only.', details: 'planner_view_only' });
    await act(async () => {
      await expect(latestPeriods.deletePeriod(period.id)).rejects.toMatchObject({ message: 'View only.' });
    });
    expect(auth.refreshHousehold).toHaveBeenCalledTimes(1);
    expect(latestPeriods.periods).toEqual([period]);
  });

  test('deleting a period the server no longer shows fails and reloads instead of looking deleted', async () => {
    const period = makePeriod('p-1', '2026-12-10');
    const auth = makeAuthState('h-1');
    const deleted = { data: [] as { id: string }[], error: null };
    const client = {
      from: () => ({ delete: () => ({ eq: () => ({ select: async () => deleted }) }) }),
    } as unknown as SupabaseClient;
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(client);
    jest.spyOn(authModule, 'useAuth').mockReturnValue(auth);
    const fetchSpy = jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockResolvedValue([period]);
    await render(<PeriodsProvider><Consumer /></PeriodsProvider>);
    await waitFor(() => expect(latestPeriods.periods).toEqual([period]));

    fetchSpy.mockClear();
    let failure: unknown;
    await act(async () => {
      failure = await latestPeriods.deletePeriod(period.id).catch((err) => err);
    });
    expect(periodsApi.formatPeriodError(failure)).toBe('This period is no longer available.');
    expect(auth.refreshHousehold).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    deleted.data = [{ id: period.id }];
    await act(async () => latestPeriods.deletePeriod(period.id));
    expect(latestPeriods.periods).toEqual([]);
  });

  test('refreshing periods also reloads roles, so a restored Member shows on other phones', async () => {
    const auth = makeAuthState('h-1');
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    jest.spyOn(authModule, 'useAuth').mockReturnValue(auth);
    jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockResolvedValue([]);
    await render(<PeriodsProvider><Consumer /></PeriodsProvider>);
    await act(async () => latestPeriods.refreshPeriods());
    expect(auth.refreshHousehold).toHaveBeenCalledTimes(1);
  });

  test('hides the periods of someone made a Planner, and reloads them when they are a Member again', async () => {
    const theirs = makePeriod('p-1', '2026-12-10');
    const others = { ...makePeriod('p-2', '2026-12-01'), member_id: 'm-2' };
    const person = (role: MemberRole) => ({ id: 'm-1', role }) as Member;
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    const authSpy = jest.spyOn(authModule, 'useAuth').mockReturnValue({ ...makeAuthState('h-1'), members: [person('member')] });
    const fetchSpy = jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockResolvedValue([theirs, others]);
    const view = await render(<PeriodsProvider><Consumer /></PeriodsProvider>);
    await waitFor(() => expect(latestPeriods.periods).toEqual([theirs, others]));

    // The server leaves a Planner's periods out from now on.
    fetchSpy.mockResolvedValue([others]);
    authSpy.mockReturnValue({ ...makeAuthState('h-1'), members: [person('planner')] });
    await view.rerender(<PeriodsProvider><Consumer /></PeriodsProvider>);
    expect(latestPeriods.periods).toEqual([others]);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    fetchSpy.mockResolvedValue([theirs, others]);
    authSpy.mockReturnValue({ ...makeAuthState('h-1'), members: [person('member')] });
    await view.rerender(<PeriodsProvider><Consumer /></PeriodsProvider>);
    await waitFor(() => expect(latestPeriods.periods).toEqual([theirs, others]));
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  test('hides the predictions of someone made a Planner, and reloads them when they are a Member again', async () => {
    let latest: Prediction[] = [];
    function PredictionsConsumer() {
      latest = usePredictions().predictions;
      return null;
    }
    const prediction = { id: 'pred-1', member_id: 'm-1' } as Prediction;
    const tree = () => <PeriodsProvider><PredictionsProvider><PredictionsConsumer /></PredictionsProvider></PeriodsProvider>;
    const auth = (role: MemberRole) => ({ ...makeAuthState('h-1'), members: [{ id: 'm-1', role } as Member] });
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockResolvedValue([]);
    const fetchSpy = jest.spyOn(predictionsApi, 'fetchHouseholdPredictions').mockResolvedValue([prediction]);
    const authSpy = jest.spyOn(authModule, 'useAuth').mockReturnValue(auth('member'));
    const view = await render(tree());
    await waitFor(() => expect(latest).toEqual([prediction]));

    fetchSpy.mockResolvedValue([]);
    authSpy.mockReturnValue(auth('planner'));
    await view.rerender(tree());
    expect(latest).toEqual([]);
    await waitFor(() => expect(fetchSpy.mock.calls.length).toBeGreaterThan(1));

    fetchSpy.mockResolvedValue([prediction]);
    authSpy.mockReturnValue(auth('member'));
    await view.rerender(tree());
    await waitFor(() => expect(latest).toEqual([prediction]));
  });

  test('exposes loading=true before the deferred initial fetch runs when Supabase is configured, and loading=false when unconfigured or without household', async () => {
    jest.useFakeTimers();

    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(null);
    jest.spyOn(authModule, 'useAuth').mockReturnValue(makeAuthState('h-1'));
    await render(
      <PeriodsProvider>
        <Consumer />
      </PeriodsProvider>,
    );
    expect(latestPeriods.loading).toBe(false);

    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    let resolveFetch!: (rows: Period[]) => void;
    jest.spyOn(periodsApi, 'fetchHouseholdPeriods').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const authSpy = jest.spyOn(authModule, 'useAuth').mockReturnValue(makeAuthState('h-1'));
    const view = await render(
      <PeriodsProvider>
        <Consumer />
      </PeriodsProvider>,
    );

    // Before setTimeout(..., 0) executes loadPeriods, loading must already be true.
    expect(latestPeriods.loading).toBe(true);
    expect(latestPeriods.periods).toEqual([]);

    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    expect(latestPeriods.loading).toBe(true);

    await act(async () => {
      resolveFetch([makePeriod('p-1', '2026-12-01', '2026-12-05')]);
    });
    expect(latestPeriods.loading).toBe(false);
    expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-1']);

    // Switching to no household clears periods and sets loading=false immediately.
    authSpy.mockReturnValue(makeAuthState(null));
    await view.rerender(
      <PeriodsProvider>
        <Consumer />
      </PeriodsProvider>,
    );
    expect(latestPeriods.loading).toBe(false);
    expect(latestPeriods.periods).toEqual([]);
  });

  test('mutation invalidates stale in-flight loadPeriods and re-fetches so neither new nor earlier periods are lost', async () => {
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    jest.spyOn(authModule, 'useAuth').mockReturnValue(makeAuthState('h-1'));

    let resolveInitialFetch!: (rows: Period[]) => void;
    let resolveRefetch!: (rows: Period[]) => void;
    const oldPeriod = makePeriod('p-old', '2026-11-10', '2026-11-14');
    const createdPeriod = makePeriod('p-new', '2026-12-10', null);
    const updatedPeriod = makePeriod('p-new', '2026-12-10', '2026-12-12');

    const fetchSpy = jest
      .spyOn(periodsApi, 'fetchHouseholdPeriods')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitialFetch = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRefetch = resolve;
          }),
      );
    jest.spyOn(periodsApi, 'createPeriodRow').mockResolvedValue(createdPeriod);
    jest.spyOn(periodsApi, 'updatePeriodRow').mockResolvedValue(updatedPeriod);

    await render(
      <PeriodsProvider>
        <Consumer />
      </PeriodsProvider>,
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    // Complete createPeriod while the initial load is still in flight.
    await act(async () => {
      await latestPeriods.createPeriod({
        memberId: 'm-1',
        startDate: '2026-12-10',
        endDate: null,
      });
    });

    expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-new']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Resolve the stale first snapshot (missing p-new): must be ignored.
    await act(async () => {
      resolveInitialFetch([oldPeriod]);
    });
    expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-new']);

    // Resolve the re-fetch triggered by the invalidated load: both periods are present.
    await act(async () => {
      resolveRefetch([createdPeriod, oldPeriod]);
    });
    expect(latestPeriods.loading).toBe(false);
    expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-new', 'p-old']);

    // Now test updatePeriod while a refreshPeriods call is in flight.
    let resolveThirdFetch!: (rows: Period[]) => void;
    let resolveFourthFetch!: (rows: Period[]) => void;
    fetchSpy
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveThirdFetch = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFourthFetch = resolve;
          }),
      );

    await act(async () => {
      void latestPeriods.refreshPeriods();
    });

    await act(async () => {
      await latestPeriods.updatePeriod('p-new', {
        memberId: 'm-1',
        startDate: '2026-12-10',
        endDate: '2026-12-12',
      });
    });

    await act(async () => {
      resolveThirdFetch([createdPeriod, oldPeriod]);
    });
    expect(latestPeriods.periods.find((p) => p.id === 'p-new')?.end_date).toBe('2026-12-12');

    await act(async () => {
      resolveFourthFetch([updatedPeriod, oldPeriod]);
    });
    expect(latestPeriods.periods.find((p) => p.id === 'p-new')?.end_date).toBe('2026-12-12');
    expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-new', 'p-old']);
  });

  test('ignores mutation completion if household changed while request was in flight', async () => {
    jest.spyOn(supabaseModule, 'getSupabase').mockReturnValue(mockClient);
    const authSpy = jest.spyOn(authModule, 'useAuth').mockReturnValue(makeAuthState('h-1'));
    const h2Period = makePeriod('p-h2', '2026-12-01', '2026-12-04');

    jest
      .spyOn(periodsApi, 'fetchHouseholdPeriods')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([h2Period]);

    let resolveCreate!: (period: Period) => void;
    jest.spyOn(periodsApi, 'createPeriodRow').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const view = await render(
      <PeriodsProvider>
        <Consumer />
      </PeriodsProvider>,
    );

    await waitFor(() => {
      expect(latestPeriods.loading).toBe(false);
    });

    const pendingMutation = latestPeriods.createPeriod({
      memberId: 'm-1',
      startDate: '2026-12-10',
      endDate: null,
    });

    authSpy.mockReturnValue(makeAuthState('h-2'));
    await view.rerender(
      <PeriodsProvider>
        <Consumer />
      </PeriodsProvider>,
    );

    await waitFor(() => {
      expect(latestPeriods.loading).toBe(false);
      expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-h2']);
    });

    await act(async () => {
      resolveCreate(makePeriod('p-h1-stale', '2026-12-10', null));
      await pendingMutation;
    });

    expect(latestPeriods.periods.map((p) => p.id)).toEqual(['p-h2']);
  });
});
