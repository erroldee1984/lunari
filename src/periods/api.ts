import type { SupabaseClient } from '@supabase/supabase-js';

import type { Period, PeriodInput, PeriodSymptom } from '@/periods/types';

const PERIOD_FIELDS = '*, period_days(date, flow), period_symptoms(tag), period_day_symptoms(date, tag)';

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
  if (message.includes('period_not_found')) {
    return 'This period is no longer available.';
  }
  if (message.includes('period_day_not_found')) {
    return 'This day is no longer part of the period.';
  }
  return message || 'Something went wrong while saving the period. Please try again.';
}

/** Whether a change failed because the period or its day is no longer there to change. */
export function isPeriodGoneError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'message' in error &&
    /^period_(day_)?not_found$/.test(String(error.message));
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

export async function deletePeriodRow(client: SupabaseClient, periodId: string): Promise<void> {
  const { data, error } = await client.from('periods').delete().eq('id', periodId).select('id');
  if (error) throw error;
  // Nothing deleted: it is already gone, or hidden because its owner was made a Planner.
  if (data.length === 0) throw new Error('period_not_found');
}

export async function updatePeriodDayRow(
  client: SupabaseClient,
  periodId: string,
  date: string,
  symptoms: PeriodSymptom[],
  clearFlow: boolean,
): Promise<Pick<Period, 'updated_at' | 'updated_by_member_id'>> {
  const { data, error } = await client.rpc('update_period_day', {
    p_period_id: periodId,
    p_date: date,
    p_symptoms: symptoms,
    p_clear_flow: clearFlow,
  });

  if (error) throw error;
  return data;
}

async function savePeriodRow(
  client: SupabaseClient,
  periodId: string | null,
  input: PeriodInput,
): Promise<Period> {
  const { data, error } = await client.rpc('save_period_with_day_symptoms', {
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
