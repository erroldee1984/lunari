/* global __dirname, afterEach, beforeEach, describe, expect, test */
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');
const SCRIPTS_TO_COPY = ['require-clean-main.sh', 'load-android-env.sh', 'ota-update.sh', 'ota-rollback.sh'];

function runGit(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.test',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.test',
    },
  });
}

function createSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lunari-ota-scripts-'));
  const remoteDir = path.join(root, 'origin.git');
  const repoDir = path.join(root, 'repo');
  const stubBinDir = path.join(root, 'bin');
  const npxLogPath = path.join(root, 'npx-args.txt');
  const npxEnvPath = path.join(root, 'npx-env.txt');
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
  fs.writeFileSync(path.join(repoDir, '.gitignore'), '.env\n');
  fs.writeFileSync(
    path.join(repoDir, '.env'),
    'EXPO_PUBLIC_SUPABASE_URL=https://example.supabase.co\nEXPO_PUBLIC_SUPABASE_ANON_KEY=anon-key\n',
  );

  runGit(repoDir, ['add', '.']);
  runGit(repoDir, ['commit', '-m', 'Initial commit']);
  runGit(repoDir, ['push', '-u', 'origin', 'main']);

  // Stub npx so happy-path tests verify the exact eas-cli invocation without network calls.
  const stubNpxPath = path.join(stubBinDir, 'npx');
  fs.writeFileSync(
    stubNpxPath,
    `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "${npxLogPath}"\nprintf 'GOOGLE_SERVICES_JSON=%s\\n' "\${GOOGLE_SERVICES_JSON:-}" > "${npxEnvPath}"\n`,
    { mode: 0o755 },
  );

  return {
    root,
    repoDir,
    remoteDir,
    stubBinDir,
    npxLogPath,
    npxEnvPath,
    fakeGoogleServicesPath,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

function runScript(sandbox, scriptName, args = [], envOverrides = {}) {
  return spawnSync('bash', [path.join(sandbox.repoDir, 'scripts', scriptName), ...args], {
    cwd: sandbox.repoDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${sandbox.stubBinDir}:${process.env.PATH ?? ''}`,
      EXPO_PUBLIC_SUPABASE_URL: '',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: '',
      GOOGLE_SERVICES_JSON: sandbox.fakeGoogleServicesPath,
      ...envOverrides,
    },
  });
}

describe('OTA update and rollback scripts', () => {
  let sandbox;

  beforeEach(() => {
    sandbox = createSandbox();
  });

  afterEach(() => {
    sandbox.cleanup();
  });

  test('ota-update refuses when message is missing or blank', () => {
    const missing = runScript(sandbox, 'ota-update.sh');
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('Usage: npm run update');
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);

    const blank = runScript(sandbox, 'ota-update.sh', ['   ']);
    expect(blank.status).toBe(1);
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);
  });

  test.each([
    ['ota-update.sh', ['Fix calendar']],
    ['ota-rollback.sh', []],
  ])('%s refuses on a non-main branch', (script, args) => {
    runGit(sandbox.repoDir, ['checkout', '-b', 'feature-branch']);
    const result = runScript(sandbox, script, args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("must be on branch 'main'");
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);
  });

  test.each([
    ['ota-update.sh', ['Fix calendar']],
    ['ota-rollback.sh', []],
  ])('%s refuses when working tree is dirty', (script, args) => {
    fs.writeFileSync(path.join(sandbox.repoDir, 'untracked.txt'), 'dirty');
    const result = runScript(sandbox, script, args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('uncommitted or untracked changes');
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);
  });

  test.each([
    ['ota-update.sh', ['Fix calendar']],
    ['ota-rollback.sh', []],
  ])('%s refuses when local main is ahead of origin/main', (script, args) => {
    fs.writeFileSync(path.join(sandbox.repoDir, 'ahead.txt'), 'local');
    runGit(sandbox.repoDir, ['add', 'ahead.txt']);
    runGit(sandbox.repoDir, ['commit', '-m', 'Unpushed commit']);

    const result = runScript(sandbox, script, args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('not level with origin/main (ahead 1, behind 0)');
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);
  });

  test.each([
    ['ota-update.sh', ['Fix calendar']],
    ['ota-rollback.sh', []],
  ])('%s refuses when local main is behind origin/main', (script, args) => {
    const otherClone = path.join(sandbox.root, 'other');
    runGit(sandbox.root, ['clone', sandbox.remoteDir, otherClone]);
    fs.writeFileSync(path.join(otherClone, 'remote.txt'), 'remote');
    runGit(otherClone, ['add', 'remote.txt']);
    runGit(otherClone, ['commit', '-m', 'Remote commit']);
    runGit(otherClone, ['push', 'origin', 'main']);

    const result = runScript(sandbox, script, args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('not level with origin/main (ahead 0, behind 1)');
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);
  });

  test('ota-update refuses when GOOGLE_SERVICES_JSON file is missing', () => {
    const missingPath = path.join(sandbox.root, 'missing-google-services.json');
    const result = runScript(sandbox, 'ota-update.sh', ['Fix calendar'], {
      GOOGLE_SERVICES_JSON: missingPath,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(missingPath);
    expect(result.stderr).toContain('Refusing to publish OTA update');
    expect(fs.existsSync(sandbox.npxLogPath)).toBe(false);
  });

  test('ota-update publishes Android-only update to production when on clean, up-to-date main', () => {
    const result = runScript(sandbox, 'ota-update.sh', ['Fix calendar']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Supabase migration');

    const recordedArgs = fs.readFileSync(sandbox.npxLogPath, 'utf8').trim().split('\n');
    expect(recordedArgs).toEqual([
      '--yes',
      'eas-cli@28.1.1',
      'update',
      '--channel',
      'production',
      '--environment',
      'production',
      '--platform',
      'android',
      '--message',
      'Fix calendar',
    ]);
    expect(fs.readFileSync(sandbox.npxEnvPath, 'utf8').trim()).toBe(
      `GOOGLE_SERVICES_JSON=${sandbox.fakeGoogleServicesPath}`,
    );
  });

  test('ota-rollback targets Android only when on clean, up-to-date main', () => {
    const result = runScript(sandbox, 'ota-rollback.sh');
    expect(result.status).toBe(0);

    const recordedArgs = fs.readFileSync(sandbox.npxLogPath, 'utf8').trim().split('\n');
    expect(recordedArgs).toEqual([
      '--yes',
      'eas-cli@28.1.1',
      'update:rollback',
      '--platform',
      'android',
    ]);
  });
});
