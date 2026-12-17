import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { CalendarDot } from '@/calendar/month-calendar';
import { closeModalPanel, ModalPanel } from '@/components/modal-panel';
import { buildDaysOffIndex, getOffDay, isFreeDay } from '@/calendar/days-off';
import { describeMemberDayStatus, formatDayTitle, getMemberDayStatus, householdCoverageEnd } from '@/calendar/month';
import { groupByMember } from '@/household/group-by-member';
import { holidayCountryName } from '@/days-off/country';
import { useDaysOff } from '@/days-off/days-off-context';
import { getTodayIsoDate, isValidIsoDate } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { usePredictions } from '@/predictions/predictions-context';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius } from '@/theme/tokens';

/** Day detail panel opened from the Home calendar (bottom sheet on phones, dialog on desktop). */
export default function DayScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const { members } = useAuth();
  const { periods } = usePeriods();
  const { predictions } = usePredictions();
  const { country, holidays, customDaysOff } = useDaysOff();
  const today = getTodayIsoDate();
  const day = typeof date === 'string' && isValidIsoDate(date) ? date : today;

  const statuses = members.map((m) => ({
    member: m,
    status: getMemberDayStatus({
      periods: periods.filter((p) => p.member_id === m.id),
      predictions: predictions.filter((p) => p.member_id === m.id),
      periodLengthOverride: m.period_length_override,
      date: day,
      today,
    }),
  }));
  const offDay = getOffDay(
    day,
    buildDaysOffIndex(
      holidays.filter((h) => h.date === day),
      customDaysOff.filter((c) => c.date === day),
      new Map(members.map((m) => [m.id, m.display_name])),
    ),
  );
  const coverageEnd = householdCoverageEnd(members, groupByMember(periods), groupByMember(predictions));
  const beyondEstimates = coverageEnd !== null && day > coverageEnd;
  const free =
    !beyondEstimates &&
    isFreeDay(
      offDay,
      statuses.map((s) => s.status),
    );
  const hint = offDay
    ? `${offDay.label}${offDay.holidays.length > 0 ? ` · ${holidayCountryName(country)} public holiday` : ''}`
    : 'Weekday';

  return (
    <ModalPanel name="day" onDismiss={closeModalPanel}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {formatDayTitle(day)}
        </Text>
        <Pressable
          accessibilityLabel="Close panel"
          accessibilityRole="button"
          onPress={closeModalPanel}
          style={styles.closeIcon}
        >
          <Ionicons name="close" size={20} color={colors.mutedPlum} />
        </Pressable>
      </View>
      <Text style={styles.hint}>{hint}</Text>

      <ScrollView contentContainerStyle={styles.list}>
        {statuses.map(({ member: m, status }) => {
          return (
            <View key={m.id} testID={`day-status-${m.id}`} style={styles.row}>
              <View style={styles.rowName}>
                {status ? (
                  <CalendarDot color={getMemberColorHex(m.color)} kind={status.kind} />
                ) : (
                  <CalendarDot color={colors.line} kind="logged" />
                )}
                <Text style={styles.memberName}>{m.display_name}</Text>
              </View>
              <Text style={styles.statusText}>{describeMemberDayStatus(status)}</Text>
            </View>
          );
        })}
      </ScrollView>

      {offDay ? (
        <View testID="day-free-status" style={styles.freeRow}>
          {free ? <Ionicons name="checkmark-circle" size={16} color={colors.berry} /> : null}
          <Text style={styles.freeText}>
            {free ? (
              <>
                <Text style={styles.freeTextBold}>Free day for everyone.</Text> Good for a swim.
              </>
            ) : beyondEstimates ? (
              'Too far ahead to tell: estimates cover the next 4 cycles.'
            ) : (
              'This day off has a period or buffer for someone.'
            )}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace({ pathname: '/log', params: { startDate: day } })}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        >
          <Text style={styles.primaryButtonText}>Log period on this day</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={closeModalPanel}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryButtonText}>Close</Text>
        </Pressable>
      </View>
    </ModalPanel>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    fontFamily: fonts.display.extraBold,
    fontSize: 18,
    color: colors.mutedPlum,
    flex: 1,
  },
  closeIcon: { padding: 4 },
  hint: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.plumSoft,
  },
  list: { marginTop: 12 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: {
    fontFamily: fonts.body.bold,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  statusText: {
    flexShrink: 1,
    textAlign: 'right',
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  freeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  freeText: {
    flexShrink: 1,
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  freeTextBold: { fontFamily: fonts.body.bold },
  actions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.white,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.berry,
  },
  pressed: { opacity: 0.8 },
});
