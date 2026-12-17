import {
  buildMonthGrid,
  describeMemberDayStatus,
  formatDayTitle,
  formatMonthTitle,
  getMemberDayStatus,
  monthOf,
  shiftMonth,
} from '@/calendar/month';
import type { Period } from '@/periods/types';
import type { Prediction } from '@/predictions/types';

function period(overrides: Partial<Period> & Pick<Period, 'id' | 'start_date'>): Period {
  return {
    member_id: 'm-1',
    end_date: null,
    note: null,
    logged_by_member_id: 'm-1',
    updated_by_member_id: 'm-1',
    created_at: `${overrides.start_date}T08:00:00Z`,
    updated_at: `${overrides.start_date}T08:00:00Z`,
    ...overrides,
  };
}

function prediction(
  overrides: Partial<Prediction> & Pick<Prediction, 'cycle_index' | 'predicted_start' | 'predicted_end'>,
): Prediction {
  return {
    id: `pred-${overrides.cycle_index}`,
    member_id: 'm-1',
    buffer_before_days: 1,
    buffer_after_days: 1,
    days_late: 0,
    confidence: null,
    predictor: 'fixed-cycle',
    predictor_version: 'v1',
    based_on_period_id: 'p-nov',
    computed_at: '2026-12-01T00:00:00Z',
    is_active: true,
    ...overrides,
  };
}

const NOV = period({ id: 'p-nov', start_date: '2026-11-14', end_date: '2026-11-18' });
const PREDS = [
  prediction({ cycle_index: 1, predicted_start: '2026-12-10', predicted_end: '2026-12-14' }),
  prediction({ cycle_index: 2, predicted_start: '2027-01-05', predicted_end: '2027-01-09' }),
];

function statusOn(date: string, periods: Period[] = [NOV], predictions: Prediction[] = PREDS, today = '2026-12-05') {
  return getMemberDayStatus({ periods, predictions, periodLengthOverride: null, date, today });
}

describe('buildMonthGrid', () => {
  test('starts on Sunday, pads with neighbouring days and fills whole weeks', () => {
    // December 2026 starts on a Tuesday and has 31 days.
    const grid = buildMonthGrid({ year: 2026, month: 12 });
    expect(grid).toHaveLength(35);
    expect(grid[0]).toEqual({ date: '2026-11-29', inMonth: false });
    expect(grid[2]).toEqual({ date: '2026-12-01', inMonth: true });
    expect(grid[32]).toEqual({ date: '2026-12-31', inMonth: true });
    expect(grid[34]).toEqual({ date: '2027-01-02', inMonth: false });
  });

  test('a month starting on Sunday has no leading padding', () => {
    // November 2026 starts on a Sunday.
    const grid = buildMonthGrid({ year: 2026, month: 11 });
    expect(grid[0]).toEqual({ date: '2026-11-01', inMonth: true });
    expect(grid.length % 7).toBe(0);
  });
});

describe('month navigation and titles', () => {
  test('shiftMonth wraps across years', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 5 }, 0)).toEqual({ year: 2026, month: 5 });
  });

  test('monthOf reads an ISO date', () => {
    expect(monthOf('2026-12-05')).toEqual({ year: 2026, month: 12 });
  });

  test('formats month and day titles', () => {
    expect(formatMonthTitle({ year: 2026, month: 12 })).toBe('December 2026');
    expect(formatDayTitle('2026-12-05')).toBe('Saturday, December 5');
  });
});

