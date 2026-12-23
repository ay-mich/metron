import { useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, Rect, Text as SvgText } from 'react-native-svg';
import {
  formatDuration,
  formatFullDate,
  formatHoursAxis,
  formatShortDate,
  formatWeekdayShort,
} from '../../domain/time';
import type { AppCategory, DailyTotal } from '../../domain/types';
import { CATEGORY_COLORS, useTheme } from '../../theme';
import { chartStyles, niceMaxDurationMs } from './scale';

export function DailyBarChart({
  data,
  title,
  subtitle,
  showAverage = true,
  goalMs = null,
  stackedCategories = true,
  height = 196,
  onPressDay,
}: {
  data: DailyTotal[];
  title: string;
  subtitle?: string;
  showAverage?: boolean;
  goalMs?: number | null;
  stackedCategories?: boolean;
  height?: number;
  onPressDay?: (date: string) => void;
}) {
  const theme = useTheme();
  const clipIdPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '') || 'bar-clip';
  const [containerWidth, setContainerWidth] = useState(320);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - containerWidth) > 2) {
      setContainerWidth(w);
    }
  };

  const { maxMs, avgMs, ticks, hasSlices, topLegendCategories } = useMemo(() => {
    const rawMax = Math.max(...data.map((d) => d.durationMs), goalMs ?? 0, 0);
    const max = niceMaxDurationMs(rawMax);
    // Use completed days for average so incomplete Today doesn't drag morning averages down
    const completed = data.filter((d) => !d.isMissing && !d.isToday);
    const avgPool = completed.length > 0 ? completed : data.filter((d) => !d.isMissing);
    const avg =
      avgPool.length > 0
        ? avgPool.reduce((s, d) => s + d.durationMs, 0) / avgPool.length
        : 0;
    const slices =
      stackedCategories && data.some((d) => d.categorySlices && d.categorySlices.length > 0);
    const catTotals = new Map<AppCategory, number>();
    if (slices) {
      for (const d of data) {
        for (const sl of d.categorySlices ?? []) {
          catTotals.set(sl.category, (catTotals.get(sl.category) ?? 0) + sl.durationMs);
        }
      }
    }
    const topCats = Array.from(catTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat]) => cat);

    return {
      maxMs: max,
      avgMs: avg,
      ticks: [0, max * 0.5, max],
      hasSlices: slices,
      topLegendCategories: topCats,
    };
  }, [data, goalMs, stackedCategories]);

  const selectedDay = selectedDate ? data.find((d) => d.date === selectedDate) ?? null : null;

  const padLeft = 36;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 26;
  const plotWidth = Math.max(120, containerWidth - padLeft - padRight);
  const plotHeight = Math.max(80, height - padTop - padBottom);
  const count = Math.max(1, data.length);
  const slotWidth = plotWidth / count;
  const barWidth = Math.max(4, Math.min(28, slotWidth * (count <= 7 ? 0.56 : 0.68)));

  const yForMs = (ms: number) => {
    const ratio = Math.min(1, Math.max(0, ms / maxMs));
    return padTop + plotHeight * (1 - ratio);
  };

  const xLabelForIndex = (index: number, item: DailyTotal): string | null => {
    if (count <= 7) {
      return item.isToday ? 'Today' : formatWeekdayShort(item.date);
    }
    const step = count <= 14 ? 3 : count <= 31 ? 6 : Math.ceil(count / 5);
    if (
      index === 0 ||
      index === count - 1 ||
      (index % step === 0 && count - 1 - index >= Math.floor(step / 2))
    ) {
      return formatShortDate(item.date);
    }
    return null;
  };

  const avgY = yForMs(avgMs);
  const goalY = goalMs ? yForMs(goalMs) : null;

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
        <View style={chartStyles.pillGroup}>
          {goalMs ? (
            <View style={[chartStyles.avgPill, { backgroundColor: theme.colors.goodBg }]}>
              <Text style={[chartStyles.avgPillText, { color: theme.colors.good }]}>
                Goal {formatDuration(goalMs)}
              </Text>
            </View>
          ) : null}
          {showAverage && avgMs > 0 ? (
            <View style={[chartStyles.avgPill, { backgroundColor: theme.colors.warnBg }]}>
              <Text style={[chartStyles.avgPillText, { color: theme.colors.warn }]}>
                Avg {formatDuration(avgMs)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={[chartStyles.readoutBar, { backgroundColor: theme.colors.surfaceTonal }]}>
        {selectedDay ? (
          <View style={chartStyles.readoutRow}>
            <View style={chartStyles.flex}>
              <Text style={[chartStyles.readoutPrimary, { color: theme.colors.text }]}>
                {formatFullDate(selectedDay.date)}
                {selectedDay.isToday ? ' (Today)' : ''}
              </Text>
              <Text style={[chartStyles.readoutSecondary, { color: theme.colors.textSecondary }]}>
                {selectedDay.isMissing
                  ? 'No data recorded'
                  : `${formatDuration(selectedDay.durationMs)}${
                      selectedDay.openCount > 0 ? ` · ${selectedDay.openCount} opens` : ''
                    }${
                      goalMs
                        ? selectedDay.durationMs <= goalMs
                          ? ' · Under goal'
                          : ' · Over goal'
                        : ''
                    }`}
              </Text>
              {selectedDay.categorySlices && selectedDay.categorySlices.length > 0 ? (
                <Text style={[chartStyles.readoutCategories, { color: theme.colors.textMuted }]}>
                  {selectedDay.categorySlices
                    .slice(0, 2)
                    .map((s) => `${s.category} ${formatDuration(s.durationMs)}`)
                    .join(' · ')}
                </Text>
              ) : null}
            </View>
            {onPressDay && !selectedDay.isMissing ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Inspect ${selectedDay.date} details`}
                onPress={() => onPressDay(selectedDay.date)}
                style={[chartStyles.inspectBtn, { backgroundColor: theme.colors.primary }]}
              >
                <Text style={[chartStyles.inspectBtnText, { color: theme.colors.onPrimary }]}>
                  Details
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Text style={[chartStyles.readoutHint, { color: theme.colors.textMuted }]}>
            {hasSlices
              ? 'Bars colored by category · Tap any day to inspect'
              : 'Tap any bar to inspect a day'}
          </Text>
        )}
      </View>

      <View onLayout={handleLayout} style={{ width: '100%', height }}>
        <Svg width={containerWidth} height={height}>
          <Defs>
            {hasSlices
              ? data.map((item, index) => {
                  const cx = padLeft + slotWidth * index + slotWidth / 2;
                  const barX = cx - barWidth / 2;
                  const barY = yForMs(item.durationMs);
                  const barH = Math.max(3, padTop + plotHeight - barY);
                  return (
                    <ClipPath key={`clip-${item.date}`} id={`${clipIdPrefix}-${index}`}>
                      <Rect
                        x={barX}
                        y={barY}
                        width={barWidth}
                        height={barH}
                        rx={Math.min(6, barWidth / 2)}
                      />
                    </ClipPath>
                  );
                })
              : null}
          </Defs>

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

          {showAverage && avgMs > 0 ? (
            <Line
              x1={padLeft}
              y1={avgY}
              x2={containerWidth - padRight}
              y2={avgY}
              stroke={theme.colors.chartAvgLine}
              strokeWidth={1.5}
              strokeDasharray="4,4"
            />
          ) : null}

          {goalY != null ? (
            <Line
              x1={padLeft}
              y1={goalY}
              x2={containerWidth - padRight}
              y2={goalY}
              stroke={theme.colors.good}
              strokeWidth={1.75}
              strokeDasharray="6,3"
            />
          ) : null}

          {data.map((item, index) => {
            const cx = padLeft + slotWidth * index + slotWidth / 2;
            const barX = cx - barWidth / 2;
            const barY = yForMs(item.durationMs);
            const barH = Math.max(0, padTop + plotHeight - barY);
            const isSelected = selectedDay?.date === item.date;
            const opacity = selectedDay != null && !isSelected ? 0.38 : 1;
            const label = xLabelForIndex(index, item);

            const useGoalColor =
              !hasSlices && goalMs != null && !item.isToday
                ? item.durationMs <= goalMs
                  ? theme.colors.good
                  : theme.colors.warn
                : null;
            const solidFill = isSelected
              ? theme.colors.chartBarSelected
              : useGoalColor ??
                (item.isToday ? theme.colors.chartBarToday : theme.colors.chartBar);

            return (
              <G key={item.date}>
                {item.isMissing ? (
                  <Circle cx={cx} cy={padTop + plotHeight - 3} r={2.5} fill={theme.colors.border} />
                ) : barH > 0 ? (
                  hasSlices && item.categorySlices && item.categorySlices.length > 0 ? (
                    <G clipPath={`url(#${clipIdPrefix}-${index})`} opacity={opacity}>
                      {(() => {
                        let currentBottom = padTop + plotHeight;
                        return item.categorySlices.map((slice) => {
                          const sliceH = (slice.durationMs / item.durationMs) * Math.max(3, barH);
                          currentBottom -= sliceH;
                          return (
                            <Rect
                              key={slice.category}
                              x={barX}
                              y={currentBottom}
                              width={barWidth}
                              height={sliceH + 0.5}
                              fill={CATEGORY_COLORS[slice.category] ?? theme.colors.chartBar}
                            />
                          );
                        });
                      })()}
                    </G>
                  ) : (
                    <Rect
                      x={barX}
                      y={barY}
                      width={barWidth}
                      height={Math.max(3, barH)}
                      rx={Math.min(6, barWidth / 2)}
                      fill={solidFill}
                      opacity={opacity}
                    />
                  )
                ) : null}

                {count <= 7 && item.durationMs > 0 ? (
                  <SvgText
                    x={cx}
                    y={Math.max(11, barY - 5)}
                    fontSize={9.5}
                    fontWeight={isSelected ? '700' : '600'}
                    fill={isSelected ? theme.colors.text : theme.colors.textMuted}
                    textAnchor="middle"
                  >
                    {formatHoursAxis(item.durationMs)}
                  </SvgText>
                ) : null}

                {label ? (
                  <SvgText
                    x={cx}
                    y={height - 6}
                    fontSize={10}
                    fontWeight={item.isToday || isSelected ? '700' : '500'}
                    fill={
                      isSelected
                        ? theme.colors.text
                        : item.isToday
                        ? theme.colors.chartBarToday
                        : theme.colors.textMuted
                    }
                    textAnchor="middle"
                  >
                    {label}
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
              key={item.date}
              style={{ flex: 1, height: '100%' }}
              onPress={() => setSelectedDate((prev) => (prev === item.date ? null : item.date))}
              accessibilityRole="button"
              accessibilityLabel={`${item.date}: ${formatDuration(item.durationMs)}`}
              accessibilityState={{ selected: selectedDate === item.date }}
            />
          ))}
        </View>
      </View>

      {hasSlices && topLegendCategories.length > 0 ? (
        <View style={chartStyles.inlineLegend}>
          {topLegendCategories.map((cat) => (
            <View key={cat} style={chartStyles.legendItem}>
              <View
                style={[
                  chartStyles.legendDot,
                  { backgroundColor: CATEGORY_COLORS[cat] ?? theme.colors.primary },
                ]}
              />
              <Text style={[chartStyles.inlineLegendText, { color: theme.colors.textMuted }]}>{cat}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
