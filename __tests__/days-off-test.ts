import { buildDaysOffIndex, getOffDay, isFreeDay } from '@/calendar/days-off';
import type { MemberDayStatus } from '@/calendar/month';
import type { CustomDayOff, Holiday } from '@/days-off/types';

function holiday(date: string, name: string): Holiday {
  return { country: 'PH', date, name, source: 'nager.date', imported_at: '2026-12-01T00:00:00Z' };
}

function custom(date: string, label: string, addedBy: string | null = 'm-lyn'): CustomDayOff {
  return {
    id: `c-${date}-${label}`,
    household_id: 'h-1',
    date,
    label,
    added_by_member_id: addedBy,
    created_at: '2026-12-01T00:00:00Z',
  };
}

const NAMES = new Map([['m-lyn', 'Lyn']]);

const INDEX = buildDaysOffIndex(
  [
    holiday('2026-12-25', 'Christmas Day'),
    holiday('2026-12-30', 'Rizal Day'),
    holiday('2026-12-30', 'Second holiday same day'),
    holiday('2026-12-26', 'Weekend holiday'),
  ],
  [custom('2026-12-22', 'School break'), custom('2026-12-25', 'Family day', null)],
  NAMES,
);

describe('getOffDay', () => {
  test('ordinary weekdays are not days off', () => {
    // 2026-12-21 is a Monday.
    expect(getOffDay('2026-12-21', INDEX)).toBeNull();
  });

  test('weekends are days off', () => {
    // 2026-12-19 is a Saturday, 2026-12-20 a Sunday.
    expect(getOffDay('2026-12-19', INDEX)).toEqual({
      weekend: true,
      holidays: [],
      customDays: [],
      names: [],
      label: 'Weekend',
    });
    expect(getOffDay('2026-12-20', INDEX)?.label).toBe('Weekend');
  });

  test('holidays are days off and named, several on one day joined', () => {
    // 2026-12-30 is a Wednesday.
    expect(getOffDay('2026-12-30', INDEX)).toEqual({
      weekend: false,
      holidays: ['Rizal Day', 'Second holiday same day'],
      customDays: [],
      names: ['Rizal Day', 'Second holiday same day'],
      label: 'Rizal Day · Second holiday same day',
    });
  });

  test('custom days off are days off, labelled with who added them', () => {
    expect(getOffDay('2026-12-22', INDEX)).toMatchObject({
      weekend: false,
      holidays: [],
      names: ['School break'],
      label: 'School break (added by Lyn)',
    });
  });

  test('a holiday on a weekend keeps its name, and holidays come before custom labels', () => {
    expect(getOffDay('2026-12-26', INDEX)).toMatchObject({ weekend: true, label: 'Weekend holiday' });
    expect(getOffDay('2026-12-25', INDEX)).toMatchObject({
      names: ['Christmas Day', 'Family day'],
      label: 'Christmas Day · Family day',
    });
  });
});

describe('isFreeDay', () => {
  const none: MemberDayStatus = null;
  const buffer: MemberDayStatus = { kind: 'buffer', start: '2026-12-23', end: '2026-12-27' };
  const predicted: MemberDayStatus = { kind: 'predicted', start: '2026-12-20', end: '2026-12-24' };

  test('an off day with nothing for every included member is free', () => {
    expect(isFreeDay(getOffDay('2026-12-19', INDEX), [none, none, none])).toBe(true);
  });

  test('a day that is not off is never free, even if nobody has a period', () => {
    expect(isFreeDay(getOffDay('2026-12-21', INDEX), [none, none])).toBe(false);
  });

  test('any logged, predicted or buffer day for an included member blocks the day', () => {
    const off = getOffDay('2026-12-25', INDEX);
    expect(isFreeDay(off, [none, buffer])).toBe(false);
    expect(isFreeDay(off, [predicted, none])).toBe(false);
    expect(
      isFreeDay(off, [
        none,
        {
          kind: 'logged',
          period: {
            id: 'p',
            member_id: 'm',
            start_date: '2026-12-24',
            end_date: '2026-12-26',
            note: null,
            logged_by_member_id: null,
            updated_by_member_id: null,
            created_at: '',
            updated_at: '',
          },
          dayNumber: 2,
          ongoing: false,
        },
      ]),
    ).toBe(false);
  });

  test('with no included members an off day is free', () => {
    expect(isFreeDay(getOffDay('2026-12-19', INDEX), [])).toBe(true);
  });
});
