// Supply the Firebase Android config from outside the public repository, and
// stamp the build time into extra.builtAt so Settings can show when this APK
// or web bundle was built.
module.exports = ({ config }) => {
  const builtAt = process.env.LUNARI_BUILT_AT || new Date().toISOString();
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;

  return {
    ...config,
    ...(googleServicesFile
      ? { android: { ...config.android, googleServicesFile } }
      : {}),
    extra: {
      ...config.extra,
      builtAt,
    },
  };
};
