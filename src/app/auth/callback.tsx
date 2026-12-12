import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  completeAuthCallback,
  completeAuthCallbackParams,
  extractAuthParamsFromUrl,
} from '@/auth/google-auth';
import { BrandSymbol } from '@/components/brand-logo';
import { getSupabase } from '@/lib/supabase';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

function pickParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function AuthCallbackScreen() {
  const searchParams = useLocalSearchParams<{
    code?: string | string[];
    error?: string | string[];
    error_description?: string | string[];
  }>();
  const linkingUrl = Linking.useURL();
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ ok: true } | { ok: false; error: string }>;
  } | null>(null);

  const codeParam = pickParam(searchParams.code);
  const errorParam = pickParam(searchParams.error);
  const errorDescriptionParam = pickParam(searchParams.error_description);

  useEffect(() => {
    let active = true;

    async function runDeduplicated(
      key: string,
      execute: () => Promise<{ ok: true } | { ok: false; error: string }>,
    ) {
      if (inFlightRef.current?.key !== key) {
        inFlightRef.current = { key, promise: execute() };
      }
      const result = await inFlightRef.current.promise;
      if (!active) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.replace('/');
    }

    async function finishSignIn() {
      const client = getSupabase();
      if (!client) {
        if (active) setError('Supabase is not configured.');
        return;
      }

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const url = window.location.href;
        await runDeduplicated(`url:${url}`, () => completeAuthCallback(client, url));
        return;
      }

      if (codeParam || errorParam) {
        const key = `params:${codeParam ?? ''}:${errorParam ?? ''}:${errorDescriptionParam ?? ''}`;
        await runDeduplicated(key, () =>
          completeAuthCallbackParams(client, {
            code: codeParam,
            error: errorParam,
            errorDescription: errorDescriptionParam,
          }),
        );
        return;
      }

      const candidateUrl = linkingUrl ?? (await Linking.getInitialURL());
      if (!active) return;

      const parsed = candidateUrl ? extractAuthParamsFromUrl(candidateUrl) : {};
      const hasAuthParams = Boolean(parsed.code || parsed.error);
      if (!candidateUrl || (!hasAuthParams && !candidateUrl.includes('auth/callback'))) {
        router.replace('/');
        return;
      }

      await runDeduplicated(`url:${candidateUrl}`, () => completeAuthCallback(client, candidateUrl));
    }

    void finishSignIn().catch((err) => {
      if (active) {
        setError(err instanceof Error ? err.message : 'Sign-in could not finish.');
      }
    });

    return () => {
      active = false;
    };
  }, [codeParam, errorDescriptionParam, errorParam, linkingUrl]);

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
