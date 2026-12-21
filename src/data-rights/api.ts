import type { SupabaseClient } from '@supabase/supabase-js';

import type { Period, PeriodDay, PeriodDaySymptom, PeriodSymptom } from '@/periods/types';

export type BackupStatus = {
  last_attempt_at: string;
  last_attempt_succeeded: boolean;
  last_success_at: string | null;
  overdue: boolean;
};

export type ExportPeriod = Pick<Period, 'id' | 'start_date' | 'end_date' | 'note'> & {
  period_days: PeriodDay[];
  period_symptoms: { tag: PeriodSymptom }[];
  period_day_symptoms?: PeriodDaySymptom[];
};

export async function exportMyPeriods(client: SupabaseClient): Promise<ExportPeriod[]> {
  const { data, error } = await client.rpc('export_my_period_data');
  if (error) throw error;
  return data as ExportPeriod[];
}

export async function deleteMyPeriods(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('delete_my_period_data');
  if (error) throw error;
}

export async function fetchBackupStatus(client: SupabaseClient): Promise<BackupStatus | null> {
  const { data, error } = await client.rpc('get_backup_status');
  if (error) throw error;
  return data as BackupStatus | null;
}
