/* global __dirname, afterEach, beforeEach, describe, expect, test */
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { resolveNextVersion } = require('../scripts/bump-version');

const REPO_ROOT = path.resolve(__dirname, '..');
const SCRIPTS_TO_COPY = [
  'require-clean-main.sh',
  'load-android-env.sh',
  'bump-version.js',
  'release-android.sh',
];

const TEST_GIT_IDENTITY_ENV = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

function runGit(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ...TEST_GIT_IDENTITY_ENV,
    },
  });
}

function createSandbox({ buildFails = false, ghReleaseFails = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lunari-release-android-'));
  const remoteDir = path.join(root, 'origin.git');
  const repoDir = path.join(root, 'repo');
  const stubBinDir = path.join(root, 'bin');
  const ghLogPath = path.join(root, 'gh-args.txt');
  const buildLogPath = path.join(root, 'build-called.txt');
  const fakeGoogleServicesPath = path.join(root, 'google-services.json');
  fs.writeFileSync(fakeGoogleServicesPath, '{"project_info":{}}');

  fs.mkdirSync(remoteDir);
  fs.mkdirSync(repoDir);
  fs.mkdirSync(stubBinDir);

  runGit(remoteDir, ['init', '--bare', '--initial-branch=main']);
  runGit(repoDir, ['init', '--initial-branch=main']);
  runGit(repoDir, ['remote', 'add', 'origin', remoteDir]);

  const scriptsDir = path.join(repoDir, 'scripts');
  fs.mkdirSync(scriptsDir);
  for (const name of SCRIPTS_TO_COPY) {
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts', name), path.join(scriptsDir, name));
    fs.chmodSync(path.join(scriptsDir, name), 0o755);
  }

  // Stub build-android.sh so tests never invoke Gradle or EAS.
  const stubBuildScript = buildFails
    ? `#!/usr/bin/env bash\necho "called" > "${buildLogPath}"\necho "Simulated build failure" >&2\nexit 1\n`
    : `#!/usr/bin/env bash\necho "called" > "${buildLogPath}"\nmkdir -p build\nprintf 'fake-apk-bytes' > build/lunari-preview.apk\n`;
  fs.writeFileSync(path.join(scriptsDir, 'build-android.sh'), stubBuildScript, { mode: 0o755 });

  fs.writeFileSync(path.join(repoDir, '.gitignore'), '.env\nbuild/\n*.apk\n');
  fs.writeFileSync(
    path.join(repoDir, '.env'),
    'EXPO_PUBLIC_SUPABASE_URL=https://example.supabase.co\nEXPO_PUBLIC_SUPABASE_ANON_KEY=anon-key\n',
  );
  fs.writeFileSync(
    path.join(repoDir, 'app.json'),
    `${JSON.stringify({ expo: { name: 'Lunari', version: '1.0.0' } }, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(repoDir, 'package.json'),
    `${JSON.stringify({ name: 'lunari', version: '1.0.0' }, null, 2)}\n`,
  );

  runGit(repoDir, ['add', '.']);
  runGit(repoDir, ['commit', '-m', 'Initial commit']);
  runGit(repoDir, ['push', '-u', 'origin', 'main']);

  // Stub gh CLI: succeeds on `auth status`, records `release create` arguments and asset basename.
  const stubGhPath = path.join(stubBinDir, 'gh');
  fs.writeFileSync(
    stubGhPath,
    `#!/usr/bin/env bash
if [[ "$1" == "auth" && "$2" == "status" ]]; then
  exit 0
fi
printf '%s\\n' "$@" > "${ghLogPath}"
${ghReleaseFails ? 'echo "simulated release failure" >&2\nexit 1\n' : ''}`,
    { mode: 0o755 },
  );

  return {
    root,
    repoDir,
    remoteDir,
    stubBinDir,
    ghLogPath,
    buildLogPath,
    fakeGoogleServicesPath,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

function runRelease(sandbox, args = [], envOverrides = {}) {
  return spawnSync('bash', [path.join(sandbox.repoDir, 'scripts', 'release-android.sh'), ...args], {
    cwd: sandbox.repoDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      ...TEST_GIT_IDENTITY_ENV,
      PATH: `${sandbox.stubBinDir}:${process.env.PATH ?? ''}`,
      EXPO_PUBLIC_SUPABASE_URL: '',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: '',
      GOOGLE_SERVICES_JSON: sandbox.fakeGoogleServicesPath,
      ...envOverrides,
    },
  });
}

describe('bump-version helper', () => {
  test('resolves patch, minor, major, and explicit higher semver versions', () => {
    expect(resolveNextVersion('1.0.0', 'patch')).toBe('1.0.1');
    expect(resolveNextVersion('1.0.0', 'minor')).toBe('1.1.0');
    expect(resolveNextVersion('1.2.3', 'major')).toBe('2.0.0');
    expect(resolveNextVersion('1.0.0', '1.1.0')).toBe('1.1.0');
    expect(resolveNextVersion('1.1.0', '1.1.1')).toBe('1.1.1');
  });

  test('rejects invalid, equal, or lower versions', () => {
    expect(() => resolveNextVersion('1.0.0', '')).toThrow(/Specify a version bump/);
    expect(() => resolveNextVersion('1.0.0', 'v1.1.0')).toThrow(/Invalid version/);
    expect(() => resolveNextVersion('1.0.0', '1.0.0')).toThrow(/must be greater/);
    expect(() => resolveNextVersion('1.2.0', '1.1.9')).toThrow(/must be greater/);
  });
});

describe('release-android.sh', () => {
  let sandbox;

  beforeEach(() => {
    sandbox = createSandbox();
  });

  afterEach(() => {
    sandbox.cleanup();
  });

  test('refuses when version argument is missing or invalid', () => {
    const missing = runRelease(sandbox);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('Usage: npm run release:android');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);

    const lower = runRelease(sandbox, ['1.0.0']);
    expect(lower.status).toBe(1);
    expect(lower.stderr).toContain('must be greater');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
  });

  test('refuses on a non-main branch', () => {
    runGit(sandbox.repoDir, ['checkout', '-b', 'feature-branch']);
    const result = runRelease(sandbox, ['minor']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("must be on branch 'main'");
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
  });

  test('refuses when working tree is dirty', () => {
    fs.writeFileSync(path.join(sandbox.repoDir, 'dirty.txt'), 'uncommitted');
    const result = runRelease(sandbox, ['minor']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('uncommitted or untracked changes');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
  });

  test('refuses when local main is ahead or behind origin/main', () => {
    fs.writeFileSync(path.join(sandbox.repoDir, 'ahead.txt'), 'local');
    runGit(sandbox.repoDir, ['add', 'ahead.txt']);
    runGit(sandbox.repoDir, ['commit', '-m', 'Unpushed']);
    const ahead = runRelease(sandbox, ['minor']);
    expect(ahead.status).toBe(1);
    expect(ahead.stderr).toContain('not level with origin/main (ahead 1, behind 0)');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);

    runGit(sandbox.repoDir, ['reset', '--hard', 'origin/main']);
    const otherClone = path.join(sandbox.root, 'other');
    runGit(sandbox.root, ['clone', sandbox.remoteDir, otherClone]);
    fs.writeFileSync(path.join(otherClone, 'remote.txt'), 'remote');
    runGit(otherClone, ['add', 'remote.txt']);
    runGit(otherClone, ['commit', '-m', 'Remote']);
    runGit(otherClone, ['push', 'origin', 'main']);

    const behind = runRelease(sandbox, ['minor']);
    expect(behind.status).toBe(1);
    expect(behind.stderr).toContain('not level with origin/main (ahead 0, behind 1)');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
  });

  test('refuses when the target tag already exists', () => {
    runGit(sandbox.repoDir, ['tag', 'v1.1.0']);
    const result = runRelease(sandbox, ['1.1.0']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('tag v1.1.0 already exists');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
  });

  test('refuses when remote tag lookup fails', () => {
    const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    const stubGitPath = path.join(sandbox.stubBinDir, 'git');
    fs.writeFileSync(
      stubGitPath,
      `#!/usr/bin/env bash
if [[ "$1" == "ls-remote" ]]; then
  echo "fatal: simulated network error" >&2
  exit 128
fi
exec "${realGit}" "$@"
`,
      { mode: 0o755 },
    );

    const result = runRelease(sandbox, ['1.1.0']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('simulated network error');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
    const appJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'app.json'), 'utf8'));
    const pkgJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'package.json'), 'utf8'));
    expect(appJson.expo.version).toBe('1.0.0');
    expect(pkgJson.version).toBe('1.0.0');
  });

  test('refuses when GOOGLE_SERVICES_JSON file is missing', () => {
    const missingPath = path.join(sandbox.root, 'missing-google-services.json');
    const result = runRelease(sandbox, ['1.1.0'], {
      GOOGLE_SERVICES_JSON: missingPath,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(missingPath);
    expect(result.stderr).toContain('Refusing to release');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(false);
    const appJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'app.json'), 'utf8'));
    const pkgJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'package.json'), 'utf8'));
    expect(appJson.expo.version).toBe('1.0.0');
    expect(pkgJson.version).toBe('1.0.0');
  });

  test('restores both index and working tree if git commit fails', () => {
    const hookPath = path.join(sandbox.repoDir, '.git', 'hooks', 'pre-commit');
    fs.writeFileSync(hookPath, '#!/usr/bin/env bash\necho "hook blocked commit" >&2\nexit 1\n', {
      mode: 0o755,
    });

    const result = runRelease(sandbox, ['minor']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('hook blocked commit');
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(true);
    expect(fs.existsSync(sandbox.ghLogPath)).toBe(false);

    const appJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'app.json'), 'utf8'));
    const pkgJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'package.json'), 'utf8'));
    expect(appJson.expo.version).toBe('1.0.0');
    expect(pkgJson.version).toBe('1.0.0');
    expect(runGit(sandbox.repoDir, ['status', '--porcelain']).trim()).toBe('');
  });

  test('prints retry command if gh release create fails after pushing', () => {
    sandbox.cleanup();
    sandbox = createSandbox({ ghReleaseFails: true });

    const result = runRelease(sandbox, ['1.1.0']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Release v1.1.0 was pushed to origin, but 'gh release create' failed.");
    expect(result.stderr).toContain('build/lunari-preview.apk');
    expect(result.stderr).toContain('gh release create "v1.1.0"');
    expect(result.stderr).toContain('lunari.apk');
    expect(runGit(sandbox.repoDir, ['rev-parse', 'HEAD']).trim()).toBe(
      runGit(sandbox.repoDir, ['rev-parse', 'origin/main']).trim(),
    );
  });

  test('restores app.json and package.json if the local build fails', () => {
    sandbox.cleanup();
    sandbox = createSandbox({ buildFails: true });

    const result = runRelease(sandbox, ['minor']);
    expect(result.status).toBe(1);
    expect(fs.existsSync(sandbox.buildLogPath)).toBe(true);
    expect(fs.existsSync(sandbox.ghLogPath)).toBe(false);

    const appJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'app.json'), 'utf8'));
    const pkgJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'package.json'), 'utf8'));
    expect(appJson.expo.version).toBe('1.0.0');
    expect(pkgJson.version).toBe('1.0.0');
    expect(runGit(sandbox.repoDir, ['status', '--porcelain']).trim()).toBe('');
  });

  test('bumps version, builds locally, tags v1.1.0, uploads lunari.apk, and keeps APK out of git', () => {
    const result = runRelease(sandbox, ['1.1.0']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Supabase migration');
    expect(result.stdout).toContain(
      'https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk',
    );

    // Version bumped in app.json and package.json
    const appJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'app.json'), 'utf8'));
    const pkgJson = JSON.parse(fs.readFileSync(path.join(sandbox.repoDir, 'package.json'), 'utf8'));
    expect(appJson.expo.version).toBe('1.1.0');
    expect(pkgJson.version).toBe('1.1.0');

    // Committed and tagged on main and pushed to origin, with APK never tracked in git
    expect(runGit(sandbox.repoDir, ['log', '-1', '--pretty=%s']).trim()).toBe('Release v1.1.0');
    expect(runGit(sandbox.repoDir, ['tag', '--list', 'v1.1.0']).trim()).toBe('v1.1.0');
    expect(runGit(sandbox.repoDir, ['rev-parse', 'HEAD']).trim()).toBe(
      runGit(sandbox.repoDir, ['rev-parse', 'origin/main']).trim(),
    );
    expect(runGit(sandbox.repoDir, ['ls-tree', '-r', '--name-only', 'HEAD'])).not.toContain('.apk');

    // gh release create uploaded an asset named exactly `lunari.apk`
    const ghArgs = fs.readFileSync(sandbox.ghLogPath, 'utf8').trim().split('\n');
    expect(ghArgs[0]).toBe('release');
    expect(ghArgs[1]).toBe('create');
    expect(ghArgs[2]).toBe('v1.1.0');
    expect(path.basename(ghArgs[3])).toBe('lunari.apk');
  });
});
