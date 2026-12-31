import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  AppWindow,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  LockOpen,
  Moon,
  Smartphone,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react-native';
import { AppListRow, Card, SectionHeader, StatTile } from '../../components/ui';
import { CategoryBreakdownBar, HourlyBarChart } from '../../components/charts';
import { useUsage } from '../../context/UsageContext';
import { useTheme } from '../../theme';
import {
  dateKey,
  formatDeltaPercent,
  formatDuration,
  formatFullDate,
  formatShortDate,
  formatTimeOfDay,
  isValidDateKey,
  shiftDateKey,
  startOfLocalDay,
} from '../../domain/time';
import type { DayDetailData } from '../../domain/types';
import { loadDayDetail } from '../../services/queries';

export default function DayDetailScreen() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const theme = useTheme();
  const router = useRouter();
  const { dataVersion } = useUsage();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DayDetailData | null>(null);
  const validDate = typeof date === 'string' && isValidDateKey(date);

  useEffect(() => {
    if (!validDate || !date) {
      setDetail(null);
      setError('Invalid date.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    loadDayDetail(date)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load day details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, validDate, dataVersion]);

  const apps = detail?.apps ?? [];
  const categories = detail?.categories ?? [];
  const hourly = detail?.hourly ?? [];
  const dailyGoalMs = detail?.dailyGoalMs ?? null;
  const baseline14dAvgMs = detail?.baseline14dAvgMs ?? null;
  const device = detail?.device ?? {
    screenOpenCount: 0,
    unlockCount: 0,
    firstActiveAt: null,
    lastActiveAt: null,
    longestBreakMs: 0,
  };
  const totalMs = apps.reduce((s, a) => s + a.durationMs, 0);
  const totalOpens = apps.reduce((s, a) => s + a.openCount, 0);
  const lateNightMs = hourly.reduce(
    (s, h) => (h.hour >= 23 || h.hour < 5 ? s + h.durationMs : s),
    0
  );
  const maxAppMs = apps[0]?.durationMs ?? 0;

  const goalPill =
    totalMs > 0 && dailyGoalMs != null && dailyGoalMs > 0
      ? (() => {
          const diff = totalMs - dailyGoalMs;
          const over = diff > 0;
          const targetLabel = formatDuration(dailyGoalMs);
          if (diff === 0) {
            return {
              bg: theme.colors.goodBg,
              fg: theme.colors.good,
              text: `On ${targetLabel} goal`,
              a11yLabel: `On daily goal of ${targetLabel}`,
            };
          }
          if (over) {
            const diffLabel = formatDuration(diff);
            return {
              bg: theme.colors.dangerBg,
              fg: theme.colors.danger,
              text: `${diffLabel} over ${targetLabel} goal`,
              a11yLabel: `${diffLabel} over daily goal of ${targetLabel}`,
            };
          }
          const diffLabel = formatDuration(-diff);
          return {
            bg: theme.colors.goodBg,
            fg: theme.colors.good,
            text: `${diffLabel} under ${targetLabel} goal`,
            a11yLabel: `${diffLabel} under daily goal of ${targetLabel}`,
          };
        })()
      : null;

  const baselinePill =
    totalMs > 0 && baseline14dAvgMs != null
      ? (() => {
          if (baseline14dAvgMs > 0) {
            const diff = totalMs - baseline14dAvgMs;
            const deltaLabel = formatDeltaPercent(diff / baseline14dAvgMs);
            if (!deltaLabel) return null;
            const isUp = diff > 0;
            const avgLabel = formatDuration(baseline14dAvgMs);
            return {
              bg: isUp ? theme.colors.warnBg : theme.colors.goodBg,
              fg: isUp ? theme.colors.warn : theme.colors.good,
              isUp,
              text: `${deltaLabel} vs 14d avg (${avgLabel})`,
              a11yLabel: `${deltaLabel} compared to 14-day average of ${avgLabel}`,
            };
          }
          return {
            bg: theme.colors.warnBg,
            fg: theme.colors.warn,
            isUp: true,
            text: `+${formatDuration(totalMs)} vs 14d avg (0m)`,
            a11yLabel: `${formatDuration(totalMs)} more than 14-day average of 0m`,
          };
        })()
      : null;
  const todayKey = dateKey(startOfLocalDay(new Date()));
  const prevDate = validDate && date ? shiftDateKey(date, -1) : null;
  const nextDate = validDate && date ? shiftDateKey(date, 1) : null;
  const canGoNext = nextDate != null && nextDate <= todayKey;

  return (
    <>
      <Stack.Screen options={{ title: validDate && date ? formatFullDate(date) : 'Daily Breakdown' }} />
      {loading && !detail ? (
        <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : error && !detail ? (
        <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
          <Text style={{ color: theme.colors.danger }}>{error}</Text>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.bg }}
          contentContainerStyle={styles.content}
        >
          {validDate && date && prevDate && nextDate ? (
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
                onPress={() => router.setParams({ date: prevDate })}
                style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.6 }]}
                accessibilityLabel="Previous day"
              >
                <ChevronLeft size={20} color={theme.colors.text} />
              </Pressable>

              <View style={styles.stepCenter}>
                <Text style={[styles.stepTitle, { color: theme.colors.text }]}>
                  {date === todayKey ? `Today · ${formatShortDate(date)}` : formatFullDate(date)}
                </Text>
                {date !== todayKey ? (
                  <Pressable onPress={() => router.setParams({ date: todayKey })} hitSlop={6}>
                    <Text style={[styles.jumpToday, { color: theme.colors.primary }]}>
                      Jump to today
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                disabled={!canGoNext}
                onPress={() => router.setParams({ date: nextDate })}
                style={({ pressed }) => [
                  styles.stepBtn,
                  !canGoNext && { opacity: 0.25 },
                  pressed && canGoNext && { opacity: 0.6 },
                ]}
                accessibilityLabel="Next day"
              >
                <ChevronRight size={20} color={theme.colors.text} />
              </Pressable>
            </View>
          ) : null}

          {error ? (
            <Card>
              <Text style={{ color: theme.colors.danger, fontSize: 14 }}>{error}</Text>
            </Card>
          ) : null}

          <Card>
            <Text style={[styles.heroLabel, { color: theme.colors.textMuted }]}>
              Total Screen Time
            </Text>
            <Text style={[styles.heroValue, { color: theme.colors.text }]}>
              {formatDuration(totalMs)}
            </Text>
            <Text style={[styles.heroSub, { color: theme.colors.textMuted }]}>
              Across {apps.length} included {apps.length === 1 ? 'app' : 'apps'}
            </Text>
            {goalPill || baselinePill ? (
              <View style={styles.pillRow}>
                {goalPill ? (
                  <View
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={goalPill.a11yLabel}
                    style={[styles.deltaPill, { backgroundColor: goalPill.bg }]}
                  >
                    <Target size={13} color={goalPill.fg} />
                    <Text style={[styles.deltaText, { color: goalPill.fg }]}>
                      {goalPill.text}
                    </Text>
                  </View>
                ) : null}
                {baselinePill ? (
                  <View
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={baselinePill.a11yLabel}
                    style={[styles.deltaPill, { backgroundColor: baselinePill.bg }]}
                  >
                    {baselinePill.isUp ? (
                      <TrendingUp size={13} color={baselinePill.fg} />
                    ) : (
                      <TrendingDown size={13} color={baselinePill.fg} />
                    )}
                    <Text style={[styles.deltaText, { color: baselinePill.fg }]}>
                      {baselinePill.text}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {device.firstActiveAt ? (
              <View style={[styles.rhythmRow, { borderTopColor: theme.colors.borderSubtle }]}>
                <Clock size={13} color={theme.colors.textMuted} />
                <Text style={[styles.rhythmText, { color: theme.colors.textSecondary }]}>
                  First pickup {formatTimeOfDay(device.firstActiveAt)}
                  {device.lastActiveAt ? ` · Last active ${formatTimeOfDay(device.lastActiveAt)}` : ''}
                </Text>
              </View>
            ) : null}
          </Card>

          <View style={styles.statRow}>
            <StatTile
              label="Screen opens"
              value={String(device.screenOpenCount)}
              icon={<Smartphone size={14} color={theme.colors.primary} />}
            />
            <StatTile
              label="Unlocks"
              value={String(device.unlockCount)}
              icon={<LockOpen size={14} color={theme.colors.accent} />}
            />
            <StatTile
              label="App opens"
              value={String(totalOpens)}
              icon={<AppWindow size={14} color={theme.colors.warn} />}
            />
          </View>

          {device.longestBreakMs > 0 || lateNightMs > 0 ? (
            <View style={styles.statRow}>
              <StatTile
                label="Longest break"
                value={device.longestBreakMs > 0 ? formatDuration(device.longestBreakMs) : '—'}
                icon={<Coffee size={14} color={theme.colors.good} />}
              />
              <StatTile
                label="After 11 PM"
                value={formatDuration(lateNightMs)}
                icon={<Moon size={14} color={theme.colors.warn} />}
              />
            </View>
          ) : null}

          <HourlyBarChart data={hourly} title="Activity by Hour" />

          <CategoryBreakdownBar categories={categories} />

          <SectionHeader title="Apps Used" />
          {apps.length === 0 ? (
            <Card>
              <Text style={{ color: theme.colors.textMuted, fontSize: 14 }}>
                No included app usage recorded for this day.
              </Text>
            </Card>
          ) : (
            apps.map((app) => (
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
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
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
  stepTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  jumpToday: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroValue: {
    fontSize: 34,
    fontWeight: '800',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  heroSub: {
    fontSize: 13,
    marginTop: 4,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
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
  rhythmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 10,
  },
  rhythmText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
});
