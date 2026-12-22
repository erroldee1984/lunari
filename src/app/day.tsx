import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { CalendarDot } from '@/calendar/month-calendar';
import { closeModalPanel, ModalPanel } from '@/components/modal-panel';
import { buildDaysOffIndex, getOffDay, isFreeDay } from '@/calendar/days-off';
import { describeMemberDayStatus, formatDayTitle, getMemberDayStatus, householdCoverageEnd } from '@/calendar/month';
import { DestructiveConfirmation } from '@/components/destructive-confirmation';
import { groupByMember } from '@/household/group-by-member';
import { isPlanner, trackedMembers } from '@/household/roles';
import { holidayCountryName } from '@/days-off/country';
import { useDaysOff } from '@/days-off/days-off-context';
import { formatPeriodError } from '@/periods/api';
import { formatShortDate, getTodayIsoDate, isValidIsoDate } from '@/periods/dates';
import { SymptomChips } from '@/periods/day-log-fields';
import { usePeriods } from '@/periods/periods-context';
import { FLOW_LABELS, type PeriodSymptom } from '@/periods/types';
import { usePredictions } from '@/predictions/predictions-context';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius } from '@/theme/tokens';

type DayLogTarget = {
  periodId: string;
  memberName: string;
  date: string;
  periodStart: string;
  mode: 'clear' | 'symptoms';
};

/** Day detail panel opened from the Home calendar (bottom sheet on phones, dialog on desktop). */
export default function DayScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const { member, members } = useAuth();
  const viewOnly = isPlanner(member);
  const { periods, clearPeriodDay, savePeriodDaySymptoms } = usePeriods();
  const { predictions } = usePredictions();
  const { country, holidays, customDaysOff } = useDaysOff();
  const today = getTodayIsoDate();
  const day = typeof date === 'string' && isValidIsoDate(date) ? date : today;
  const [target, setTarget] = useState<DayLogTarget | null>(null);
  const [symptoms, setSymptoms] = useState<PeriodSymptom[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const cancelEdit = () => {
    if (savingRef.current) return;
    setTarget(null);
    setError(null);
  };

  const submitEdit = async (edit: DayLogTarget) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      if (edit.mode === 'clear') {
        await clearPeriodDay(edit.periodId, edit.date);
      } else {
        await savePeriodDaySymptoms(edit.periodId, edit.date, symptoms);
      }
      setTarget(null);
    } catch (err) {
      setError(formatPeriodError(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const periodsByMember = groupByMember(periods);
  const tracked = trackedMembers(members);
  const statuses = tracked.map((m) => ({
    member: m,
    status: getMemberDayStatus({
      periods: periodsByMember.get(m.id) ?? [],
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
  const coverageEnd = householdCoverageEnd(tracked, periodsByMember, groupByMember(predictions));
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

  if (target && !viewOnly) {
    const label = `${target.memberName}’s log for ${formatShortDate(target.date)}`;
    return (
      <ModalPanel name="day" onDismiss={cancelEdit} dismissDisabled={saving}>
        {target.mode === 'clear' ? (
          <DestructiveConfirmation
            title={`Clear ${label}?`}
            detail={`Period starting ${formatShortDate(target.periodStart)}.`}
            action="Clear this day"
            busy={saving}
            error={error}
            onCancel={cancelEdit}
            onConfirm={() => { void submitEdit(target); }}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.symptomEditor}>
            <Text accessibilityRole="header" style={styles.title}>Symptoms in {label}</Text>
            <SymptomChips
              symptoms={symptoms}
              disabled={saving}
              onToggle={(tag) => setSymptoms((prev) => prev.includes(tag)
                ? prev.filter((item) => item !== tag)
                : [...prev, tag])}
            />
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={cancelEdit} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button" accessibilityLabel="Save symptoms" disabled={saving}
                onPress={() => { void submitEdit(target); }} style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>{saving ? 'Saving…' : 'Save symptoms'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        )}
      </ModalPanel>
    );
  }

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
      {/* A refused edit: the person was made a Planner while this panel was open. */}
      {viewOnly && error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

      <ScrollView contentContainerStyle={styles.list}>
        {statuses.map(({ member: m, status }) => {
          const displayedPeriod = status?.kind === 'logged' ? status.period : null;
          const dayLogs = (periodsByMember.get(m.id) ?? []).flatMap((period) => {
            const flow = period.period_days?.find((entry) => entry.date === day)?.flow;
            const tags = period.period_day_symptoms?.filter((entry) => entry.date === day).map((entry) => entry.tag) ?? [];
            return flow || tags.length || period.id === displayedPeriod?.id ? [{ period, flow, tags }] : [];
          });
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
              <View style={styles.rowDetails}>
                <Text style={styles.statusText}>{describeMemberDayStatus(status)}</Text>
                {dayLogs.map(({ period, flow, tags }) => {
                  const dayTarget = { periodId: period.id, memberName: m.display_name, date: day, periodStart: period.start_date };
                  return (
                    <View key={period.id} style={styles.dayEntry}>
                      {dayLogs.length > 1 ? (
                        <Text style={styles.statusText}>Period starting {formatShortDate(period.start_date)}</Text>
                      ) : null}
                      {flow || tags.length ? (
                        <Text style={styles.statusText}>{[flow && FLOW_LABELS[flow], ...tags].filter(Boolean).join(' · ')}</Text>
                      ) : null}
                      {viewOnly ? null : (
                        <Pressable accessibilityRole="button" style={styles.dayAction} onPress={() => {
                          setSymptoms(tags);
                          setTarget({ ...dayTarget, mode: 'symptoms' });
                        }}>
                          <Text style={styles.editText}>{tags.length ? 'Edit symptoms' : 'Log symptoms'}</Text>
                        </Pressable>
                      )}
                      {!viewOnly && (flow || tags.length) ? (
                        <Pressable accessibilityRole="button" style={styles.dayAction} onPress={() => setTarget({ ...dayTarget, mode: 'clear' })}>
                          <Text style={styles.clearText}>Clear this day</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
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
        {viewOnly ? null : (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace({ pathname: '/log', params: { startDate: day } })}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.primaryButtonText}>Log period on this day</Text>
          </Pressable>
        )}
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
  rowName: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  memberName: {
    fontFamily: fonts.body.bold,
    fontSize: 13,
    color: colors.mutedPlum,
    flexShrink: 1,
  },
  statusText: {
    flexShrink: 1,
    textAlign: 'right',
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  rowDetails: { flexShrink: 1, alignItems: 'flex-end' },
  dayEntry: { alignItems: 'flex-end' },
  symptomEditor: { gap: 10, paddingVertical: 8 },
  dayAction: { paddingVertical: 6 },
  editText: { fontFamily: fonts.body.semiBold, color: colors.berry, fontSize: 12 },
  clearText: { fontFamily: fonts.body.semiBold, color: colors.error, fontSize: 12 },
  error: { fontFamily: fonts.body.regular, color: colors.error, fontSize: 13 },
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
