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
import {
  callRefreshHolidays,
  deleteCustomDayOff,
  fetchCustomDaysOff,
  fetchHolidays,
  formatDaysOffError,
  insertCustomDayOff,
} from '@/days-off/api';
import { DEFAULT_HOLIDAY_COUNTRY } from '@/days-off/country';
import type { CustomDayOff, Holiday } from '@/days-off/types';
import { getSupabase } from '@/lib/supabase';

export type DaysOffContextValue = {
  /** The household's holiday country, e.g. "PH". */
  country: string | null;
  holidays: Holiday[];
  customDaysOff: CustomDayOff[];
  loading: boolean;
  error: string | null;
  reloadDaysOff: () => Promise<void>;
  /** Re-imports public holidays from Nager.Date, then reloads them. */
  refreshHolidays: () => Promise<{ imported: number }>;
  addCustomDayOff: (input: { date: string; label: string }) => Promise<CustomDayOff>;
  removeCustomDayOff: (id: string) => Promise<void>;
};

const DaysOffContext = createContext<DaysOffContextValue | null>(null);

function sortByDate(days: CustomDayOff[]): CustomDayOff[] {
  return [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function DaysOffProvider({ children }: { children: ReactNode }) {
  const { status, household } = useAuth();
  const householdId = status === 'ready' ? (household?.id ?? null) : null;
  const country = householdId ? (household?.holiday_country ?? DEFAULT_HOLIDAY_COUNTRY).trim().toUpperCase() : null;
  const scopeKey = householdId && country ? `${householdId}|${country}` : null;

  const [state, setState] = useState<{
    scopeKey: string | null;
    holidays: Holiday[];
    customDaysOff: CustomDayOff[];
    loading: boolean;
    error: string | null;
  }>({ scopeKey: null, holidays: [], customDaysOff: [], loading: false, error: null });

  const requestSeqRef = useRef(0);
  const activeScopeRef = useRef<string | null>(scopeKey);
  activeScopeRef.current = scopeKey;

  const load = useCallback(async (targetScope: string, targetCountry: string) => {
    const client = getSupabase();
    if (!client || activeScopeRef.current !== targetScope) return;

    const seq = ++requestSeqRef.current;
    setState((prev) => ({
      ...(prev.scopeKey === targetScope ? prev : { holidays: [], customDaysOff: [] }),
      scopeKey: targetScope,
      loading: true,
      error: null,
    }));

    try {
      const [holidays, customDaysOff] = await Promise.all([
        fetchHolidays(client, targetCountry),
        fetchCustomDaysOff(client),
      ]);
      if (seq !== requestSeqRef.current || activeScopeRef.current !== targetScope) return;
      setState({ scopeKey: targetScope, holidays, customDaysOff: sortByDate(customDaysOff), loading: false, error: null });
    } catch (err) {
      if (seq !== requestSeqRef.current || activeScopeRef.current !== targetScope) return;
      setState((prev) => ({
        ...(prev.scopeKey === targetScope ? prev : { holidays: [], customDaysOff: [] }),
        scopeKey: targetScope,
        loading: false,
        error: formatDaysOffError(err),
      }));
    }
  }, []);

  useEffect(() => {
    requestSeqRef.current += 1;
    if (!scopeKey || !country) return;
    const timer = setTimeout(() => {
      void load(scopeKey, country);
    }, 0);
    return () => clearTimeout(timer);
  }, [scopeKey, country, load]);

  const reloadDaysOff = useCallback(async () => {
    if (!scopeKey || !country) return;
    await load(scopeKey, country);
  }, [scopeKey, country, load]);

  const requireClient = useCallback(() => {
    const client = getSupabase();
    if (!client || !activeScopeRef.current) {
      throw new Error('You need to belong to a household first.');
    }
    return { client, targetScope: activeScopeRef.current };
  }, []);

  const refreshHolidays = useCallback(async () => {
    const { client } = requireClient();
    try {
      const result = await callRefreshHolidays(client);
      await reloadDaysOff();
      return result;
    } catch (err) {
      throw new Error(formatDaysOffError(err));
    }
  }, [requireClient, reloadDaysOff]);

  const addCustomDayOff = useCallback(
    async (input: { date: string; label: string }) => {
      const { client, targetScope } = requireClient();
      let saved: CustomDayOff;
      try {
        saved = await insertCustomDayOff(client, input);
      } catch (err) {
        throw new Error(formatDaysOffError(err));
      }
      requestSeqRef.current += 1;
      setState((prev) =>
        prev.scopeKey === targetScope
          ? { ...prev, loading: false, customDaysOff: sortByDate([...prev.customDaysOff.filter((d) => d.id !== saved.id), saved]) }
          : prev,
      );
      return saved;
    },
    [requireClient],
  );

  const removeCustomDayOff = useCallback(
    async (id: string) => {
      const { client, targetScope } = requireClient();
      try {
        await deleteCustomDayOff(client, id);
      } catch (err) {
        throw new Error(formatDaysOffError(err));
      }
      requestSeqRef.current += 1;
      setState((prev) =>
        prev.scopeKey === targetScope
          ? { ...prev, loading: false, customDaysOff: prev.customDaysOff.filter((d) => d.id !== id) }
          : prev,
      );
    },
    [requireClient],
  );

  const value = useMemo<DaysOffContextValue>(() => {
    const active = scopeKey !== null && state.scopeKey === scopeKey;
    const awaitingInitialLoad = scopeKey !== null && state.scopeKey !== scopeKey && getSupabase() !== null;
    return {
      country,
      holidays: active ? state.holidays : [],
      customDaysOff: active ? state.customDaysOff : [],
      loading: active ? state.loading : awaitingInitialLoad,
      error: active ? state.error : null,
      reloadDaysOff,
      refreshHolidays,
      addCustomDayOff,
      removeCustomDayOff,
    };
  }, [scopeKey, country, state, reloadDaysOff, refreshHolidays, addCustomDayOff, removeCustomDayOff]);

  return <DaysOffContext.Provider value={value}>{children}</DaysOffContext.Provider>;
}

export function useDaysOff(): DaysOffContextValue {
  const ctx = useContext(DaysOffContext);
  if (!ctx) {
    throw new Error('useDaysOff must be used inside DaysOffProvider');
  }
  return ctx;
}
