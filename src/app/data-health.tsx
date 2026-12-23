import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, ChevronRight, XCircle } from 'lucide-react-native';
import { Card, SectionHeader, StatTile, coverageColor, coverageLabel } from '../components/ui';
import { useUsage } from '../context/UsageContext';
import { useTheme } from '../theme';
import {
  formatClockTime,
  formatDuration,
  formatFullDate,
  formatShortDate,
} from '../domain/time';
import type { DataHealthData } from '../domain/types';
import { loadDataHealth } from '../services/queries';

export default function DataHealthScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { dataVersion } = useUsage();
  const [data, setData] = useState<DataHealthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    loadDataHealth()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load data health.');
      });
    return () => {
      active = false;
    };
  }, [dataVersion]);

  if (error && !data) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
        <Text style={{ color: theme.colors.danger }}>{error}</Text>
      </View>
    );
  }

  if (!data) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.bg }]}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }

  const completeDays = data.coverage30.filter(
    (d) => d.status === 'captured' || d.status === 'stored'
  ).length;
  const missingDays = data.coverage30.filter((d) => d.status === 'missing').length;
  const selectedDay = selectedDate
    ? data.coverage30.find((d) => d.date === selectedDate) ?? null
    : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={styles.content}
    >
      {error ? (
        <Card>
          <Text style={{ color: theme.colors.danger, fontSize: 14 }}>{error}</Text>
        </Card>
      ) : null}
      <View style={styles.statRow}>
        <StatTile label="Stored days" value={String(data.totalStoredDays)} />
        <StatTile label="30d complete" value={`${completeDays}/30`} />
        <StatTile label="30d missing" value={String(missingDays)} />
      </View>

      <Card>
        <Text style={[styles.cardTitle, { color: theme.colors.text }]}>30-Day Coverage</Text>
        <Text style={[styles.cardSub, { color: theme.colors.textMuted }]}>
          Oldest stored: {data.oldestStoredDate ? formatShortDate(data.oldestStoredDate) : 'None'} ·
          Android rebuildable from {formatShortDate(data.oldestAndroidRebuildableDate)}
        </Text>
        <View style={styles.strip}>
          {data.coverage30.map((day) => {
            const isSelected = selectedDay?.date === day.date;
            const dimmed = selectedDay != null && !isSelected;
            return (
              <Pressable
                key={day.date}
                accessibilityRole="button"
                accessibilityLabel={`${formatFullDate(day.date)}: ${coverageLabel(day.status)}, ${formatDuration(day.totalDurationMs)}`}
                accessibilityState={{ selected: isSelected }}
                hitSlop={{ top: 8, bottom: 8 }}
                onPress={() =>
                  setSelectedDate((prev) => (prev === day.date ? null : day.date))
                }
                style={[styles.stripCellPress, { opacity: dimmed ? 0.38 : 1 }]}
              >
                <View
                  style={[
                    styles.stripCell,
                    {
                      backgroundColor: coverageColor(day.status, theme.colors),
                      height: isSelected ? 16 : 12,
                    },
                    isSelected && {
                      borderWidth: 1.5,
                      borderColor: theme.colors.text,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
        {selectedDay ? (
          <View style={[styles.readoutBar, { backgroundColor: theme.colors.surfaceTonal }]}>
            <View style={styles.flex}>
              <View style={styles.readoutHeader}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: coverageColor(selectedDay.status, theme.colors) },
                  ]}
                />
                <Text style={[styles.readoutTitle, { color: theme.colors.text }]}>
                  {formatFullDate(selectedDay.date)} · {selectedDay.date}
                </Text>
              </View>
              <Text style={[styles.readoutMeta, { color: theme.colors.textSecondary }]}>
                {coverageLabel(selectedDay.status)} · {selectedDay.source.replace(/_/g, ' ')} ·{' '}
                {formatDuration(selectedDay.totalDurationMs)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open Day Detail for ${selectedDay.date}`}
              onPress={() =>
                router.push({ pathname: '/day/[date]', params: { date: selectedDay.date } })
              }
              style={({ pressed }) => [
                styles.readoutBtn,
                { backgroundColor: theme.colors.primary, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={[styles.readoutBtnText, { color: theme.colors.onPrimary }]}>
                Day Detail
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[styles.stripHint, { color: theme.colors.textMuted }]}>
            Tap any day in the strip to inspect
          </Text>
        )}
        <View style={styles.legend}>
          {(['captured', 'stored', 'partial', 'missing'] as const).map((status) => (
            <View key={status} style={styles.legendItem}>
              <View
                style={[styles.legendDot, { backgroundColor: coverageColor(status, theme.colors) }]}
              />
              <Text style={[styles.legendText, { color: theme.colors.textMuted }]}>
                {coverageLabel(status)}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      <SectionHeader title="Recent Daily Captures" />
      <Card style={{ paddingVertical: 4 }}>
        {data.coverage30
          .slice()
          .reverse()
          .slice(0, 14)
          .map((day, idx) => (
            <Pressable
              key={day.date}
              accessibilityLabel={`Inspect ${day.date}`}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/day/[date]', params: { date: day.date } })}
              style={({ pressed }) => [
                styles.row,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
                pressed && { opacity: 0.65 },
              ]}
            >
              <View
                style={[styles.dot, { backgroundColor: coverageColor(day.status, theme.colors) }]}
              />
              <View style={styles.flex}>
                <Text style={[styles.rowTitle, { color: theme.colors.text }]}>{day.date}</Text>
                <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
                  {coverageLabel(day.status)} · {day.source.replace(/_/g, ' ')} · {day.rowCount} apps
                </Text>
              </View>
              <Text style={[styles.rowValue, { color: theme.colors.text }]}>
                {formatDuration(day.totalDurationMs)}
              </Text>
              <ChevronRight size={16} color={theme.colors.textMuted} />
            </Pressable>
          ))}
      </Card>

      <SectionHeader title="Recent Sync Runs" />
      <Card style={{ paddingVertical: 4 }}>
        {data.latestRefreshRuns.length === 0 ? (
          <Text style={{ color: theme.colors.textMuted, paddingVertical: 10 }}>
            No sync runs recorded yet.
          </Text>
        ) : (
          data.latestRefreshRuns.map((run, idx) => (
            <View
              key={run.id}
              style={[
                styles.row,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
              ]}
            >
              {run.status === 'success' ? (
                <CheckCircle2 size={18} color={theme.colors.good} />
              ) : run.status === 'running' ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.primary}
                  accessibilityLabel="Sync in progress"
                />
              ) : (
                <XCircle size={18} color={theme.colors.danger} />
              )}
              <View style={styles.flex}>
                <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
                  {formatClockTime(run.startedAt)}
                </Text>
                <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
                  {run.status === 'running'
                    ? run.daysChecked > 0 || run.rowsCaptured > 0
                      ? `In progress · ${run.daysChecked} days checked · ${run.rowsCaptured} rows`
                      : 'In progress'
                    : `${run.status} · ${run.daysChecked} days checked · ${run.rowsCaptured} rows`}
                </Text>
                {run.errorMessage ? (
                  <Text style={{ color: theme.colors.danger, fontSize: 12, marginTop: 2 }}>
                    {run.errorMessage}
                  </Text>
                ) : null}
              </View>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 32 },
  statRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardSub: { fontSize: 12, marginTop: 4, lineHeight: 18, fontVariant: ['tabular-nums'] },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 10, marginBottom: 8 },
  stripCellPress: { flex: 1, height: 20, justifyContent: 'center' },
  stripCell: { width: '100%', borderRadius: 3 },
  stripHint: { fontSize: 11, marginBottom: 10 },
  readoutBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  readoutHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  readoutTitle: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  readoutMeta: { fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
  readoutBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  readoutBtnText: { fontSize: 12, fontWeight: '700' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowTitle: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rowSub: { fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
  rowValue: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
