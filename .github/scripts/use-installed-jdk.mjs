import { readFileSync, writeFileSync } from 'node:fs';

// Both Android jobs provision JDK 17 with setup-java. React Native's
// included build still resolves this optional JDK downloader at startup.
const file = 'node_modules/@react-native/gradle-plugin/settings.gradle.kts';
const settings = readFileSync(file, 'utf8');
const plugin = 'org.gradle.toolchains.foojay-resolver-convention';
const declaration = `plugins { id("${plugin}").version("1.0.0") }`;
const updated = settings.replace(declaration, '');
if (updated.includes(plugin)) {
  throw new Error('React Native changed the Foojay declaration. Review the CI workaround.');
}
if (updated !== settings) writeFileSync(file, updated);
