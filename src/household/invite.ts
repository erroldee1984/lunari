import { Platform } from 'react-native';

export const INVITE_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

/**
 * Plain-language full-sharing disclosure shown before joining a household.
 * Preserves the locked product decision from docs/lunari-design.md (Q13, Q22, Risks).
 */
export const FULL_SHARING_NOTICE =
  'Everything in Lunari — period dates, daily flow, symptoms and notes — is shared with every member of the household, and anyone in the household can log or edit entries for anyone else.';

/**
 * Normalizes user input for an invite code. Accepts either a 6-character code
 * (case-insensitive, with or without whitespace) or a full share link such as
 * `lunari://join/ABC234` or `https://example.com/join/ABC234`.
 */
export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  const joinMatch = /\/join\/([A-Za-z0-9]{6})(?:[/?#]|$)/i.exec(trimmed);
  const candidate = joinMatch ? joinMatch[1] : trimmed.replace(/\s+/g, '');
  return candidate.toUpperCase();
}

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE_PATTERN.test(normalizeInviteCode(code));
}

export function buildInviteShareUrl(code: string, webOrigin?: string): string {
  const normalized = normalizeInviteCode(code);
  if (webOrigin) {
    return `${webOrigin.replace(/\/+$/, '')}/join/${normalized}`;
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/join/${normalized}`;
  }
  return `lunari://join/${normalized}`;
}

export function buildInviteShareMessage(householdName: string, code: string, shareUrl: string): string {
  const normalized = normalizeInviteCode(code);
  return `Join ${householdName} on Lunari!\n\nInvite code: ${normalized}\nLink: ${shareUrl}`;
}
