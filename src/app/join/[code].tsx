import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { BrandSymbol } from '@/components/brand-logo';
import { normalizeInviteCode } from '@/household/invite';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function JoinInviteLinkScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { status, household, setPendingInviteCode } = useAuth();
  const normalized = code ? normalizeInviteCode(String(code)) : '';

  useEffect(() => {
    if (status !== 'signed-out' && status !== 'needs-household') return;

    let active = true;
    void (async () => {
      if (normalized) {
        await setPendingInviteCode(normalized);
      }
      if (!active) return;
      router.replace(status === 'signed-out' ? '/sign-in' : '/onboarding');
    })();

    return () => {
      active = false;
    };
  }, [normalized, setPendingInviteCode, status]);

  if (status === 'signed-out' || status === 'needs-household') {
    return (
      <View style={styles.container}>
        <BrandSymbol size={48} />
        <ActivityIndicator color={colors.berry} size="small" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <BrandSymbol size={48} />
        <Text accessibilityRole="header" style={styles.title}>
          Already in a household
        </Text>
        <Text style={styles.body}>
          You are already a member of {household?.name ?? 'a household'}. Lunari supports one household per member.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.button}>
          <Text style={styles.buttonText}>Go to Home</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.warmIvory,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.display.extraBold,
    fontSize: 22,
    color: colors.berry,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.body.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.plumSoft,
    textAlign: 'center',
  },
  button: {
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
  },
  buttonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 14,
    color: colors.white,
  },
});
