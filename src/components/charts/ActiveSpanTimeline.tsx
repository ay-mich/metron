import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { formatDuration, formatWeekdayShort } from '../../domain/time';
import type { ActiveSpanDay } from '../../domain/types';
import { useTheme } from '../../theme';
import {
  formatActiveSpanDayAccessibilityLabel,
  formatMinuteOfDayShort,
} from '../ui/accessibility';
import { chartStyles } from './scale';

export function ActiveSpanTimeline({
  days,
  avgOvernightBreakMs,
  onPressDay,
}: {
  days: ActiveSpanDay[];
  avgOvernightBreakMs: number | null;
  onPressDay?: (date: string) => void;
}) {
  const theme = useTheme();
  const hasAny = days.some((d) => d.firstMinuteOfDay != null && d.lastMinuteOfDay != null);
  if (!hasAny) {
    return null;
  }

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
      <View style={chartStyles.headerRow}>
        <View style={chartStyles.flex}>
          <Text style={[chartStyles.title, { color: theme.colors.text }]}>Active Day Span</Text>
          <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted }]}>
            {onPressDay
              ? 'First pickup to last active · tap any day for details'
              : 'First pickup to last active · spots bedtime drift'}
          </Text>
        </View>
        {avgOvernightBreakMs ? (
          <View style={[chartStyles.avgPill, { backgroundColor: theme.colors.goodBg }]}>
            <Text style={[chartStyles.avgPillText, { color: theme.colors.good }]}>
              {formatDuration(avgOvernightBreakMs)} sleep gap
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.spanAxisRow}>
        <View style={{ width: 34 }} />
        <View style={styles.spanAxisLabels}>
          <Text style={[styles.spanAxisText, { color: theme.colors.textMuted }]}>12a</Text>
          <Text style={[styles.spanAxisText, { color: theme.colors.textMuted }]}>6a</Text>
          <Text style={[styles.spanAxisText, { color: theme.colors.textMuted }]}>12p</Text>
          <Text style={[styles.spanAxisText, { color: theme.colors.textMuted }]}>6p</Text>
          <Text style={[styles.spanAxisText, { color: theme.colors.textMuted }]}>12a</Text>
        </View>
        {onPressDay ? <View style={styles.chevronSpacer} /> : null}
      </View>

      {days.map((d) => {
        const startMin = d.firstMinuteOfDay;
        const endMin = d.lastMinuteOfDay;
        const leftPct = startMin != null ? (startMin / 1440) * 100 : 0;
        const widthPct =
          startMin != null && endMin != null
            ? Math.max(3, ((Math.max(endMin, startMin + 15) - startMin) / 1440) * 100)
            : 0;
        const lateBedtime = endMin != null && endMin >= 23 * 60;
        const baseLabel = formatActiveSpanDayAccessibilityLabel(d);

        const rowBody = (
          <>
            <Text style={[chartStyles.hmRowLabel, { color: theme.colors.textSecondary }]}>
              {formatWeekdayShort(d.date)}
            </Text>
            <View style={chartStyles.flex}>
              <View style={[styles.spanTrack, { backgroundColor: theme.colors.surfaceTonal }]}>
                {widthPct > 0 ? (
                  <View
                    style={[
                      styles.spanFill,
                      {
                        left: `${leftPct}%`,
                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                        backgroundColor: lateBedtime ? theme.colors.warn : theme.colors.primary,
                      },
                    ]}
                  />
                ) : null}
              </View>
              {startMin != null && endMin != null ? (
                <Text style={[styles.spanTimeHint, { color: theme.colors.textMuted }]}>
                  {formatMinuteOfDayShort(startMin)} – {formatMinuteOfDayShort(endMin)}
                  {d.overnightBreakMs ? ` · ${formatDuration(d.overnightBreakMs)} overnight` : ''}
                </Text>
              ) : null}
            </View>
            {onPressDay ? <ChevronRight size={14} color={theme.colors.textMuted} /> : null}
          </>
        );

        if (onPressDay) {
          return (
            <Pressable
              key={d.date}
              accessibilityRole="button"
              accessibilityLabel={`${baseLabel}, open day detail`}
              onPress={() => onPressDay(d.date)}
              style={({ pressed }) => [styles.spanRow, pressed && { opacity: 0.65 }]}
            >
              {rowBody}
            </Pressable>
          );
        }

        return (
          <View
            key={d.date}
            accessible
            accessibilityRole="text"
            accessibilityLabel={baseLabel}
            style={styles.spanRow}
          >
            {rowBody}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  spanAxisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  spanAxisLabels: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  spanAxisText: {
    fontSize: 10,
  },
  chevronSpacer: {
    width: 14,
  },
  spanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  spanTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    position: 'relative',
  },
  spanFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 999,
  },
  spanTimeHint: {
    fontSize: 10.5,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
