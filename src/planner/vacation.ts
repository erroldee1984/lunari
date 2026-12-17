import { getOffDay, type DaysOffIndex } from '@/calendar/days-off';
import { getMembersDayStatuses, householdCoverageEnd, type MemberDayStatus } from '@/calendar/month';
import type { Member } from '@/household/types';
import { diffCalendarDays, formatShortDate, isValidIsoDate, shiftIsoDate } from '@/periods/dates';
import type { Period } from '@/periods/types';
import type { Prediction } from '@/predictions/types';

export const TRIP_LENGTH_MIN = 1;
export const TRIP_LENGTH_MAX = 21;
const VACATION_WINDOW_LIMIT = 5;
/** Shown windows start at least this many days apart, so the top 5 are not near-copies. */
const MIN_START_GAP_DAYS = 2;
/** The longest target range searched, to keep a mistyped year from freezing the screen. */
const MAX_RANGE_DAYS = 366;

/** What a member has on the clashing days: all buffer, any logged day, or otherwise an estimate. */
export type ConflictKind = 'logged' | 'estimated' | 'buffer';

export type WindowConflict = { memberId: string; dates: string[]; kind: ConflictKind };

export type VacationWindow = {
  start: string;
  end: string;
  /** 1 per period day (logged or estimated) + 0.5 per buffer day, over included members. */
  score: number;
  /** Member-days with a logged or estimated period. */
  periodDays: number;
  /** Member-days that are only a buffer day. */
  bufferDays: number;
  /** Weekend, public holiday or custom days off in the window. */
  offDays: number;
  leaveDays: number;
  /** One entry per clashing member, in Plan order. */
  conflicts: WindowConflict[];
};

export type VacationResult =
  | {
      status: 'ok';
      windows: VacationWindow[];
      /** Set when the range runs past the stored estimates: no window ends after this day. */
      estimatesEnd: string | null;
    }
  | { status: 'nobody' }
  | { status: 'invalid-dates' }
  | { status: 'range-in-past' }
  | { status: 'range-too-short' }
  /** The range is long enough, but too little of it is left from today. */
  | { status: 'too-few-days-left' }
  | { status: 'range-too-long' }
  | { status: 'beyond-estimates'; estimatesEnd: string };

type DayClash = { memberId: string; kind: NonNullable<MemberDayStatus>['kind'] };
type ScoredDay = { date: string; off: boolean; clashes: DayClash[] };

/**
 * The Planner's vacation finder (docs/lunari-design.md Q12). Scores every window of
 * `tripLength` days inside from–to (starting no earlier than today) for the included
 * members, sorts by score ascending, then most days off, then earliest start, and keeps
 * the top 5 with starts at least 2 days apart. Windows are shown even when none is
 * clash-free. Like the Free days view, no window may end past the stored estimates of
 * an included member, since a period may be due there that nobody has estimated.
 */
