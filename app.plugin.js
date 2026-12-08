const { withAppBuildGradle } = require('expo/config-plugins');

const DEBUGGABLE_VARIANTS_COMMENT =
  '    // Package JavaScript into debug APKs so direct sideload installs do not require Metro.';
const DEBUGGABLE_VARIANTS_SETTING = '    debuggableVariants = []';
const UNSIGNED_RELEASE_COMMENT = '            // Release signing is configured separately.';
const RELEASE_MANIFEST_SETTING =
  "    sourceSets.release.manifest.srcFile new File(projectRoot, 'config/android-release-manifest.xml')";

function withAndroidBuildSettings(config) {
  return withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;
    if (!contents.includes(DEBUGGABLE_VARIANTS_SETTING)) {
      contents = contents.replace(
        '    // debuggableVariants = ["liteDebug", "prodDebug"]',
        `${DEBUGGABLE_VARIANTS_COMMENT}\n${DEBUGGABLE_VARIANTS_SETTING}`
      );
    }
    if (!contents.includes(UNSIGNED_RELEASE_COMMENT)) {
      contents = contents.replace(
        /^(        release \{\r?\n)(?:[ \t]+\/\/[^\r\n]*\r?\n)*[ \t]+signingConfig signingConfigs\.debug[ \t]*$/m,
        `$1${UNSIGNED_RELEASE_COMMENT}`
      );
    }
    if (!contents.includes(RELEASE_MANIFEST_SETTING)) {
      contents = contents.replace(/^    buildTypes \{$/m, `${RELEASE_MANIFEST_SETTING}\n\n$&`);
    }

    if (![DEBUGGABLE_VARIANTS_SETTING, UNSIGNED_RELEASE_COMMENT, RELEASE_MANIFEST_SETTING]
      .every((setting) => contents.includes(setting))) {
      throw new Error('The Expo Android template changed. Review the Metron build settings.');
    }
    config.modResults.contents = contents;
    return config;
  });
}

module.exports = withAndroidBuildSettings;
