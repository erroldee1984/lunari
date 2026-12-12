import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { completeAuthCallback } from '@/auth/google-auth';
import { BrandSymbol } from '@/components/brand-logo';
import { getSupabase } from '@/lib/supabase';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function AuthCallbackScreen() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function finishSignIn() {
      const client = getSupabase();
      if (!client) {
        if (active) setError('Supabase is not configured.');
        return;
      }

      const url =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.href
          : await Linking.getInitialURL();

      if (!url) {
        router.replace('/');
        return;
      }

      const result = await completeAuthCallback(client, url);
      if (!active) return;

      if (!result.ok) {
        setError(result.error);
        return;
      }

      router.replace('/');
    }

    void finishSignIn();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <BrandSymbol size={46} />
          <Text accessibilityRole="header" style={styles.title}>
            Sign-in could not finish
          </Text>
          <Text style={styles.body}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/sign-in')}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Back to sign in</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <BrandSymbol size={48} />
      <ActivityIndicator color={colors.berry} size="small" />
      <Text style={styles.body}>Finishing sign-in…</Text>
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
    maxWidth: 420,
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
    fontSize: 20,
    color: colors.berry,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.body.regular,
    fontSize: 14,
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
