import type { SupabaseClient } from '@supabase/supabase-js';

import { normalizeInviteCode } from '@/household/invite';
import type { Household, HouseholdState, InvitePreview, Member, MemberRole } from '@/household/types';
import type { MemberColorKey } from '@/theme/member-colors';

export function getDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.trim().length > 0 ? tz : 'Asia/Manila';
  } catch {
    return 'Asia/Manila';
  }
}

export function formatHouseholdError(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '');

  if (message.includes('already_in_household')) {
    return 'You are already in a household. Lunari supports one household per member.';
  }
  if (message.includes('invalid_invite_code')) {
    return 'We could not find a household with that 6-character invite code. Double-check the code and try again.';
  }
  if (message.includes('members_household_id_color_key')) {
    return 'Someone else in your household just took that colour. Pick another one.';
  }
  if (message.includes('household_full')) {
    return 'This household already uses all 8 member colours.';
  }
  if (message.includes('invalid_household_name')) {
    return 'Please enter a household name (1 to 80 characters).';
  }
  if (message.includes('invalid_display_name')) {
    return 'Please enter your name (1 to 80 characters).';
  }
  if (message.includes('member_not_in_household')) {
    return 'That person is no longer in your household.';
  }
  if (message.includes('not_in_household')) {
    return 'You are not in a household.';
  }
  if (message.includes('not_authenticated')) {
    return 'Please sign in again to continue.';
  }
  return message || 'Something went wrong. Please try again.';
}

export async function fetchHouseholdState(
  client: SupabaseClient,
  authUserId: string,
): Promise<HouseholdState | null> {
  const { data: memberRow, error: memberError } = await client
    .from('members')
    .select('*')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (memberError) throw memberError;
  if (!memberRow) return null;

  const member = memberRow as Member;

  const [householdRes, membersRes] = await Promise.all([
    client.from('households').select('*').eq('id', member.household_id).single(),
    client
      .from('members')
      .select('*')
      .eq('household_id', member.household_id)
      .order('created_at', { ascending: true }),
  ]);

  if (householdRes.error) throw householdRes.error;
  if (membersRes.error) throw membersRes.error;

  return {
    household: householdRes.data as Household,
    member,
    members: (membersRes.data ?? []) as Member[],
  };
}

export async function createHouseholdRpc(
  client: SupabaseClient,
  params: { householdName: string; displayName: string; timezone?: string },
): Promise<{ household: Household; member: Member }> {
  const { data, error } = await client.rpc('create_household', {
    p_household_name: params.householdName.trim(),
    p_display_name: params.displayName.trim(),
    p_timezone: params.timezone ?? getDeviceTimezone(),
  });

  if (error) throw error;
  return data as { household: Household; member: Member };
}

export async function previewHouseholdInviteRpc(
  client: SupabaseClient,
  inviteCode: string,
): Promise<InvitePreview> {
  const { data, error } = await client.rpc('preview_household_invite', {
    p_invite_code: normalizeInviteCode(inviteCode),
  });

  if (error) throw error;
  return data as InvitePreview;
}

export async function joinHouseholdRpc(
  client: SupabaseClient,
  params: { inviteCode: string; displayName: string; role: MemberRole; timezone?: string },
): Promise<{ household: Household; member: Member }> {
  const { data, error } = await client.rpc('join_household_with_role', {
    p_invite_code: normalizeInviteCode(params.inviteCode),
    p_display_name: params.displayName.trim(),
    p_role: params.role,
    p_timezone: params.timezone ?? getDeviceTimezone(),
  });

  if (error) throw error;
  return data as { household: Household; member: Member };
}

export async function updateMemberColorRow(
  client: SupabaseClient,
  memberId: string,
  color: MemberColorKey,
): Promise<Member> {
  const { data, error } = await client
    .from('members')
    .update({ color })
    .eq('id', memberId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Member;
}

export async function updateHouseholdNameRow(client: SupabaseClient, householdId: string, name: string) {
  const { data, error } = await client
    .from('households')
    .update({ name })
    .eq('id', householdId)
    .select('name')
    .single<{ name: string }>();

  if (error) throw error;
  return data.name;
}

export async function updateMemberNameRow(client: SupabaseClient, memberId: string, displayName: string) {
  const { data, error } = await client
    .from('members')
    .update({ display_name: displayName })
    .eq('id', memberId)
    .select('display_name')
    .single<{ display_name: string }>();

  if (error) throw error;
  return data.display_name;
}

export async function updateMemberCycleLengthRow(
  client: SupabaseClient,
  memberId: string,
  cycleLength: number,
): Promise<Member> {
  const { data, error } = await client
    .from('members')
    .update({ cycle_length: cycleLength })
    .eq('id', memberId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Member;
}

export async function setMemberRoleRpc(client: SupabaseClient, memberId: string, role: MemberRole): Promise<void> {
  const { error } = await client.rpc('set_member_role', { p_member_id: memberId, p_role: role });
  if (error) throw error;
}

export function isNotInHouseholdError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const message = 'message' in error ? String((error as { message: unknown }).message) : '';
  const code = 'code' in error ? (error as { code: unknown }).code : undefined;
  return message.trim() === 'not_in_household' && (code === undefined || code === '42501');
}

export async function leaveHouseholdRpc(
  client: SupabaseClient,
): Promise<{ household_deleted: boolean }> {
  const { data, error } = await client.rpc('leave_household');
  if (error) throw error;
  return (data ?? { household_deleted: false }) as { household_deleted: boolean };
}
