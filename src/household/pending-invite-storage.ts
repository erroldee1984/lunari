import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { normalizeInviteCode } from '@/household/invite';

const STORAGE_KEY = 'lunari.pending_invite_code';

export async function readPendingInviteCode(): Promise<string | null> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } else {
      raw = await AsyncStorage.getItem(STORAGE_KEY);
    }
    if (!raw) return null;
    const normalized = normalizeInviteCode(raw);
    return normalized || null;
  } catch {
    return null;
  }
}

export async function writePendingInviteCode(code: string | null): Promise<void> {
  const normalized = code ? normalizeInviteCode(code) : null;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      if (normalized) {
        window.localStorage.setItem(STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
      return;
    }

    if (normalized) {
      await AsyncStorage.setItem(STORAGE_KEY, normalized);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors so auth flow never crashes.
  }
}
