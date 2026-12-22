import type { MemberColorKey } from '@/theme/member-colors';

export type Household = {
  id: string;
  name: string;
  invite_code: string;
  holiday_country: string;
  created_at: string;
};

/** Member: full access, periods tracked. Planner: view-only. */
export type MemberRole = 'member' | 'planner';

export type Member = {
  id: string;
  household_id: string;
  auth_user_id: string;
  display_name: string;
  role: MemberRole;
  color: MemberColorKey;
  cycle_length: number;
  period_length_override: number | null;
  reminder_time: string;
  timezone: string;
  created_at: string;
};

export type InvitePreview = {
  id: string;
  name: string;
  member_count: number;
};

export type HouseholdState = {
  household: Household;
  member: Member;
  members: Member[];
};
