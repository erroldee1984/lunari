import {
  APK_RELEASE_CACHE_KEY,
  APK_RELEASE_CHECK_INTERVAL_MS,
  checkForNewerApk,
  getNewerVersion,
  LATEST_RELEASE_API_URL,
  parseReleaseTag,
} from '@/updates/apk-release-check';

function makeMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => data.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      data.set(key, value);
    }),
    data,
  };
}

function makeOkFetch(tagName: unknown) {
  return jest.fn(async () => ({
    ok: true,
    json: async () => ({ tag_name: tagName }),
  })) as unknown as typeof fetch;
}

describe('APK release version comparison', () => {
  test('parses valid semver tags with optional leading v and rejects malformed values', () => {
    expect(parseReleaseTag('v1.2.0')).toEqual([1, 2, 0]);
    expect(parseReleaseTag('1.10.3')).toEqual([1, 10, 3]);
    expect(parseReleaseTag('v0.1.0')).toEqual([0, 1, 0]);
    expect(parseReleaseTag('v1.2')).toBeNull();
    expect(parseReleaseTag('v1.2.0-beta.1')).toBeNull();
    expect(parseReleaseTag('release-1.2.0')).toBeNull();
    expect(parseReleaseTag('')).toBeNull();
    expect(parseReleaseTag(null)).toBeNull();
  });

  test('returns latest version only when strictly greater than installed version', () => {
    expect(getNewerVersion('v1.2.0', '1.1.0')).toBe('1.2.0');
    expect(getNewerVersion('v1.10.0', '1.2.0')).toBe('1.10.0');
    expect(getNewerVersion('v2.0.0', '1.9.9')).toBe('2.0.0');
    expect(getNewerVersion('v1.1.1', '1.1.0')).toBe('1.1.1');

    // Equal, older, or malformed return null
    expect(getNewerVersion('v1.1.0', '1.1.0')).toBeNull();
    expect(getNewerVersion('v1.0.9', '1.1.0')).toBeNull();
    expect(getNewerVersion('v0.9.0', '1.0.0')).toBeNull();
    expect(getNewerVersion('bad-tag', '1.0.0')).toBeNull();
    expect(getNewerVersion('v1.2.0', 'bad-installed')).toBeNull();
    expect(getNewerVersion('v1.2.0', null)).toBeNull();
  });
});

