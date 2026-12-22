import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/auth/auth-context';
import { deleteMyPeriods } from '@/data-rights/api';
import { isPlanner, isRoleRefusal, withoutPlanners } from '@/household/roles';
import { getSupabase } from '@/lib/supabase';
import { createPeriodRow, deletePeriodRow, fetchHouseholdPeriods, formatPeriodError, isPeriodGoneError, updatePeriodDayRow, updatePeriodRow } from '@/periods/api';
import { sortPeriodsNewestFirst } from '@/periods/dates';
import type { Period, PeriodInput, PeriodSymptom } from '@/periods/types';

export type PeriodsContextValue = {
  periods: Period[];
  loading: boolean;
  error: string | null;
  refreshPeriods: () => Promise<void>;
  createPeriod: (input: PeriodInput) => Promise<Period>;
  updatePeriod: (periodId: string, input: PeriodInput) => Promise<Period>;
  deletePeriod: (periodId: string) => Promise<void>;
  clearPeriodDay: (periodId: string, date: string) => Promise<void>;
  savePeriodDaySymptoms: (periodId: string, date: string, symptoms: PeriodSymptom[]) => Promise<void>;
  deleteMyPeriodData: () => Promise<void>;
};

const PeriodsContext = createContext<PeriodsContextValue | null>(null);

function upsertPeriod(periods: Period[], saved: Period): Period[] {
  return sortPeriodsNewestFirst([saved, ...periods.filter((period) => period.id !== saved.id)]);
}

