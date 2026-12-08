const KNOWN_PACKAGE_NAMES: Record<string, string> = {
  'com.android.chrome': 'Chrome',
  'com.google.android.apps.youtube.kids': 'YouTube Kids',
  'com.google.android.gm': 'Gmail',
  'com.google.android.googlequicksearchbox': 'Google',
  'com.google.android.youtube': 'YouTube',
  'com.instagram.android': 'Instagram',
  'com.openai.chatgpt': 'ChatGPT',
  'com.reddit.frontpage': 'Reddit',
  'com.spotify.music': 'Spotify',
  'com.twitter.android': 'X',
  'com.whatsapp': 'WhatsApp',
};

const PACKAGE_PREFIXES = /^(com|org|net|io|app|android|co|me)\./;

export function displayAppName(appName: string, packageName: string): string {
  const known = KNOWN_PACKAGE_NAMES[packageName];
  if (known) {
    return known;
  }

  if (!looksLikePackageName(appName)) {
    return appName;
  }

  return humanizePackageName(packageName);
}

function looksLikePackageName(value: string): boolean {
  return PACKAGE_PREFIXES.test(value.toLowerCase()) && value.includes('.');
}

function humanizePackageName(packageName: string): string {
  const parts = packageName
    .split('.')
    .filter((part) => !['com', 'org', 'net', 'io', 'app', 'android', 'google', 'apps'].includes(part));
  const candidate = parts.at(-1) ?? packageName;
  return candidate
    .split(/[_-]/)
    .filter(Boolean)
    .map((word) => word.slice(0, 1).toUpperCase() + word.slice(1))
    .join(' ');
}
