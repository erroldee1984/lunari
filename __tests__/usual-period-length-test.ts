import { describeUsualPeriodLength, formatUsualPeriodLength } from '@/predictions/usual-period-length';

const period = (start_date: string, end_date: string | null) => ({ id: `p-${start_date}`, start_date, end_date });

describe('describeUsualPeriodLength', () => {
  test('a single one-day period reads "~1 day", not "~1 days"', () => {
    expect(describeUsualPeriodLength([period('2026-11-20', '2026-11-20')], null)).toBe('period ~1 day (from history)');
  });

  test('averages completed periods and says it came from history', () => {
    const history = [period('2026-10-01', '2026-10-04'), period('2026-11-01', '2026-11-06')];
    expect(describeUsualPeriodLength(history, null)).toBe('period ~5 days (from history)');
  });

  test('with no completed period it is the default length, not "from history"', () => {
    expect(describeUsualPeriodLength([], null)).toBe('period ~5 days (default)');
    // An ongoing period has no length yet, so it does not count as history.
    expect(describeUsualPeriodLength([period('2026-12-18', null)], null)).toBe('period ~5 days (default)');
  });

  test('a manual override is labelled as set manually', () => {
    expect(describeUsualPeriodLength([period('2026-11-20', '2026-11-20')], 3)).toBe('period ~3 days (set manually)');
  });

  test('Home member cards use the same singular and plural wording', () => {
    expect([formatUsualPeriodLength(1), formatUsualPeriodLength(4)]).toEqual(['period ~1 day', 'period ~4 days']);
  });
});