export function PeriodsProvider({ children }: { children: ReactNode }) {
  const { status, household, member, members, refreshHousehold } = useAuth();
  const householdId = status === 'ready' ? (household?.id ?? null) : null;

  // Someone switched back to Member has periods the server left out before.
  const plannerIds = members.filter(isPlanner).map((m) => m.id).join('|');

  const [state, setState] = useState<{
    householdId: string | null;
    periods: Period[];
    loading: boolean;
    error: string | null;
  }>({
    householdId: null,
    periods: [],
    loading: false,
    error: null,
  });

  const requestSeqRef = useRef(0);
  const activeHouseholdIdRef = useRef<string | null>(householdId);
  activeHouseholdIdRef.current = householdId;
  // Its identity changes when the session's token renews; keep refreshPeriods stable.
  const refreshHouseholdRef = useRef(refreshHousehold);
  refreshHouseholdRef.current = refreshHousehold;
  const inFlightLoadSeqRef = useRef<number | null>(null);
  const actorRef = useRef(member?.id);
  actorRef.current = member?.id;
  const pendingMutations = useRef(new Map<string, Promise<unknown>>());

  const loadPeriods = useCallback(async (targetHouseholdId: string) => {
    const client = getSupabase();
    if (!client || activeHouseholdIdRef.current !== targetHouseholdId) return;

    const seq = ++requestSeqRef.current;
    inFlightLoadSeqRef.current = seq;
    setState((prev) => ({
      householdId: targetHouseholdId,
      periods: prev.householdId === targetHouseholdId ? prev.periods : [],
      loading: true,
      error: null,
    }));

    try {
      const rows = await fetchHouseholdPeriods(client);
      if (seq !== requestSeqRef.current || activeHouseholdIdRef.current !== targetHouseholdId) return;
      inFlightLoadSeqRef.current = null;
      setState({
        householdId: targetHouseholdId,
        periods: sortPeriodsNewestFirst(rows),
        loading: false,
        error: null,
      });
    } catch (err) {
      if (seq !== requestSeqRef.current || activeHouseholdIdRef.current !== targetHouseholdId) return;
      inFlightLoadSeqRef.current = null;
      setState((prev) => ({
        householdId: targetHouseholdId,
        periods: prev.householdId === targetHouseholdId ? prev.periods : [],
        loading: false,
        error: formatPeriodError(err),
      }));
    }
  }, []);

  useEffect(() => {
    requestSeqRef.current += 1;
    inFlightLoadSeqRef.current = null;
    if (!householdId) {
      return;
    }
    const timer = setTimeout(() => {
      void loadPeriods(householdId);
    }, 0);
    return () => clearTimeout(timer);
  }, [householdId, plannerIds, loadPeriods]);

  const refreshPeriods = useCallback(async () => {
    if (!householdId) return;
    // Roles decide whose periods show, so reload them together.
    await Promise.all([refreshHouseholdRef.current(), loadPeriods(householdId)]);
  }, [householdId, loadPeriods]);

  const mutatePeriods = useCallback(
    async <Result,>(
      missingHouseholdMessage: string,
      run: (client: NonNullable<ReturnType<typeof getSupabase>>) => Promise<Result>,
      apply: (periods: Period[], result: Result) => Period[],
      periodId?: string,
    ): Promise<Result> => {
      const client = getSupabase();
      const targetHouseholdId = activeHouseholdIdRef.current;
      if (!client || !targetHouseholdId) {
        throw new Error(missingHouseholdMessage);
      }
      const actor = actorRef.current;
      const isActive = () => activeHouseholdIdRef.current === targetHouseholdId && actorRef.current === actor;
      const perform = async () => {
        if (!isActive()) throw new Error(missingHouseholdMessage);
        let saved: Result;
        try {
          saved = await run(client);
        } catch (err) {
          // A role or the period changed since they loaded: reload, which hides what no longer applies.
          if (isRoleRefusal(err) || isPeriodGoneError(err)) void refreshPeriods();
          throw err;
        }
        if (!isActive()) return saved;

        const hadPendingLoad = inFlightLoadSeqRef.current !== null;
        requestSeqRef.current += 1;
        inFlightLoadSeqRef.current = null;
        setState((prev) => {
          const basePeriods = prev.householdId === targetHouseholdId ? prev.periods : [];
          return {
            householdId: targetHouseholdId,
            periods: apply(basePeriods, saved),
            loading: false,
            error: null,
          };
        });
        if (hadPendingLoad) void loadPeriods(targetHouseholdId);
        return saved;
      };

      if (!periodId) return perform();

      // Apply a period's saved responses in the same order as its writes.
      const prior = pendingMutations.current.get(periodId);
      const operation = prior ? prior.then(perform, perform) : perform();
      pendingMutations.current.set(periodId, operation);
      try {
        return await operation;
      } finally {
        if (pendingMutations.current.get(periodId) === operation) {
          pendingMutations.current.delete(periodId);
        }
      }
    },
    [loadPeriods, refreshPeriods],
  );

  const createPeriod = useCallback(
    (input: PeriodInput) =>
      mutatePeriods(
        'You need to belong to a household before logging a period.',
        (client) => createPeriodRow(client, input),
        upsertPeriod,
      ),
    [mutatePeriods],
  );

  const updatePeriod = useCallback(
    (periodId: string, input: PeriodInput) =>
      mutatePeriods(
        'You need to belong to a household before editing a period.',
        (client) => updatePeriodRow(client, periodId, input),
        upsertPeriod,
        periodId,
      ),
    [mutatePeriods],
  );

  const deletePeriod = useCallback(
    (periodId: string) => mutatePeriods(
      'You need to belong to a household before deleting a period.',
      (client) => deletePeriodRow(client, periodId),
      (periods) => periods.filter((period) => period.id !== periodId),
      periodId,
    ),
    [mutatePeriods],
  );

  const updatePeriodDay = useCallback(async (
    periodId: string, date: string, symptoms: PeriodSymptom[], clearFlow: boolean,
  ) => {
    await mutatePeriods(
      'You need to belong to a household before changing a day’s log.',
      (client) => updatePeriodDayRow(client, periodId, date, symptoms, clearFlow),
      (periods, audit) => periods.map((period) => period.id !== periodId ? period : {
        ...period,
        ...audit,
        period_days: clearFlow ? period.period_days?.filter((day) => day.date !== date) : period.period_days,
        period_day_symptoms: [
          ...(period.period_day_symptoms ?? []).filter((item) => item.date !== date),
          ...symptoms.map((tag) => ({ date, tag })),
        ],
      }),
      periodId,
    );
  }, [mutatePeriods]);

  const clearPeriodDay = useCallback(
    (periodId: string, date: string) => updatePeriodDay(periodId, date, [], true),
    [updatePeriodDay],
  );
  const savePeriodDaySymptoms = useCallback(
    (periodId: string, date: string, symptoms: PeriodSymptom[]) => updatePeriodDay(periodId, date, symptoms, false),
    [updatePeriodDay],
  );

  const deleteMyPeriodData = useCallback(async () => {
    const client = getSupabase();
    if (!client || !householdId || !member || activeHouseholdIdRef.current !== householdId) {
      throw new Error('No active household member.');
    }
    await deleteMyPeriods(client);
    if (activeHouseholdIdRef.current !== householdId) return;

    requestSeqRef.current += 1;
    inFlightLoadSeqRef.current = null;
    setState((prev) => prev.householdId === householdId ? {
      ...prev,
      periods: prev.periods.filter((period) => period.member_id !== member.id),
      loading: false,
    } : prev);
    void loadPeriods(householdId);
  }, [householdId, loadPeriods, member]);

  const value = useMemo<PeriodsContextValue>(() => {
    const active = householdId !== null && state.householdId === householdId;
    const awaitingInitialLoad =
      householdId !== null && state.householdId !== householdId && getSupabase() !== null;
    return {
      periods: active ? withoutPlanners(state.periods, members) : [],
      loading: active ? state.loading : awaitingInitialLoad,
      error: active ? state.error : null,
      refreshPeriods,
      createPeriod,
      updatePeriod,
      deletePeriod,
      clearPeriodDay,
      savePeriodDaySymptoms,
      deleteMyPeriodData,
    };
  }, [householdId, members, state, refreshPeriods, createPeriod, updatePeriod, deletePeriod, clearPeriodDay, savePeriodDaySymptoms, deleteMyPeriodData]);

  return <PeriodsContext.Provider value={value}>{children}</PeriodsContext.Provider>;
}

export function usePeriods(): PeriodsContextValue {
  const ctx = useContext(PeriodsContext);
  if (!ctx) {
    throw new Error('usePeriods must be used inside PeriodsProvider');
  }
  return ctx;
}
