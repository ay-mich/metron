import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatDuration, formatHoursAxis } from '../../domain/time';
import type { MonthlyTotal } from '../../domain/types';
import { useTheme } from '../../theme';
import { chartStyles } from './scale';

export function MonthlyTrendChart({ months }: { months: MonthlyTotal[] }) {
  const theme = useTheme();
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  if (months.length < 2) {
    return null;
  }
  const maxAvgMs = Math.max(...months.map((m) => m.dailyAverageMs), 1);
  const selected = selectedMonth ? months.find((m) => m.month === selectedMonth) ?? null : null;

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
      <Text style={[chartStyles.title, { color: theme.colors.text }]}>Monthly Daily Average</Text>
      <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted, marginBottom: 10 }]}>
        Long-term trend across all stored history ({months.length} months)
      </Text>

      <View style={[chartStyles.readoutBar, { backgroundColor: theme.colors.surfaceTonal }]}>
        {selected ? (
          <View>
            <Text style={[chartStyles.readoutPrimary, { color: theme.colors.text }]}>
              {selected.month} ({selected.label})
            </Text>
            <Text style={[chartStyles.readoutSecondary, { color: theme.colors.textSecondary }]}>
              Avg {formatDuration(selected.dailyAverageMs)} / day · Total{' '}
              {formatDuration(selected.durationMs)} across {selected.days} active{' '}
              {selected.days === 1 ? 'day' : 'days'}
            </Text>
          </View>
        ) : (
          <Text style={[chartStyles.readoutHint, { color: theme.colors.textMuted }]}>
            Tap any month to inspect
          </Text>
        )}
      </View>

      <View style={chartStyles.wdBarsRow}>
        {months.map((m) => {
          const pct = Math.max(6, Math.round((m.dailyAverageMs / maxAvgMs) * 100));
          const isSelected = selected?.month === m.month;
          const opacity = selected != null && !isSelected ? 0.42 : 1;
          return (
            <Pressable
              key={m.month}
              accessibilityRole="button"
              accessibilityLabel={`${m.month}: ${formatDuration(m.dailyAverageMs)} per day`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => setSelectedMonth((prev) => (prev === m.month ? null : m.month))}
              style={[chartStyles.wdCol, { opacity }]}
            >
              <Text
                style={[
                  chartStyles.wdValue,
                  { color: isSelected ? theme.colors.text : theme.colors.textMuted },
                ]}
              >
                {formatHoursAxis(m.dailyAverageMs)}
              </Text>
              <View style={chartStyles.wdTrack}>
                <View
                  style={[
                    chartStyles.wdBar,
                    {
                      height: `${pct}%`,
                      backgroundColor: isSelected
                        ? theme.colors.chartBarSelected
                        : theme.colors.primary,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  chartStyles.wdLabel,
                  {
                    color: isSelected ? theme.colors.text : theme.colors.textMuted,
                    fontWeight: isSelected ? '700' : '600',
                  },
                ]}
              >
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
