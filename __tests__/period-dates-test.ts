import {
  computePeriodLengthDays,
  formatPeriodDateRange,
  isValidIsoDate,
  shiftIsoDate,
  sortPeriodsNewestFirst,
  validatePeriodForm,
} from '@/periods/dates';
import type { Period } from '@/periods/types';

describe('period date helpers', () => {
  test('validates real calendar ISO dates and rejects impossible dates', () => {
    expect(isValidIsoDate('2026-12-09')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true); // leap year
    expect(isValidIsoDate('2026-02-29')).toBe(false); // non-leap year
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('12/09/2026')).toBe(false);
  });

  test('shifts ISO dates cleanly across month and year boundaries', () => {
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  test('computes inclusive period length and returns null for ongoing or invalid ranges', () => {
    expect(computePeriodLengthDays('2026-12-09', '2026-12-13')).toBe(5);
    expect(computePeriodLengthDays('2026-12-09', '2026-12-09')).toBe(1);
    expect(computePeriodLengthDays('2026-12-09', null)).toBeNull();
    expect(computePeriodLengthDays('2026-12-13', '2026-12-09')).toBeNull();
  });

  test('formats date ranges for ongoing, single-day, same-year, and cross-year periods', () => {
    expect(formatPeriodDateRange('2026-12-09', null)).toBe('Dec 9, 2026 – ongoing');
    expect(formatPeriodDateRange('2026-12-09', '2026-12-09')).toBe('Dec 9, 2026');
    expect(formatPeriodDateRange('2026-12-09', '2026-12-13')).toBe('Dec 9 – Dec 13, 2026');
    expect(formatPeriodDateRange('2026-12-30', '2027-01-03')).toBe('Dec 30, 2026 – Jan 3, 2027');
  });

  test('validates form input and rejects end dates before start date', () => {
    expect(
      validatePeriodForm({
        memberId: 'm-1',
        startDate: '2026-12-09',
        endDate: '2026-12-05',
        stillGoing: false,
      }),
    ).toEqual({ ok: false, error: 'End date cannot be before start date.' });

    expect(
      validatePeriodForm({
        memberId: 'm-1',
        startDate: '2026-12-09',
        endDate: '2026-12-05', // ignored when stillGoing is true
        stillGoing: true,
      }),
    ).toEqual({
      ok: true,
      value: { memberId: 'm-1', startDate: '2026-12-09', endDate: null },
    });

    expect(
      validatePeriodForm({
        memberId: 'm-1',
        startDate: '2026-12-09',
        endDate: '2026-12-13',
        stillGoing: false,
      }),
    ).toEqual({
      ok: true,
      value: { memberId: 'm-1', startDate: '2026-12-09', endDate: '2026-12-13' },
    });
  });

  test('sorts periods newest first by start_date then created_at', () => {
    const mk = (id: string, start_date: string, created_at: string): Period => ({
      id,
      member_id: 'm-1',
      start_date,
      end_date: null,
      note: null,
      logged_by_member_id: 'm-1',
      updated_by_member_id: 'm-1',
      created_at,
      updated_at: created_at,
    });

    const sorted = sortPeriodsNewestFirst([
      mk('p-old', '2026-10-01', '2026-10-01T08:00:00Z'),
      mk('p-same-1', '2026-12-01', '2026-12-01T08:00:00Z'),
      mk('p-same-2', '2026-12-01', '2026-12-01T10:00:00Z'),
    ]);

    expect(sorted.map((p) => p.id)).toEqual(['p-same-2', 'p-same-1', 'p-old']);
  });
});