describe('checkForNewerApk', () => {
  const DAY_1 = Date.UTC(2026, 11, 19, 8, 0, 0);

  test('fetches GitHub latest release on Android and returns newer version', async () => {
    const storage = makeMemoryStorage();
    const fetchFn = makeOkFetch('v1.2.0');

    const result = await checkForNewerApk({
      platform: 'android',
      installedVersion: '1.1.0',
      now: () => DAY_1,
      fetchFn,
      storage,
    });

    expect(result).toBe('1.2.0');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      LATEST_RELEASE_API_URL,
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'application/vnd.github+json' }),
      }),
    );
    expect(storage.setItem).toHaveBeenCalledWith(
      APK_RELEASE_CACHE_KEY,
      JSON.stringify({ checkedAt: DAY_1, latestVersion: '1.2.0' }),
    );
  });

  test('returns null when latest release is equal, older, or malformed', async () => {
    for (const tag of ['v1.1.0', 'v1.0.0', 'not-semver', undefined]) {
      const storage = makeMemoryStorage();
      const result = await checkForNewerApk({
        platform: 'android',
        installedVersion: '1.1.0',
        now: () => DAY_1,
        fetchFn: makeOkFetch(tag),
        storage,
      });
      expect(result).toBeNull();
    }
  });

  test('returns null and throttles until next day when GitHub fails or rate-limits', async () => {
    const storage = makeMemoryStorage();
    const rateLimitedFetch = jest.fn(async () => ({
      ok: false,
      status: 403,
      json: async () => ({ message: 'API rate limit exceeded' }),
    })) as unknown as typeof fetch;

    const first = await checkForNewerApk({
      platform: 'android',
      installedVersion: '1.1.0',
      now: () => DAY_1,
      fetchFn: rateLimitedFetch,
      storage,
    });
    expect(first).toBeNull();
    expect(rateLimitedFetch).toHaveBeenCalledTimes(1);

    // Within 24 hours, does not re-fetch
    const retryTooSoon = await checkForNewerApk({
      platform: 'android',
      installedVersion: '1.1.0',
      now: () => DAY_1 + APK_RELEASE_CHECK_INTERVAL_MS - 1000,
      fetchFn: makeOkFetch('v1.2.0'),
      storage,
    });
    expect(retryTooSoon).toBeNull();

    // Next day (>= 24h later), retries and picks up the new release
    const nextDayFetch = makeOkFetch('v1.2.0');
    const nextDay = await checkForNewerApk({
      platform: 'android',
      installedVersion: '1.1.0',
      now: () => DAY_1 + APK_RELEASE_CHECK_INTERVAL_MS,
      fetchFn: nextDayFetch,
      storage,
    });
    expect(nextDay).toBe('1.2.0');
    expect(nextDayFetch).toHaveBeenCalledTimes(1);
  });

  test('returns null on network error and does not throw', async () => {
    const storage = makeMemoryStorage();
    const failingFetch = jest.fn(async () => {
      throw new Error('Network request failed');
    }) as unknown as typeof fetch;

    const result = await checkForNewerApk({
      platform: 'android',
      installedVersion: '1.1.0',
      now: () => DAY_1,
      fetchFn: failingFetch,
      storage,
    });

    expect(result).toBeNull();
    expect(storage.setItem).toHaveBeenCalledWith(
      APK_RELEASE_CACHE_KEY,
      JSON.stringify({ checkedAt: DAY_1, latestVersion: null }),
    );
  });

  test('throttles successful checks to once a day and clears notice once installed version catches up', async () => {
    const storage = makeMemoryStorage();
    const firstFetch = makeOkFetch('v1.2.0');

    expect(
      await checkForNewerApk({
        platform: 'android',
        installedVersion: '1.1.0',
        now: () => DAY_1,
        fetchFn: firstFetch,
        storage,
      }),
    ).toBe('1.2.0');

    // Same day, still on 1.1.0: serves cached 1.2.0 without hitting network
    const secondFetch = makeOkFetch('v1.3.0');
    expect(
      await checkForNewerApk({
        platform: 'android',
        installedVersion: '1.1.0',
        now: () => DAY_1 + 60_000,
        fetchFn: secondFetch,
        storage,
      }),
    ).toBe('1.2.0');
    expect(secondFetch).not.toHaveBeenCalled();

    // Same day, after member installed 1.2.0: cached 1.2.0 is no longer newer
    expect(
      await checkForNewerApk({
        platform: 'android',
        installedVersion: '1.2.0',
        now: () => DAY_1 + 120_000,
        fetchFn: secondFetch,
        storage,
      }),
    ).toBeNull();
    expect(secondFetch).not.toHaveBeenCalled();

    // After 24h: fetches again and sees 1.3.0
    expect(
      await checkForNewerApk({
        platform: 'android',
        installedVersion: '1.2.0',
        now: () => DAY_1 + APK_RELEASE_CHECK_INTERVAL_MS,
        fetchFn: secondFetch,
        storage,
      }),
    ).toBe('1.3.0');
    expect(secondFetch).toHaveBeenCalledTimes(1);
  });

  test('never runs on web or non-Android platforms', async () => {
    const storage = makeMemoryStorage();
    const fetchFn = makeOkFetch('v2.0.0');

    for (const platform of ['web', 'ios'] as const) {
      const result = await checkForNewerApk({
        platform,
        installedVersion: '1.0.0',
        now: () => DAY_1,
        fetchFn,
        storage,
      });
      expect(result).toBeNull();
    }
    expect(fetchFn).not.toHaveBeenCalled();
    expect(storage.getItem).not.toHaveBeenCalled();
  });
});
