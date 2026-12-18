import type { SupabaseClient } from '@supabase/supabase-js';

export async function getReminderFollows(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.rpc('get_my_reminder_follows');
  if (error) throw error;
  return data ?? [];
}

export async function setReminderFollow(client: SupabaseClient, memberId: string, follow: boolean) {
  const { error } = await client.rpc('set_my_reminder_follow', {
    p_followed_id: memberId,
    p_follow: follow,
  });
  if (error) throw error;
}

export async function setReminderTime(client: SupabaseClient, time: string) {
  const { error } = await client.rpc('set_my_reminder_time', { p_time: time });
  if (error) throw error;
}
