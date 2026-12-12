import type { SupabaseClient } from '@supabase/supabase-js';

import type { Prediction } from '@/predictions/types';

export async function fetchHouseholdPredictions(client: SupabaseClient): Promise<Prediction[]> {
  const { data, error } = await client
    .from('predictions')
    .select('*')
    .eq('is_active', true)
    .order('cycle_index', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Prediction[];
}
