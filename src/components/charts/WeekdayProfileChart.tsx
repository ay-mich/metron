import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDuration, formatHoursAxis } from '../../domain/time';
import type { WeekdayProfileItem } from '../../domain/types';
import { useTheme } from '../../theme';
import {
  formatWeekdayFullName,
  formatWeekdayProfileAccessibilityLabel,
} from '../ui/accessibility';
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
  const [selectedWeekday, setSelectedWeekday] = useState<number | null>(null);
  const maxMs = Math.max(...profile.map((p) => p.avgDurationMs), 0);
  if (maxMs <= 0) {
    return null;
  }

  const diffPct =
    weekdayAvgMs > 0 ? Math.round(((weekendAvgMs - weekdayAvgMs) / weekdayAvgMs) * 100) : null;
  const selected =
    selectedWeekday != null ? profile.find((p) => p.weekday === selectedWeekday) ?? null : null;
  const selectedIsWeekend = selected != null && selected.weekday >= 5;
  const selectedGroupAvgMs = selectedIsWeekend ? weekendAvgMs : weekdayAvgMs;
  const selectedGroupDeltaPct =
    selected != null && selected.avgDurationMs > 0 && selectedGroupAvgMs > 0
      ? Math.round(((selected.avgDurationMs - selectedGroupAvgMs) / selectedGroupAvgMs) * 100)
      : null;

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

      <View style={[chartStyles.readoutBar, { backgroundColor: theme.colors.surfaceTonal }]}>
        {selected ? (
          <View>
            <Text style={[chartStyles.readoutPrimary, styles.tabularText, { color: theme.colors.text }]}>
              {formatWeekdayFullName(selected.weekday, selected.label)} ·{' '}
              {selected.avgDurationMs > 0
                ? `avg ${formatDuration(selected.avgDurationMs)} / day`
                : 'No recorded usage'}
            </Text>
            {selectedGroupDeltaPct != null ? (
              <Text
                style={[
                  chartStyles.readoutSecondary,
                  styles.tabularText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {Math.abs(selectedGroupDeltaPct) < 5
                  ? `In line with ${selectedIsWeekend ? 'weekend' : 'weekday'} average`
                  : selectedGroupDeltaPct > 0
                  ? `${selectedGroupDeltaPct}% above ${selectedIsWeekend ? 'weekend' : 'weekday'} average`
                  : `${Math.abs(selectedGroupDeltaPct)}% below ${selectedIsWeekend ? 'weekend' : 'weekday'} average`}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text style={[chartStyles.readoutHint, { color: theme.colors.textMuted }]}>
            Tap any day to inspect its daily average
          </Text>
        )}
      </View>

      <View style={chartStyles.wdBarsRow}>
        {profile.map((item) => {
          const isWeekend = item.weekday >= 5;
          const isSelected = selected?.weekday === item.weekday;
          const opacity = selected != null && !isSelected ? 0.42 : 1;
          const pct = Math.max(4, Math.round((item.avgDurationMs / maxMs) * 100));
          return (
            <Pressable
              key={item.weekday}
              accessibilityRole="button"
              accessibilityLabel={formatWeekdayProfileAccessibilityLabel(item)}
              accessibilityState={{ selected: isSelected }}
              onPress={() =>
                setSelectedWeekday((prev) => (prev === item.weekday ? null : item.weekday))
              }
              style={[chartStyles.wdCol, { opacity }]}
            >
              <Text
                style={[
                  chartStyles.wdValue,
                  styles.tabularText,
                  { color: isSelected ? theme.colors.text : theme.colors.textMuted },
                ]}
              >
                {item.avgDurationMs > 0 ? formatHoursAxis(item.avgDurationMs) : ''}
              </Text>
              <View style={chartStyles.wdTrack}>
                <View
                  style={[
                    chartStyles.wdBar,
                    {
                      height: `${item.avgDurationMs > 0 ? pct : 0}%`,
                      backgroundColor: isSelected
                        ? theme.colors.chartBarSelected
                        : isWeekend
                        ? theme.colors.accent
                        : theme.colors.primary,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  chartStyles.wdLabel,
                  {
                    color: isSelected
                      ? theme.colors.text
                      : isWeekend
                      ? theme.colors.accent
                      : theme.colors.textMuted,
                    fontWeight: isSelected ? '700' : '600',
                  },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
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
    marginBottom: 12,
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
    fontVariant: ['tabular-nums'],
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
});
