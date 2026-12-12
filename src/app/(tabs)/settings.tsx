import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { Screen } from '@/components/screen';
import { buildInviteShareMessage, buildInviteShareUrl } from '@/household/invite';
import { useShellLayout } from '@/shell/use-shell-layout';
import { getMemberColorHex, getMemberColorLabel } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function SettingsScreen() {
  const { household, member, members, user, error, refreshHousehold, signOut } = useAuth();
  const desktop = useShellLayout() === 'desktop';
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const inviteCode = household?.invite_code ?? '';
  const shareUrl = inviteCode ? buildInviteShareUrl(inviteCode) : '';

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2500);
  };

  const copyWithFeedback = async (value: string, successMessage: string) => {
    try {
      const copied = await Clipboard.setStringAsync(value);
      showTempFeedback(copied === false ? 'Could not copy to clipboard' : successMessage);
    } catch {
      showTempFeedback('Could not copy to clipboard');
    }
  };

  const handleCopyCode = async () => {
    if (!inviteCode) return;
    await copyWithFeedback(inviteCode, 'Invite code copied');
  };

  const handleShareLink = async () => {
    if (!household || !inviteCode) return;
    const message = buildInviteShareMessage(household.name, inviteCode, shareUrl);
    if (Platform.OS === 'web') {
      await copyWithFeedback(shareUrl, 'Invite link copied');
      return;
    }
    try {
      await Share.share({ message, url: shareUrl, title: `Join ${household.name} on Lunari` });
    } catch {
      await copyWithFeedback(shareUrl, 'Invite link copied');
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshHousehold();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Screen title="Settings" subtitle={household ? household.name : undefined}>
      <View style={[styles.grid, desktop && styles.gridDesktop]}>
        <View style={[styles.column, desktop && styles.columnDesktop]}>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Household & invite</Text>
              <Text style={styles.badge}>PH holidays</Text>
            </View>
            <Text style={styles.householdName}>{household?.name ?? 'Your household'}</Text>
            <Text style={styles.cardBody}>
              Share this 6-character code or link with family members so they can join your household.
            </Text>

            <View style={styles.codeBox}>
              <Text selectable style={styles.codeValue}>
                {inviteCode || '------'}
              </Text>
            </View>

            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy code"
                onPress={handleCopyCode}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Ionicons name="copy-outline" size={16} color={colors.berry} />
                <Text style={styles.secondaryButtonText}>Copy code</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share link"
                onPress={handleShareLink}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              >
                <Ionicons name="share-outline" size={16} color={colors.white} />
                <Text style={styles.primaryButtonText}>Share link</Text>
              </Pressable>
            </View>

            {feedback ? <Text style={styles.feedbackText}>{feedback}</Text> : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Account</Text>
            <Text style={styles.cardBody}>
              Signed in as {user?.email ?? 'Google account'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              onPress={signOut}
              style={({ pressed }) => [styles.secondaryButton, styles.signOutButton, pressed && styles.pressed]}
            >
              <Ionicons name="log-out-outline" size={16} color={colors.berry} />
              <Text style={styles.secondaryButtonText}>Sign out</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.column, desktop && styles.columnDesktop]}>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Members ({members.length})</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh members"
                disabled={refreshing}
                onPress={handleRefresh}
                style={styles.refreshButton}
              >
                <Ionicons name="refresh-outline" size={16} color={colors.berry} />
                <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
              </Pressable>
            </View>
            <Text style={styles.cardBody}>
              Everyone in the household sees and can log periods for one another. Member colour picking comes next.
            </Text>

            {error ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {error}
              </Text>
            ) : null}

            <View style={styles.memberList}>
              {members.map((item) => {
                const isYou = item.id === member?.id;
                const dotColor = getMemberColorHex(item.color);
                const colorLabel = getMemberColorLabel(item.color);
                return (
                  <View key={item.id} style={styles.memberRow}>
                    <View
                      accessibilityLabel={`${colorLabel} colour`}
                      style={[styles.colorDot, { backgroundColor: dotColor }]}
                    />
                    <View style={styles.memberInfo}>
                      <View style={styles.memberNameRow}>
                        <Text style={styles.memberName}>{item.display_name}</Text>
                        {isYou ? <Text style={styles.youBadge}>You</Text> : null}
                      </View>
                      <Text style={styles.memberMeta}>
                        {colorLabel} · {item.cycle_length}-day cycle
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { gap: spacing.md },
  gridDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: spacing.md },
  columnDesktop: { flex: 1 },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitle: {
    fontFamily: fonts.display.bold,
    fontSize: 16,
    color: colors.mutedPlum,
  },
  badge: {
    fontFamily: fonts.body.semiBold,
    fontSize: 11,
    color: colors.berry,
    backgroundColor: colors.blush,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  householdName: {
    fontFamily: fonts.display.extraBold,
    fontSize: 20,
    color: colors.berry,
  },
  cardBody: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.plumSoft,
  },
  codeBox: {
    backgroundColor: colors.blush,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.dustyRose,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  codeValue: {
    fontFamily: fonts.display.extraBold,
    fontSize: 26,
    letterSpacing: 4,
    color: colors.berry,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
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
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.berry,
  },
  signOutButton: {
    flex: 0,
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
  pressed: { opacity: 0.8 },
  feedbackText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
    textAlign: 'center',
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: '#B4234F',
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
  memberList: {
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  colorDot: {
    width: 18,
    height: 18,
    borderRadius: radius.pill,
  },
  memberInfo: { flex: 1, gap: 2 },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memberName: {
    fontFamily: fonts.display.bold,
    fontSize: 15,
    color: colors.mutedPlum,
  },
  youBadge: {
    fontFamily: fonts.body.semiBold,
    fontSize: 11,
    color: colors.berry,
    backgroundColor: colors.blush,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  memberMeta: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
  },
});
