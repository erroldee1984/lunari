import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { EmptyState, Screen } from '@/components/screen';
import { computePeriodLengthDays, formatPeriodDateRange } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function HistoryScreen() {
  const { members } = useAuth();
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
          <Ionicons name="refresh-outline" size={16} color={colors.berry} />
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

            return (
              <View key={period.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.memberHeader}>
                    <View style={[styles.dot, { backgroundColor: dotColor }]} />
                    <Text style={styles.memberName}>{ownerName}</Text>
                  </View>

                  <View style={[styles.lengthPill, isOngoing && styles.ongoingPill]}>
                    <Text style={[styles.lengthText, isOngoing && styles.ongoingText]}>
                      {isOngoing
                        ? 'Ongoing'
                        : `${lengthDays ?? 1} ${lengthDays === 1 ? 'day' : 'days'}`}
                    </Text>
                  </View>
                </View>

                <Text style={styles.dateRange}>{dateRange}</Text>

                <View style={styles.cardFooter}>
                  <Text style={styles.auditText}>
                    Logged by {loggedByName}
                    {showUpdatedBy ? ` · updated by ${updatedBy.display_name}` : ''}
                  </Text>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isOngoing ? `Log end for ${ownerName}` : `Edit period for ${ownerName}`}
                    onPress={() => router.push({ pathname: '/log', params: { periodId: period.id } })}
                    style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.editButtonText}>{isOngoing ? 'Log end' : 'Edit'}</Text>
                  </Pressable>
                </View>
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
    fontSize: 13,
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
    color: '#B4234F',
  },
  retryButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1,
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
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    gap: spacing.xs,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  memberHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
  },
  memberName: {
    fontFamily: fonts.display.bold,
    fontSize: 16,
    color: colors.mutedPlum,
  },
  lengthPill: {
    backgroundColor: colors.warmIvory,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  ongoingPill: {
    backgroundColor: colors.blush,
    borderColor: colors.dustyRose,
  },
  lengthText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.mutedPlum,
  },
  ongoingText: {
    color: colors.berry,
  },
  dateRange: {
    fontFamily: fonts.body.semiBold,
    fontSize: 14,
    color: colors.berry,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  auditText: {
    flex: 1,
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
  },
  editButton: {
    borderWidth: 1,
    borderColor: colors.berry,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: colors.white,
  },
  editButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  pressed: { opacity: 0.75 },
});
