import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronLeft, ChevronRight, Trophy } from 'lucide-react-native';
import {
  AppListRow,
  Card,
  SecondaryButton,
  SectionHeader,
  SegmentedControl,
  StatTile,
} from '../../components/ui';
import { formatHistoryDayRowAccessibilityLabel } from '../../components/ui/accessibility';
import {
  ActiveSpanTimeline,
  CategoryBreakdownBar,
  DailyBarChart,
  MonthlyTrendChart,
  TimeOfDayHeatmap,
  WeekdayProfileChart,
} from '../../components/charts';
import { formatPersonalBestAccessibilityLabel } from '../../components/ui/accessibility';
import { useUsage } from '../../context/UsageContext';
import { useTheme } from '../../theme';
import {
  addDays,
  dateKey,
  formatDuration,
  formatFullDate,
  formatShortDate,
  formatTimeOfDay,
  startOfLocalDay,
} from '../../domain/time';
import type { HistoryRangeData } from '../../domain/types';
import { loadHistoryRange } from '../../services/queries';

type WindowPreset = '7' | '14' | '30' | '90';

const PRESET_OPTIONS: { value: WindowPreset; label: string }[] = [
  { value: '7', label: '7d' },
  { value: '14', label: '14d' },
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
];

export default function HistoryTabScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { refreshing, dataVersion, refresh } = useUsage();
  const [preset, setPreset] = useState<WindowPreset>('14');
  const [pageOffset, setPageOffset] = useState(0);
  const [data, setData] = useState<HistoryRangeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const windowDays = Number(preset);

  const { startDate, endDate } = useMemo(() => {
    void dataVersion;
    const today = startOfLocalDay(new Date());
    const end = addDays(today, -pageOffset * windowDays);
    const start = addDays(end, -(windowDays - 1));
    return {
      startDate: dateKey(start),
      endDate: dateKey(end),
    };
  }, [pageOffset, windowDays, dataVersion]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadHistoryRange(startDate, endDate)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [startDate, endDate, dataVersion, reloadNonce]);

  const canGoForward = pageOffset > 0;
  const maxAppMs = data?.topApps[0]?.durationMs ?? 0;
  const navigateToDay = (date: string) =>
    router.push({ pathname: '/day/[date]', params: { date } });
  const lightestDay = data?.personalRecords.lightestDay ?? null;
  const longestBreak = data?.personalRecords.longestBreak ?? null;
  const earliestPutdown = data?.personalRecords.earliestPutdown ?? null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={theme.colors.primary}
          colors={[theme.colors.primary]}
        />
      }
    >
      <SegmentedControl
        options={PRESET_OPTIONS}
        value={preset}
        onChange={(next) => {
          setPreset(next);
          setPageOffset(0);
        }}
      />

      {/* Date Range Stepper */}
      <View
        style={[
          styles.stepper,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderSubtle,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous period"
          onPress={() => setPageOffset((p) => p + 1)}
          style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.6 }]}
        >
          <ChevronLeft size={20} color={theme.colors.text} />
        </Pressable>

        <View style={styles.stepCenter}>
          <Text style={[styles.stepRange, { color: theme.colors.text }]}>
            {formatShortDate(startDate)} – {formatShortDate(endDate)}
          </Text>
          {pageOffset > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Jump to current"
              onPress={() => setPageOffset(0)}
              hitSlop={6}
            >
              <Text style={[styles.jumpToday, { color: theme.colors.primary }]}>Jump to current</Text>
            </Pressable>
          ) : data?.oldestStoredDate ? (
            <Text style={[styles.oldestHint, { color: theme.colors.textMuted }]}>
              Stored since {formatShortDate(data.oldestStoredDate)}
            </Text>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next period"
          accessibilityState={{ disabled: !canGoForward }}
          disabled={!canGoForward}
          onPress={() => setPageOffset((p) => Math.max(0, p - 1))}
          style={({ pressed }) => [
            styles.stepBtn,
            !canGoForward && { opacity: 0.25 },
            pressed && canGoForward && { opacity: 0.6 },
          ]}
        >
          <ChevronRight size={20} color={theme.colors.text} />
        </Pressable>
      </View>

      {error ? (
        <Card>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.errorText, { color: theme.colors.danger }]}
          >
            {error}
          </Text>
          <View style={styles.retryWrap}>
            <SecondaryButton label="Retry" onPress={() => setReloadNonce((n) => n + 1)} />
          </View>
        </Card>
      ) : null}

      {loading && !data ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator
            color={theme.colors.primary}
            accessibilityLabel="Loading history"
          />
        </View>
      ) : data ? (
        <>
          <View style={styles.statGrid}>
            <StatTile label="Total" value={formatDuration(data.totalDurationMs)} />
            <StatTile label="Daily avg" value={formatDuration(data.dailyAverageMs)} />
            <StatTile label="Active days" value={`${data.activeDays}/${data.days}`} />
          </View>

          <DailyBarChart
            data={data.daily}
            title="Daily Screen Time"
            subtitle={`${data.days}-day window · colored by category`}
            goalMs={data.dailyGoalMs}
            stackedCategories
            onPressDay={navigateToDay}
          />

          {/* Active Day Span & Sleep Gap Timeline */}
          <ActiveSpanTimeline
            days={data.activeSpanDays}
            avgOvernightBreakMs={data.avgOvernightBreakMs}
            onPressDay={navigateToDay}
          />

          {/* Personal Records */}
          {lightestDay || longestBreak || earliestPutdown ? (
            <Card>
              <View style={styles.recordHeader}>
                <Trophy size={16} color={theme.colors.good} />
                <Text style={[styles.recordTitle, { color: theme.colors.text }]}>
                  Personal Bests in Window
                </Text>
              </View>
              <View style={[styles.statGrid, styles.recordGrid]}>
                {lightestDay ? (
                  <StatTile
                    label="Lightest day"
                    value={formatDuration(lightestDay.durationMs)}
                    sublabel={formatShortDate(lightestDay.date)}
                    onPress={() => navigateToDay(lightestDay.date)}
                    accessibilityLabel={formatPersonalBestAccessibilityLabel(
                      'Lightest day',
                      formatDuration(lightestDay.durationMs),
                      lightestDay.date
                    )}
                  />
                ) : null}
                {longestBreak ? (
                  <StatTile
                    label="Longest break"
                    value={formatDuration(longestBreak.durationMs)}
                    sublabel={formatShortDate(longestBreak.date)}
                    onPress={() => navigateToDay(longestBreak.date)}
                    accessibilityLabel={formatPersonalBestAccessibilityLabel(
                      'Longest break',
                      formatDuration(longestBreak.durationMs),
                      longestBreak.date
                    )}
                  />
                ) : null}
                {earliestPutdown ? (
                  <StatTile
                    label="Earliest putdown"
                    value={formatTimeOfDay(earliestPutdown.timeMs)}
                    sublabel={formatShortDate(earliestPutdown.date)}
                    onPress={() => navigateToDay(earliestPutdown.date)}
                    accessibilityLabel={formatPersonalBestAccessibilityLabel(
                      'Earliest putdown',
                      formatTimeOfDay(earliestPutdown.timeMs),
                      earliestPutdown.date
                    )}
                  />
                ) : null}
              </View>
            </Card>
          ) : null}

          {/* Habit Heatmap & Weekday/Weekend Pattern Insights */}
          <TimeOfDayHeatmap rows={data.timeBlockHeatmap} />

          <WeekdayProfileChart
            profile={data.weekdayProfile}
            weekdayAvgMs={data.weekdayAvgMs}
            weekendAvgMs={data.weekendAvgMs}
          />

          <MonthlyTrendChart months={data.monthly} />

          <CategoryBreakdownBar
            categories={data.categories}
            onSelectCategory={(category) =>
              router.navigate({ pathname: '/apps', params: { category } })
            }
          />

          {data.weekly.length > 1 ? (
            <>
              <SectionHeader title="Weekly Rollup" />
              <Card style={{ paddingVertical: 6 }}>
                {data.weekly.map((week, idx) => (
                  <View
                    key={week.startDate}
                    style={[
                      styles.listRow,
                      idx > 0 && {
                        borderTopWidth: 1,
                        borderTopColor: theme.colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={styles.flex}>
                      <Text style={[styles.rowTitle, { color: theme.colors.text }]}>{week.label}</Text>
                      <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
                        Avg {formatDuration(week.dailyAverageMs)} / day
                      </Text>
                    </View>
                    <Text style={[styles.rowValue, { color: theme.colors.text }]}>
                      {formatDuration(week.durationMs)}
                    </Text>
                  </View>
                ))}
              </Card>
            </>
          ) : null}

          <SectionHeader title="Top Apps in Period" />
          {data.topApps.length === 0 ? (
            <Card>
              <Text style={{ color: theme.colors.textMuted, fontSize: 14 }}>
                No recorded usage in this date range.
              </Text>
            </Card>
          ) : (
            data.topApps.map((app) => (
              <AppListRow
                key={app.packageName}
                app={app}
                maxDurationMs={maxAppMs}
                onPress={() =>
                  router.push({
                    pathname: '/app/[packageName]',
                    params: { packageName: app.packageName },
                  })
                }
              />
            ))
          )}

          <SectionHeader title="Daily Breakdown" />
          <Card style={{ paddingVertical: 4 }}>
            {data.daily
              .slice()
              .reverse()
              .map((day, idx) => (
                <Pressable
                  key={day.date}
                  accessibilityRole="button"
                  accessibilityLabel={formatHistoryDayRowAccessibilityLabel(day)}
                  onPress={() =>
                    router.push({ pathname: '/day/[date]', params: { date: day.date } })
                  }
                  style={({ pressed }) => [
                    styles.listRow,
                    idx > 0 && {
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.borderSubtle,
                    },
                    pressed && { opacity: 0.65 },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
                      {formatFullDate(day.date)}
                      {day.isToday ? ' (Today)' : ''}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
                      {day.isMissing
                        ? 'No data'
                        : day.openCount > 0
                        ? `${day.openCount} app opens`
                        : 'Recorded'}
                    </Text>
                  </View>
                  <Text style={[styles.rowValue, { color: theme.colors.text }]}>
                    {day.isMissing ? '—' : formatDuration(day.durationMs)}
                  </Text>
                  <ChevronRight size={16} color={theme.colors.textMuted} />
                </Pressable>
              ))}
          </Card>
        </>
      ) : !error ? (
        <Card>
          <Text style={{ color: theme.colors.textMuted, fontSize: 14 }}>
            No history available for this period.
          </Text>
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  errorText: {
    fontSize: 14,
  },
  retryWrap: {
    marginTop: 10,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
    marginTop: 12,
    marginBottom: 14,
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCenter: {
    alignItems: 'center',
  },
  stepRange: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  jumpToday: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  oldestHint: {
    fontSize: 11,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  statGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  recordGrid: {
    marginBottom: 0,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  recordTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
});
