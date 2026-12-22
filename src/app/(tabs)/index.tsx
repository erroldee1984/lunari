import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
  type PressableStateCallbackType,
} from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { MonthCalendar } from '@/calendar/month-calendar';
import { monthOf, shiftMonth } from '@/calendar/month';
import { Screen } from '@/components/screen';
import { useDaysOffIndex } from '@/days-off/use-days-off-index';
import { groupByMember } from '@/household/group-by-member';
import { isPlanner, trackedMembers } from '@/household/roles';
import { getTodayIsoDate, shiftIsoDate } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { plural } from '@/planner/vacation';
import { usePredictions } from '@/predictions/predictions-context';
import { getMemberCardStatus } from '@/predictions/status';
import { formatUsualPeriodLength } from '@/predictions/usual-period-length';
import { useShellLayout } from '@/shell/use-shell-layout';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function HomeScreen() {
  const { household, member, members } = useAuth();
  const { periods, loading: periodsLoading, error: periodsError, refreshPeriods } = usePeriods();
  const { predictions, loading: predictionsLoading, error: predictionsError, refreshPredictions } =
    usePredictions();
  const viewOnly = isPlanner(member);
  const tracked = useMemo(() => trackedMembers(members), [members]);
  const plannerCount = members.length - tracked.length;
  const desktop = useShellLayout() === 'desktop';
  const today = getTodayIsoDate();
  const reminderToday = getTodayIsoDate(undefined, member?.timezone);
  const [visibleMonth, setVisibleMonth] = useState(() => monthOf(today));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // The day stays selected while its panel is open; coming back to Home clears it.
  useFocusEffect(useCallback(() => setSelectedDate(null), []));

  // A tapped reminder opens Home on that member's card (?member=<id>&at=<time>):
  // outline it for a few seconds and keep it scrolled into view meanwhile, in
  // case the calendar or a banner above it settles later.
  const { member: focusParam, at: focusAt } = useLocalSearchParams<{ member?: string; at?: string }>();
  const focusKey = typeof focusParam === 'string' && focusParam ? `${focusParam}@${focusAt ?? ''}` : null;
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  const outlinedId = focusKey && focusKey !== expiredKey ? (focusParam as string) : null;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const cardsY = useRef<number | null>(null);
  const cardY = useRef(new Map<string, number>());
  const scrollToOutlined = useCallback(() => {
    if (!outlinedId || cardsY.current === null) return;
    const y = cardY.current.get(outlinedId);
    if (y === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, cardsY.current + y - spacing.md), animated: true });
  }, [outlinedId]);
  useEffect(() => {
    if (!focusKey) return;
    const timer = setTimeout(() => setExpiredKey(focusKey), 6000);
    return () => clearTimeout(timer);
  }, [focusKey]);
  useEffect(() => {
    scrollToOutlined();
  }, [scrollToOutlined]);

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const daysOff = useDaysOffIndex();

  const periodsByMember = useMemo(() => groupByMember(periods), [periods]);
  const predictionsByMember = useMemo(() => groupByMember(predictions), [predictions]);

  const subtitle = household
    ? [household.name, plural(tracked.length, 'member'), plannerCount > 0 && plural(plannerCount, 'planner')].filter(Boolean).join(' · ')
    : 'In sync with your natural rhythm.';

  return (
    <Screen
      scrollRef={scrollRef}
      title="Lunari"
      subtitle={subtitle}
      label={viewOnly ? 'Planner · view only' : undefined}
      accessory={
        member ? (
          <View accessibilityLabel={`Signed in as ${member.display_name}`} style={styles.avatar}>
            <Text style={styles.avatarText}>{(member.display_name.trim()[0] ?? '?').toUpperCase()}</Text>
          </View>
        ) : null
      }
    >
      <MonthCalendar
        desktop={desktop}
        members={tracked}
        month={visibleMonth}
        onChangeMonth={(delta) => setVisibleMonth((current) => shiftMonth(current, delta))}
        onSelectDay={(date) => {
          setSelectedDate(date);
          router.push({ pathname: '/day', params: { date } });
        }}
        selectedDate={selectedDate}
        daysOff={daysOff}
        periodsByMember={periodsByMember}
        predictionsByMember={predictionsByMember}
        today={today}
      />

      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Everyone
      </Text>

      {periodsError || predictionsError ? (
        <View style={styles.errorBanner}>
          <Text accessibilityRole="alert" style={styles.errorText}>
            {periodsError ?? predictionsError}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (periodsError) void refreshPeriods();
              if (predictionsError) void refreshPredictions();
            }}
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {(periodsLoading || predictionsLoading) && members.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={colors.berry} size="small" />
        </View>
      ) : (
        <View
          testID={desktop ? 'member-cards-desktop' : 'member-cards-phone'}
          onLayout={(event) => {
            cardsY.current = event.nativeEvent.layout.y;
            scrollToOutlined();
          }}
          style={[styles.membersWrap, desktop && styles.membersWrapDesktop]}
        >
          {tracked.map((m) => {
            const colorHex = getMemberColorHex(m.color);
            const isYou = m.id === member?.id;
            const status = getMemberCardStatus({
              member: m,
              periods: periodsByMember.get(m.id) ?? [],
              predictions: predictionsByMember.get(m.id) ?? [],
              today,
              reminderToday,
              membersById,
              periodsLoading,
              predictionsLoading,
              periodsError,
              predictionsError,
            });

            const initial = (m.display_name.trim()[0] ?? '?').toUpperCase();
            const isStartAction = status.action.kind === 'start';

            const handleAction = () => {
              if (status.action.kind === 'start') {
                router.push({ pathname: '/log', params: { memberId: m.id } });
              } else {
                router.push({ pathname: '/log', params: { periodId: status.action.periodId } });
              }
            };

            const focused = m.id === outlinedId;
            const showAnotherDay = isStartAction && status.remindersActive;

            return (
              <View
                key={m.id}
                testID={`member-card-${m.id}`}
                accessibilityState={{ selected: focused }}
                onLayout={(event) => {
                  cardY.current.set(m.id, event.nativeEvent.layout.y);
                  scrollToOutlined();
                }}
                style={[styles.card, desktop ? styles.cardDesktop : styles.cardPhone, focused && styles.cardFocused]}
              >
                <Pressable
                  accessibilityLabel={viewOnly ? undefined : `Change ${m.display_name}'s colour`}
                  accessibilityRole={viewOnly ? undefined : 'button'}
                  disabled={viewOnly}
                  onPress={() => router.push({ pathname: '/colour', params: { memberId: m.id } })}
                  // react-native-web adds `hovered` to the state on desktop web.
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                    styles.ring,
                    { borderColor: colorHex },
                    state.hovered && !viewOnly && styles.ringHovered,
                    state.pressed && styles.ringPressed,
                  ]}
                >
                  <Text style={[styles.ringLetter, { color: colorHex }]}>{initial}</Text>
                </Pressable>

                <View style={styles.cardBody}>
                  <View style={styles.nameRow}>
                    <Text style={styles.memberName}>{m.display_name}</Text>
                    {isYou ? <Text style={styles.youTag}>you</Text> : null}
                  </View>

                  <View style={styles.statusRow}>
                    <Text style={styles.statusText}>
                      {status.text}
                      {status.isEstimate ? ' ' : ''}
                    </Text>
                    {status.isEstimate ? <Text style={styles.estTag}>estimate</Text> : null}
                  </View>

                  {status.remindersActive ? (
                    <Text style={styles.reminderText}>🔔 Reminder window active until the start is logged</Text>
                  ) : null}

                  <Text style={styles.metaText}>
                    Cycle {m.cycle_length} days · {formatUsualPeriodLength(status.usualPeriodLength)}
                    {status.lastLoggedByName ? ` · last logged by ${status.lastLoggedByName}` : ''}
                  </Text>

                  {viewOnly ? null : (
                    <View style={styles.actionWrap}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${status.action.label} for ${m.display_name}`}
                        onPress={handleAction}
                        style={({ pressed }) => [
                          isStartAction ? styles.primaryButton : styles.secondaryButton,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={
                            isStartAction ? styles.primaryButtonText : styles.secondaryButtonText
                          }
                        >
                          {status.action.label}
                        </Text>
                      </Pressable>
                      {showAnotherDay ? (
                        // For a start that was not logged on the day (Q14 corrections).
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Started on another day for ${m.display_name}`}
                          onPress={() =>
                            router.push({
                              pathname: '/log',
                              params: { memberId: m.id, startDate: shiftIsoDate(today, -1) },
                            })
                          }
                          style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
                        >
                          <Text style={styles.linkButtonText}>Started on another day</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

      <Text style={styles.footerHint}>
        Estimates from the Fixed cycle v1 predictor. Dates can shift; buffer days allow for that.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.berry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.body.bold, fontSize: 13, color: colors.white },
  reminderText: { fontFamily: fonts.body.semiBold, fontSize: 11, color: colors.berry },
  sectionTitle: {
    fontFamily: fonts.display.extraBold,
    fontSize: 16,
    color: colors.mutedPlum,
    marginTop: 4,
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
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  membersWrap: {
    flexDirection: 'column',
    gap: 10,
  },
  membersWrapDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 12,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardFocused: { borderColor: colors.berry },
  cardPhone: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  cardDesktop: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    width: '23.5%',
    minWidth: 210,
    flexGrow: 1,
  },
  ring: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 3,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The prototype's hover halo around the ring (desktop web).
  ringHovered: { boxShadow: `0 0 0 3px ${colors.blush}` },
  ringPressed: { opacity: 0.8 },
  ringLetter: {
    fontFamily: fonts.display.extraBold,
    fontSize: 16,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  memberName: {
    fontFamily: fonts.display.bold,
    fontSize: 15,
    color: colors.mutedPlum,
  },
  youTag: {
    fontFamily: fonts.body.bold,
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: colors.berry,
    backgroundColor: colors.white,
    borderColor: colors.dustyRose,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  statusText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedPlum,
  },
  estTag: {
    fontFamily: fonts.body.bold,
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: colors.berry,
    backgroundColor: colors.blush,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  metaText: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
    marginTop: 2,
  },
  actionWrap: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  linkButton: { paddingVertical: 6, paddingHorizontal: 4 },
  linkButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
    textDecorationLine: 'underline',
  },
  primaryButton: {
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.white,
  },
  secondaryButton: {
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  pressed: { opacity: 0.78 },
  footerHint: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
    textAlign: 'center',
    marginTop: 6,
  },
});
