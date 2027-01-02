const OBVIOUS_BACKGROUND_PACKAGES = [
  'android',
  'com.android.systemui',
  'com.android.providers',
  'com.android.packageinstaller',
  'com.android.permissioncontroller',
  'com.google.android.packageinstaller',
  'com.google.android.permissioncontroller',
  'com.google.android.gms',
  'com.google.android.gsf',
  'com.google.android.inputmethod',
  'com.google.android.apps.nexuslauncher',
  'com.sec.android.app.launcher',
  'com.miui.home',
  'com.oneplus.launcher',
  'com.oppo.launcher',
];

const BACKGROUND_PACKAGE_PARTS = [
  '.launcher',
  '.inputmethod',
  '.keyboard',
  '.provider',
  '.providers',
  '.wallpaper',
  '.printspooler',
  '.telephony',
  '.settings',
  '.systemui',
];

function isDefaultIncludedPackage(
  packageName: string,
  options?: { isSystemApp?: boolean; isLaunchable?: boolean }
): boolean {
  const normalized = packageName.toLowerCase();
  if (OBVIOUS_BACKGROUND_PACKAGES.some((name) => normalized === name || normalized.startsWith(`${name}.`))) {
    return false;
  }
  if (BACKGROUND_PACKAGE_PARTS.some((part) => normalized.includes(part))) {
    return false;
  }
  // System services without a launcher icon are almost always background noise
  if (options?.isSystemApp && options.isLaunchable === false) {
    return false;
  }
  return true;
}

export function resolveIncluded(
  packageName: string,
  preference: boolean | null,
  options?: { isSystemApp?: boolean; isLaunchable?: boolean }
): boolean {
  return preference ?? isDefaultIncludedPackage(packageName, options);
}

export type AppQuickFilter = 'all' | 'budgeted' | 'customized';

export function matchesAppQuickFilter(
  app: {
    dailyLimitMinutes: number | null;
    preferenceIncluded: boolean | null;
    customCategory: string | null;
  },
  mode: AppQuickFilter
): boolean {
  switch (mode) {
    case 'budgeted':
      return app.dailyLimitMinutes != null && app.dailyLimitMinutes > 0;
    case 'customized':
      return (
        app.preferenceIncluded != null ||
        app.customCategory != null ||
        app.dailyLimitMinutes != null
      );
    case 'all':
    default:
      return true;
  }
}

export const PACKAGE_FILTER_SQL = {
  excludedNames: OBVIOUS_BACKGROUND_PACKAGES.map(() => '?').join(', '),
  excludedPrefixes: OBVIOUS_BACKGROUND_PACKAGES.map(() => 'instr(normalized, ?) = 1').join(' OR '),
  excludedFragments: BACKGROUND_PACKAGE_PARTS.map(() => 'instr(normalized, ?) > 0').join(' OR '),
  bindings: [
    ...OBVIOUS_BACKGROUND_PACKAGES,
    ...OBVIOUS_BACKGROUND_PACKAGES.map((name) => `${name}.`),
    ...BACKGROUND_PACKAGE_PARTS,
  ],
};
