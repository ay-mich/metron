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
} from 'lucide-react-native';
import { AppListRow, Card, SectionHeader, StatTile } from '../../components/ui';
import { HourlyBarChart } from '../../components/charts';
import { useUsage } from '../../context/UsageContext';
import { useTheme } from '../../theme';
import {
  dateKey,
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
  const hourly = detail?.hourly ?? [];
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
              Across {apps.length} included apps
            </Text>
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
