import { createElement, useMemo } from 'react';
import { Platform, Pressable, type PressableStateCallbackType, StyleSheet, Text, View } from 'react-native';

import { getOffDay, isFreeDay, type DaysOffIndex } from '@/calendar/days-off';

import {
  buildMonthGrid,
  formatDayTitle,
  formatMonthTitle,
  getMemberDayStatus,
  householdCoverageEnd,
  type MemberDayStatus,
  type YearMonth,
} from '@/calendar/month';
import type { Member } from '@/household/types';
import type { Period } from '@/periods/types';
import type { Prediction } from '@/predictions/types';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius } from '@/theme/tokens';

type DotKind = NonNullable<MemberDayStatus>['kind'];

const DAYS_OF_WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const KIND_LABEL: Record<DotKind, string> = {
  logged: 'logged period',
  predicted: 'estimate',
  buffer: 'buffer day',
};

export function CalendarDot({
  kind,
  color,
  size = 8,
  testID,
}: {
  kind: DotKind;
  color: string;
  size?: number;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        kind === 'logged' && { backgroundColor: color },
        kind === 'predicted' && { borderWidth: 2, borderColor: color },
        kind === 'buffer' && { borderWidth: 1.5, borderColor: color, borderStyle: 'dashed', opacity: 0.55 },
      ]}
    />
  );
}

/**
 * Holiday or day-off name inside a desktop cell: at most two lines, trimmed after that,
 * with the full name on hover (web `title`), so the cell never grows.
 */
function DayName({ name }: { name: string }) {
  const text = (
    <Text numberOfLines={2} style={styles.dayName}>
      {name}
    </Text>
  );
  if (Platform.OS !== 'web') return text;
  return createElement('div', { title: name, style: { width: '100%', minWidth: 0 } }, text);
}

/**
 * Shared household month calendar (docs/lunari-design.md Q19). Columns are fixed and
 * equal width, and cells have a fixed height, so content never resizes the calendar.
 */
