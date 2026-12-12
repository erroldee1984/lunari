import { extractAuthParamsFromUrl } from '@/auth/google-auth';
import {
  buildInviteShareMessage,
  buildInviteShareUrl,
  isValidInviteCode,
  normalizeInviteCode,
} from '@/household/invite';

describe('invite code helpers', () => {
  test('normalizes plain codes with whitespace and lowercase', () => {
    expect(normalizeInviteCode('  k7m2xp ')).toBe('K7M2XP');
    expect(normalizeInviteCode('k7m 2xp')).toBe('K7M2XP');
  });

  test('extracts the 6-character code from deep links and web share links', () => {
    expect(normalizeInviteCode('lunari://join/k7m2xp')).toBe('K7M2XP');
    expect(normalizeInviteCode('https://lunari.example/join/K7M2XP?ref=share')).toBe('K7M2XP');
  });

  test('validates 6-character unambiguous codes and rejects confusing or wrong-length codes', () => {
    expect(isValidInviteCode('K7M2XP')).toBe(true);
    expect(isValidInviteCode('lunari://join/K7M2XP')).toBe(true);
    expect(isValidInviteCode('ABC12')).toBe(false);
    expect(isValidInviteCode('ABC0O1')).toBe(false); // 0, O, 1 excluded
    expect(isValidInviteCode('ABCDEFG')).toBe(false);
  });

  test('builds share URLs and messages containing both code and link', () => {
    const url = buildInviteShareUrl('k7m2xp', 'https://lunari.app/');
    expect(url).toBe('https://lunari.app/join/K7M2XP');

    const message = buildInviteShareMessage('Dee Family', 'k7m2xp', url);
    expect(message).toContain('Dee Family');
    expect(message).toContain('K7M2XP');
    expect(message).toContain(url);
  });
});

describe('OAuth callback URL parsing', () => {
  test('extracts PKCE authorization code from query string', () => {
    const params = extractAuthParamsFromUrl('lunari://auth/callback?code=pkce-1234');
    expect(params.code).toBe('pkce-1234');
    expect(params.error).toBeUndefined();
  });

  test('extracts tokens from URL fragment when present', () => {
    const params = extractAuthParamsFromUrl(
      'https://localhost:8081/auth/callback#access_token=at-1&refresh_token=rt-2',
    );
    expect(params.accessToken).toBe('at-1');
    expect(params.refreshToken).toBe('rt-2');
  });

  test('extracts OAuth error descriptions cleanly', () => {
    const params = extractAuthParamsFromUrl(
      'lunari://auth/callback?error=access_denied&error_description=User+cancelled',
    );
    expect(params.error).toBe('access_denied');
    expect(params.errorDescription).toBe('User cancelled');
  });

  test('returns empty params for malformed URLs without throwing', () => {
    expect(extractAuthParamsFromUrl('not a valid url')).toEqual({});
  });
});
