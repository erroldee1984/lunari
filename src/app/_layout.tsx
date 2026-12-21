import { useFonts } from 'expo-font';
import { Redirect, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthProvider, useAuth } from '@/auth/auth-context';
import { BrandSymbol } from '@/components/brand-logo';
import { FormKeyboardProvider } from '@/components/form-keyboard';
import { DaysOffProvider } from '@/days-off/days-off-context';
import { PeriodsProvider } from '@/periods/periods-context';
import { PredictionsProvider } from '@/predictions/predictions-context';
import { useNotificationResponses } from '@/reminders/use-notification-responses';
import { useReminderDevice } from '@/reminders/use-reminder-device';
import { fontFiles } from '@/theme/fonts';
import { colors, fonts, radius, spacing } from '@/theme/tokens';
import { useApkReleaseCheckOnStartup } from '@/updates/use-new-apk-notice';

SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: '(tabs)',
};

function AppNavigator() {
  useReminderDevice();
  useNotificationResponses();
  useApkReleaseCheckOnStartup();
  const { status, error, refreshHousehold, signOut } = useAuth();
  const segments = useSegments();
  const topSegment = segments[0];

  const isCallbackRoute = topSegment === 'auth';
  const isJoinRoute = topSegment === 'join';
  const isSignInRoute = topSegment === 'sign-in';
  const isOnboardingRoute = topSegment === 'onboarding';

  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <BrandSymbol size={52} />
        <ActivityIndicator color={colors.berry} size="small" />
      </View>
    );
  }

  if (status === 'unconfigured') {
    return (
      <View style={styles.center}>
        <View style={styles.card}>
          <BrandSymbol size={48} />
          <Text accessibilityRole="header" style={styles.title}>
            Connect Supabase to start
          </Text>
          <Text style={styles.body}>
            Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to your local .env file and restart Expo.
          </Text>
        </View>
      </View>
    );
  }

  if (status === 'error' && !isCallbackRoute) {
    return (
      <View style={styles.center}>
        <View style={styles.card}>
          <BrandSymbol size={48} />
          <Text accessibilityRole="header" style={styles.title}>
            Could not load your household
          </Text>
          <Text style={styles.body}>
            {error ?? 'Something went wrong while checking your household. Please try again.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={() => {
              void refreshHousehold();
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Try again</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            onPress={() => {
              void signOut();
            }}
            style={styles.secondaryLink}
          >
            <Text style={styles.secondaryLinkText}>Sign out</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!isCallbackRoute && !isJoinRoute) {
    if (status === 'signed-out' && !isSignInRoute) {
      return <Redirect href="/sign-in" />;
    }
    if (status === 'needs-household' && !isOnboardingRoute) {
      return <Redirect href="/onboarding" />;
    }
    if (status === 'ready' && (isSignInRoute || isOnboardingRoute)) {
      return <Redirect href="/" />;
    }
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.warmIvory } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="log"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen
        name="day"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen
        name="colour"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="join/[code]" />
    </Stack>
  );
}

export default function RootLayout() {
  // If a font fails to load, carry on with the system fallback rather than a blank app.
  const [loaded, error] = useFonts(fontFiles);
  const ready = loaded || error != null;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <AuthProvider>
      <PeriodsProvider>
        <PredictionsProvider>
          <DaysOffProvider>
            <StatusBar style="dark" />
            <FormKeyboardProvider>
              <AppNavigator />
            </FormKeyboardProvider>
          </DaysOffProvider>
        </PredictionsProvider>
      </PeriodsProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.warmIvory,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.xl,
    maxWidth: 440,
    width: '100%',
    alignItems: 'center',
    gap: spacing.sm,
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
    lineHeight: 20,
    color: colors.plumSoft,
    textAlign: 'center',
  },
  primaryButton: {
    width: '100%',
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 14,
    color: colors.white,
  },
  secondaryLink: {
    paddingVertical: spacing.xs,
  },
  secondaryLinkText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.plumSoft,
    textDecorationLine: 'underline',
  },
});
