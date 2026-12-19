// Keep the default balanced skips and also skip expo.extra because
// app.config.js stamps extra.builtAt at evaluation time. Without this, every
// build and OTA update would compute a different fingerprint runtimeVersion.
module.exports = {
  sourceSkips: [
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'ExpoConfigExtraSection',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
  ],
};
