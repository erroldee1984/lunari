import { learnPeriodLength, type PredictorPeriodHistory } from '@/predictor/fixed-cycle-v1';

/** "period ~N day(s)" for a usual period length. */
export function formatUsualPeriodLength(length: number): string {
  return `period ~${length} ${length === 1 ? 'day' : 'days'}`;
}

/**
 * The usual period length followed by where the number comes from: a manual
 * override, completed logged periods, or the predictor's default.
 */
export function describeUsualPeriodLength(
  history: readonly PredictorPeriodHistory[],
  periodLengthOverride: number | null | undefined,
): string {
  const text = formatUsualPeriodLength(learnPeriodLength(history, periodLengthOverride));

  const source =
    periodLengthOverride != null && periodLengthOverride >= 1
      ? 'set manually'
      : history.some((p) => p.end_date !== null)
        ? 'from history'
        : 'default';
  return `${text} (${source})`;
}
