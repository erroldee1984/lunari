#!/usr/bin/env node
// Resolve and bump Lunari's semver version in app.json and package.json.
// Usage:
//   node scripts/bump-version.js [--print-only] <patch|minor|major|X.Y.Z>
const fs = require('node:fs');
const path = require('node:path');

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const match = SEMVER_RE.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function resolveNextVersion(currentVersion, target) {
  const current = parseSemver(currentVersion);
  if (!current) {
    throw new Error(`Current version "${currentVersion}" is not a valid X.Y.Z semver.`);
  }
  if (typeof target !== 'string' || target.trim().length === 0) {
    throw new Error('Specify a version bump: patch, minor, major, or an explicit X.Y.Z version.');
  }

  const normalized = target.trim();
  if (normalized === 'patch') {
    return `${current[0]}.${current[1]}.${current[2] + 1}`;
  }
  if (normalized === 'minor') {
    return `${current[0]}.${current[1] + 1}.0`;
  }
  if (normalized === 'major') {
    return `${current[0] + 1}.0.0`;
  }

  const explicit = parseSemver(normalized);
  if (!explicit) {
    throw new Error(`Invalid version "${target}". Use patch, minor, major, or X.Y.Z (e.g. 1.1.0).`);
  }
  if (compareSemver(explicit, current) <= 0) {
    throw new Error(
      `New version ${normalized} must be greater than current version ${currentVersion}.`,
    );
  }
  return normalized;
}

function bumpProjectVersion(repoRoot, target, { printOnly = false } = {}) {
  const appJsonPath = path.join(repoRoot, 'app.json');
  const pkgJsonPath = path.join(repoRoot, 'package.json');

  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const currentVersion = appJson?.expo?.version;
  const nextVersion = resolveNextVersion(currentVersion, target);

  if (!printOnly) {
    appJson.expo.version = nextVersion;
    pkgJson.version = nextVersion;
    fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`);
    fs.writeFileSync(pkgJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`);
  }

  return nextVersion;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let printOnly = false;
  let target;
  for (const arg of args) {
    if (arg === '--print-only') {
      printOnly = true;
    } else if (!target) {
      target = arg;
    } else {
      console.error(`Unexpected argument: ${arg}`);
      process.exit(1);
    }
  }

  try {
    const nextVersion = bumpProjectVersion(process.cwd(), target, { printOnly });
    process.stdout.write(`${nextVersion}\n`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

module.exports = {
  parseSemver,
  compareSemver,
  resolveNextVersion,
  bumpProjectVersion,
};
