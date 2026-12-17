import type { SupabaseClient } from '@supabase/supabase-js';

import type { Period, PeriodInput } from '@/periods/types';

const PERIOD_FIELDS = '*, period_days(date, flow), period_symptoms(tag)';

export function formatPeriodError(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '');

  if (message.includes('periods_end_after_start')) {
    return 'End date cannot be before start date.';
  }
  if (message.includes('not_in_household')) {
    return 'You need to belong to a household before logging a period.';
  }
  return message || 'Something went wrong while saving the period. Please try again.';
}

export async function fetchHouseholdPeriods(client: SupabaseClient): Promise<Period[]> {
  const { data, error } = await client
    .from('periods')
    .select(PERIOD_FIELDS)
    .order('start_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as Period[];
}

export function createPeriodRow(client: SupabaseClient, input: PeriodInput): Promise<Period> {
  return savePeriodRow(client, null, input);
}

export function updatePeriodRow(
  client: SupabaseClient,
  periodId: string,
  input: PeriodInput,
): Promise<Period> {
  return savePeriodRow(client, periodId, input);
}

async function savePeriodRow(
  client: SupabaseClient,
  periodId: string | null,
  input: PeriodInput,
): Promise<Period> {
  const { data, error } = await client.rpc('save_period', {
    p_period_id: periodId,
    p_member_id: input.memberId,
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_note: input.details?.note ?? null,
    p_flows: input.details?.flows ?? null,
    p_symptoms: input.details?.symptoms ?? null,
  });

  if (error) throw error;
  return data as Period;
}
