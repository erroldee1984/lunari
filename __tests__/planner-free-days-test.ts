import { buildDaysOffIndex } from '@/calendar/days-off';
import type { Member } from '@/household/types';
import type { Period } from '@/periods/types';
import { findFreeDays } from '@/planner/free-days';
import type { Prediction } from '@/predictions/types';

function member(id: string): Member {
  return {
    id,
    household_id: 'h-1',
    auth_user_id: `u-${id}`,
    display_name: id,
    color: 'berry',
    cycle_length: 26,
    role: 'member' as const,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-01T00:00:00Z',
  };
}

const LYN = member('m-lyn');
const DANI = member('m-dani');

const LYN_PERIOD: Period = {
  id: 'p-lyn',
  member_id: 'm-lyn',
  start_date: '2026-11-14',
  end_date: '2026-11-18',
  note: null,
  logged_by_member_id: 'm-lyn',
  updated_by_member_id: 'm-lyn',
  created_at: '',
  updated_at: '',
};

// Lyn: estimate Dec 19–23, buffer Dec 18 and Dec 24.
const LYN_PREDICTION: Prediction = {
  id: 'pred-lyn',
  member_id: 'm-lyn',
  cycle_index: 1,
  predicted_start: '2026-12-19',
  predicted_end: '2026-12-23',
  buffer_before_days: 1,
  buffer_after_days: 1,
  days_late: 0,
  confidence: null,
  predictor: 'fixed-cycle',
  predictor_version: 'v1',
  based_on_period_id: 'p-lyn',
  computed_at: '',
  is_active: true,
};

const DAYS_OFF = buildDaysOffIndex(
  [{ country: 'PH', date: '2026-12-25', name: 'Christmas Day', source: 'nager.date', imported_at: '' }],
  [
    {
      id: 'c-1',
      household_id: 'h-1',
      date: '2026-12-22',
      label: 'School break',
      added_by_member_id: null,
      created_at: '',
    },
  ],
  new Map(),
);

// Four stored cycles, as the Predictor writes: estimates start Dec 19, Jan 14, Feb 9, Mar 7.
const LYN_CYCLES: Prediction[] = [0, 1, 2, 3].map((k) => ({
  ...LYN_PREDICTION,
  id: `pred-lyn-${k + 1}`,
  cycle_index: k + 1,
  predicted_start: ['2026-12-19', '2027-01-14', '2027-02-09', '2027-03-07'][k],
  predicted_end: ['2026-12-23', '2027-01-18', '2027-02-13', '2027-03-11'][k],
}));

function run(
  included: Member[],
  overrides: Partial<Parameters<typeof findFreeDays>[0]> = {},
  lynPredictions: Prediction[] = LYN_CYCLES,
) {
  return findFreeDays({
    today: '2026-12-17', // Thursday
    includedMembers: included,
    periodsByMember: new Map([['m-lyn', [LYN_PERIOD]]]),
    predictionsByMember: new Map([['m-lyn', lynPredictions]]),
    daysOff: DAYS_OFF,
    ...overrides,
  });
}

describe('findFreeDays', () => {
  test('lists the next 8 off days from today on which every included member is free', () => {
    // Worked by hand from the calendar: Dec 19/20 (weekend) are Lyn's estimate,
    // Dec 22 (custom) is Lyn's estimate, Dec 25 Christmas is free, Dec 26/27 weekend free, ...
    const result = run([LYN, DANI]);
    expect(result.map((r) => r.date)).toEqual([
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2027-01-02',
      '2027-01-03',
      '2027-01-09',
      '2027-01-10',
      '2027-01-23', // Jan 16/17 fall in Lyn's second estimate (Jan 14–18)
    ]);
    expect(result[0].label).toBe('Christmas Day');
    expect(result[1].label).toBe('Weekend');
  });

  test('only the selected members count', () => {
    const result = run([DANI]);
    expect(result.slice(0, 4).map((r) => r.date)).toEqual(['2026-12-19', '2026-12-20', '2026-12-22', '2026-12-25']);
    expect(result[2].label).toBe('School break');
  });

  test('flags when the next day is free too', () => {
    const result = run([LYN, DANI]);
    expect(result[0].nextDayFreeToo).toBe(true); // Fri Dec 25 -> Sat Dec 26
    expect(result[1].nextDayFreeToo).toBe(true); // Sat -> Sun
    expect(result[2].nextDayFreeToo).toBe(false); // Sun Dec 27 -> Mon Dec 28 is a workday
  });

  test('includes today when it is a free day', () => {
    expect(run([DANI], { today: '2026-12-19' })[0].date).toBe('2026-12-19');
  });

  test('looks no further than about 4 months (120 days) ahead', () => {
    // Everyone blocked every day except one free day just past the horizon.
    const blocked = findFreeDays({
      today: '2026-12-17',
      includedMembers: [DANI],
      periodsByMember: new Map([
        [
          'm-dani',
          [{ ...LYN_PERIOD, id: 'p-dani', member_id: 'm-dani', start_date: '2026-12-01', end_date: '2027-04-15' }],
        ],
      ]),
      predictionsByMember: new Map(),
      daysOff: DAYS_OFF,
    });
    // Apr 16 is past the 120-day window that ends Apr 15.
    expect(blocked).toEqual([]);
  });

  test('returns nothing when no member is selected', () => {
    expect(run([])).toEqual([]);
  });
});

describe('estimate coverage', () => {
  test('never lists a day past the end of an included member’s stored estimates', () => {
    // Only one stored cycle for Lyn: estimate Dec 19–23, buffer to Dec 24. Past that,
    // Lyn's next period is unknown, so no day can be called free for her.
    const result = run([LYN, DANI], {}, [LYN_PREDICTION]);
    expect(result.map((r) => r.date)).toEqual([]);
    // Dani alone has no logged history, so nothing limits her.
    expect(run([DANI], {}, [LYN_PREDICTION]).length).toBe(8);
  });

  test('stops after the last stored cycle plus its buffer', () => {
    // Lyn's last stored estimate is Mar 7–11 with a buffer to Mar 12 (Friday), so the
    // search ends there: Mar 13/14 are past her coverage even though they are a weekend.
    // Feb 14 is her buffer day and Mar 6 the buffer before her Mar 7 estimate.
    const result = findFreeDays({
      today: '2027-02-20',
      includedMembers: [LYN],
      periodsByMember: new Map([['m-lyn', [LYN_PERIOD]]]),
      predictionsByMember: new Map([['m-lyn', LYN_CYCLES]]),
      daysOff: DAYS_OFF,
    });
    expect(result.map((r) => r.date)).toEqual(['2027-02-20', '2027-02-21', '2027-02-27', '2027-02-28']);
  });
});
