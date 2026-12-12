import {
  DEFAULT_PERIOD_LENGTH,
  learnPeriodLength,
  predict,
  PREDICTOR_NAME,
  PREDICTOR_VERSION,
} from '@/predictor/fixed-cycle-v1';

describe('Predictor v1 (fixed-cycle)', () => {
  test('returns empty array when member has no logged periods', () => {
    expect(
      predict({ id: 'm-1' }, [], { cycleLength: 26, today: '2026-12-05' }),
    ).toEqual([]);
  });

  test('computes next 4 cycles using 26-day default cycle, default 5-day length, and 1 buffer day each side', () => {
    // Worked by hand:
    // Last start: 2026-11-14 (ongoing -> no completed periods -> default length 5)
    // Cycle 1: 2026-11-14 + 26 days = 2026-12-10; end = 2026-12-10 + 4 = 2026-12-14
    // Cycle 2: 2026-12-10 + 26 days = 2027-01-05; end = 2027-01-09
    // Cycle 3: 2027-01-05 + 26 days = 2027-01-31; end = 2027-02-04
    // Cycle 4: 2027-01-31 + 26 days = 2027-02-26; end = 2027-03-02
    const result = predict(
      { id: 'm-1' },
      [{ id: 'p-1', start_date: '2026-11-14', end_date: null }],
      { cycleLength: 26, today: '2026-12-05' },
    );

    expect(result).toHaveLength(4);
    expect(result.map((r) => [r.cycle_index, r.predicted_start, r.predicted_end, r.days_late])).toEqual([
      [1, '2026-12-10', '2026-12-14', 0],
      [2, '2027-01-05', '2027-01-09', 0],
      [3, '2027-01-31', '2027-02-04', 0],
      [4, '2027-02-26', '2027-03-02', 0],
    ]);

    for (const row of result) {
      expect(row.buffer_before_days).toBe(1);
      expect(row.buffer_after_days).toBe(1);
      expect(row.confidence).toBeNull();
      expect(row.predictor).toBe(PREDICTOR_NAME);
      expect(row.predictor_version).toBe(PREDICTOR_VERSION);
      expect(row.based_on_period_id).toBe('p-1');
    }
  });

  test('learns rounded mean period length from completed periods and ignores ongoing periods in the mean', () => {
    // Completed periods: 4 days (Oct 11-14) and 5 days (Nov 8-12) -> mean 4.5 -> rounds to 5
    // Ongoing period (Dec 4 - null) is ignored in the mean but is the latest start for predicting.
    expect(
      learnPeriodLength([
        { id: 'p-1', start_date: '2026-10-11', end_date: '2026-10-14' }, // 4 days
        { id: 'p-2', start_date: '2026-11-08', end_date: '2026-11-12' }, // 5 days
        { id: 'p-3', start_date: '2026-12-04', end_date: null }, // ongoing
      ]),
    ).toBe(5);

    // Completed periods: 3 days and 4 days -> mean 3.5 -> rounds to 4; ongoing ignored
    expect(
      learnPeriodLength([
        { id: 'p-1', start_date: '2026-10-01', end_date: '2026-10-03' }, // 3 days
        { id: 'p-2', start_date: '2026-10-29', end_date: '2026-11-01' }, // 4 days
      ]),
    ).toBe(4);

    // Only ongoing periods -> falls back to default 5
    expect(
      learnPeriodLength([{ id: 'p-1', start_date: '2026-12-03', end_date: null }]),
    ).toBe(DEFAULT_PERIOD_LENGTH);

    // Explicit override takes precedence
    expect(
      learnPeriodLength([{ id: 'p-1', start_date: '2026-10-01', end_date: '2026-10-03' }], 6),
    ).toBe(6);
  });

  test('applies custom per-member cycle length and learned 4-day period length', () => {
    // Last start: 2026-11-08, cycle 28, learned length 4 (Oct 11-14 = 4d, Nov 8-11 = 4d)
    // Cycle 1: 2026-11-08 + 28 = 2026-12-06; end = 2026-12-09
    // Cycle 2: 2026-12-06 + 28 = 2027-01-03; end = 2027-01-06
    const result = predict(
      { id: 'm-dani' },
      [
        { id: 'p-1', start_date: '2026-10-11', end_date: '2026-10-14' },
        { id: 'p-2', start_date: '2026-11-08', end_date: '2026-11-11' },
      ],
      { cycleLength: 28, today: '2026-12-05' },
    );

    expect(result[0]).toMatchObject({
      cycle_index: 1,
      predicted_start: '2026-12-06',
      predicted_end: '2026-12-09',
      days_late: 0,
      based_on_period_id: 'p-2',
    });
    expect(result[1]).toMatchObject({
      cycle_index: 2,
      predicted_start: '2027-01-03',
      predicted_end: '2027-01-06',
      days_late: 0,
    });
  });

  test('holds overdue estimate at today and reports days_late on cycle 1 only', () => {
    // Last start: 2026-11-01, cycle 26 -> expected start 2026-11-27
    // Today is 2026-12-01 -> 4 days late -> held at 2026-12-01 (end 2026-12-05)
    // Next cycle repeats from held start: 2026-12-01 + 26 = 2026-12-27 (days_late = 0)
    const result = predict(
      { id: 'm-1' },
      [{ id: 'p-1', start_date: '2026-11-01', end_date: '2026-11-05' }],
      { cycleLength: 26, today: '2026-12-01' },
    );

    expect(result[0]).toMatchObject({
      cycle_index: 1,
      predicted_start: '2026-12-01',
      predicted_end: '2026-12-05',
      days_late: 4,
    });
    expect(result[1]).toMatchObject({
      cycle_index: 2,
      predicted_start: '2026-12-27',
      predicted_end: '2026-12-31',
      days_late: 0,
    });
  });
});
