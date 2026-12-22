import { buildDaysOffIndex } from '@/calendar/days-off';
import type { Member } from '@/household/types';
import type { Period } from '@/periods/types';
import {
  describeConflict,
  describeWindowScore,
  rankVacationWindows,
  type VacationResult,
  type VacationWindow,
} from '@/planner/vacation';
import type { Prediction } from '@/predictions/types';

// Hand-built scenarios for docs/lunari-design.md Q12. Expected orders are worked out by
// hand from the Q12 rules (score = 1 per period day + 0.5 per buffer day, then most
// weekend/holiday days, then earliest start; top 5 with starts at least 2 days apart).
// December 2026: Thu 17, Sat 19 / Sun 20, Sat 26 / Sun 27; Christmas Fri Dec 25 is a
// public holiday and Tue Dec 22 a custom day off.

function member(id: string, name: string): Member {
  return {
    id,
    household_id: 'h-1',
    auth_user_id: `u-${id}`,
    display_name: name,
    color: 'berry',
    cycle_length: 26,
    role: 'member' as const,
    period_length_override: null,
    reminder_time: '08:00',
    timezone: 'Asia/Manila',
    created_at: '2026-12-01T00:00:00Z',
  };
}

const LYN = member('m-lyn', 'Lyn');
const DANI = member('m-dani', 'Dani');

function period(id: string, memberId: string, start: string, end: string): Period {
  return {
    id,
    member_id: memberId,
    start_date: start,
    end_date: end,
    note: null,
    logged_by_member_id: memberId,
    updated_by_member_id: memberId,
    created_at: '',
    updated_at: '',
  };
}

function prediction(
  memberId: string,
  basedOn: string,
  cycle: number,
  start: string,
  end: string,
  buffer: number,
): Prediction {
  return {
    id: `pred-${memberId}-${cycle}`,
    member_id: memberId,
    cycle_index: cycle,
    predicted_start: start,
    predicted_end: end,
    buffer_before_days: buffer,
    buffer_after_days: buffer,
    days_late: 0,
    confidence: null,
    predictor: 'fixed-cycle',
    predictor_version: 'v1',
    based_on_period_id: basedOn,
    computed_at: '',
    is_active: true,
  };
}

// Lyn: logged Nov 14–18; estimates Dec 19–23, Jan 14–18, Feb 9–13, Mar 7–11, each with a
// 1-day buffer on both sides, so her estimates cover up to Fri Mar 12.
const LYN_PERIOD = period('p-lyn', 'm-lyn', '2026-11-14', '2026-11-18');
const LYN_CYCLES = [
  ['2026-12-19', '2026-12-23'],
  ['2027-01-14', '2027-01-18'],
  ['2027-02-09', '2027-02-13'],
  ['2027-03-07', '2027-03-11'],
].map(([start, end], k) => prediction('m-lyn', 'p-lyn', k + 1, start, end, 1));

// Dani: estimates Dec 26–28 and Jan 21–23, no buffer.
const DANI_PERIOD = period('p-dani', 'm-dani', '2026-11-30', '2026-12-02');
const DANI_CYCLES = [
  prediction('m-dani', 'p-dani', 1, '2026-12-26', '2026-12-28', 0),
  prediction('m-dani', 'p-dani', 2, '2027-01-21', '2027-01-23', 0),
];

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

function rank(params: {
  from: string;
  to: string;
  length: number;
  included?: Member[];
  today?: string;
  lynPredictions?: Prediction[];
}): VacationResult {
  return rankVacationWindows({
    today: params.today ?? '2026-12-17',
    from: params.from,
    to: params.to,
    tripLength: params.length,
    includedMembers: params.included ?? [LYN],
    periodsByMember: new Map([
      ['m-lyn', [LYN_PERIOD]],
      ['m-dani', [DANI_PERIOD]],
    ]),
    predictionsByMember: new Map([
      ['m-lyn', params.lynPredictions ?? LYN_CYCLES],
      ['m-dani', DANI_CYCLES],
    ]),
    daysOff: DAYS_OFF,
  });
}

function windowsOf(result: VacationResult): VacationWindow[] {
  if (result.status !== 'ok') throw new Error(`expected windows, got ${result.status}`);
  return result.windows;
}

const starts = (result: VacationResult) => windowsOf(result).map((w) => w.start);
const names = new Map([
  ['m-lyn', 'Lyn'],
  ['m-dani', 'Dani'],
]);

