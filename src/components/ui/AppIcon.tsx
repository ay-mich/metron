import { Paths } from 'expo-file-system';
import { Image, Text, View } from 'react-native';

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
  const cachedIcon = `${APP_ICON_DIRECTORY}/${packageName.replace(/[^a-zA-Z0-9._-]/g, '_')}.png`;
  // The native module returns Java file URIs. Only load the icon for this app from our cache.
  if (iconUri?.replace(/^file:\/(?!\/)/, 'file:///') === cachedIcon) {
    return (
      <Image
        source={{ uri: cachedIcon }}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
      />
    );
  }
  const bg = colorForString(packageName);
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
        {(appName || '?').slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}
