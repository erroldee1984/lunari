import { Platform } from 'react-native';

export const LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/erroldee1984/lunari/releases/latest';
export const STABLE_APK_DOWNLOAD_URL =
  'https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk';
export const APK_RELEASE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const APK_RELEASE_CACHE_KEY = 'lunari.apk_release_check.v1';

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export type SemverTuple = [number, number, number];

export type ReleaseCheckStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

type CachedReleaseCheck = {
  checkedAt: number;
  latestVersion: string | null;
};

export function parseReleaseTag(tag: unknown): SemverTuple | null {
  if (typeof tag !== 'string') return null;
  const normalized = tag.trim().replace(/^v/, '');
  const match = SEMVER_RE.exec(normalized);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function parseInstalledVersion(version: unknown): SemverTuple | null {
  if (typeof version !== 'string') return null;
  const match = SEMVER_RE.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a: SemverTuple, b: SemverTuple): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export function isNewerVersion(latestTag: unknown, installedVersion: unknown): string | null {
  const latest = parseReleaseTag(latestTag);
  const installed = parseInstalledVersion(installedVersion);
  if (!latest || !installed) return null;
  return compareSemver(latest, installed) > 0 ? `${latest[0]}.${latest[1]}.${latest[2]}` : null;
}

function parseCache(raw: string | null): CachedReleaseCheck | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedReleaseCheck>;
    if (typeof parsed.checkedAt !== 'number' || !Number.isFinite(parsed.checkedAt)) {
      return null;
    }
    const latestVersion =
      typeof parsed.latestVersion === 'string' && parseReleaseTag(parsed.latestVersion) !== null
        ? parsed.latestVersion
        : null;
    return { checkedAt: parsed.checkedAt, latestVersion };
  } catch {
    return null;
  }
}

async function loadDefaultStorage(): Promise<ReleaseCheckStorage | null> {
  try {
    const { default: storage } = await import('@react-native-async-storage/async-storage');
    return storage;
  } catch {
    return null;
  }
}

export async function checkForNewerApk(options: {
  installedVersion: string | null;
  platform?: string;
  now?: () => number;
  fetchFn?: typeof fetch;
  storage?: ReleaseCheckStorage | null;
}): Promise<string | null> {
  const platform = options.platform ?? Platform.OS;
  if (platform !== 'android') return null;
  if (!parseInstalledVersion(options.installedVersion)) return null;

  const nowMs = (options.now ?? Date.now)();
  const storage = options.storage !== undefined ? options.storage : await loadDefaultStorage();

  if (storage) {
    try {
      const cached = parseCache(await storage.getItem(APK_RELEASE_CACHE_KEY));
      if (cached && nowMs >= cached.checkedAt && nowMs - cached.checkedAt < APK_RELEASE_CHECK_INTERVAL_MS) {
        return isNewerVersion(cached.latestVersion, options.installedVersion);
      }
    } catch {
      // Ignore storage read failures and proceed safely.
    }
  }

  let latestVersion: string | null = null;
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn === 'function') {
    try {
      const response = await fetchFn(LATEST_RELEASE_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (response.ok) {
        const body = (await response.json()) as { tag_name?: unknown };
        const parsed = parseReleaseTag(body?.tag_name);
        if (parsed) {
          latestVersion = `${parsed[0]}.${parsed[1]}.${parsed[2]}`;
        }
      }
    } catch {
      latestVersion = null;
    }
  }

  if (storage) {
    try {
      const entry: CachedReleaseCheck = { checkedAt: nowMs, latestVersion };
      await storage.setItem(APK_RELEASE_CACHE_KEY, JSON.stringify(entry));
    } catch {
      // Ignore storage write failures.
    }
  }

  return isNewerVersion(latestVersion, options.installedVersion);
}
