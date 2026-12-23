import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Target } from 'lucide-react-native';
import { formatDuration } from '../../domain/time';
import type { WatchlistItem } from '../../domain/types';
import { useTheme } from '../../theme';
import { AppIcon, Card } from '../ui';
import { formatWatchlistRowAccessibilityLabel } from '../ui/accessibility';

export function WatchlistCard({
  watchlist,
  onPressApp,
}: {
  watchlist: WatchlistItem[];
  onPressApp: (packageName: string) => void;
}) {
  const theme = useTheme();
  if (watchlist.length === 0) {
    return null;
  }

  return (
    <Card>
      <View style={styles.header}>
        <Target size={16} color={theme.colors.primary} />
        <Text style={[styles.title, { color: theme.colors.text }]}>Today&apos;s App Budgets</Text>
      </View>
      <View style={{ gap: 10 }}>
        {watchlist.map((item) => {
          const limitMs = item.dailyLimitMinutes * 60_000;
          const pct = Math.min(100, Math.round((item.todayDurationMs / limitMs) * 100));
          const over = item.todayDurationMs > limitMs;
          return (
            <Pressable
              key={item.packageName}
              accessibilityRole="button"
              accessibilityLabel={formatWatchlistRowAccessibilityLabel(item)}
              onPress={() => onPressApp(item.packageName)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            >
              <AppIcon
                appName={item.appName}
                packageName={item.packageName}
                iconUri={item.iconUri}
                size={32}
              />
              <View style={{ flex: 1 }}>
                <View style={styles.top}>
                  <Text style={[styles.name, { color: theme.colors.text }]} numberOfLines={1}>
                    {item.appName}
                  </Text>
                  <Text
                    style={[
                      styles.meta,
                      { color: over ? theme.colors.danger : theme.colors.textSecondary },
                    ]}
                  >
                    {formatDuration(item.todayDurationMs)} / {formatDuration(limitMs)}
                  </Text>
                </View>
                <View style={[styles.track, { backgroundColor: theme.colors.surfaceTonal }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${Math.max(3, pct)}%`,
                        backgroundColor: over
                          ? theme.colors.danger
                          : pct >= 80
                          ? theme.colors.warn
                          : theme.colors.good,
                      },
                    ]}
                  />
                </View>
              </View>
            </Pressable>
          );
        })}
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  meta: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 5,
    borderRadius: 999,
    marginTop: 5,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
});
