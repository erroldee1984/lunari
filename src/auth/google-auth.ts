import type { SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

export type AuthCallbackParams = {
  code?: string;
  error?: string;
  errorDescription?: string;
};

export type AuthCallbackResult = { ok: true } | { ok: false; error: string };

const codeExchangeCache = new WeakMap<SupabaseClient, Map<string, Promise<AuthCallbackResult>>>();

function exchangeCodeOnce(client: SupabaseClient, code: string): Promise<AuthCallbackResult> {
  const existingCache = codeExchangeCache.get(client);
  const clientCache = existingCache ?? new Map<string, Promise<AuthCallbackResult>>();
  if (!existingCache) {
    codeExchangeCache.set(client, clientCache);
  }

  const existing = clientCache.get(code);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<AuthCallbackResult> => {
    await Promise.resolve();
    try {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) {
        clientCache.delete(code);
        return { ok: false, error: error.message };
      }
      return { ok: true };
    } catch (err) {
      clientCache.delete(code);
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not complete sign-in.',
      };
    }
  })();

  clientCache.set(code, promise);
  return promise;
}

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
    params.error = read('error');
    params.errorDescription = read('error_description');
  } catch {
    // Malformed URL returns empty params.
  }
  return params;
}

export async function completeAuthCallbackParams(
  client: SupabaseClient,
  params: AuthCallbackParams,
): Promise<AuthCallbackResult> {
  if (params.error) {
    return {
      ok: false,
      error: params.errorDescription || params.error,
    };
  }

  if (params.code) {
    return exchangeCodeOnce(client, params.code);
  }

  return { ok: false, error: 'Missing sign-in callback credentials.' };
}

export async function completeAuthCallback(
  client: SupabaseClient,
  url: string,
): Promise<AuthCallbackResult> {
  return completeAuthCallbackParams(client, extractAuthParamsFromUrl(url));
}

export async function startGoogleSignIn(
  client: SupabaseClient,
): Promise<{ ok: true; cancelled?: boolean } | { ok: false; error: string }> {
  try {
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

    return await completeAuthCallback(client, result.url);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not start Google sign-in.',
    };
  }
}
