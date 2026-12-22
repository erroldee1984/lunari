import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { dayParts, formatShortDayTitle } from '@/calendar/month';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { useDaysOffIndex } from '@/days-off/use-days-off-index';
import { groupByMember } from '@/household/group-by-member';
import { trackedMembers } from '@/household/roles';
import { plural } from '@/lib/plural';
import { getTodayIsoDate, shiftIsoDate } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { findFreeDays } from '@/planner/free-days';
import {
  describeConflictDays,
  describeWindowScore,
  rankVacationWindows,
  TRIP_LENGTH_MAX,
  TRIP_LENGTH_MIN,
  type VacationResult,
} from '@/planner/vacation';
import { usePredictions } from '@/predictions/predictions-context';
import { useShellLayout } from '@/shell/use-shell-layout';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

const QUICK_PICKS = ['Swimming', 'Beach day', 'Hiking', 'Vacation'] as const;

type Mode = 'free' | 'vacation';

/** The vacation finder starts on the next 6 weeks and a 4-day trip, as in the prototype. */
const DEFAULT_RANGE_DAYS = 42;
const DEFAULT_TRIP_LENGTH = 4;


export default function PlannerScreen() {
  const { members: people } = useAuth();
  // Planners aren't tracked, so a Plan can't include them.
  const members = useMemo(() => trackedMembers(people), [people]);
  const { periods } = usePeriods();
  const { predictions } = usePredictions();
  const daysOff = useDaysOffIndex();
  const desktop = useShellLayout() === 'desktop';
  const today = getTodayIsoDate();

  const [planName, setPlanName] = useState<string>(QUICK_PICKS[0]);
  // Members left out of the Plan; everyone is coming by default (Q11).
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [mode, setMode] = useState<Mode>('free');
  const [vacationFrom, setVacationFrom] = useState(today);
  const [vacationTo, setVacationTo] = useState(() => shiftIsoDate(today, DEFAULT_RANGE_DAYS - 1));
  const [tripLength, setTripLength] = useState(DEFAULT_TRIP_LENGTH);

  const includedMembers = useMemo(() => members.filter((m) => !excludedIds.has(m.id)), [members, excludedIds]);
  const periodsByMember = useMemo(() => groupByMember(periods), [periods]);
  const predictionsByMember = useMemo(() => groupByMember(predictions), [predictions]);

  const freeDays = useMemo(
    () => findFreeDays({ today, includedMembers, periodsByMember, predictionsByMember, daysOff }),
    [today, includedMembers, periodsByMember, predictionsByMember, daysOff],
  );

  const vacation = useMemo(
    () =>
      rankVacationWindows({
        today,
        from: vacationFrom,
        to: vacationTo,
        tripLength,
        includedMembers,
        periodsByMember,
        predictionsByMember,
        daysOff,
      }),
    [today, vacationFrom, vacationTo, tripLength, includedMembers, periodsByMember, predictionsByMember, daysOff],
  );
  const memberNames = useMemo(() => new Map(members.map((m) => [m.id, m.display_name])), [members]);
  const memberColors = useMemo(() => new Map(members.map((m) => [m.id, getMemberColorHex(m.color)])), [members]);

  const whoFree =
    includedMembers.length === members.length ? 'Everyone' : includedMembers.map((m) => m.display_name).join(', ');

  const toggleMember = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const planCard = (
    <View style={styles.card}>
      <Text style={styles.label}>Plan</Text>
      <TextInput
        accessibilityLabel="Plan name"
        maxLength={60}
        onChangeText={setPlanName}
        placeholder="Swimming, a trip…"
        placeholderTextColor={colors.plumSoft}
        style={styles.input}
        value={planName}
      />
      <View style={styles.chips}>
        {QUICK_PICKS.map((pick) => {
          const selected = planName === pick;
          return (
            <Pressable
              key={pick}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setPlanName(pick)}
              style={[styles.chip, selected && styles.chipOn]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextOn]}>{pick}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, styles.labelSpaced]}>Who&apos;s coming</Text>
      <View style={styles.chips}>
        {members.map((m) => {
          const checked = !excludedIds.has(m.id);
          return (
            <Pressable
              key={m.id}
              accessibilityLabel={m.display_name}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() => toggleMember(m.id)}
              style={[styles.chip, checked && styles.chipOn]}
            >
              <View
                style={[
                  styles.chipDot,
                  { backgroundColor: getMemberColorHex(m.color) },
                  checked && styles.chipDotOn,
                ]}
              />
              <Text style={[styles.chipText, checked && styles.chipTextOn]}>{m.display_name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>A day counts only if everyone coming is free: no period, estimate or buffer day.</Text>
    </View>
  );

  const results = (
    <View style={styles.results}>
      <View style={styles.seg}>
        {(
          [
            ['free', 'Free days'],
            ['vacation', 'Vacation finder'],
          ] as const
        ).map(([key, label]) => {
          const on = mode === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setMode(key)}
              style={[styles.segButton, on && styles.segButtonOn]}
            >
              <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {includedMembers.length === 0 ? (
        <Text style={styles.empty}>Pick at least one person.</Text>
      ) : mode === 'vacation' ? (
        <>
          <View style={styles.card}>
            <View style={styles.dateRow}>
              <DateField
                accessibilityLabel="Vacation from"
                label="From"
                onChange={setVacationFrom}
                today={today}
                value={vacationFrom}
              />
              <DateField
                accessibilityLabel="Vacation to"
                label="To"
                onChange={setVacationTo}
                today={today}
                value={vacationTo}
              />
            </View>
            <Text style={[styles.label, styles.labelSpaced]}>Trip length</Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityLabel="Shorter trip"
                accessibilityRole="button"
                accessibilityState={{ disabled: tripLength <= TRIP_LENGTH_MIN }}
                disabled={tripLength <= TRIP_LENGTH_MIN}
                onPress={() => setTripLength((n) => Math.max(TRIP_LENGTH_MIN, n - 1))}
                style={[styles.stepperButton, tripLength <= TRIP_LENGTH_MIN && styles.stepperButtonDisabled]}
              >
                <Text style={styles.stepperButtonText}>−</Text>
              </Pressable>
              <Text testID="planner-trip-length" style={styles.stepperValue}>
                {plural(tripLength, 'day')}
              </Text>
              <Pressable
                accessibilityLabel="Longer trip"
                accessibilityRole="button"
                accessibilityState={{ disabled: tripLength >= TRIP_LENGTH_MAX }}
                disabled={tripLength >= TRIP_LENGTH_MAX}
                onPress={() => setTripLength((n) => Math.min(TRIP_LENGTH_MAX, n + 1))}
                style={[styles.stepperButton, tripLength >= TRIP_LENGTH_MAX && styles.stepperButtonDisabled]}
              >
                <Text style={styles.stepperButtonText}>+</Text>
              </Pressable>
            </View>
          </View>

          {vacation.status === 'ok' ? (
            <>
              <Text style={styles.heading}>Best windows</Text>
              <View testID="planner-vacation-windows" style={styles.list}>
                {vacation.windows.map((w, i) => {
                  const clashFree = w.conflicts.length === 0;
                  return (
                    <View key={w.start} testID={`planner-window-${w.start}`} style={styles.card}>
                      <View style={styles.windowTop}>
                        <Text style={styles.rank}>#{i + 1}</Text>
                        <Text style={styles.windowRange}>
                          {formatShortDayTitle(w.start)} – {formatShortDayTitle(w.end)}
                        </Text>
                      </View>
                      <View style={styles.badges}>
                        <Text style={[styles.badge, clashFree ? styles.badgeGood : styles.badgeWarn]}>
                          {describeWindowScore(w)}
                        </Text>
                        <Text style={styles.badge}>{plural(w.offDays, 'weekend/holiday day')}</Text>
                        <Text style={styles.badge}>{plural(w.leaveDays, 'leave day')} needed</Text>
                      </View>
                      {clashFree ? (
                        <Text style={styles.conflict}>No conflicts.</Text>
                      ) : (
                        w.conflicts.map((c) => (
                          <View key={c.memberId} style={styles.conflictRow}>
                            <View style={[styles.conflictDot, { backgroundColor: memberColors.get(c.memberId) }]} />
                            <Text style={styles.conflict}>
                              <Text style={styles.conflictName}>{memberNames.get(c.memberId) ?? 'Someone'}</Text>:{' '}
                              {describeConflictDays(c)}
                            </Text>
                          </View>
                        ))
                      )}
                    </View>
                  );
                })}
              </View>
              <Text style={styles.hint}>
                Ranked by fewest period days (buffer days count half), then most weekend/holiday days. Based on
                estimates, which can shift.
                {vacation.estimatesEnd
                  ? ` Windows end by ${formatShortDayTitle(vacation.estimatesEnd)}: estimates cover the next 4 cycles.`
                  : ''}
              </Text>
            </>
          ) : (
            <Text style={styles.empty}>{vacationEmptyMessage(vacation, today)}</Text>
          )}
        </>
      ) : (
        <>
          <View testID="planner-free-days" style={styles.list}>
            {freeDays.length === 0 ? (
              <Text style={styles.empty}>No free weekend or holiday days in the next 4 months.</Text>
            ) : (
              freeDays.map((day) => {
                const parts = dayParts(day.date);
                return (
                  <View key={day.date} testID={`planner-free-day-${day.date}`} style={[styles.card, styles.freeDay]}>
                    <View style={styles.dateBox}>
                      <Text style={styles.dateMonth}>{parts.month}</Text>
                      <Text style={styles.dateDay}>{parts.day}</Text>
                    </View>
                    <View style={styles.what}>
                      <Text style={styles.whatTitle}>
                        <Text style={styles.whatWeekday}>{parts.weekday}</Text> · {day.label}
                      </Text>
                      <Text style={styles.whatSub}>
                        {whoFree} free{day.nextDayFreeToo ? ' · next day free too' : ''}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
          <Text style={styles.hint}>
            Weekends, Philippines public holidays and your household&apos;s custom days off. Based on estimates.
          </Text>
        </>
      )}
    </View>
  );

  return (
    <Screen title="Planner" subtitle="Find days when everyone coming is free" keyboardAware>
      <View
        testID={desktop ? 'planner-layout-desktop' : 'planner-layout-phone'}
        style={[styles.layout, desktop && styles.layoutDesktop]}
      >
        <View style={desktop ? styles.planColumnDesktop : undefined}>{planCard}</View>
        <View style={desktop ? styles.resultsColumnDesktop : undefined}>{results}</View>
      </View>
    </Screen>
  );
}

function vacationEmptyMessage(result: Exclude<VacationResult, { status: 'ok' }>, today: string): string {
  switch (result.status) {
    case 'nobody':
      return 'Pick at least one person.';
    case 'invalid-dates':
      return 'Enter valid dates (YYYY-MM-DD).';
    case 'range-in-past':
      return 'Pick a range that ends today or later.';
    case 'range-too-short':
      return 'The range is shorter than the trip.';
    case 'too-few-days-left':
      return 'Not enough days left in this range for the trip.';
    case 'range-too-long':
      return 'Pick a range of a year or less.';
    case 'beyond-estimates':
      return result.estimatesEnd < today
        ? 'Waiting for fresh estimates for everyone coming. Try again in a moment.'
        : `Too far ahead to tell: estimates cover up to ${formatShortDayTitle(result.estimatesEnd)}.`;
  }
}

const styles = StyleSheet.create({
  layout: { gap: spacing.md },
  layoutDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  planColumnDesktop: { width: 360 },
  resultsColumnDesktop: { flex: 1, minWidth: 0 },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  label: { fontFamily: fonts.body.bold, fontSize: 12, color: colors.mutedPlum, marginBottom: 5 },
  labelSpaced: { marginTop: 12 },
  input: {
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontFamily: fonts.body.regular,
    fontSize: 14,
    color: colors.mutedPlum,
    backgroundColor: colors.white,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: colors.dustyRose,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  chipOn: { backgroundColor: colors.berry, borderColor: colors.berry },
  chipText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.mutedPlum },
  chipTextOn: { color: colors.white },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipDotOn: { borderWidth: 1.5, borderColor: colors.white },
  hint: { fontFamily: fonts.body.regular, fontSize: 11, lineHeight: 15, color: colors.plumSoft, marginTop: 6 },
  results: { gap: 10 },
  seg: { flexDirection: 'row', backgroundColor: colors.blush, borderRadius: radius.pill, padding: 3 },
  segButton: { flex: 1, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 8, alignItems: 'center' },
  segButtonOn: {
    backgroundColor: colors.white,
    shadowColor: colors.berry,
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.mutedPlum },
  segTextOn: { color: colors.berry },
  list: { gap: 8 },
  freeDay: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12 },
  dateBox: { width: 46, alignItems: 'center' },
  dateMonth: { fontFamily: fonts.body.bold, fontSize: 10, textTransform: 'uppercase', color: colors.mutedPlum },
  dateDay: { fontFamily: fonts.display.extraBold, fontSize: 19, color: colors.berry },
  what: { flex: 1, minWidth: 0 },
  whatTitle: { fontFamily: fonts.body.regular, fontSize: 13, color: colors.mutedPlum },
  whatWeekday: { fontFamily: fonts.body.bold },
  whatSub: { fontFamily: fonts.body.regular, fontSize: 11, color: colors.plumSoft, marginTop: 2 },
  dateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepperButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.dustyRose,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonDisabled: { opacity: 0.4 },
  stepperButtonText: { fontFamily: fonts.body.bold, fontSize: 14, lineHeight: 16, color: colors.berry },
  stepperValue: { fontFamily: fonts.body.bold, fontSize: 13, color: colors.mutedPlum },
  heading: { fontFamily: fonts.display.extraBold, fontSize: 16, color: colors.mutedPlum, marginTop: 8 },
  windowTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  rank: { fontFamily: fonts.display.extraBold, fontSize: 14, color: colors.berry },
  windowRange: { flexShrink: 1, fontFamily: fonts.body.bold, fontSize: 13, color: colors.mutedPlum, textAlign: 'right' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginVertical: 6 },
  badge: {
    fontFamily: fonts.body.semiBold,
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.blush,
    color: colors.berry,
  },
  badgeGood: { backgroundColor: colors.goodSoft, color: colors.good },
  badgeWarn: { backgroundColor: colors.warnSoft, color: colors.warn },
  conflictRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  conflictDot: { width: 8, height: 8, borderRadius: 4 },
  conflict: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.mutedPlum },
  conflictName: { fontFamily: fonts.body.bold },
  empty: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.plumSoft, paddingVertical: 6 },
});
