/* global require, module */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo loads plugins as CommonJS
const { withAppBuildGradle, withGradleProperties } = require("expo/config-plugins");

/**
 * Android only lets a notification fill its whole card for apps made for Android 11 or older (API 30).
 * expo-build-properties refuses less than 31, because the Play Store does. This app isn't on the Play Store.
 */
module.exports = (config) => {
  config = withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((item) => item.key !== "android.targetSdkVersion");
    c.modResults.push({ type: "property", key: "android.targetSdkVersion", value: "30" });
    return c;
  });
  return withAppBuildGradle(config, (c) => {
    // The same Play Store rule, checked again during a release build.
    if (!c.modResults.contents.includes("ExpiredTargetSdkVersion")) c.modResults.contents += '\nandroid.lint.disable "ExpiredTargetSdkVersion"\n';
    return c;
  });
};
