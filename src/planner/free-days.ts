import { getOffDay, isFreeDay, type DaysOffIndex, type OffDay } from '@/calendar/days-off';
import { getMemberDayStatus, householdCoverageEnd } from '@/calendar/month';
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
  /** Why it is a day off: "Weekend", the holiday name, or the custom day off label. */
  label: string;
  /** The following day is also a free day for the same members. */
  nextDayFreeToo: boolean;
};

/**
 * The next free days for a Plan (docs/lunari-design.md Q11): days off on which none of
 * the included members has a logged period, estimate or buffer day. Starts today and
 * looks about 4 months ahead, but never past the end of any included member's stored
 * estimates (beyond them a period may be due that nobody has estimated yet).
 * Returns nothing when nobody is included.
 */
export function findFreeDays(params: {
  today: string;
  includedMembers: readonly Member[];
  periodsByMember: ReadonlyMap<string, readonly Period[]>;
  predictionsByMember: ReadonlyMap<string, readonly Prediction[]>;
  daysOff: DaysOffIndex;
}): FreeDayResult[] {
  const { today, includedMembers, periodsByMember, predictionsByMember, daysOff } = params;
  if (includedMembers.length === 0) return [];

  const horizonEnd = shiftIsoDate(today, FREE_DAYS_HORIZON_DAYS - 1);
  const coverageEnd = householdCoverageEnd(includedMembers, periodsByMember, predictionsByMember);
  const lastDay = coverageEnd !== null && coverageEnd < horizonEnd ? coverageEnd : horizonEnd;

  const freeOffDayOn = (date: string): OffDay | null => {
    if (date > lastDay) return null;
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
  for (let date = today; date <= lastDay && results.length < FREE_DAYS_LIMIT; date = shiftIsoDate(date, 1)) {
    const offDay = freeOffDayOn(date);
    if (offDay) {
      results.push({
        date,
        offDay,
        label: offDay.names.length > 0 ? offDay.names.join(' · ') : 'Weekend',
        nextDayFreeToo: freeOffDayOn(shiftIsoDate(date, 1)) !== null,
      });
    }
  }
  return results;
}
