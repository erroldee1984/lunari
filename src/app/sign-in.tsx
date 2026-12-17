import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { BrandSymbol } from '@/components/brand-logo';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function SignInScreen() {
  const { signInWithGoogle, pendingInviteCode, error } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setLocalError(null);
    try {
      const result = await signInWithGoogle();
      if (!result.ok && result.error) {
        setLocalError(result.error);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not sign in with Google.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError ?? error;

  return (
    <ScrollView contentContainerStyle={styles.container} style={styles.root}>
      <View style={styles.card}>
        <BrandSymbol size={58} />
        <Text accessibilityRole="header" style={styles.title}>
          Welcome to Lunari
        </Text>
        <Text style={styles.subtitle}>
          A shared family calendar for upcoming periods, gentle reminders, and planning free days together.
        </Text>

        {pendingInviteCode ? (
          <View style={styles.inviteBanner}>
            <Ionicons name="people-outline" size={18} color={colors.berry} />
            <Text style={styles.inviteText}>
              Sign in with Google to join with invite code <Text style={styles.inviteCode}>{pendingInviteCode}</Text>.
            </Text>
          </View>
        ) : null}

        {displayError ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {displayError}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          disabled={submitting}
          onPress={handleGoogleSignIn}
          style={({ pressed }) => [
            styles.primaryButton,
            (pressed || submitting) && styles.primaryButtonPressed,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <>
              <Ionicons name="logo-google" size={18} color={colors.white} />
              <Text style={styles.primaryButtonText}>Continue with Google</Text>
            </>
          )}
        </Pressable>

        <Text style={styles.footnote}>
          Each family member signs in with their own Google account.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.warmIvory },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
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
    fontSize: 26,
    color: colors.berry,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.body.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.plumSoft,
    textAlign: 'center',
  },
  inviteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.blush,
    borderColor: colors.dustyRose,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    width: '100%',
  },
  inviteText: {
    flex: 1,
    fontFamily: fonts.body.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedPlum,
  },
  inviteCode: {
    fontFamily: fonts.body.bold,
    color: colors.berry,
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.error,
    textAlign: 'center',
  },
  primaryButton: {
    width: '100%',
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  primaryButtonPressed: { opacity: 0.85 },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 15,
    color: colors.white,
  },
  footnote: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
    textAlign: 'center',
  },
});
