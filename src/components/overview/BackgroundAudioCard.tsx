import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Headphones } from 'lucide-react-native';
import { formatDuration } from '../../domain/time';
import type { BackgroundAudioItem } from '../../domain/types';
import { useTheme } from '../../theme';
import { AppIcon, Card } from '../ui';
import { formatBackgroundAudioAccessibilityLabel } from '../ui/accessibility';

export function BackgroundAudioCard({
  items,
  onPressApp,
}: {
  items: BackgroundAudioItem[];
  onPressApp: (packageName: string) => void;
}) {
  const theme = useTheme();
  if (items.length === 0) {
    return null;
  }

  return (
    <Card>
      <View style={styles.header}>
        <Headphones size={16} color={theme.colors.primary} />
        <Text style={[styles.title, { color: theme.colors.text }]}>
          Screen-Off Audio & Services
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        {items.slice(0, 3).map((b) => (
          <Pressable
            key={b.packageName}
            accessibilityRole="button"
            accessibilityLabel={formatBackgroundAudioAccessibilityLabel(b)}
            onPress={() => onPressApp(b.packageName)}
            style={({ pressed }) => [styles.flowRow, pressed && { opacity: 0.7 }]}
          >
            <AppIcon
              appName={b.appName}
              packageName={b.packageName}
              iconUri={b.iconUri}
              size={26}
            />
            <Text style={[styles.flowName, { color: theme.colors.text }]} numberOfLines={1}>
              {b.appName}
            </Text>
            <Text style={[styles.flowStat, { color: theme.colors.textSecondary }]}>
              {formatDuration(b.bgServiceMs)}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flowName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  flowStat: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
