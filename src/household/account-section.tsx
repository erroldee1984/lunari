import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { exportMyDataCsv } from '@/data-rights/export-my-data';
import { formatHouseholdError } from '@/household/api';
import { isLastMemberWithPlanners, LAST_MEMBER_LEAVE_MESSAGE } from '@/household/roles';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export function AccountSection() {
  const { household, member, members, user, signOut, leaveHousehold, refreshHousehold } = useAuth();
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [busy, setBusy] = useState<'export' | 'leave' | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const mustHandOver = member !== null && isLastMemberWithPlanners(member, members);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runAction = async (action: 'export' | 'leave') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(action);
    setFeedback(null);
    try {
      if (action === 'export') {
        const result = await exportMyDataCsv(() => mountedRef.current);
        if (result !== 'unmounted' && result !== 'cancelled' && mountedRef.current) {
          setFeedback({ text: result === 'saved' ? 'CSV saved.' : 'CSV download started.' });
        }
      } else {
        await leaveHousehold();
      }
    } catch (err) {
      if (mountedRef.current) {
        setFeedback({
          text: action === 'export' ? 'Could not export your data. Try again.' : formatHouseholdError(err),
          error: true,
        });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Account</Text>
      <View style={styles.card}>
        <View style={[styles.account, !confirmingLeave && styles.accountLast]}>
          <Text ellipsizeMode="middle" numberOfLines={1} style={styles.email}>
            {user?.email ?? 'Google account'}
          </Text>
          <View style={styles.accountActions}>
            {member ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Leave household"
                disabled={busy !== null}
                onPress={() => {
                  setFeedback(null);
                  // Someone may have made another Member since this list loaded; if so,
                  // the confirmation replaces the refusal below once it reloads.
                  if (mustHandOver) void refreshHousehold();
                  setConfirmingLeave(true);
                }}
                style={({ pressed }) => [styles.quietDangerButton, pressed && styles.pressed]}
              >
                <Text style={styles.quietDangerText}>Leave household</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              disabled={busy === 'leave'}
              onPress={signOut}
              style={({ pressed }) => [styles.secondaryButton, styles.signOut, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>Sign out</Text>
            </Pressable>
          </View>
        </View>

        {confirmingLeave && mustHandOver ? (
          <Text accessibilityRole="alert" style={styles.errorText}>{LAST_MEMBER_LEAVE_MESSAGE}</Text>
        ) : confirmingLeave && member ? (
          <View style={styles.leaveConfirm}>
            <Text accessibilityRole="header" style={styles.leaveTitle}>
              Leave {household?.name ?? 'this household'}?
            </Text>
            <Text style={styles.leaveBody}>
              Your periods, day logs, predictions, and reminder settings will be deleted. This can’t be undone.
            </Text>
            {members.length === 1 ? (
              <Text style={styles.leaveBody}>
                You are the last person here, so this household, its invite code, and its custom days off will also be deleted.
              </Text>
            ) : null}
            {feedback ? (
              <Text
                accessibilityRole={feedback.error ? 'alert' : undefined}
                accessibilityLiveRegion="polite"
                style={feedback.error ? styles.errorText : styles.feedbackText}
              >
                {feedback.text}
              </Text>
            ) : null}
            <View style={styles.leaveActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Export my data"
                disabled={busy !== null}
                onPress={() => {
                  void runAction('export');
                }}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>
                  {busy === 'export' ? 'Exporting…' : 'Export my data'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel leaving household"
                disabled={busy !== null}
                onPress={() => {
                  setConfirmingLeave(false);
                  setFeedback(null);
                }}
                style={({ pressed }) => [styles.softButton, pressed && styles.pressed]}
              >
                <Text style={styles.softButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm leaving household"
                accessibilityState={{ busy: busy === 'leave' }}
                disabled={busy !== null}
                onPress={() => {
                  void runAction('leave');
                }}
                style={({ pressed }) => [styles.dangerConfirmButton, pressed && styles.pressed]}
              >
                <Text style={styles.dangerConfirmText}>
                  {busy === 'leave' ? 'Leaving…' : 'Leave household'}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: {
    fontFamily: fonts.display.extraBold,
    fontSize: 16,
    color: colors.mutedPlum,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 6,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  // The email gets a full line: beside the buttons it breaks mid-word on phones.
  account: {
    gap: spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  accountLast: {
    borderBottomWidth: 0,
  },
  email: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  accountActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  signOut: { marginLeft: 'auto' },
  quietDangerButton: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginLeft: -8, // Lines the text up with the email.
  },
  quietDangerText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.error,
  },
  softButton: {
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  softButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  secondaryButton: {
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  leaveConfirm: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  leaveTitle: {
    fontFamily: fonts.display.extraBold,
    fontSize: 15,
    color: colors.mutedPlum,
  },
  leaveBody: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.plumSoft,
  },
  leaveActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingTop: 4,
  },
  dangerConfirmButton: {
    backgroundColor: colors.error,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  dangerConfirmText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.white,
  },
  pressed: { opacity: 0.78 },
  feedbackText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
    paddingBottom: 4,
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.error,
    paddingVertical: 4,
  },
});
