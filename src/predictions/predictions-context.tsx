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
import { withoutPlanners } from '@/household/roles';
import { getSupabase } from '@/lib/supabase';
import { usePeriods } from '@/periods/periods-context';
import { fetchHouseholdPredictions } from '@/predictions/api';
import type { Prediction } from '@/predictions/types';

export type PredictionsContextValue = {
  predictions: Prediction[];
  loading: boolean;
  error: string | null;
  refreshPredictions: () => Promise<void>;
};

const PredictionsContext = createContext<PredictionsContextValue | null>(null);

export function PredictionsProvider({ children }: { children: ReactNode }) {
  const { status, household, members } = useAuth();
  const { periods } = usePeriods();
  const householdId = status === 'ready' ? (household?.id ?? null) : null;

  const [state, setState] = useState<{
    householdId: string | null;
    predictions: Prediction[];
    loading: boolean;
    error: string | null;
  }>({
    householdId: null,
    predictions: [],
    loading: false,
    error: null,
  });

  const requestSeqRef = useRef(0);

  // Trigger a refresh whenever logged periods or member roles or cycle settings change.
  const dataVersion = useMemo(() => {
    const periodSig = periods.map((p) => `${p.id}:${p.updated_at}`).join('|');
    const memberSig = members.map((m) => `${m.id}:${m.role}:${m.cycle_length}:${m.period_length_override ?? ''}`).join('|');
    return `${householdId ?? ''}|${periodSig}|${memberSig}`;
  }, [householdId, periods, members]);

  const loadPredictions = useCallback(async (targetHouseholdId: string) => {
    const client = getSupabase();
    if (!client) return;

    const seq = ++requestSeqRef.current;
    setState((prev) => ({
      householdId: targetHouseholdId,
      predictions: prev.householdId === targetHouseholdId ? prev.predictions : [],
      loading: true,
      error: null,
    }));

    try {
      const rows = await fetchHouseholdPredictions(client);
      if (seq !== requestSeqRef.current) return;
      setState({
        householdId: targetHouseholdId,
        predictions: rows,
        loading: false,
        error: null,
      });
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      const message =
        typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Could not load predictions.';
      setState((prev) => ({
        householdId: targetHouseholdId,
        predictions: prev.householdId === targetHouseholdId ? prev.predictions : [],
        loading: false,
        error: message,
      }));
    }
  }, []);

  useEffect(() => {
    if (!householdId) {
      requestSeqRef.current += 1;
      return;
    }
    const timer = setTimeout(() => {
      void loadPredictions(householdId);
    }, 0);
    return () => clearTimeout(timer);
  }, [householdId, dataVersion, loadPredictions]);

  const refreshPredictions = useCallback(async () => {
    if (!householdId) return;
    await loadPredictions(householdId);
  }, [householdId, loadPredictions]);

  const value = useMemo<PredictionsContextValue>(() => {
    const active = householdId !== null && state.householdId === householdId;
    const initialLoadPending = householdId !== null && state.householdId !== householdId && getSupabase() !== null;
    return {
      predictions: active ? withoutPlanners(state.predictions, members) : [],
      loading: active ? state.loading : initialLoadPending,
      error: active ? state.error : null,
      refreshPredictions,
    };
  }, [householdId, members, state, refreshPredictions]);

  return <PredictionsContext.Provider value={value}>{children}</PredictionsContext.Provider>;
}

export function usePredictions(): PredictionsContextValue {
  const ctx = useContext(PredictionsContext);
  if (!ctx) {
    throw new Error('usePredictions must be used inside PredictionsProvider');
  }
  return ctx;
}
