import type { Member } from '@/household/types';
import { diffCalendarDays, formatShortDate, shiftIsoDate } from '@/periods/dates';
import type { Period } from '@/periods/types';
import type { Prediction } from '@/predictions/types';
import { learnPeriodLength } from '@/predictor/fixed-cycle-v1';

export function formatEstimateRange(startIso: string, endIso: string): string {
  const sameMonth = startIso.slice(0, 7) === endIso.slice(0, 7);
  if (sameMonth) {
    const startLabel = formatShortDate(startIso, false);
    const endDay = Number(endIso.slice(8, 10));
    return `${startLabel}–${endDay}`;
  }
  return `${formatShortDate(startIso, false)}–${formatShortDate(endIso, false)}`;
}

/**
 * A prediction is only shown when it is active and was computed from the member's
 * latest logged period (or predates `based_on_period_id`). Stale rows can linger
 * briefly after a period is logged or edited, until the server recomputes.
 */
export function isPredictionCurrent(prediction: Prediction, latestPeriod: Period | null): boolean {
  return (
    prediction.is_active &&
    latestPeriod !== null &&
    (prediction.based_on_period_id === null || prediction.based_on_period_id === latestPeriod.id)
  );
}

export type MemberCardAction =
  | { label: 'Log start'; kind: 'start' }
  | { label: 'Log end'; kind: 'end'; periodId: string }
  | { label: 'Edit'; kind: 'edit'; periodId: string };

export type MemberCardStatus = {
  text: string;
  isEstimate: boolean;
  remindersActive?: boolean;
  action: MemberCardAction;
  usualPeriodLength: number;
  lastLoggedByName: string | null;
};

/**
 * Pure presentation helper for Home member cards.
 * Reads ONLY logged periods and server-computed predictions from `public.predictions`;
 * never computes prediction dates on the client.
 */
export function getMemberCardStatus(params: {
  member: Member;
  periods: readonly Period[];
  predictions: readonly Prediction[];
  today: string;
  reminderToday?: string;
  membersById: ReadonlyMap<string, Member>;
  periodsLoading?: boolean;
  predictionsLoading?: boolean;
  periodsError?: string | null;
  predictionsError?: string | null;
}): MemberCardStatus {
  const {
    member,
    periods,
    predictions,
    today,
    reminderToday = today,
    membersById,
    periodsLoading = false,
    predictionsLoading = false,
    periodsError = null,
    predictionsError = null,
  } = params;

  const usualPeriodLength = learnPeriodLength(periods, member.period_length_override);
  const latestPeriod = periods[0] ?? null;
  const lastLoggedByName =
    latestPeriod?.logged_by_member_id != null
      ? (membersById.get(latestPeriod.logged_by_member_id)?.display_name ?? null)
      : null;

  if (periodsLoading && periods.length === 0) {
    return {
      text: 'Loading cycle status…',
      isEstimate: false,
      action: { label: 'Log start', kind: 'start' },
      usualPeriodLength,
      lastLoggedByName,
    };
  }

  // Check if today falls inside a logged period (ongoing periods assume usualPeriodLength).
  for (const period of periods) {
    const effectiveEnd = period.end_date ?? shiftIsoDate(period.start_date, usualPeriodLength - 1);
    if (today >= period.start_date && today <= effectiveEnd) {
      const dayN = diffCalendarDays(period.start_date, today) + 1;
      const ongoing = period.end_date === null;
      return {
        text: `On period · day ${dayN} · started ${formatShortDate(period.start_date, false)}`,
        isEstimate: false,
        action: ongoing
          ? { label: 'Log end', kind: 'end', periodId: period.id }
          : { label: 'Edit', kind: 'edit', periodId: period.id },
        usualPeriodLength,
        lastLoggedByName,
      };
    }
  }

  const nextPrediction =
    predictions.find((p) => p.cycle_index === 1 && isPredictionCurrent(p, latestPeriod)) ?? null;

  if (nextPrediction) {
    const range = formatEstimateRange(nextPrediction.predicted_start, nextPrediction.predicted_end);
    const daysUntil = diffCalendarDays(today, nextPrediction.predicted_start);
    const effectiveDaysLate = nextPrediction.days_late + Math.max(0, -daysUntil);
    const remindersActive = nextPrediction.based_on_period_id === latestPeriod?.id &&
      diffCalendarDays(reminderToday, nextPrediction.predicted_start) - nextPrediction.days_late <= 3;

    if (effectiveDaysLate > 0) {
      return {
        text: `About ${effectiveDaysLate} ${effectiveDaysLate === 1 ? 'day' : 'days'} past the estimate`,
        isEstimate: true,
        remindersActive,
        action: { label: 'Log start', kind: 'start' },
        usualPeriodLength,
        lastLoggedByName,
      };
    }

    if (daysUntil === 0) {
      return {
        text: `Next period may start today · est. ${range}`,
        isEstimate: true,
        remindersActive,
        action: { label: 'Log start', kind: 'start' },
        usualPeriodLength,
        lastLoggedByName,
      };
    }

    return {
      text: `Next period in about ${daysUntil} ${daysUntil === 1 ? 'day' : 'days'} · est. ${range}`,
      isEstimate: true,
      remindersActive,
      action: { label: 'Log start', kind: 'start' },
      usualPeriodLength,
      lastLoggedByName,
    };
  }

  if (predictionsLoading) {
    return {
      text: 'Updating estimate…',
      isEstimate: false,
      action: { label: 'Log start', kind: 'start' },
      usualPeriodLength,
      lastLoggedByName,
    };
  }

  if (periods.length > 0 || periodsError || predictionsError) {
    return {
      text: 'Estimate unavailable',
      isEstimate: false,
      action: { label: 'Log start', kind: 'start' },
      usualPeriodLength,
      lastLoggedByName,
    };
  }

  return {
    text: 'No periods logged yet',
    isEstimate: false,
    action: { label: 'Log start', kind: 'start' },
    usualPeriodLength,
    lastLoggedByName,
  };
}