describe('getMemberDayStatus', () => {
  test('marks logged days with the day number', () => {
    expect(statusOn('2026-11-16')).toEqual({ kind: 'logged', period: NOV, dayNumber: 3, ongoing: false });
    expect(statusOn('2026-11-19')).toBeNull();
  });

  test('marks predicted days and buffer days around each estimate', () => {
    expect(statusOn('2026-12-10')).toEqual({ kind: 'predicted', start: '2026-12-10', end: '2026-12-14' });
    expect(statusOn('2026-12-14')).toEqual({ kind: 'predicted', start: '2026-12-10', end: '2026-12-14' });
    expect(statusOn('2026-12-09')).toEqual({ kind: 'buffer', start: '2026-12-10', end: '2026-12-14' });
    expect(statusOn('2026-12-15')).toEqual({ kind: 'buffer', start: '2026-12-10', end: '2026-12-14' });
    expect(statusOn('2026-12-16')).toBeNull();
    expect(statusOn('2027-01-07')).toEqual({ kind: 'predicted', start: '2027-01-05', end: '2027-01-09' });
  });

  test('honours wider buffers from the predictions table', () => {
    const wide = [
      prediction({
        cycle_index: 1,
        predicted_start: '2026-12-10',
        predicted_end: '2026-12-14',
        buffer_before_days: 2,
        buffer_after_days: 0,
      }),
    ];
    expect(statusOn('2026-12-08', [NOV], wide)?.kind).toBe('buffer');
    expect(statusOn('2026-12-15', [NOV], wide)).toBeNull();
  });

  test('ignores inactive, stale and orphaned predictions', () => {
    const inactive = [{ ...PREDS[0], is_active: false }];
    const stale = [{ ...PREDS[0], based_on_period_id: 'p-older' }];
    expect(statusOn('2026-12-10', [NOV], inactive)).toBeNull();
    expect(statusOn('2026-12-10', [NOV], stale)).toBeNull();
    expect(statusOn('2026-12-10', [], PREDS)).toBeNull();
  });

  test('an ongoing period is logged through today, then estimated to its usual length', () => {
    const ongoing = period({ id: 'p-dec', start_date: '2026-12-03' });
    const periods = [ongoing, NOV]; // newest first; NOV lasted 5 days
    expect(statusOn('2026-12-05', periods, [])).toEqual({
      kind: 'logged',
      period: ongoing,
      dayNumber: 3,
      ongoing: true,
    });
    expect(statusOn('2026-12-07', periods, [])).toEqual({
      kind: 'predicted',
      start: '2026-12-03',
      end: '2026-12-07',
    });
    expect(statusOn('2026-12-08', periods, [])).toBeNull();
  });

  test('an ongoing period running past its usual length stays logged up to today', () => {
    const ongoing = period({ id: 'p-dec', start_date: '2026-11-28' });
    expect(statusOn('2026-12-05', [ongoing, NOV], [])).toMatchObject({ kind: 'logged', dayNumber: 8 });
    expect(statusOn('2026-12-06', [ongoing, NOV], [])).toBeNull();
  });

  test('logged days win over estimates on the same day', () => {
    const early = period({ id: 'p-dec', start_date: '2026-12-09', end_date: '2026-12-12' });
    const preds = [{ ...PREDS[0], based_on_period_id: null }];
    expect(statusOn('2026-12-10', [early, NOV], preds, '2026-12-13')?.kind).toBe('logged');
  });
});

describe('describeMemberDayStatus', () => {
  test('uses the prototype wording and labels estimates', () => {
    expect(describeMemberDayStatus(null)).toBe('No period');
    expect(describeMemberDayStatus({ kind: 'logged', period: NOV, dayNumber: 2, ongoing: false })).toBe(
      'Logged period · day 2',
    );
    expect(
      describeMemberDayStatus({ kind: 'logged', period: NOV, dayNumber: 2, ongoing: true }),
    ).toBe('Logged period · day 2 (ongoing)');
    expect(describeMemberDayStatus({ kind: 'predicted', start: '2026-12-10', end: '2026-12-14' })).toBe(
      'Estimated period (Dec 10–14)',
    );
    expect(describeMemberDayStatus({ kind: 'predicted', start: '2026-12-30', end: '2027-01-03' })).toBe(
      'Estimated period (Dec 30–Jan 3)',
    );
    expect(describeMemberDayStatus({ kind: 'buffer', start: '2026-12-10', end: '2026-12-14' })).toBe(
      'Buffer day next to an estimate',
    );
  });
});
