import type { SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

export type AuthCallbackParams = {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  error?: string;
  errorDescription?: string;
};

export function getAuthRedirectUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/auth/callback`;
  }
  return Linking.createURL('auth/callback');
}

export function extractAuthParamsFromUrl(url: string): AuthCallbackParams {
  const params: AuthCallbackParams = {};
  try {
    const parsed = new URL(url);
    const search = parsed.searchParams;
    const hash = new URLSearchParams(parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash);

    const read = (key: string) => search.get(key) ?? hash.get(key) ?? undefined;
    params.code = read('code');
    params.accessToken = read('access_token');
    params.refreshToken = read('refresh_token');
    params.error = read('error');
    params.errorDescription = read('error_description');
  } catch {
    // Malformed URL returns empty params.
  }
  return params;
}

export async function completeAuthCallback(
  client: SupabaseClient,
  url: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const params = extractAuthParamsFromUrl(url);

  if (params.error) {
    return {
      ok: false,
      error: params.errorDescription || params.error,
    };
  }

  if (params.code) {
    const { error } = await client.auth.exchangeCodeForSession(params.code);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  if (params.accessToken && params.refreshToken) {
    const { error } = await client.auth.setSession({
      access_token: params.accessToken,
      refresh_token: params.refreshToken,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  return { ok: false, error: 'Missing sign-in callback credentials.' };
}

export async function startGoogleSignIn(
  client: SupabaseClient,
): Promise<{ ok: true; cancelled?: boolean } | { ok: false; error: string }> {
  const redirectTo = getAuthRedirectUrl();

  if (Platform.OS === 'web') {
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });

  if (error || !data?.url) {
    return { ok: false, error: error?.message ?? 'Could not start Google sign-in.' };
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { ok: true, cancelled: true };
  }

  if (result.type !== 'success' || !result.url) {
    return { ok: false, error: 'Google sign-in did not complete.' };
  }

  return completeAuthCallback(client, result.url);
}
