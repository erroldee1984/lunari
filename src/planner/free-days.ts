import { getOffDay, isFreeDay, type DaysOffIndex, type OffDay } from '@/calendar/days-off';
import { getMemberDayStatus } from '@/calendar/month';
import type { Member } from '@/household/types';
import { shiftIsoDate } from '@/periods/dates';
import type { Period } from '@/periods/types';
import type { Prediction } from '@/predictions/types';

/** How far the Free days view looks ahead (about 4 months, as in the prototype). */
export const FREE_DAYS_HORIZON_DAYS = 120;
export const FREE_DAYS_LIMIT = 8;

export type FreeDayResult = {
  date: string;
  offDay: OffDay;
  /** The following day is also a free day for the same members. */
  nextDayFreeToo: boolean;
};

/**
 * The next free days for a Plan (docs/lunari-design.md Q11): days off on which none of
 * the included members has a logged period, estimate or buffer day. Starts today and
 * looks `horizonDays` ahead. Returns nothing when nobody is included.
 */
export function findFreeDays(params: {
  today: string;
  includedMembers: readonly Member[];
  periodsByMember: ReadonlyMap<string, readonly Period[]>;
  predictionsByMember: ReadonlyMap<string, readonly Prediction[]>;
  daysOff: DaysOffIndex;
  count?: number;
  horizonDays?: number;
}): FreeDayResult[] {
  const {
    today,
    includedMembers,
    periodsByMember,
    predictionsByMember,
    daysOff,
    count = FREE_DAYS_LIMIT,
    horizonDays = FREE_DAYS_HORIZON_DAYS,
  } = params;
  if (includedMembers.length === 0) return [];

  const freeOn = (date: string): OffDay | null => {
    const offDay = getOffDay(date, daysOff);
    if (!offDay) return null;
    const statuses = includedMembers.map((m) =>
      getMemberDayStatus({
        periods: periodsByMember.get(m.id) ?? [],
        predictions: predictionsByMember.get(m.id) ?? [],
        periodLengthOverride: m.period_length_override,
        date,
        today,
      }),
    );
    return isFreeDay(offDay, statuses) ? offDay : null;
  };

  const results: FreeDayResult[] = [];
  for (let i = 0; i < horizonDays && results.length < count; i += 1) {
    const date = shiftIsoDate(today, i);
    const offDay = freeOn(date);
    if (offDay) {
      results.push({ date, offDay, nextDayFreeToo: freeOn(shiftIsoDate(date, 1)) !== null });
    }
  }
  return results;
}
