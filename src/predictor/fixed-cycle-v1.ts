// Server-side Predictor v1 ("Fixed cycle v1").
// Pure TypeScript with zero runtime dependencies so it can be shared by the
// Supabase Edge Function (supabase/functions/predictor) and Jest unit tests.
//
// IMPORTANT: UI screens must NEVER call predict() to compute dates — they read
// only from the `predictions` table populated by the server-side Predictor.

import type { PeriodDetails } from '../periods/types.ts';

export const PREDICTOR_NAME = 'fixed-cycle';
export const PREDICTOR_VERSION = 'v1';
export const DEFAULT_CYCLE_LENGTH = 26;
export const DEFAULT_PERIOD_LENGTH = 5;
export const DEFAULT_BUFFER_DAYS = 1;
export const PREDICTION_CYCLE_COUNT = 4;

export type PredictorMember = {
  id: string;
};

export type PredictorPeriodHistory = PeriodDetails & {
  id: string;
  start_date: string; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD or null when ongoing
  created_at?: string;
};

export type PredictorSettings = {
  cycleLength: number;
  periodLengthOverride?: number | null;
  today: string; // Member's local calendar date YYYY-MM-DD
};

export type PredictionDraft = {
  cycle_index: number;
  predicted_start: string;
  predicted_end: string;
  buffer_before_days: number;
  buffer_after_days: number;
  days_late: number;
  confidence: number | null;
  predictor: string;
  predictor_version: string;
  based_on_period_id: string;
};

const DAY_MS = 86_400_000;

function parseIsoDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

function formatIsoDay(dayNumber: number): string {
  const dt = new Date(dayNumber * DAY_MS);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Learns a member's usual period length from completed logged periods
 * (rounded mean, default 5). Ongoing periods (end_date === null) are excluded
 * from the mean and assumed to last this learned length.
 */
export function learnPeriodLength(
  history: readonly PredictorPeriodHistory[],
  periodLengthOverride?: number | null,
): number {
  if (periodLengthOverride != null && periodLengthOverride >= 1) {
    return Math.round(periodLengthOverride);
  }

  let totalDays = 0;
  let completedCount = 0;
  for (const period of history) {
    if (!period.end_date) continue;
    const length = parseIsoDay(period.end_date) - parseIsoDay(period.start_date) + 1;
    if (length >= 1) {
      totalDays += length;
      completedCount += 1;
    }
  }

  if (completedCount === 0) return DEFAULT_PERIOD_LENGTH;
  return Math.max(1, Math.round(totalDays / completedCount));
}

function findLatestPeriod(
  history: readonly PredictorPeriodHistory[],
): PredictorPeriodHistory | null {
  if (history.length === 0) return null;
  let latest = history[0];
  for (let i = 1; i < history.length; i += 1) {
    const candidate = history[i];
    if (candidate.start_date > latest.start_date) {
      latest = candidate;
    } else if (
      candidate.start_date === latest.start_date &&
      (candidate.created_at ?? '') > (latest.created_at ?? '')
    ) {
      latest = candidate;
    }
  }
  return latest;
}

/**
 * Predictor contract (docs/lunari-design.md Q7):
 * Returns the next 4 predicted cycles for a member using Fixed cycle v1.
 */
export function predict(
  _member: PredictorMember,
  history: readonly PredictorPeriodHistory[],
  settings: PredictorSettings,
): PredictionDraft[] {
  const latest = findLatestPeriod(history);
  if (!latest) return [];

  const cycleLength =
    Number.isFinite(settings.cycleLength) && settings.cycleLength >= 1
      ? Math.round(settings.cycleLength)
      : DEFAULT_CYCLE_LENGTH;
  const periodLength = learnPeriodLength(history, settings.periodLengthOverride);

  const lastStartDay = parseIsoDay(latest.start_date);
  const todayDay = parseIsoDay(settings.today);

  let nextStartDay = lastStartDay + cycleLength;
  let daysLate = 0;

  // Overdue rule: if the predicted start has passed with no new start logged,
  // hold the estimate at today and report days_late.
  if (nextStartDay < todayDay) {
    daysLate = todayDay - nextStartDay;
    nextStartDay = todayDay;
  }

  const out: PredictionDraft[] = [];
  for (let idx = 0; idx < PREDICTION_CYCLE_COUNT; idx += 1) {
    const startDay = nextStartDay + idx * cycleLength;
    const endDay = startDay + periodLength - 1;
    out.push({
      cycle_index: idx + 1,
      predicted_start: formatIsoDay(startDay),
      predicted_end: formatIsoDay(endDay),
      buffer_before_days: DEFAULT_BUFFER_DAYS,
      buffer_after_days: DEFAULT_BUFFER_DAYS,
      days_late: idx === 0 ? daysLate : 0,
      confidence: null,
      predictor: PREDICTOR_NAME,
      predictor_version: PREDICTOR_VERSION,
      based_on_period_id: latest.id,
    });
  }

  return out;
}
