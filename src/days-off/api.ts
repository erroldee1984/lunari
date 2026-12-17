import type { SupabaseClient } from '@supabase/supabase-js';

import type { CustomDayOff, Holiday } from '@/days-off/types';

export function formatDaysOffError(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '');

  if (message.includes('custom_days_off_one_per_day')) {
    return 'That date is already a day off.';
  }
  if (message.includes('custom_days_off_label_check')) {
    return 'Add a short label (up to 60 characters).';
  }
  if (message.includes('holiday_import')) {
    return 'Could not refresh public holidays right now. Please try again later.';
  }
  if (message.includes('not_in_household')) {
    return 'You need to belong to a household first.';
  }
  return message || 'Something went wrong. Please try again.';
}

export async function fetchHolidays(client: SupabaseClient, country: string): Promise<Holiday[]> {
  const { data, error } = await client
    .from('holidays')
    .select('*')
    .eq('country', country)
    .order('date', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Holiday[];
}

export async function fetchCustomDaysOff(client: SupabaseClient): Promise<CustomDayOff[]> {
  const { data, error } = await client
    .from('custom_days_off')
    .select('*')
    .order('date', { ascending: true });

  if (error) throw error;
  return (data ?? []) as CustomDayOff[];
}

export async function insertCustomDayOff(
  client: SupabaseClient,
  input: { date: string; label: string },
): Promise<CustomDayOff> {
  const { data, error } = await client
    .from('custom_days_off')
    .insert({ date: input.date, label: input.label })
    .select('*')
    .single();

  if (error) throw error;
  return data as CustomDayOff;
}

export async function deleteCustomDayOff(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.from('custom_days_off').delete().eq('id', id);
  if (error) throw error;
}

/** Re-imports this and next year's public holidays for the household's country. */
export async function callRefreshHolidays(client: SupabaseClient): Promise<{ imported: number }> {
  const { data, error } = await client.rpc('refresh_holidays');
  if (error) throw error;
  return { imported: Number((data as { imported?: unknown } | null)?.imported ?? 0) };
}
