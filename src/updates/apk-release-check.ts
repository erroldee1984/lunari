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
  latest: SemverTuple | null;
};

function parseSemver(value: unknown, allowLeadingV: boolean): SemverTuple | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const normalized = allowLeadingV ? trimmed.replace(/^v/, '') : trimmed;
  const match = SEMVER_RE.exec(normalized);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function formatSemver(tuple: SemverTuple): string {
  return `${tuple[0]}.${tuple[1]}.${tuple[2]}`;
}

function compareSemver(a: SemverTuple, b: SemverTuple): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export function parseReleaseTag(tag: unknown): SemverTuple | null {
  return parseSemver(tag, true);
}

function newerOf(latest: SemverTuple | null, installed: SemverTuple): string | null {
  if (!latest) return null;
  return compareSemver(latest, installed) > 0 ? formatSemver(latest) : null;
}

export function getNewerVersion(latestTag: unknown, installedVersion: unknown): string | null {
  const latest = parseSemver(latestTag, true);
  const installed = parseSemver(installedVersion, false);
  if (!installed) return null;
  return newerOf(latest, installed);
}

function parseCache(raw: string | null): CachedReleaseCheck | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { checkedAt?: unknown; latestVersion?: unknown };
    if (typeof parsed.checkedAt !== 'number' || !Number.isFinite(parsed.checkedAt)) {
      return null;
    }
    return {
      checkedAt: parsed.checkedAt,
      latest: parseSemver(parsed.latestVersion, false),
    };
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

  const installed = parseSemver(options.installedVersion, false);
  if (!installed) return null;

  const nowMs = (options.now ?? Date.now)();
  const storage = options.storage !== undefined ? options.storage : await loadDefaultStorage();

  if (storage) {
    try {
      const cached = parseCache(await storage.getItem(APK_RELEASE_CACHE_KEY));
      if (cached && nowMs >= cached.checkedAt && nowMs - cached.checkedAt < APK_RELEASE_CHECK_INTERVAL_MS) {
        return newerOf(cached.latest, installed);
      }
    } catch {
      // Ignore storage read failures and proceed safely.
    }
  }

  let latest: SemverTuple | null = null;
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn === 'function') {
    try {
      const response = await fetchFn(LATEST_RELEASE_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (response.ok) {
        const body = (await response.json()) as { tag_name?: unknown };
        latest = parseSemver(body?.tag_name, true);
      }
    } catch {
      latest = null;
    }
  }

  if (storage) {
    try {
      await storage.setItem(
        APK_RELEASE_CACHE_KEY,
        JSON.stringify({
          checkedAt: nowMs,
          latestVersion: latest ? formatSemver(latest) : null,
        }),
      );
    } catch {
      // Ignore storage write failures.
    }
  }

  return newerOf(latest, installed);
}
