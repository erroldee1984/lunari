import type { Member, MemberRole } from '@/household/types';

export const ROLE_LABELS: Record<MemberRole, string> = { member: 'Member', planner: 'Planner' };

export const LAST_MEMBER_LEAVE_MESSAGE =
  'You’re the only Member here. Make someone else a Member before you leave.';

/** A Planner is view-only: the database refuses their edits, so the app hides the controls. */
export function isPlanner(member: Pick<Member, 'role'> | null | undefined): boolean {
  return member?.role === 'planner';
}

/** The people whose periods Lunari tracks: a Planner has no card, marks, estimates or place in a Plan. */
export function trackedMembers(members: readonly Member[]): Member[] {
  return members.filter((item) => !isPlanner(item));
}

/** Leaves out a Planner's rows, which stay stored but hidden until they are a Member again. */
export function withoutPlanners<Row extends { member_id: string }>(rows: Row[], members: readonly Member[]): Row[] {
  const plannerIds = new Set(members.filter(isPlanner).map((item) => item.id));
  return plannerIds.size === 0 ? rows : rows.filter((row) => !plannerIds.has(row.member_id));
}

/** The last Member can't leave while Planners remain; the last person can. */
export function isLastMemberWithPlanners(member: Member, members: readonly Member[]): boolean {
  const others = members.filter((item) => item.id !== member.id);
  return !isPlanner(member) && others.length > 0 && others.every(isPlanner);
}

function hasErrorDetail(error: unknown, detail: string): error is { message: string } {
  return typeof error === 'object' && error !== null && 'details' in error && error.details === detail;
}

/** Whether a server error is the database refusing a Planner's change. */
export function isViewOnlyError(error: unknown): error is { message: string } {
  return hasErrorDetail(error, 'planner_view_only');
}

/**
 * Whether a server error is the database refusing a change because of a role: the caller is
 * a Planner, or the period would be a Planner's. Its message is written for people to read.
 */
export function isRoleRefusal(error: unknown): error is { message: string } {
  return isViewOnlyError(error) || hasErrorDetail(error, 'planner_not_tracked');
}

/** Whether a server error is the database refusing to leave or demote the last Member. */
export function isLastMemberError(error: unknown): error is { message: string } {
  return hasErrorDetail(error, 'last_member');
}
