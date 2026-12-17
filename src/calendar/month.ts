import type { Member } from '@/household/types';
import { diffCalendarDays, shiftIsoDate } from '@/periods/dates';
import type { Period } from '@/periods/types';
import { formatEstimateRange, isPredictionCurrent } from '@/predictions/status';
import type { Prediction } from '@/predictions/types';
import { learnPeriodLength } from '@/predictor/fixed-cycle-v1';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A calendar month; `month` is 1–12. */
export type YearMonth = { year: number; month: number };

export type CalendarDay = { date: string; inMonth: boolean };

/** What one member has on one day. `null` means nothing (no dot). */
export type MemberDayStatus =
  | { kind: 'logged'; period: Period; dayNumber: number; ongoing: boolean }
  | { kind: 'predicted'; start: string; end: string }
  | { kind: 'buffer'; start: string; end: string }
  | null;

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function monthOf(iso: string): YearMonth {
  const [year, month] = iso.split('-').map(Number);
  return { year, month };
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function formatMonthTitle({ year, month }: YearMonth): string {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function formatDayTitle(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${WEEKDAY_NAMES[weekdayOf(iso)]}, ${MONTH_NAMES[m - 1]} ${d}`;
}

/** Short date with weekday, e.g. "Tue, Dec 22". */
export function formatShortDayTitle(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${WEEKDAY_NAMES[weekdayOf(iso)].slice(0, 3)}, ${MONTH_NAMES[m - 1].slice(0, 3)} ${d}`;
}

export function isWeekend(iso: string): boolean {
  const weekday = weekdayOf(iso);
  return weekday === 0 || weekday === 6;
}

/** Sunday-first grid of whole weeks covering the month, padded with neighbouring days. */
export function buildMonthGrid({ year, month }: YearMonth): CalendarDay[] {
  const first = toIso(year, month, 1);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leading = weekdayOf(first);
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7;
  const days: CalendarDay[] = [];
  for (let i = 0; i < cellCount; i += 1) {
    const offset = i - leading;
    days.push({ date: shiftIsoDate(first, offset), inMonth: offset >= 0 && offset < daysInMonth });
  }
  return days;
}

/**
 * A member's mark for one day, from their logged periods (newest first) and the
 * server-computed `predictions` rows only. Logged days win over estimates, and
 * estimates over buffer days.
 *
 * An ongoing period counts as logged up to today. Later days, up to the member's
 * usual period length, are shown as an estimate (the Predictor makes the same assumption).
 */
export function getMemberDayStatus(params: {
  periods: readonly Period[];
  predictions: readonly Prediction[];
  periodLengthOverride: number | null;
  date: string;
  today: string;
}): MemberDayStatus {
  const { periods, predictions, periodLengthOverride, date, today } = params;

  let usualLength: number | null = null;
  for (const period of periods) {
    if (date < period.start_date) continue;
    if (period.end_date !== null) {
      if (date <= period.end_date) {
        return { kind: 'logged', period, dayNumber: diffCalendarDays(period.start_date, date) + 1, ongoing: false };
      }
      continue;
    }
    if (date <= today) {
      return { kind: 'logged', period, dayNumber: diffCalendarDays(period.start_date, date) + 1, ongoing: true };
    }
    usualLength ??= learnPeriodLength(periods, periodLengthOverride);
    const assumedEnd = shiftIsoDate(period.start_date, usualLength - 1);
    if (date <= assumedEnd) {
      return { kind: 'predicted', start: period.start_date, end: assumedEnd };
    }
  }

  const current = predictions.filter((p) => isPredictionCurrent(p, periods[0] ?? null));
  for (const p of current) {
    if (date >= p.predicted_start && date <= p.predicted_end) {
      return { kind: 'predicted', start: p.predicted_start, end: p.predicted_end };
    }
  }
  for (const p of current) {
    const bufferStart = shiftIsoDate(p.predicted_start, -p.buffer_before_days);
    const bufferEnd = shiftIsoDate(p.predicted_end, p.buffer_after_days);
    const before = date >= bufferStart && date < p.predicted_start;
    const after = date > p.predicted_end && date <= bufferEnd;
    if (before || after) {
      return { kind: 'buffer', start: p.predicted_start, end: p.predicted_end };
    }
  }
  return null;
}

/** Each member's status on one day, in the order given (for a Plan's included members). */
export function getMembersDayStatuses(params: {
  members: readonly Pick<Member, 'id' | 'period_length_override'>[];
  periodsByMember: ReadonlyMap<string, readonly Period[]>;
  predictionsByMember: ReadonlyMap<string, readonly Prediction[]>;
  date: string;
  today: string;
}): MemberDayStatus[] {
  const { members, periodsByMember, predictionsByMember, date, today } = params;
  return members.map((m) =>
    getMemberDayStatus({
      periods: periodsByMember.get(m.id) ?? [],
      predictions: predictionsByMember.get(m.id) ?? [],
      periodLengthOverride: m.period_length_override,
      date,
      today,
    }),
  );
}

/**
 * The last day a member's marks are known for: their last stored estimate plus its
 * buffer (the Predictor stores 4 cycles). `null` means no limit: the member has no
 * logged period, so nothing is ever predicted for them. A member with logged periods but
 * no current estimate yet (stale or still recomputing) has no coverage at all.
 */
export function estimateCoverageEnd(periods: readonly Period[], predictions: readonly Prediction[]): string | null {
  const latest = periods[0] ?? null;
  if (latest === null) return null;
  let end = '0000-01-01';
  for (const p of predictions) {
    if (!isPredictionCurrent(p, latest)) continue;
    const bufferEnd = shiftIsoDate(p.predicted_end, p.buffer_after_days);
    if (bufferEnd > end) end = bufferEnd;
  }
  return end;
}

/** The earliest coverage end across members; `null` when none of them limits it. */
export function householdCoverageEnd(
  members: readonly { id: string }[],
  periodsByMember: ReadonlyMap<string, readonly Period[]>,
  predictionsByMember: ReadonlyMap<string, readonly Prediction[]>,
): string | null {
  let limit: string | null = null;
  for (const m of members) {
    const end = estimateCoverageEnd(periodsByMember.get(m.id) ?? [], predictionsByMember.get(m.id) ?? []);
    if (end !== null && (limit === null || end < limit)) limit = end;
  }
  return limit;
}

/** Short weekday and month names, e.g. { weekday: "Saturday", month: "Dec", day: 19 }. */
export function dayParts(iso: string): { weekday: string; month: string; day: number } {
  const [, m, d] = iso.split('-').map(Number);
  return { weekday: WEEKDAY_NAMES[weekdayOf(iso)], month: MONTH_NAMES[m - 1].slice(0, 3), day: d };
}

export function describeMemberDayStatus(status: MemberDayStatus): string {
  if (status === null) return 'No period';
  switch (status.kind) {
    case 'logged':
      return `Logged period · day ${status.dayNumber}${status.ongoing ? ' (ongoing)' : ''}`;
    case 'predicted':
      return `Estimated period (${formatEstimateRange(status.start, status.end)})`;
    case 'buffer':
      return 'Buffer day next to an estimate';
  }
}
