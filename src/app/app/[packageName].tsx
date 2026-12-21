import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Clock, Flame, Tag, Target, Timer, TrendingDown, TrendingUp } from 'lucide-react-native';
import {
  AppIcon,
  Card,
  MinutesChipPicker,
  SecondaryButton,
  SegmentedControl,
  StatTile,
} from '../../components/ui';
import {
  DailyBarChart,
  HourlyBarChart,
  SessionDistributionBar,
} from '../../components/charts';
import { useUsage } from '../../context/UsageContext';
import { ALL_CATEGORIES, useTheme } from '../../theme';
import { formatBudgetCompliancePreview } from '../../domain/analytics';
import { parsePackageNameParam } from '../../domain/appNames';
import {
  formatClockTime,
  formatDeltaPercent,
  formatDuration,
  formatHourLabel,
  formatSessionDuration,
} from '../../domain/time';
import type { AppDetailData } from '../../domain/types';
import { loadAppDetail } from '../../services/queries';

const LIMIT_OPTIONS: { label: string; minutes: number | null }[] = [
  { label: 'Off', minutes: null },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '1h', minutes: 60 },
  { label: '1h 30m', minutes: 90 },
  { label: '2h', minutes: 120 },
];

export default function AppDetailScreen() {
  const { packageName: rawPackageName } = useLocalSearchParams<{ packageName?: string | string[] }>();
  const packageName = parsePackageNameParam(rawPackageName);
  const theme = useTheme();
  const router = useRouter();
  const {
    dataVersion,
    toggleAppIncluded,
    resetAppPreference,
    updateAppCategory,
    updateAppDailyLimit,
  } = useUsage();
  const [detail, setDetail] = useState<AppDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<{
    section: 'include' | 'budget' | 'category';
    message: string;
  } | null>(null);
  const [chartRange, setChartRange] = useState<'7d' | '30d'>('7d');

  useEffect(() => {
    setMutationError(null);
    if (!packageName) {
      setDetail(null);
      setError('Invalid app package name.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    loadAppDetail(packageName)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load app details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [packageName, dataVersion]);

  const runPreferenceMutation = async (
    section: 'include' | 'budget' | 'category',
    action: () => Promise<void>,
    fallbackMessage: string
  ) => {
    setMutationError(null);
    try {
      await action();
    } catch (err) {
      setMutationError({
        section,
        message: err instanceof Error ? err.message : fallbackMessage,
      });
    }
  };

  const deltaLabel = detail ? formatDeltaPercent(detail.change7dRatio) : null;
  const isUp = (detail?.change7dRatio ?? 0) > 0;
  const dailyLimitMs =
    detail?.dailyLimitMinutes && detail.dailyLimitMinutes > 0
      ? detail.dailyLimitMinutes * 60_000
      : null;
  const todayBudgetProgress =
    detail && dailyLimitMs
      ? (() => {
          const ratio = detail.durationTodayMs / dailyLimitMs;
          const remainingMs = dailyLimitMs - detail.durationTodayMs;
          return {
            fillPercent: Math.min(100, Math.max(0, Math.round(ratio * 100))),
            barColor:
              ratio > 1
                ? theme.colors.danger
                : ratio >= 0.85
                ? theme.colors.warn
                : theme.colors.good,
            usedLabel: `${formatDuration(detail.durationTodayMs)} / ${formatDuration(dailyLimitMs)} today`,
            statusLabel:
              remainingMs >= 0
                ? `${formatDuration(remainingMs)} left`
                : `${formatDuration(-remainingMs)} over`,
          };
        })()
      : null;

  return (
    <>
      <Stack.Screen options={{ title: detail?.appName ?? 'App Details' }} />
      {loading && !detail ? (
        <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : error && !detail ? (
        <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
          <Text style={{ color: theme.colors.danger }}>{error}</Text>
        </View>
      ) : !detail ? (
        <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
          <Text style={{ color: theme.colors.textMuted }}>App data not found.</Text>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.bg }}
          contentContainerStyle={styles.content}
        >
          {error ? (
            <Card>
              <Text style={{ color: theme.colors.danger, fontSize: 14 }}>{error}</Text>
            </Card>
          ) : null}
          {/* App Header */}
          <Card style={styles.headerCard}>
            <View style={styles.headerRow}>
              <AppIcon
                appName={detail.appName}
                packageName={detail.packageName}
                iconUri={detail.iconUri}
                size={52}
              />
              <View style={styles.flex}>
                <Text style={[styles.appTitle, { color: theme.colors.text }]}>{detail.appName}</Text>
                <Text style={[styles.pkgText, { color: theme.colors.textMuted }]} numberOfLines={1}>
                  {detail.packageName}
                </Text>
                <View style={styles.badges}>
                  <View style={[styles.badge, { backgroundColor: theme.colors.primaryContainer }]}>
                    <Text style={[styles.badgeText, { color: theme.colors.onPrimaryContainer }]}>
                      {detail.category}
                    </Text>
                  </View>
                  {deltaLabel ? (
                    <View
                      style={[
                        styles.deltaBadge,
                        { backgroundColor: isUp ? theme.colors.warnBg : theme.colors.goodBg },
                      ]}
                    >
                      {isUp ? (
                        <TrendingUp size={11} color={theme.colors.warn} />
                      ) : (
                        <TrendingDown size={11} color={theme.colors.good} />
                      )}
                      <Text
                        style={[
                          styles.badgeText,
                          { color: isUp ? theme.colors.warn : theme.colors.good },
                        ]}
                      >
                        {deltaLabel} vs prev 7d
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.lastUsed, { color: theme.colors.textMuted }]}>
                  Last used {formatClockTime(detail.lastUsedAt)}
                </Text>
              </View>
            </View>
          </Card>

          {/* 2x2 Timeframe Stats */}
          <View style={styles.statRow}>
            <StatTile label="Today" value={formatDuration(detail.durationTodayMs)} />
            <StatTile label="Yesterday" value={formatDuration(detail.durationYesterdayMs)} />
          </View>
          <View style={styles.statRow}>
            <StatTile label="Last 7 days" value={formatDuration(detail.duration7DaysMs)} />
            <StatTile label="Last 30 days" value={formatDuration(detail.duration30DaysMs)} />
          </View>

          {/* Session Behavior Insights (7d) */}
          <View style={[styles.statRow, { marginBottom: 14 }]}>
            <StatTile
              label="Avg session"
              value={detail.avgSession7dMs > 0 ? formatSessionDuration(detail.avgSession7dMs) : '—'}
              icon={<Timer size={13} color={theme.colors.primary} />}
            />
            <StatTile
              label="Longest"
              value={detail.longestSession7dMs > 0 ? formatDuration(detail.longestSession7dMs) : '—'}
              icon={<Flame size={13} color={theme.colors.warn} />}
            />
            <StatTile
              label="Peak hour"
              value={detail.peakHour != null ? formatHourLabel(detail.peakHour) : '—'}
              icon={<Clock size={13} color={theme.colors.accent} />}
            />
          </View>

          {/* Session Length Distribution (7d) */}
          <SessionDistributionBar
            distribution={detail.sessionDistribution7d}
            title="Visit Length Profile (7d)"
          />

          {detail.gatewayOpens7d > 0 || detail.bgService7dMs >= 2 * 60_000 ? (
            <View style={[styles.statRow, { marginBottom: 14 }]}>
              {detail.gatewayOpens7d > 0 ? (
                <StatTile
                  label="First after unlock"
                  value={`${detail.gatewayOpens7d}×`}
                  sublabel="Last 7 days"
                />
              ) : null}
              {detail.bgService7dMs >= 2 * 60_000 ? (
                <StatTile
                  label="Screen-off audio"
                  value={formatDuration(detail.bgService7dMs)}
                  sublabel="Last 7 days"
                />
              ) : null}
            </View>
          ) : null}

          {/* Include / Exclude Control */}
          <Card>
            <View style={styles.toggleRow}>
              <View style={styles.flex}>
                <Text style={[styles.toggleTitle, { color: theme.colors.text }]}>
                  {detail.included ? 'Included in totals' : 'Excluded from totals'}
                </Text>
                <Text style={[styles.toggleSub, { color: theme.colors.textMuted }]}>
                  {detail.preferenceIncluded == null
                    ? 'Using automatic rule for this app'
                    : 'Using your manual preference'}
                  {detail.opens7Days > 0 ? ` · ${detail.opens7Days} opens in 7d` : ''}
                </Text>
              </View>
              <Switch
                accessibilityLabel="Include app in totals"
                value={detail.included}
                onValueChange={(next) =>
                  void runPreferenceMutation(
                    'include',
                    () => toggleAppIncluded(detail.packageName, next),
                    'Failed to update app preference.'
                  )
                }
                trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
            {detail.preferenceIncluded != null ? (
              <View style={{ marginTop: 12 }}>
                <SecondaryButton
                  label="Reset to default rule"
                  onPress={() =>
                    void runPreferenceMutation(
                      'include',
                      () => resetAppPreference(detail.packageName),
                      'Failed to reset app preference.'
                    )
                  }
                />
              </View>
            ) : null}
            {mutationError?.section === 'include' ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.mutationError, { color: theme.colors.danger }]}
              >
                {mutationError.message}
              </Text>
            ) : null}
          </Card>

          {/* Per-App Daily Budget (Watchlist) */}
          <Card>
            <View style={styles.sectionHeadRow}>
              <Target size={16} color={theme.colors.primary} />
              <Text style={[styles.toggleTitle, { color: theme.colors.text }]}>
                Daily App Budget
              </Text>
            </View>
            <Text style={[styles.toggleSub, { color: theme.colors.textMuted, marginBottom: 10 }]}>
              Apps with a budget appear in Today&apos;s App Budgets on Overview
            </Text>
            {todayBudgetProgress ? (
              <View style={styles.budgetBlock}>
                <View style={styles.budgetHeaderRow}>
                  <Text style={[styles.budgetLabel, { color: theme.colors.textSecondary }]}>
                    {todayBudgetProgress.usedLabel}
                  </Text>
                  <Text style={[styles.budgetStatus, { color: todayBudgetProgress.barColor }]}>
                    {todayBudgetProgress.statusLabel}
                  </Text>
                </View>
                <View style={[styles.budgetTrack, { backgroundColor: theme.colors.surfaceTonal }]}>
                  <View
                    style={[
                      styles.budgetFill,
                      {
                        width: `${todayBudgetProgress.fillPercent}%`,
                        backgroundColor: todayBudgetProgress.barColor,
                      },
                    ]}
                  />
                </View>
                <View style={styles.budgetStatsRow}>
                  <View
                    accessibilityRole="text"
                    accessibilityLabel={
                      detail.underLimitStreak > 0
                        ? `Under-budget streak: ${detail.underLimitStreak} ${detail.underLimitStreak === 1 ? 'day' : 'days'}`
                        : 'Under-budget streak: 0 days'
                    }
                    style={[
                      styles.budgetStatPill,
                      {
                        backgroundColor:
                          detail.underLimitStreak > 0
                            ? theme.colors.goodBg
                            : theme.colors.surfaceTonal,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.budgetStatText,
                        {
                          color:
                            detail.underLimitStreak > 0
                              ? theme.colors.good
                              : theme.colors.textSecondary,
                        },
                      ]}
                    >
                      {detail.underLimitStreak > 0
                        ? `${detail.underLimitStreak}-day streak`
                        : '0-day streak'}
                    </Text>
                  </View>

                  {detail.limitCompliance30d ? (
                    <View
                      accessibilityRole="text"
                      accessibilityLabel={
                        detail.limitCompliance30d.totalDays > 0
                          ? `30-day compliance: ${detail.limitCompliance30d.ratePercent} percent, ${detail.limitCompliance30d.metDays} of ${detail.limitCompliance30d.totalDays} completed days under budget`
                          : '30-day compliance: no completed days recorded yet'
                      }
                      style={[
                        styles.budgetStatPill,
                        {
                          backgroundColor:
                            detail.limitCompliance30d.totalDays === 0
                              ? theme.colors.surfaceTonal
                              : detail.limitCompliance30d.ratePercent >= 70
                              ? theme.colors.goodBg
                              : detail.limitCompliance30d.ratePercent >= 40
                              ? theme.colors.warnBg
                              : theme.colors.dangerBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.budgetStatText,
                          {
                            color:
                              detail.limitCompliance30d.totalDays === 0
                                ? theme.colors.textSecondary
                                : detail.limitCompliance30d.ratePercent >= 70
                                ? theme.colors.good
                                : detail.limitCompliance30d.ratePercent >= 40
                                ? theme.colors.warn
                                : theme.colors.danger,
                          },
                        ]}
                      >
                        {detail.limitCompliance30d.totalDays > 0
                          ? `30d: ${detail.limitCompliance30d.ratePercent}% (${detail.limitCompliance30d.metDays}/${detail.limitCompliance30d.totalDays}d)`
                          : '30d: no completed days yet'}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}
            <MinutesChipPicker
              options={LIMIT_OPTIONS}
              value={detail.dailyLimitMinutes}
              onChange={(minutes) =>
                void runPreferenceMutation(
                  'budget',
                  () => updateAppDailyLimit(detail.packageName, minutes),
                  'Failed to save daily app budget.'
                )
              }
              inputAccessibilityLabel="Custom daily app budget in minutes"
              previewForMinutes={(minutes) => formatBudgetCompliancePreview(detail.daily30, minutes)}
            />
            {mutationError?.section === 'budget' ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.mutationError, { color: theme.colors.danger }]}
              >
                {mutationError.message}
              </Text>
            ) : null}
          </Card>

          {/* Custom Category Override */}
          <Card>
            <View style={styles.sectionHeadRow}>
              <Tag size={16} color={theme.colors.accent} />
              <Text style={[styles.toggleTitle, { color: theme.colors.text }]}>Category</Text>
              {detail.customCategory ? (
                <Pressable
                  accessibilityLabel="Reset custom category"
                  accessibilityRole="button"
                  onPress={() =>
                    void runPreferenceMutation(
                      'category',
                      () => updateAppCategory(detail.packageName, null),
                      'Failed to reset app category.'
                    )
                  }
                  hitSlop={8}
                  style={{ marginLeft: 'auto' }}
                >
                  <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
                    Reset
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={[styles.toggleSub, { color: theme.colors.textMuted, marginBottom: 10 }]}>
              {detail.customCategory
                ? 'Using your custom category'
                : 'Auto-detected from Android · tap any category to override'}
            </Text>
            <View style={styles.chipWrap}>
              {ALL_CATEGORIES.map((cat) => {
                const active = detail.category === cat;
                return (
                  <Pressable
                    key={cat}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() =>
                      void runPreferenceMutation(
                        'category',
                        () => updateAppCategory(detail.packageName, cat),
                        'Failed to update app category.'
                      )
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.colors.primary
                          : theme.colors.surfaceTonal,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.colors.onPrimary : theme.colors.text },
                      ]}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {mutationError?.section === 'category' ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.mutationError, { color: theme.colors.danger }]}
              >
                {mutationError.message}
              </Text>
            ) : null}
          </Card>

          {/* Daily Trend */}
          <View style={{ marginBottom: 10 }}>
            <SegmentedControl
              options={[
                { value: '7d', label: '7 Days' },
                { value: '30d', label: '30 Days' },
              ]}
              value={chartRange}
              onChange={setChartRange}
            />
          </View>

          <DailyBarChart
            data={chartRange === '7d' ? detail.daily7 : detail.daily30}
            title={chartRange === '7d' ? 'Last 7 Days' : 'Last 30 Days'}
            goalMs={dailyLimitMs}
            stackedCategories={false}
            onPressDay={(date) => router.push({ pathname: '/day/[date]', params: { date } })}
          />

          <HourlyBarChart
            data={detail.hourly7}
            title="Typical Time of Day (7d)"
            subtitle="Combined hourly usage over the past 7 days"
          />
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  headerCard: {
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  appTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  pkgText: {
    fontSize: 12,
    marginTop: 2,
  },
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  lastUsed: {
    fontSize: 11,
    marginTop: 6,
  },
  statRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  toggleSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  budgetBlock: {
    marginBottom: 12,
  },
  budgetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 5,
  },
  budgetLabel: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  budgetStatus: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  budgetTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  budgetFill: {
    height: '100%',
    borderRadius: 999,
  },
  budgetStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  budgetStatPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  budgetStatText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  mutationError: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
  },
});
