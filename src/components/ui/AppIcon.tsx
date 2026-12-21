import { Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { resolveCachedAppIconUri } from '../../domain/appNames';

const AVATAR_PALETTE = [
  '#0F766E',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#D97706',
  '#059669',
  '#4F46E5',
  '#DC2626',
];
const APP_ICON_DIRECTORY = `${Paths.cache.uri.replace(/\/$/, '')}/app_icons`;

function colorForString(value: string): string {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function AppIcon({
  appName,
  packageName,
  iconUri,
  size = 40,
}: {
  appName: string;
  packageName: string;
  iconUri: string | null;
  size?: number;
}) {
  const radius = Math.round(size * 0.24);
  const cachedIcon = resolveCachedAppIconUri(iconUri, packageName, APP_ICON_DIRECTORY);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  useEffect(() => {
    setFailedUri(null);
  }, [cachedIcon, iconUri]);

  if (cachedIcon && failedUri !== cachedIcon) {
    return (
      <Image
        source={{ uri: cachedIcon }}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
        onError={() => setFailedUri(cachedIcon)}
      />
    );
  }
  const bg = colorForString(packageName);
  const letter = (appName.trim() || packageName.trim() || '?').slice(0, 1).toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: Math.round(size * 0.42), fontWeight: '700' }}>
        {letter}
      </Text>
    </View>
  );
}
