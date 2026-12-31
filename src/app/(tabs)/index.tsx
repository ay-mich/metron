import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Eye,
  Moon,
  Smartphone,
  TrendingDown,
  TrendingUp,
} from 'lucide-react-native';
import {
  AppListRow,
  Card,
  InsightStrip,
  SectionHeader,
  SegmentedControl,
  StatTile,
} from '../../components/ui';
import {
  CategoryBreakdownBar,
  DailyBarChart,
  HourlyBarChart,
  SessionDistributionBar,
} from '../../components/charts';
import {
  BackgroundAudioCard,
  HabitFlowsCard,
  MorningRoutineCard,
  WatchlistCard,
} from '../../components/overview';
import { useUsage } from '../../context/UsageContext';
import { useTheme } from '../../theme';
import {
  formatDeltaPercent,
  formatDuration,
  formatPercent,
  formatRelativeUpdate,
  formatShortDate,
  formatSignedDuration,
  formatTimeOfDay,
} from '../../domain/time';
import type { OverviewData, OverviewPeriod } from '../../domain/types';
import { loadOverviewData } from '../../services/queries';

const PERIOD_OPTIONS: { value: OverviewPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
];

export default function OverviewScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { refreshing, dataVersion, refresh } = useUsage();
  const [period, setPeriod] = useState<OverviewPeriod>('7d');
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPatterns, setShowPatterns] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadOverviewData(period)
      .then((next) => {
        if (active) setData(next);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load usage overview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, dataVersion]);

  const openAppDetail = (packageName: string) =>
    router.push({ pathname: '/app/[packageName]', params: { packageName } });

  const deltaLabel = data ? formatDeltaPercent(data.changeRatio) : null;
  const isUp = (data?.changeRatio ?? 0) > 0;
  const compareLabel =
    period === 'today'
      ? data?.usedSameHourComparison
        ? 'vs yesterday by now'
        : 'vs yesterday'
      : period === '7d'
      ? 'vs prev 7d avg'
      : 'vs prev 30d avg';

  const driverSummary =
    data && data.biggestMovers.length > 0
      ? data.biggestMovers
          .slice(0, 2)
          .map((m) => `${m.appName} (${formatSignedDuration(m.deltaDurationMs ?? 0)})`)
          .join(', ')
      : null;

  const maxAppMs = data?.topApps[0]?.durationMs ?? 0;

  const hasPatterns = Boolean(
    data &&
      (data.sessionDistribution.total > 0 ||
        data.gatewayApps.length > 0 ||
        data.habitChains.length > 0 ||
        data.morningRoutine.length > 0 ||
        data.backgroundAudio.length > 0)
  );
  const patternSummary = data
    ? [
        data.sessionDistribution.total > 0
          ? `${data.sessionDistribution.quickPercent}% quick visits`
          : null,
        data.gatewayApps[0] ? `${data.gatewayApps[0].appName} gateway` : null,
        data.morningRoutine[0] ? `${data.morningRoutine[0].appName} AM` : null,
        data.backgroundAudio.length > 0
          ? `${data.backgroundAudio.length} bg audio`
          : null,
      ]
        .filter(Boolean)
        .slice(0, 3)
        .join(' · ')
    : '';

  const goalProgress =
    period === 'today' && data?.dailyGoalMs && data.dailyGoalMs > 0
      ? (() => {
          const ratio = data.totalDurationMs / data.dailyGoalMs;
          const remainingMs = data.dailyGoalMs - data.totalDurationMs;
          return {
            fillPercent: Math.min(100, Math.max(0, Math.round(ratio * 100))),
            barColor:
              ratio > 1
                ? theme.colors.danger
                : ratio >= 0.85
                ? theme.colors.warn
                : theme.colors.good,
            goalLabel: `Daily goal · ${formatDuration(data.totalDurationMs)} / ${formatDuration(
              data.dailyGoalMs
            )}`,
            statusLabel:
              remainingMs >= 0
                ? `${formatDuration(remainingMs)} left`
                : `${formatDuration(-remainingMs)} over`,
          };
        })()
      : null;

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
      <View style={styles.periodWrap}>
        <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
      </View>

      {error ? (
        <Card>
          <Text style={{ color: theme.colors.danger, fontSize: 14 }}>{error}</Text>
        </Card>
      ) : null}

      {loading && !data ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : data ? (
        <>
          {/* Hero Summary Card */}
          <Card style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <Text style={[styles.heroLabel, { color: theme.colors.textMuted }]}>
                {period === 'today'
                  ? `Screen Time · ${formatShortDate(data.endDate)}`
                  : `Screen Time · ${formatShortDate(data.startDate)} – ${formatShortDate(data.endDate)}`}
              </Text>
              <Text style={[styles.syncText, { color: theme.colors.textMuted }]}>
                {formatRelativeUpdate(data.lastUpdatedAt)}
              </Text>
            </View>

            <Text style={[styles.heroValue, { color: theme.colors.text }]}>
              {formatDuration(data.totalDurationMs)}
            </Text>

            <View style={styles.heroFooter}>
              {period !== 'today' ? (
                <Text style={[styles.heroAvg, { color: theme.colors.textSecondary }]}>
                  {formatDuration(data.dailyAverageMs)} / day
                </Text>
              ) : null}

              {deltaLabel ? (
                <View
                  style={[
                    styles.deltaPill,
                    { backgroundColor: isUp ? theme.colors.warnBg : theme.colors.goodBg },
                  ]}
                >
                  {isUp ? (
                    <TrendingUp size={13} color={theme.colors.warn} />
                  ) : (
                    <TrendingDown size={13} color={theme.colors.good} />
                  )}
                  <Text
                    style={[
                      styles.deltaText,
                      { color: isUp ? theme.colors.warn : theme.colors.good },
                    ]}
                  >
                    {deltaLabel} {compareLabel}
                  </Text>
                </View>
              ) : null}
            </View>

            {driverSummary ? (
              <Text style={[styles.driverText, { color: theme.colors.textMuted }]}>
                Driven by {driverSummary}
              </Text>
            ) : null}

            {data.timeCostLabel ? (
              <Text style={[styles.timeCostText, { color: theme.colors.primary }]}>
                {data.timeCostLabel}
              </Text>
            ) : null}

            {goalProgress ? (
              <View style={styles.goalBlock}>
                <View style={styles.goalHeaderRow}>
                  <Text style={[styles.goalLabel, { color: theme.colors.textSecondary }]}>
                    {goalProgress.goalLabel}
                  </Text>
                  <Text style={[styles.goalStatus, { color: goalProgress.barColor }]}>
                    {goalProgress.statusLabel}
                  </Text>
                </View>
                <View style={[styles.goalTrack, { backgroundColor: theme.colors.surfaceTonal }]}>
                  <View
                    style={[
                      styles.goalFill,
                      {
                        width: `${goalProgress.fillPercent}%`,
                        backgroundColor: goalProgress.barColor,
                      },
                    ]}
                  />
                </View>
              </View>
            ) : null}

            {period === 'today' && data.firstActiveAt ? (
              <View style={[styles.spanRow, { borderTopColor: theme.colors.borderSubtle }]}>
                <Clock size={13} color={theme.colors.textMuted} />
                <Text style={[styles.spanText, { color: theme.colors.textSecondary }]}>
                  First pickup {formatTimeOfDay(data.firstActiveAt)}
                  {data.lastActiveAt ? ` · Last active ${formatTimeOfDay(data.lastActiveAt)}` : ''}
                </Text>
              </View>
            ) : null}
          </Card>

          {/* Auto-Generated Key Takeaways */}
          <InsightStrip insights={data.insights} />

          {/* Watchlist / Per-App Daily Budgets */}
          <WatchlistCard watchlist={data.watchlist} onPressApp={openAppDetail} />

          {/* High-Signal Activity Tiles */}
          <View style={styles.statRow}>
            <StatTile
              label="Unlock every"
              value={
                data.pickupEveryMinutes
                  ? formatDuration(data.pickupEveryMinutes * 60_000)
                  : `${data.unlockCount}`
              }
              sublabel={data.unlockCount > 0 ? `${data.unlockCount} unlocks` : undefined}
              icon={<Smartphone size={14} color={theme.colors.primary} />}
            />
            <StatTile
              label="Quick glances"
              value={
                data.quickGlancePercent != null
                  ? formatPercent(data.quickGlancePercent)
                  : `${data.screenOpenCount}`
              }
              sublabel={
                data.screenOpenCount > data.unlockCount
                  ? `${data.screenOpenCount - data.unlockCount} wakes`
                  : undefined
              }
              icon={<Eye size={14} color={theme.colors.accent} />}
            />
            {period === 'today' ? (
              <StatTile
                label="Longest break"
                value={data.longestBreakMs > 0 ? formatDuration(data.longestBreakMs) : '—'}
                icon={<Coffee size={14} color={theme.colors.good} />}
              />
            ) : (
              <StatTile
                label="After 11 PM"
                value={formatDuration(data.lateNightMs)}
                icon={<Moon size={14} color={theme.colors.warn} />}
              />
            )}
          </View>

          {/* Primary Visualization: Hourly for Today, Category-Stacked Daily Bars for 7d/30d */}
          {period === 'today' ? (
            <HourlyBarChart
              data={data.hourly}
              title="Today by Hour"
              subtitle="When you've used your phone today"
            />
          ) : (
            <DailyBarChart
              data={data.daily}
              title={period === '7d' ? 'Last 7 Days' : 'Last 30 Days'}
              subtitle={
                period === '7d'
                  ? 'Daily screen time broken down by category'
                  : '30-day trend colored by category'
              }
              goalMs={data.dailyGoalMs}
              stackedCategories
              onPressDay={(date) =>
                router.push({ pathname: '/day/[date]', params: { date } })
              }
            />
          )}

          {/* Category Breakdown */}
          <CategoryBreakdownBar
            categories={data.categories}
            onSelectCategory={(category) =>
              router.navigate({ pathname: '/apps', params: { category } })
            }
          />

          {/* Collapsible Behavioral Patterns */}
          {hasPatterns ? (
            <View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Toggle behavioral patterns"
                accessibilityState={{ expanded: showPatterns }}
                onPress={() => setShowPatterns((prev) => !prev)}
                style={({ pressed }) => [
                  styles.patternsToggle,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderSubtle,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.patternsTitle, { color: theme.colors.text }]}>
                    Behavioral Patterns
                  </Text>
                  {patternSummary ? (
                    <Text
                      style={[styles.patternsSub, { color: theme.colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {patternSummary}
                    </Text>
                  ) : null}
                </View>
                {showPatterns ? (
                  <ChevronUp size={18} color={theme.colors.textMuted} />
                ) : (
                  <ChevronDown size={18} color={theme.colors.textMuted} />
                )}
              </Pressable>

              {showPatterns ? (
                <>
                  <SessionDistributionBar
                    distribution={data.sessionDistribution}
                    appsPerUnlock={data.appsPerUnlock}
                  />
                  <HabitFlowsCard
                    gatewayApps={data.gatewayApps}
                    habitChains={data.habitChains}
                    onPressApp={openAppDetail}
                  />
                  <MorningRoutineCard items={data.morningRoutine} onPressApp={openAppDetail} />
                  <BackgroundAudioCard items={data.backgroundAudio} onPressApp={openAppDetail} />
                </>
              ) : null}
            </View>
          ) : null}

          {/* Biggest Movers */}
          {data.biggestMovers.length > 0 ? (
            <>
              <SectionHeader title={`Biggest Movers · ${compareLabel}`} />
              {data.biggestMovers.map((app) => (
                <AppListRow
                  key={`mover-${app.packageName}`}
                  app={app}
                  showDelta
                  onPress={() => openAppDetail(app.packageName)}
                />
              ))}
            </>
          ) : null}

          {/* Top Apps */}
          <SectionHeader
            title={`Top Apps (${data.totalIncludedApps})`}
            actionLabel="See all"
            onAction={() => router.navigate('/apps')}
          />
          {data.topApps.length === 0 ? (
            <Card>
              <Text style={{ color: theme.colors.textMuted, fontSize: 14 }}>
                No included app usage recorded for this period yet. Pull down to refresh.
              </Text>
            </Card>
          ) : (
            <>
              {data.topApps.map((app) => (
                <AppListRow
                  key={app.packageName}
                  app={app}
                  maxDurationMs={maxAppMs}
                  onPress={() => openAppDetail(app.packageName)}
                />
              ))}
              {data.otherAppsDurationMs > 0 ? (
                <View
                  style={[
                    styles.otherRow,
                    {
                      backgroundColor: theme.colors.surfaceTonal,
                    },
                  ]}
                >
                  <Text style={[styles.otherLabel, { color: theme.colors.textSecondary }]}>
                    Other included apps
                  </Text>
                  <Text style={[styles.otherValue, { color: theme.colors.text }]}>
                    {formatDuration(data.otherAppsDurationMs)}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  periodWrap: {
    marginBottom: 14,
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  heroCard: {
    paddingVertical: 18,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  syncText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  heroValue: {
    fontSize: 38,
    fontWeight: '800',
    marginTop: 6,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  heroAvg: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  deltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  deltaText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  driverText: {
    fontSize: 12,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  spanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 10,
  },
  spanText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  otherRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 2,
  },
  otherLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  otherValue: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  goalBlock: {
    marginTop: 12,
  },
  goalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 5,
  },
  goalLabel: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  goalStatus: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  goalTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  goalFill: {
    height: '100%',
    borderRadius: 999,
  },
  patternsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 14,
  },
  patternsTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  patternsSub: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  timeCostText: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
});
