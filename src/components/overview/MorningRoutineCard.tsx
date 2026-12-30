import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sunrise } from 'lucide-react-native';
import { formatDuration, formatPercent } from '../../domain/time';
import type { MorningRoutineItem } from '../../domain/types';
import { useTheme } from '../../theme';
import { AppIcon, Card } from '../ui';
import { formatMorningRoutineAccessibilityLabel } from '../ui/accessibility';

export function MorningRoutineCard({
  items,
  onPressApp,
}: {
  items: MorningRoutineItem[];
  onPressApp: (packageName: string) => void;
}) {
  const theme = useTheme();
  if (items.length === 0) {
    return null;
  }

  return (
    <Card>
      <View style={styles.header}>
        <Sunrise size={16} color={theme.colors.warn} />
        <Text style={[styles.title, { color: theme.colors.text }]}>
          First 30 Minutes of Your Day
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        {items.slice(0, 3).map((m) => (
          <Pressable
            key={m.packageName}
            accessibilityRole="button"
            accessibilityLabel={formatMorningRoutineAccessibilityLabel(m)}
            onPress={() => onPressApp(m.packageName)}
            style={({ pressed }) => [styles.flowRow, pressed && { opacity: 0.7 }]}
          >
            <AppIcon
              appName={m.appName}
              packageName={m.packageName}
              iconUri={m.iconUri}
              size={26}
            />
            <Text style={[styles.flowName, { color: theme.colors.text }]} numberOfLines={1}>
              {m.appName}
            </Text>
            <Text style={[styles.flowStat, { color: theme.colors.textSecondary }]}>
              {formatDuration(m.morningMs)} ({formatPercent(m.sharePercent)})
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
