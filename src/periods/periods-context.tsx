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
import { getSupabase } from '@/lib/supabase';
import { createPeriodRow, fetchHouseholdPeriods, formatPeriodError, updatePeriodRow } from '@/periods/api';
import { sortPeriodsNewestFirst } from '@/periods/dates';
import type { Period, PeriodInput } from '@/periods/types';

export type PeriodsContextValue = {
  periods: Period[];
  loading: boolean;
  error: string | null;
  refreshPeriods: () => Promise<void>;
  createPeriod: (input: PeriodInput) => Promise<Period>;
  updatePeriod: (periodId: string, input: PeriodInput) => Promise<Period>;
  deleteMyPeriodData: () => Promise<void>;
};

const PeriodsContext = createContext<PeriodsContextValue | null>(null);

export function PeriodsProvider({ children }: { children: ReactNode }) {
  const { status, household, member } = useAuth();
  const householdId = status === 'ready' ? (household?.id ?? null) : null;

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
  const inFlightLoadSeqRef = useRef<number | null>(null);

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
  }, [householdId, loadPeriods]);

  const refreshPeriods = useCallback(async () => {
    if (!householdId) return;
    await loadPeriods(householdId);
  }, [householdId, loadPeriods]);

  const mutatePeriod = useCallback(
    async (
      missingHouseholdMessage: string,
      run: (client: NonNullable<ReturnType<typeof getSupabase>>) => Promise<Period>,
    ): Promise<Period> => {
      const client = getSupabase();
      const targetHouseholdId = activeHouseholdIdRef.current;
      if (!client || !targetHouseholdId) {
        throw new Error(missingHouseholdMessage);
      }
      const saved = await run(client);
      if (activeHouseholdIdRef.current !== targetHouseholdId) {
        return saved;
      }
      const hadPendingLoad = inFlightLoadSeqRef.current !== null;
      requestSeqRef.current += 1;
      inFlightLoadSeqRef.current = null;
      setState((prev) => {
        const basePeriods = prev.householdId === targetHouseholdId ? prev.periods : [];
        return {
          householdId: targetHouseholdId,
          periods: sortPeriodsNewestFirst([saved, ...basePeriods.filter((p) => p.id !== saved.id)]),
          loading: false,
          error: null,
        };
      });
      if (hadPendingLoad) {
        void loadPeriods(targetHouseholdId);
      }
      return saved;
    },
    [loadPeriods],
  );

  const createPeriod = useCallback(
    (input: PeriodInput) =>
      mutatePeriod('You need to belong to a household before logging a period.', (client) =>
        createPeriodRow(client, input),
      ),
    [mutatePeriod],
  );

  const updatePeriod = useCallback(
    (periodId: string, input: PeriodInput) =>
      mutatePeriod('You need to belong to a household before editing a period.', (client) =>
        updatePeriodRow(client, periodId, input),
      ),
    [mutatePeriod],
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
      periods: active ? state.periods : [],
      loading: active ? state.loading : awaitingInitialLoad,
      error: active ? state.error : null,
      refreshPeriods,
      createPeriod,
      updatePeriod,
      deleteMyPeriodData,
    };
  }, [householdId, state, refreshPeriods, createPeriod, updatePeriod, deleteMyPeriodData]);

  return <PeriodsContext.Provider value={value}>{children}</PeriodsContext.Provider>;
}

export function usePeriods(): PeriodsContextValue {
  const ctx = useContext(PeriodsContext);
  if (!ctx) {
    throw new Error('usePeriods must be used inside PeriodsProvider');
  }
  return ctx;
}
