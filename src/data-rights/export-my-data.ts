import { exportMyPeriods } from '@/data-rights/api';
import { formatPeriodCsv } from '@/data-rights/period-csv';
import { savePeriodCsv } from '@/data-rights/save-csv';
import { getSupabase } from '@/lib/supabase';

export async function exportMyDataCsv(
  isMounted?: () => boolean,
): Promise<Awaited<ReturnType<typeof savePeriodCsv>> | 'unmounted'> {
  const client = getSupabase();
  if (!client) throw new Error('Supabase is unavailable.');
  const periods = await exportMyPeriods(client);
  if (isMounted && !isMounted()) return 'unmounted';
  return savePeriodCsv(formatPeriodCsv(periods));
}
