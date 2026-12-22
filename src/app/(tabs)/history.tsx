import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { EmptyState, Screen } from '@/components/screen';
import { isPlanner } from '@/household/roles';
import { computePeriodLengthDays, formatPeriodDateRange, formatShortDate } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { FLOW_LABELS, PERIOD_SYMPTOMS } from '@/periods/types';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function HistoryScreen() {
  const { member, members } = useAuth();
  const viewOnly = isPlanner(member);
  const { periods, loading, error, refreshPeriods } = usePeriods();

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  return (
    <Screen title="History" subtitle="Everything logged, newest first">
      <View style={styles.toolbar}>
        <Text style={styles.countText}>
          {periods.length} {periods.length === 1 ? 'period' : 'periods'} logged
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh history"
          disabled={loading}
          onPress={() => {
            void refreshPeriods();
          }}
          style={styles.refreshButton}
        >
          <Ionicons name="refresh-outline" size={15} color={colors.berry} />
          <Text style={styles.refreshText}>{loading ? 'Refreshing…' : 'Refresh'}</Text>
        </Pressable>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void refreshPeriods();
            }}
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {loading && periods.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={colors.berry} size="small" />
        </View>
      ) : periods.length === 0 ? (
        <EmptyState
          icon="list-outline"
          title="Nothing logged yet"
          body="Every period logged for anyone in your household will be listed here, with who logged it."
        />
      ) : (
        <View style={styles.list}>
          {periods.map((period) => {
            const owner = membersById.get(period.member_id);
            const loggedBy = period.logged_by_member_id
              ? membersById.get(period.logged_by_member_id)
              : undefined;
            const updatedBy = period.updated_by_member_id
              ? membersById.get(period.updated_by_member_id)
              : undefined;

            const ownerName = owner?.display_name ?? 'Household member';
            const dotColor = getMemberColorHex(owner?.color ?? 'berry');
            const lengthDays = computePeriodLengthDays(period.start_date, period.end_date);
            const isOngoing = period.end_date === null;
            const dateRange = formatPeriodDateRange(period.start_date, period.end_date);

            const loggedByName = loggedBy?.display_name ?? 'a member';
            const showUpdatedBy =
              updatedBy != null && period.updated_by_member_id !== period.logged_by_member_id;
            const durationText = isOngoing
              ? 'still going'
              : `${lengthDays ?? 1} ${lengthDays === 1 ? 'day' : 'days'}`;
            const flows = [...(period.period_days ?? [])]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map(({ date, flow }) => `${formatShortDate(date, false)} ${FLOW_LABELS[flow]}`);
            const symptoms = PERIOD_SYMPTOMS.filter((tag) =>
              period.period_symptoms?.some((symptom) => symptom.tag === tag) ||
              period.period_day_symptoms?.some((symptom) => symptom.tag === tag),
            );

            return (
              <View key={period.id} style={styles.card}>
                <View style={styles.topRow}>
                  <View style={styles.memberHeader}>
                    <View style={[styles.dot, { backgroundColor: dotColor }]} />
                    <Text style={styles.memberName}>{ownerName}</Text>
                  </View>
                  <Text style={styles.dateRange}>{dateRange}</Text>
                </View>

                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    {durationText} · logged by {loggedByName}
                    {showUpdatedBy ? ` · updated by ${updatedBy.display_name}` : ''}
                  </Text>

                  {viewOnly ? null : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isOngoing ? `Log end for ${ownerName}` : `Edit period for ${ownerName}`}
                      onPress={() => router.push({ pathname: '/log', params: { periodId: period.id } })}
                      style={({ pressed }) => [
                        isOngoing ? styles.softButton : styles.secondaryButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.actionButtonText}>{isOngoing ? 'Log end' : 'Edit'}</Text>
                    </Pressable>
                  )}
                </View>
                {flows.length > 0 ? <Text style={styles.metaText}>Flow: {flows.join(', ')}</Text> : null}
                {symptoms.length > 0 ? <Text style={styles.metaText}>{symptoms.join(', ')}</Text> : null}
                {period.note ? <Text style={styles.dateRange}>“{period.note}”</Text> : null}
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.plumSoft,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  refreshText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  errorBanner: {
    backgroundColor: colors.blush,
    borderColor: colors.dustyRose,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.error,
  },
  retryButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
  },
  retryText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  loadingWrap: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  list: {
    gap: 8,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 6,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  memberHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: radius.pill,
  },
  memberName: {
    fontFamily: fonts.body.bold,
    fontSize: 14,
    color: colors.mutedPlum,
  },
  dateRange: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.mutedPlum,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  metaText: {
    flex: 1,
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
  },
  softButton: {
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  secondaryButton: {
    borderWidth: 1.5,
    borderColor: colors.berry,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: colors.white,
  },
  actionButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  pressed: { opacity: 0.75 },
});
