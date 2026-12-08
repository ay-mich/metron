import { StyleSheet, Text, View } from 'react-native';
import { formatDuration, formatHoursAxis } from '../../domain/time';
import type { WeekdayProfileItem } from '../../domain/types';
import { useTheme } from '../../theme';
import { chartStyles } from './scale';

export function WeekdayProfileChart({
  profile,
  weekdayAvgMs,
  weekendAvgMs,
}: {
  profile: WeekdayProfileItem[];
  weekdayAvgMs: number;
  weekendAvgMs: number;
}) {
  const theme = useTheme();
  const maxMs = Math.max(...profile.map((p) => p.avgDurationMs), 0);
  if (maxMs <= 0) {
    return null;
  }

  const diffPct =
    weekdayAvgMs > 0 ? Math.round(((weekendAvgMs - weekdayAvgMs) / weekdayAvgMs) * 100) : null;

  return (
    <View
      style={[
        chartStyles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
        },
      ]}
    >
      <Text style={[chartStyles.title, { color: theme.colors.text }]}>Weekday vs. Weekend</Text>
      {diffPct != null ? (
        <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted, marginBottom: 12 }]}>
          {Math.abs(diffPct) < 5
            ? 'Similar usage on weekdays and weekends'
            : diffPct > 0
            ? `Weekends are ${diffPct}% higher than weekdays`
            : `Weekdays are ${Math.abs(diffPct)}% higher than weekends`}
        </Text>
      ) : null}

      <View style={styles.splitRow}>
        <View style={[styles.splitBox, { backgroundColor: theme.colors.surfaceTonal }]}>
          <Text style={[styles.splitLabel, { color: theme.colors.textMuted }]}>Weekdays avg</Text>
          <Text style={[styles.splitValue, { color: theme.colors.text }]}>
            {formatDuration(weekdayAvgMs)}
          </Text>
        </View>
        <View style={[styles.splitBox, { backgroundColor: theme.colors.surfaceTonal }]}>
          <Text style={[styles.splitLabel, { color: theme.colors.textMuted }]}>Weekends avg</Text>
          <Text style={[styles.splitValue, { color: theme.colors.text }]}>
            {formatDuration(weekendAvgMs)}
          </Text>
        </View>
      </View>

      <View style={chartStyles.wdBarsRow}>
        {profile.map((item) => {
          const isWeekend = item.weekday >= 5;
          const pct = Math.max(4, Math.round((item.avgDurationMs / maxMs) * 100));
          return (
            <View key={item.label} style={chartStyles.wdCol}>
              <Text style={[chartStyles.wdValue, { color: theme.colors.textMuted }]}>
                {item.avgDurationMs > 0 ? formatHoursAxis(item.avgDurationMs) : ''}
              </Text>
              <View style={chartStyles.wdTrack}>
                <View
                  style={[
                    chartStyles.wdBar,
                    {
                      height: `${item.avgDurationMs > 0 ? pct : 0}%`,
                      backgroundColor: isWeekend ? theme.colors.accent : theme.colors.primary,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  chartStyles.wdLabel,
                  { color: isWeekend ? theme.colors.accent : theme.colors.textMuted },
                ]}
              >
                {item.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  splitRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  splitBox: {
    flex: 1,
    borderRadius: 10,
    padding: 10,
  },
  splitLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  splitValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
});
