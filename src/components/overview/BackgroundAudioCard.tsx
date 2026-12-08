import { StyleSheet, Text, View } from 'react-native';
import { Headphones } from 'lucide-react-native';
import { formatDuration } from '../../domain/time';
import type { BackgroundAudioItem } from '../../domain/types';
import { useTheme } from '../../theme';
import { AppIcon, Card } from '../ui';

export function BackgroundAudioCard({ items }: { items: BackgroundAudioItem[] }) {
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
          <View key={b.packageName} style={styles.flowRow}>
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
          </View>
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
  },
});
