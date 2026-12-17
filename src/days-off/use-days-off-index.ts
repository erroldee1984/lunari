import { useMemo } from 'react';

import { useAuth } from '@/auth/auth-context';
import { buildDaysOffIndex, type DaysOffIndex } from '@/calendar/days-off';
import { useDaysOff } from '@/days-off/days-off-context';

/** The household's holidays and custom days off, indexed by date for the calendar and Planner. */
export function useDaysOffIndex(): DaysOffIndex {
  const { members } = useAuth();
  const { holidays, customDaysOff } = useDaysOff();
  return useMemo(
    () => buildDaysOffIndex(holidays, customDaysOff, new Map(members.map((m) => [m.id, m.display_name]))),
    [holidays, customDaysOff, members],
  );
}