export function rankVacationWindows(params: {
  today: string;
  from: string;
  to: string;
  tripLength: number;
  includedMembers: readonly Member[];
  periodsByMember: ReadonlyMap<string, readonly Period[]>;
  predictionsByMember: ReadonlyMap<string, readonly Prediction[]>;
  daysOff: DaysOffIndex;
}): VacationResult {
  const { today, from, to, tripLength, includedMembers, periodsByMember, predictionsByMember, daysOff } = params;
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) return { status: 'invalid-dates' };
  if (includedMembers.length === 0) return { status: 'nobody' };
  if (to < today) return { status: 'range-in-past' };

  if (diffCalendarDays(from, to) + 1 < tripLength) return { status: 'range-too-short' };
  const firstStart = from > today ? from : today;
  const rangeDays = diffCalendarDays(firstStart, to) + 1;
  if (rangeDays < tripLength) return { status: 'too-few-days-left' };
  if (rangeDays > MAX_RANGE_DAYS) return { status: 'range-too-long' };

  const coverageEnd = householdCoverageEnd(includedMembers, periodsByMember, predictionsByMember);
  const lastDay = coverageEnd !== null && coverageEnd < to ? coverageEnd : to;
  const estimatesEnd = lastDay < to ? lastDay : null;
  if (diffCalendarDays(firstStart, lastDay) + 1 < tripLength) {
    return { status: 'beyond-estimates', estimatesEnd: coverageEnd ?? to };
  }

  // Each day's off-day flag and clashes, computed once for the whole range.
  const days: ScoredDay[] = [];
  for (let date = firstStart; date <= lastDay; date = shiftIsoDate(date, 1)) {
    const statuses = getMembersDayStatuses({
      members: includedMembers,
      periodsByMember,
      predictionsByMember,
      date,
      today,
    });
    const clashes: DayClash[] = [];
    statuses.forEach((status, i) => {
      if (status) clashes.push({ memberId: includedMembers[i].id, kind: status.kind });
    });
    days.push({ date, off: getOffDay(date, daysOff) !== null, clashes });
  }

  const candidates: VacationWindow[] = [];
  for (let i = 0; i + tripLength <= days.length; i++) {
    candidates.push(scoreWindow(days.slice(i, i + tripLength), includedMembers));
  }
  candidates.sort((a, b) => a.score - b.score || b.offDays - a.offDays || (a.start < b.start ? -1 : 1));

  const windows: VacationWindow[] = [];
  for (const candidate of candidates) {
    if (windows.every((w) => Math.abs(diffCalendarDays(w.start, candidate.start)) >= MIN_START_GAP_DAYS)) {
      windows.push(candidate);
      if (windows.length === VACATION_WINDOW_LIMIT) break;
    }
  }
  return { status: 'ok', windows, estimatesEnd };
}

function scoreWindow(days: readonly ScoredDay[], includedMembers: readonly Member[]): VacationWindow {
  let periodDays = 0;
  let bufferDays = 0;
  let offDays = 0;
  const byMember = new Map<string, { dates: string[]; kinds: Set<DayClash['kind']> }>();
  for (const day of days) {
    if (day.off) offDays += 1;
    for (const clash of day.clashes) {
      if (clash.kind === 'buffer') bufferDays += 1;
      else periodDays += 1;
      const entry = byMember.get(clash.memberId) ?? { dates: [], kinds: new Set() };
      entry.dates.push(day.date);
      entry.kinds.add(clash.kind);
      byMember.set(clash.memberId, entry);
    }
  }

  const conflicts: WindowConflict[] = [];
  for (const m of includedMembers) {
    const entry = byMember.get(m.id);
    if (!entry) continue;
    const kind: ConflictKind = entry.kinds.has('logged')
      ? 'logged'
      : entry.kinds.has('predicted')
        ? 'estimated'
        : 'buffer';
    conflicts.push({ memberId: m.id, dates: entry.dates, kind });
  }

  return {
    start: days[0].date,
    end: days[days.length - 1].date,
    score: periodDays + bufferDays / 2,
    periodDays,
    bufferDays,
    offDays,
    leaveDays: days.length - offDays,
    conflicts,
  };
}

const CONFLICT_KIND_TEXT: Record<ConflictKind, string> = {
  logged: 'logged period',
  estimated: 'estimated period',
  buffer: 'buffer only',
};

/** A clash's days and kind, e.g. "Dec 28 · buffer only". */
export function describeConflictDays(conflict: WindowConflict): string {
  const dates = conflict.dates.map((d) => formatShortDate(d, false)).join(', ');
  return `${dates} · ${CONFLICT_KIND_TEXT[conflict.kind]}`;
}

/** A clash as one line, e.g. "Carla: Dec 28 · buffer only". */
export function describeConflict(conflict: WindowConflict, memberNames: ReadonlyMap<string, string>): string {
  return `${memberNames.get(conflict.memberId) ?? 'Someone'}: ${describeConflictDays(conflict)}`;
}

/** "1 day", "2 days". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Everyone free", "N period days + M buffer", or "M buffer days" for buffer-only clashes. */
export function describeWindowScore(window: VacationWindow): string {
  if (window.periodDays === 0 && window.bufferDays === 0) return 'Everyone free';
  if (window.periodDays === 0) return plural(window.bufferDays, 'buffer day');
  const buffer = window.bufferDays > 0 ? ` + ${window.bufferDays} buffer` : '';
  return `${plural(window.periodDays, 'period day')}${buffer}`;
}
