import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { formatShortDate, getTodayIsoDate, isValidIsoDate } from '@/periods/dates';

export type AppVersionInfo = {
  version: string | null;
  updatedAt: string | Date | null;
};

function normalizeString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function formatUpdatedDate(value: string | Date | null | undefined): string | null {
  if (value == null) return null;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (isValidIsoDate(trimmed)) {
      return formatShortDate(trimmed, true);
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return formatShortDate(getTodayIsoDate(parsed), true);
  }

  if (Number.isNaN(value.getTime())) return null;
  return formatShortDate(getTodayIsoDate(value), true);
}

export function formatVersionLine({ version, updatedAt }: AppVersionInfo): string {
  const cleanVersion = normalizeString(version);
  const formattedDate = formatUpdatedDate(updatedAt);
  const nameAndVersion = cleanVersion ? `Lunari ${cleanVersion}` : 'Lunari';
  return formattedDate ? `${nameAndVersion} · Updated ${formattedDate}` : nameAndVersion;
}

export function readAppVersionInfo(): AppVersionInfo {
  const configVersion = normalizeString(Constants.expoConfig?.version);
  const version =
    Platform.OS === 'web'
      ? configVersion
      : (normalizeString(Application.nativeApplicationVersion) ?? configVersion);

  const builtAt = normalizeString(
    (Constants.expoConfig?.extra as { builtAt?: unknown } | undefined)?.builtAt,
  );

  return { version, updatedAt: builtAt };
}