describe('rankVacationWindows', () => {
  test('ties on score go to the window with more days off, then the earliest, with starts 2+ days apart', () => {
    // Every 3-day window in Dec 25–31 is free for Lyn. Days off: Dec 25 (holiday), 26, 27.
    // By days off: 25 (3), 26 (2), 27 (1), 28 (0), 29 (0). Dec 26 and 28 start within a
    // day of a better pick, so they are dropped for variety.
    const result = rank({ from: '2026-12-25', to: '2026-12-31', length: 3 });
    expect(starts(result)).toEqual(['2026-12-25', '2026-12-27', '2026-12-29']);
    const [first, second, third] = windowsOf(result);
    expect(first).toMatchObject({ end: '2026-12-27', score: 0, offDays: 3, leaveDays: 0, conflicts: [] });
    expect(second).toMatchObject({ offDays: 1, leaveDays: 2 });
    expect(third).toMatchObject({ offDays: 0, leaveDays: 3 });
  });

  test('ranks by fewest period days, with buffer days counting half, and keeps the best 5', () => {
    // Lyn on Dec 17–28: buffer 18, estimate 19–23, buffer 24. 2-day windows:
    // score 0: 25 (2 off), 26 (2 off), 27 (1 off); 0.5: 24 (1 off), 17 (0 off);
    // 1.5: 18 (1 off), 23 (0 off); 2: 19 (2 off), 20, 21, 22.
    // Picking in that order with starts 2+ days apart: 25, 27, 17, 23, 19.
    const result = rank({ from: '2026-12-17', to: '2026-12-28', length: 2 });
    const windows = windowsOf(result);
    expect(windows.map((w) => w.start)).toEqual(['2026-12-25', '2026-12-27', '2026-12-17', '2026-12-23', '2026-12-19']);
    expect(windows.map((w) => w.score)).toEqual([0, 0, 0.5, 1.5, 2]);
    expect(windows[2]).toMatchObject({ periodDays: 0, bufferDays: 1 });
    expect(windows[3]).toMatchObject({ periodDays: 1, bufferDays: 1 });
    expect(windows[4]).toMatchObject({ periodDays: 2, bufferDays: 0, offDays: 2 });
  });

  test('still shows the best windows when no window is clash-free', () => {
    // Dec 19–23 is all estimate: every 2-day window scores 2.
    const windows = windowsOf(rank({ from: '2026-12-19', to: '2026-12-23', length: 2 }));
    expect(windows.map((w) => w.start)).toEqual(['2026-12-19', '2026-12-21']);
    expect(windows.every((w) => w.score === 2)).toBe(true);
  });

  test('adds up period and buffer days across every included member', () => {
    // Lyn's buffer is Dec 24; Dani's estimate is Dec 26–28.
    // 2-day windows in Dec 24–29: 24 (0.5), 25 (1, 2 off), 28 (1, 0 off), 26 (2, 2 off), 27 (2, 1 off).
    const result = rank({ from: '2026-12-24', to: '2026-12-29', length: 2, included: [LYN, DANI] });
    const windows = windowsOf(result);
    expect(windows.map((w) => w.start)).toEqual(['2026-12-24', '2026-12-28', '2026-12-26']);
    expect(windows[2].conflicts).toEqual([{ memberId: 'm-dani', dates: ['2026-12-26', '2026-12-27'], kind: 'estimated' }]);

    // Leave Dani out and the Christmas weekend is clash-free.
    expect(windowsOf(rank({ from: '2026-12-24', to: '2026-12-29', length: 2 }))[0].start).toBe('2026-12-25');
  });

  test('names each clash by member, date and kind', () => {
    const windows = windowsOf(rank({ from: '2026-12-17', to: '2026-12-28', length: 2 }));
    const at = (start: string) => windows.find((w) => w.start === start)!;
    expect(at('2026-12-17').conflicts.map((c) => describeConflict(c, names))).toEqual(['Lyn: Dec 18 · buffer only']);
    // An estimate next to its buffer day is an estimated period.
    expect(at('2026-12-23').conflicts.map((c) => describeConflict(c, names))).toEqual([
      'Lyn: Dec 23, Dec 24 · estimated period',
    ]);

    const logged = windowsOf(rank({ today: '2026-11-10', from: '2026-11-14', to: '2026-11-15', length: 2 }));
    expect(logged[0].conflicts.map((c) => describeConflict(c, names))).toEqual([
      'Lyn: Nov 14, Nov 15 · logged period',
    ]);
  });

  test('never starts before today', () => {
    expect(starts(rank({ from: '2026-12-01', to: '2026-12-19', length: 3 }))).toContain('2026-12-17');
    expect(starts(rank({ from: '2026-12-01', to: '2026-12-19', length: 3 })).every((s) => s >= '2026-12-17')).toBe(
      true,
    );
  });

  test('only scores windows inside the stored estimates and says where they stop', () => {
    const result = rank({ from: '2027-03-01', to: '2027-06-30', length: 3 });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.estimatesEnd).toBe('2027-03-12');
    expect(result.windows.every((w) => w.end <= '2027-03-12')).toBe(true);
    // A range fully inside the estimates is not cut short.
    const inside = rank({ from: '2026-12-25', to: '2026-12-31', length: 3 });
    expect(inside.status === 'ok' && inside.estimatesEnd).toBeNull();
  });

  test('explains why there are no windows', () => {
    expect(rank({ from: '2026-12-20', to: '2026-12-22', length: 4 }).status).toBe('range-too-short');
    expect(rank({ from: '2026-12-22', to: '2026-12-20', length: 1 }).status).toBe('range-too-short');
    expect(rank({ from: '2026-12-01', to: '2026-12-10', length: 2 }).status).toBe('range-in-past');
    // 20 days long, but only Dec 17–20 is left from today.
    expect(rank({ from: '2026-12-01', to: '2026-12-20', length: 5 }).status).toBe('too-few-days-left');
    expect(rank({ from: '2027-04-01', to: '2027-04-30', length: 3 })).toEqual({
      status: 'beyond-estimates',
      estimatesEnd: '2027-03-12',
    });
    expect(rank({ from: '2026-12-17', to: '2028-01-31', length: 3 }).status).toBe('range-too-long');
    expect(rank({ from: '2026-12-1', to: '2026-12-31', length: 3 }).status).toBe('invalid-dates');
    expect(rank({ from: '2026-12-17', to: '2026-12-31', length: 3, included: [] }).status).toBe('nobody');
  });
});

describe('describeWindowScore', () => {
  test('summarises a window as in the prototype', () => {
    const windows = windowsOf(rank({ from: '2026-12-17', to: '2026-12-28', length: 2 }));
    expect(windows.map(describeWindowScore)).toEqual([
      'Everyone free',
      'Everyone free',
      '1 buffer day',
      '1 period day + 1 buffer',
      '2 period days',
    ]);
  });
});