export function MonthCalendar({
  month,
  onChangeMonth,
  onSelectDay,
  selectedDate,
  members,
  periodsByMember,
  predictionsByMember,
  daysOff,
  today,
  desktop,
}: {
  month: YearMonth;
  onChangeMonth: (delta: number) => void;
  onSelectDay: (date: string) => void;
  selectedDate: string | null;
  members: readonly Member[];
  periodsByMember: ReadonlyMap<string, readonly Period[]>;
  predictionsByMember: ReadonlyMap<string, readonly Prediction[]>;
  daysOff: DaysOffIndex;
  today: string;
  desktop: boolean;
}) {
  const weeks = useMemo(() => {
    const coverageEnd = householdCoverageEnd(members, periodsByMember, predictionsByMember);
    const days = buildMonthGrid(month).map((day) => {
      const statuses = members.map((m) =>
        getMemberDayStatus({
          periods: periodsByMember.get(m.id) ?? [],
          predictions: predictionsByMember.get(m.id) ?? [],
          periodLengthOverride: m.period_length_override,
          date: day.date,
          today,
        }),
      );
      const offDay = getOffDay(day.date, daysOff);
      return {
        ...day,
        offDay,
        // Past the household's stored estimates a period may be due, so nothing is called free.
        free: isFreeDay(offDay, statuses) && (coverageEnd === null || day.date <= coverageEnd),
        marks: members.flatMap((m, i) => {
          const status = statuses[i];
          return status ? [{ member: m, kind: status.kind }] : [];
        }),
      };
    });
    const rows: (typeof days)[] = [];
    for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
    return rows;
  }, [month, members, periodsByMember, predictionsByMember, daysOff, today]);

  const dotSize = desktop ? 10 : 8;

  return (
    <View testID={desktop ? 'month-calendar-desktop' : 'month-calendar-phone'} style={styles.card}>
      <View style={styles.head}>
        <Pressable
          accessibilityLabel="Previous month"
          accessibilityRole="button"
          onPress={() => onChangeMonth(-1)}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Text style={styles.iconButtonText}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.monthTitle}>
          {formatMonthTitle(month)}
        </Text>
        <Pressable
          accessibilityLabel="Next month"
          accessibilityRole="button"
          onPress={() => onChangeMonth(1)}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Text style={styles.iconButtonText}>›</Text>
        </Pressable>
      </View>

      <View style={[styles.row, desktop && styles.rowDesktop]}>
        {DAYS_OF_WEEK.map((label, i) => (
          <Text key={i} style={[styles.cell, styles.dow, desktop && styles.dowDesktop]}>
            {label}
          </Text>
        ))}
      </View>

      <View style={[styles.weeks, desktop && styles.weeksDesktop]}>
        {weeks.map((week) => (
          <View key={week[0].date} style={[styles.row, desktop && styles.rowDesktop]}>
            {week.map((day) => {
              const isToday = day.date === today;
              const dayNumber = Number(day.date.slice(8, 10));
              const named = (day.offDay?.names.length ?? 0) > 0;
              const cellName = day.offDay?.names.join(' · ') ?? '';
              const label = [
                formatDayTitle(day.date),
                isToday ? 'today' : null,
                named ? cellName : null,
                day.free ? 'free day for everyone' : null,
                ...day.marks.map((mark) => `${mark.member.display_name}: ${KIND_LABEL[mark.kind]}`),
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <Pressable
                  key={day.date}
                  accessibilityLabel={label}
                  accessibilityRole="button"
                  onPress={() => onSelectDay(day.date)}
                  testID={`calendar-day-${day.date}`}
                  // react-native-web adds `hovered` to the state on desktop web.
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                    styles.cell,
                    styles.day,
                    desktop ? styles.dayDesktop : styles.dayPhone,
                    !day.inMonth && styles.dayOutside,
                    day.free && styles.dayFree,
                    state.hovered && styles.dayHovered,
                    isToday && styles.dayToday,
                    day.date === selectedDate && styles.daySelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      desktop && styles.dayNumberDesktop,
                      day.free && styles.dayNumberFree,
                      named && styles.dayNumberOff,
                    ]}
                  >
                    {dayNumber}
                  </Text>
                  {desktop && named ? <DayName name={cellName} /> : null}
                  <View style={[styles.dots, desktop ? styles.dotsDesktop : styles.dotsPhone]}>
                    {day.marks.map((mark) => (
                      <CalendarDot
                        key={mark.member.id}
                        color={getMemberColorHex(mark.member.color)}
                        kind={mark.kind}
                        size={dotSize}
                        testID={`calendar-dot-${mark.member.id}-${mark.kind}`}
                      />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View testID="calendar-legend">
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <CalendarDot color={colors.mutedPlum} kind="logged" />
            <Text style={styles.legendText}>Logged</Text>
          </View>
          <View style={styles.legendItem}>
            <CalendarDot color={colors.mutedPlum} kind="predicted" />
            <Text style={styles.legendText}>Estimate</Text>
          </View>
          <View style={styles.legendItem}>
            <CalendarDot color={colors.mutedPlum} kind="buffer" />
            <Text style={styles.legendText}>Buffer day</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={styles.freeSwatch} />
            <Text style={styles.legendText}>Free day for everyone</Text>
          </View>
        </View>
        <View style={styles.who}>
          {members.map((m) => (
            <View key={m.id} style={styles.legendItem}>
              <CalendarDot color={getMemberColorHex(m.color)} kind="logged" />
              <Text style={styles.legendText}>{m.display_name}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  monthTitle: {
    fontFamily: fonts.display.extraBold,
    fontSize: 17,
    color: colors.mutedPlum,
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.blush,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 18,
    lineHeight: 20,
    color: colors.berry,
  },
  pressed: { opacity: 0.78 },
  weeks: { gap: 3 },
  weeksDesktop: { gap: 5 },
  row: { flexDirection: 'row', gap: 3 },
  rowDesktop: { gap: 5 },
  // Fixed, equal-width columns: every cell grows from a zero basis and may shrink below its content.
  cell: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  dow: {
    fontFamily: fonts.body.bold,
    fontSize: 10,
    textAlign: 'center',
    color: colors.plumSoft,
    paddingBottom: 2,
  },
  dowDesktop: { fontSize: 12, textAlign: 'left', paddingLeft: 8 },
  day: {
    overflow: 'hidden',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  dayPhone: { height: 48, alignItems: 'center', paddingTop: 5 },
  dayDesktop: { height: 84, alignItems: 'flex-start', paddingVertical: 6, paddingHorizontal: 8 },
  dayOutside: { opacity: 0.3 },
  dayFree: { backgroundColor: colors.blush },
  dayHovered: { borderColor: colors.dustyRose },
  dayToday: { borderColor: colors.berry },
  daySelected: { borderColor: colors.berry, borderWidth: 2 },
  dayNumber: { fontFamily: fonts.body.semiBold, fontSize: 13, color: colors.mutedPlum },
  dayNumberDesktop: { fontSize: 14 },
  dayNumberFree: { color: colors.berry },
  dayNumberOff: {
    textDecorationLine: 'underline',
    textDecorationColor: colors.dustyRose,
  },
  dayName: {
    width: '100%',
    marginTop: 3,
    fontFamily: fonts.body.regular,
    fontSize: 10,
    lineHeight: 12.5,
    color: colors.berry,
  },
  freeSwatch: {
    width: 14,
    height: 14,
    borderRadius: 4,
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.dustyRose,
  },
  dots: { flexDirection: 'row', flexWrap: 'wrap' },
  dotsPhone: { gap: 2, marginTop: 5, justifyContent: 'center', maxWidth: 36 },
  dotsDesktop: { gap: 4, marginTop: 'auto', marginBottom: 4, justifyContent: 'flex-start' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendText: { fontFamily: fonts.body.regular, fontSize: 11, color: colors.mutedPlum },
  who: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
});
