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
};

const PeriodsContext = createContext<PeriodsContextValue | null>(null);

export function PeriodsProvider({ children }: { children: ReactNode }) {
  const { status, household } = useAuth();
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

  const loadPeriods = useCallback(async (targetHouseholdId: string) => {
    const client = getSupabase();
    if (!client) return;

    const seq = ++requestSeqRef.current;
    setState((prev) => ({
      householdId: targetHouseholdId,
      periods: prev.householdId === targetHouseholdId ? prev.periods : [],
      loading: true,
      error: null,
    }));

    try {
      const rows = await fetchHouseholdPeriods(client);
      if (seq !== requestSeqRef.current) return;
      setState({
        householdId: targetHouseholdId,
        periods: sortPeriodsNewestFirst(rows),
        loading: false,
        error: null,
      });
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setState((prev) => ({
        householdId: targetHouseholdId,
        periods: prev.householdId === targetHouseholdId ? prev.periods : [],
        loading: false,
        error: formatPeriodError(err),
      }));
    }
  }, []);

  useEffect(() => {
    if (!householdId) {
      requestSeqRef.current += 1;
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

  const createPeriod = useCallback(
    async (input: PeriodInput) => {
      const client = getSupabase();
      if (!client || !householdId) {
        throw new Error('You need to belong to a household before logging a period.');
      }
      const created = await createPeriodRow(client, input);
      setState((prev) => ({
        householdId,
        periods: sortPeriodsNewestFirst([created, ...prev.periods.filter((p) => p.id !== created.id)]),
        loading: false,
        error: null,
      }));
      return created;
    },
    [householdId],
  );

  const updatePeriod = useCallback(
    async (periodId: string, input: PeriodInput) => {
      const client = getSupabase();
      if (!client || !householdId) {
        throw new Error('You need to belong to a household before editing a period.');
      }
      const updated = await updatePeriodRow(client, periodId, input);
      setState((prev) => ({
        householdId,
        periods: sortPeriodsNewestFirst([updated, ...prev.periods.filter((p) => p.id !== updated.id)]),
        loading: false,
        error: null,
      }));
      return updated;
    },
    [householdId],
  );

  const value = useMemo<PeriodsContextValue>(() => {
    const active = householdId !== null && state.householdId === householdId;
    return {
      periods: active ? state.periods : [],
      loading: active ? state.loading : false,
      error: active ? state.error : null,
      refreshPeriods,
      createPeriod,
      updatePeriod,
    };
  }, [householdId, state, refreshPeriods, createPeriod, updatePeriod]);

  return <PeriodsContext.Provider value={value}>{children}</PeriodsContext.Provider>;
}

export function usePeriods(): PeriodsContextValue {
  const ctx = useContext(PeriodsContext);
  if (!ctx) {
    throw new Error('usePeriods must be used inside PeriodsProvider');
  }
  return ctx;
}
