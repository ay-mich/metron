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

export function parsePackageNameParam(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') return null;
  if (value === '.' || value === '..') return null;
  return /^[a-zA-Z0-9._-]{1,255}$/.test(value) ? value : null;
}

export function resolveCachedAppIconUri(
  iconUri: string | null | undefined,
  packageName: string,
  appIconDirectory: string
): string | null {
  if (!iconUri || !packageName.trim() || !appIconDirectory.trim()) return null;
  const dir = appIconDirectory.replace(/\/$/, '');
  const safePackage = packageName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const cachedIcon = `${dir}/${safePackage}.png`;
  // The native module returns Java file URIs. Only load the icon for this app from our cache.
  const normalized = iconUri.replace(/^file:\/(?!\/)/, 'file:///');
  return normalized === cachedIcon ? cachedIcon : null;
}
