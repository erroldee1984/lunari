import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { checkForNewerApk } from '@/updates/apk-release-check';
import { readInstalledApkVersion } from '@/updates/app-version';

let cachedNewerVersion: string | null = null;
let startedForVersion: string | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setNewerVersion(next: string | null) {
  if (cachedNewerVersion === next) return;
  cachedNewerVersion = next;
  notifyListeners();
}

function ensureCheckStarted(installedVersion: string | null) {
  if (Platform.OS !== 'android' || !installedVersion) return;
  if (startedForVersion === installedVersion) return;
  startedForVersion = installedVersion;

  void checkForNewerApk({ installedVersion }).then((newer) => {
    if (startedForVersion === installedVersion) {
      setNewerVersion(newer);
    }
  });
}

export function useApkReleaseCheckOnStartup() {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    ensureCheckStarted(readInstalledApkVersion());
  }, []);
}

export function useNewApkNotice(installedVersion: string | null): string | null {
  const version = useSyncExternalStore(
    subscribe,
    () =>
      Platform.OS === 'android' && startedForVersion === installedVersion
        ? cachedNewerVersion
        : null,
    () => null,
  );

  useEffect(() => {
    ensureCheckStarted(installedVersion);
  }, [installedVersion]);

  return version;
}

export function resetApkReleaseCheckForTests() {
  cachedNewerVersion = null;
  startedForVersion = null;
  listeners.clear();
}
