import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { formatDuration, formatHourLabel, formatHoursAxis } from '../../domain/time';
import type { HourlyTotal } from '../../domain/types';
import { useTheme } from '../../theme';
import { chartStyles } from './scale';

export function HourlyBarChart({
  data,
  title = 'Usage by Hour',
  subtitle,
  height = 172,
}: {
  data: HourlyTotal[];
  title?: string;
  subtitle?: string;
  height?: number;
}) {
  const theme = useTheme();
  const [containerWidth, setContainerWidth] = useState(320);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - containerWidth) > 2) {
      setContainerWidth(w);
    }
  };

  const { maxMs, ticks, hasAnyData } = useMemo(() => {
    const rawMax = Math.max(...data.map((d) => d.durationMs), 0);
    const max = Math.max(15 * 60_000, Math.ceil(rawMax / (15 * 60_000)) * (15 * 60_000));
    return {
      maxMs: max,
      ticks: [0, max * 0.5, max],
      hasAnyData: rawMax > 0,
    };
  }, [data]);

  const selected = selectedHour != null ? data.find((d) => d.hour === selectedHour) ?? null : null;

  const padLeft = 36;
  const padRight = 8;
  const padTop = 12;
  const padBottom = 24;
  const plotWidth = Math.max(120, containerWidth - padLeft - padRight);
  const plotHeight = Math.max(70, height - padTop - padBottom);
  const slotWidth = plotWidth / 24;
  const barWidth = Math.max(4, Math.min(12, slotWidth * 0.68));

  const yForMs = (ms: number) => {
    const ratio = Math.min(1, Math.max(0, ms / maxMs));
    return padTop + plotHeight * (1 - ratio);
  };

  const labelHours = new Set([0, 6, 12, 18, 23]);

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
          <Text style={[chartStyles.title, { color: theme.colors.text }]}>{title}</Text>
          {subtitle ? (
            <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted }]}>{subtitle}</Text>
          ) : null}
        </View>
      </View>

      {!hasAnyData ? (
        <Text style={[chartStyles.emptyText, { color: theme.colors.textMuted }]}>
          Hourly data appears as Metron captures usage events for recent days.
        </Text>
      ) : (
        <>
          <View style={[chartStyles.readoutBar, { backgroundColor: theme.colors.surfaceTonal }]}>
            {selected ? (
              <Text style={[chartStyles.readoutPrimary, { color: theme.colors.text }]}>
                {formatHourLabel(selected.hour)} – {formatHourLabel((selected.hour + 1) % 24)} ·{' '}
                {formatDuration(selected.durationMs)}
                {selected.openCount > 0 ? ` · ${selected.openCount} opens` : ''}
              </Text>
            ) : (
              <Text style={[chartStyles.readoutHint, { color: theme.colors.textMuted }]}>
                Tap an hour to see exact screen time
              </Text>
            )}
          </View>

          <View onLayout={handleLayout} style={{ width: '100%', height }}>
            <Svg width={containerWidth} height={height}>
              {ticks.map((tickMs, idx) => {
                const y = yForMs(tickMs);
                return (
                  <G key={idx}>
                    <Line
                      x1={padLeft}
                      y1={y}
                      x2={containerWidth - padRight}
                      y2={y}
                      stroke={theme.colors.chartGrid}
                      strokeWidth={1}
                    />
                    <SvgText
                      x={padLeft - 6}
                      y={y + 3.5}
                      fontSize={10}
                      fill={theme.colors.textMuted}
                      textAnchor="end"
                    >
                      {formatHoursAxis(tickMs)}
                    </SvgText>
                  </G>
                );
              })}

              {data.map((item) => {
                const cx = padLeft + slotWidth * item.hour + slotWidth / 2;
                const barX = cx - barWidth / 2;
                const barY = yForMs(item.durationMs);
                const barH = Math.max(0, padTop + plotHeight - barY);
                const isSelected = selectedHour === item.hour;
                const opacity = selectedHour != null && !isSelected ? 0.4 : 1;

                return (
                  <G key={item.hour}>
                    {barH > 0 ? (
                      <Rect
                        x={barX}
                        y={barY}
                        width={barWidth}
                        height={Math.max(2, barH)}
                        rx={Math.min(4, barWidth / 2)}
                        fill={isSelected ? theme.colors.chartBarSelected : theme.colors.chartBar}
                        opacity={opacity}
                      />
                    ) : null}
                    {labelHours.has(item.hour) ? (
                      <SvgText
                        x={cx}
                        y={height - 6}
                        fontSize={10}
                        fill={isSelected ? theme.colors.text : theme.colors.textMuted}
                        textAnchor="middle"
                      >
                        {formatHourLabel(item.hour)}
                      </SvgText>
                    ) : null}
                  </G>
                );
              })}
            </Svg>

            <View
              style={[
                StyleSheet.absoluteFill,
                { left: padLeft, right: padRight, flexDirection: 'row' },
              ]}
            >
              {data.map((item) => (
                <Pressable
                  key={item.hour}
                  style={{ flex: 1, height: '100%' }}
                  onPress={() => setSelectedHour((prev) => (prev === item.hour ? null : item.hour))}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatHourLabel(item.hour)}: ${formatDuration(item.durationMs)}`}
                  accessibilityState={{ selected: selectedHour === item.hour }}
                />
              ))}
            </View>
          </View>
        </>
      )}
    </View>
  );
}
