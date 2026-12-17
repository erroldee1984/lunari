import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { formatDayTitle } from '@/calendar/month';
import { Screen } from '@/components/screen';
import { useDaysOffIndex } from '@/days-off/use-days-off-index';
import { groupByMember } from '@/household/group-by-member';
import { getTodayIsoDate } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { findFreeDays } from '@/planner/free-days';
import { usePredictions } from '@/predictions/predictions-context';
import { useShellLayout } from '@/shell/use-shell-layout';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

const QUICK_PICKS = ['Swimming', 'Beach day', 'Hiking', 'Vacation'] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Mode = 'free' | 'vacation';

export default function PlannerScreen() {
  const { members } = useAuth();
  const { periods } = usePeriods();
  const { predictions } = usePredictions();
  const daysOff = useDaysOffIndex();
  const desktop = useShellLayout() === 'desktop';
  const today = getTodayIsoDate();

  const [planName, setPlanName] = useState<string>(QUICK_PICKS[0]);
  // Members left out of the Plan; everyone is coming by default (Q11).
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [mode, setMode] = useState<Mode>('free');

  const includedMembers = useMemo(() => members.filter((m) => !excludedIds.has(m.id)), [members, excludedIds]);
  const periodsByMember = useMemo(() => groupByMember(periods), [periods]);
  const predictionsByMember = useMemo(() => groupByMember(predictions), [predictions]);

  const freeDays = useMemo(
    () => findFreeDays({ today, includedMembers, periodsByMember, predictionsByMember, daysOff }),
    [today, includedMembers, periodsByMember, predictionsByMember, daysOff],
  );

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

      {mode === 'vacation' ? (
        <Text style={styles.empty}>The vacation finder is coming in the next update.</Text>
      ) : includedMembers.length === 0 ? (
        <Text style={styles.empty}>Pick at least one person.</Text>
      ) : (
        <>
          <View testID="planner-free-days" style={styles.list}>
            {freeDays.length === 0 ? (
              <Text style={styles.empty}>No free weekend or holiday days in the next 4 months.</Text>
            ) : (
              freeDays.map((day) => {
                const [, month, dayOfMonth] = day.date.split('-').map(Number);
                const weekday = formatDayTitle(day.date).split(',')[0];
                return (
                  <View key={day.date} testID={`planner-free-day-${day.date}`} style={[styles.card, styles.freeDay]}>
                    <View style={styles.dateBox}>
                      <Text style={styles.dateMonth}>{MONTHS_SHORT[month - 1]}</Text>
                      <Text style={styles.dateDay}>{dayOfMonth}</Text>
                    </View>
                    <View style={styles.what}>
                      <Text style={styles.whatTitle}>
                        {weekday} · {day.offDay.label}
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
    <Screen title="Planner" subtitle="Find days when everyone coming is free">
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
  whatTitle: { fontFamily: fonts.body.semiBold, fontSize: 13, color: colors.mutedPlum },
  whatSub: { fontFamily: fonts.body.regular, fontSize: 11, color: colors.plumSoft, marginTop: 2 },
  empty: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.plumSoft, paddingVertical: 6 },
});
