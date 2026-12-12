import type { SupabaseClient } from '@supabase/supabase-js';

import type { Period, PeriodInput } from '@/periods/types';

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
    .select('*')
    .order('start_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as Period[];
}

export async function createPeriodRow(client: SupabaseClient, input: PeriodInput): Promise<Period> {
  const { data, error } = await client
    .from('periods')
    .insert({
      member_id: input.memberId,
      start_date: input.startDate,
      end_date: input.endDate,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as Period;
}

export async function updatePeriodRow(
  client: SupabaseClient,
  periodId: string,
  input: PeriodInput,
): Promise<Period> {
  const { data, error } = await client
    .from('periods')
    .update({
      member_id: input.memberId,
      start_date: input.startDate,
      end_date: input.endDate,
    })
    .eq('id', periodId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Period;
}
