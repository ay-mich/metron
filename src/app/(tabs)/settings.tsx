import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Activity,
  ChevronRight,
  Download,
  HardDriveDownload,
  HardDriveUpload,
  RefreshCw,
  RotateCcw,
  Shield,
  Target,
  Trash2,
} from 'lucide-react-native';
import { exportJsonBackup, pickAndRestoreJsonBackup } from '../../services/backup';
import { backupDateRange } from '../../domain/backupFormat';
import { Card, MinutesChipPicker, SegmentedControl } from '../../components/ui';
import { useUsage } from '../../context/UsageContext';
import { shareUsageCsv } from '../../services/exportCsv';
import { useTheme, type ThemeMode } from '../../theme';
import { formatBudgetCompliancePreview } from '../../domain/analytics';
import type { DailyTotal } from '../../domain/types';
import { lastNDays } from '../../domain/time';
import { loadRecentDailyTotals } from '../../services/queries';

type CsvScope = 'full' | 'range';

const CSV_SCOPE_OPTIONS: { value: CsvScope; label: string }[] = [
  { value: 'full', label: 'Full history' },
  { value: 'range', label: 'Date range' },
];

function DateRangeFields({
  startDate,
  endDate,
  onChangeStart,
  onChangeEnd,
  disabled,
  accessibilityPrefix,
}: {
  startDate: string;
  endDate: string;
  onChangeStart: (value: string) => void;
  onChangeEnd: (value: string) => void;
  disabled: boolean;
  accessibilityPrefix: string;
}) {
  const theme = useTheme();
  const presets = [
    {
      label: 'Last 30d',
      start: lastNDays(30)[0],
      end: lastNDays(1)[0],
    },
    {
      label: 'Last 90d',
      start: lastNDays(90)[0],
      end: lastNDays(1)[0],
    },
    {
      label: 'This year',
      start: `${new Date().getFullYear()}-01-01`,
      end: lastNDays(1)[0],
    },
  ];

  return (
    <>
      <View style={styles.goalChips}>
        {presets.map((preset) => {
          const selected = startDate === preset.start && endDate === preset.end;
          return (
            <Pressable
              key={preset.label}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`${accessibilityPrefix} ${preset.label}`}
              accessibilityState={{ selected, disabled }}
              onPress={() => {
                onChangeStart(preset.start);
                onChangeEnd(preset.end);
              }}
              style={[
                styles.rangePresetChip,
                {
                  backgroundColor: selected
                    ? theme.colors.primaryContainer
                    : theme.colors.surfaceTonal,
                },
              ]}
            >
              <Text
                style={[
                  styles.rangePresetText,
                  {
                    color: selected
                      ? theme.colors.onPrimaryContainer
                      : theme.colors.text,
                  },
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.backupRangeFields}>
        {[
          { label: 'Start date', value: startDate, update: onChangeStart },
          { label: 'End date', value: endDate, update: onChangeEnd },
        ].map(({ label, value, update }) => (
          <View key={label} style={styles.flex}>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>{label}</Text>
            <TextInput
              accessibilityLabel={`${accessibilityPrefix} ${label}`}
              value={value}
              onChangeText={update}
              editable={!disabled}
              maxLength={10}
              autoCorrect={false}
              returnKeyType="done"
              placeholder="YYYY-MM-DD"
              placeholderTextColor={theme.colors.textMuted}
              style={[styles.dateInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
            />
          </View>
        ))}
      </View>
    </>
  );
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const GOAL_OPTIONS: { label: string; minutes: number | null }[] = [
  { label: 'Off', minutes: null },
  { label: '1h 30m', minutes: 90 },
  { label: '2h', minutes: 120 },
  { label: '2h 30m', minutes: 150 },
  { label: '3h', minutes: 180 },
  { label: '4h', minutes: 240 },
  { label: '5h', minutes: 300 },
];

export default function SettingsTabScreen() {
  const theme = useTheme();
  const router = useRouter();
  const appVersion = Constants.expoConfig?.version;
  const {
    refreshing,
    dataVersion,
    statusMessage,
    backgroundState,
    dailyGoalMinutes,
    themeMode,
    syncPreferences,
    refresh,
    updateDailyGoal,
    updateThemeMode,
    toggleBackgroundRefresh,
    rebuild,
    resetAll,
  } = useUsage();
  const [recentDaily, setRecentDaily] = useState<DailyTotal[] | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [localNoticeIsError, setLocalNoticeIsError] = useState(false);
  const [prefError, setPrefError] = useState<{ section: 'theme' | 'goal'; message: string } | null>(
    null
  );
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showCsvOptions, setShowCsvOptions] = useState(false);
  const [csvScope, setCsvScope] = useState<CsvScope>('full');
  const [csvIncludedOnly, setCsvIncludedOnly] = useState(false);
  const [csvStart, setCsvStart] = useState(() => lastNDays(30)[0]);
  const [csvEnd, setCsvEnd] = useState(() => lastNDays(1)[0]);
  const [showBackupRange, setShowBackupRange] = useState(false);
  const [backupStart, setBackupStart] = useState(() => lastNDays(30)[0]);
  const [backupEnd, setBackupEnd] = useState(() => lastNDays(1)[0]);
  const busy = exporting || refreshing || restoring || resetting;

  useEffect(() => {
    let active = true;
    loadRecentDailyTotals(30)
      .then((rows) => {
        if (active) setRecentDaily(rows);
      })
      .catch(() => {
        if (active) setRecentDaily(null);
      });
    return () => {
      active = false;
    };
  }, [dataVersion]);
  const handleThemeModeChange = async (mode: ThemeMode) => {
    setPrefError(null);
    setLocalNotice(null);
    setLocalNoticeIsError(false);
    try {
      await updateThemeMode(mode);
    } catch (error) {
      setPrefError({
        section: 'theme',
        message: error instanceof Error ? error.message : 'Failed to save theme preference.',
      });
    }
  };

  const handleDailyGoalChange = async (minutes: number | null) => {
    setPrefError(null);
    setLocalNotice(null);
    setLocalNoticeIsError(false);
    try {
      await updateDailyGoal(minutes);
    } catch (error) {
      setPrefError({
        section: 'goal',
        message: error instanceof Error ? error.message : 'Failed to save daily goal.',
      });
    }
  };

  const handleExport = async () => {
    setLocalNotice(null);
    setLocalNoticeIsError(false);
    setExporting(true);
    try {
      const range = csvScope === 'range' ? backupDateRange(csvStart, csvEnd) : undefined;
      const count = await shareUsageCsv({ range, includedOnly: csvIncludedOnly });
      if (count > 0) {
        setShowCsvOptions(false);
        setLocalNotice(`Exported ${count} usage ${count === 1 ? 'row' : 'rows'}.`);
      } else {
        setLocalNotice(
          range || csvIncludedOnly
            ? 'No matching usage rows to export.'
            : 'No local usage rows to export yet.'
        );
      }
    } catch (error) {
      setLocalNoticeIsError(true);
      setLocalNotice(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleJsonBackup = async (ranged = false) => {
    setLocalNotice(null);
    setLocalNoticeIsError(false);
    setExporting(true);
    try {
      const range = ranged ? backupDateRange(backupStart, backupEnd) : undefined;
      const res = await exportJsonBackup(range);
      setLocalNotice(`Backed up ${res.days} days and ${res.apps} apps to JSON.`);
    } catch (error) {
      setLocalNoticeIsError(true);
      setLocalNotice(error instanceof Error ? error.message : 'Backup failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleJsonRestore = async () => {
    setLocalNotice(null);
    setLocalNoticeIsError(false);
    setRestoring(true);
    try {
      const res = await pickAndRestoreJsonBackup();
      if (res.cancelled) return;
      await syncPreferences();
      setLocalNotice(`Restored ${res.daysRestored ?? 0} days and ${res.appsRestored ?? 0} apps.`);
    } catch (error) {
      setLocalNoticeIsError(true);
      setLocalNotice(error instanceof Error ? error.message : 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  const handleResetAll = async () => {
    setLocalNotice(null);
    setLocalNoticeIsError(false);
    setResetting(true);
    try {
      await resetAll();
    } finally {
      setResetting(false);
    }
  };

  const feedback = localNotice ?? statusMessage;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.groupLabel, { color: theme.colors.textMuted }]}>APPEARANCE</Text>
      <Card>
        <SegmentedControl
          options={THEME_OPTIONS}
          value={themeMode}
          onChange={(mode) => void handleThemeModeChange(mode)}
        />
        {prefError?.section === 'theme' ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.prefError, { color: theme.colors.danger }]}
          >
            {prefError.message}
          </Text>
        ) : null}
      </Card>

      <Text style={[styles.groupLabel, { color: theme.colors.textMuted }]}>DAILY GOAL</Text>
      <Card>
        <View style={styles.goalHeader}>
          <Target size={18} color={theme.colors.good} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
              Screen-time budget
            </Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Shows a goal line on daily charts and tracks your under-goal streak
            </Text>
          </View>
        </View>
        <MinutesChipPicker
          options={GOAL_OPTIONS}
          value={dailyGoalMinutes}
          onChange={(minutes) => void handleDailyGoalChange(minutes)}
          inputAccessibilityLabel="Custom daily screen time goal in minutes"
          previewForMinutes={
            recentDaily
              ? (minutes) => formatBudgetCompliancePreview(recentDaily, minutes)
              : undefined
          }
        />
        {prefError?.section === 'goal' ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.prefError, { color: theme.colors.danger }]}
          >
            {prefError.message}
          </Text>
        ) : null}
      </Card>

      <Text style={[styles.groupLabel, { color: theme.colors.textMuted }]}>USAGE CAPTURE</Text>
      <Card style={styles.groupCard}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
              Automatic daily capture
            </Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Background status: {backgroundState?.available ?? 'Checking'} · Keeps history past
              Android&apos;s retention window.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Automatic daily capture"
            disabled={backgroundState?.enabled == null}
            value={backgroundState?.enabled ?? false}
            onValueChange={(enabled) => void toggleBackgroundRefresh(enabled)}
            trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={
            refreshing
              ? 'Refreshing usage stats'
              : 'Refresh now, incrementally refresh today and recent days'
          }
          accessibilityState={{ disabled: busy }}
          onPress={() => void refresh()}
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
            (pressed || busy) && { opacity: 0.6 },
          ]}
        >
          <RefreshCw size={18} color={theme.colors.primary} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
              {refreshing ? 'Refreshing usage stats…' : 'Refresh now'}
            </Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Incrementally refresh today and recent days
            </Text>
          </View>
        </Pressable>
      </Card>

      <Text style={[styles.groupLabel, { color: theme.colors.textMuted }]}>DATA & DIAGNOSTICS</Text>
      <Card style={styles.groupCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Data health and refresh history, 30-day capture coverage and background refresh history"
          onPress={() => router.push('/data-health')}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
        >
          <Activity size={18} color={theme.colors.primary} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
              Data health & refresh history
            </Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              30-day capture coverage and background refresh history
            </Text>
          </View>
          <ChevronRight size={18} color={theme.colors.textMuted} />
        </Pressable>

        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Export CSV, configure date range or included apps filter and export usage rows"
          accessibilityState={{ disabled: busy, expanded: showCsvOptions }}
          onPress={() => {
            if (!showCsvOptions) {
              setCsvStart(lastNDays(30)[0]);
              setCsvEnd(lastNDays(1)[0]);
            }
            setShowCsvOptions((prev) => !prev);
          }}
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
            (pressed || busy) && { opacity: 0.65 },
          ]}
        >
          <Download size={18} color={theme.colors.accent} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>Export CSV</Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Export daily usage rows with optional date range and included-only filter
            </Text>
          </View>
          <ChevronRight size={18} color={theme.colors.textMuted} />
        </Pressable>

        {showCsvOptions ? (
          <View style={styles.backupRange}>
            <SegmentedControl
              options={CSV_SCOPE_OPTIONS}
              value={csvScope}
              onChange={setCsvScope}
            />
            {csvScope === 'range' ? (
              <DateRangeFields
                startDate={csvStart}
                endDate={csvEnd}
                onChangeStart={setCsvStart}
                onChangeEnd={setCsvEnd}
                disabled={busy}
                accessibilityPrefix="CSV export"
              />
            ) : null}
            <View style={styles.csvToggleRow}>
              <View style={styles.flex}>
                <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
                  Included apps only
                </Text>
                <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
                  Omit excluded background/system apps and hidden packages
                </Text>
              </View>
              <Switch
                accessibilityLabel="Export included apps only"
                disabled={busy}
                value={csvIncludedOnly}
                onValueChange={setCsvIncludedOnly}
                trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
            <View style={styles.backupRangeActions}>
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={exporting ? 'Preparing CSV export' : 'Export CSV file'}
                accessibilityState={{ disabled: busy }}
                onPress={() => void handleExport()}
              >
                <Text style={[styles.rowTitle, { color: theme.colors.primary }]}>
                  {exporting ? 'Preparing CSV…' : 'Export CSV'}
                </Text>
              </Pressable>
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Cancel CSV export options"
                accessibilityState={{ disabled: busy }}
                onPress={() => setShowCsvOptions(false)}
              >
                <Text style={[styles.rowTitle, { color: theme.colors.textMuted }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Backup JSON, export all usage history or choose a date range"
          accessibilityState={{ disabled: busy }}
          onPress={() => Alert.alert('Backup JSON', 'Choose which usage dates to export.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Date range',
              onPress: () => {
                setBackupStart(lastNDays(30)[0]);
                setBackupEnd(lastNDays(1)[0]);
                setShowBackupRange(true);
              },
            },
            { text: 'Full history', onPress: () => void handleJsonBackup() },
          ])}
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
            (pressed || busy) && { opacity: 0.65 },
          ]}
        >
          <HardDriveUpload size={18} color={theme.colors.primary} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>Backup JSON</Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Export all usage history or choose a date range
            </Text>
          </View>
          <ChevronRight size={18} color={theme.colors.textMuted} />
        </Pressable>

        {showBackupRange ? (
          <View style={styles.backupRange}>
            <DateRangeFields
              startDate={backupStart}
              endDate={backupEnd}
              onChangeStart={setBackupStart}
              onChangeEnd={setBackupEnd}
              disabled={busy}
              accessibilityPrefix="Backup"
            />
            <View style={styles.backupRangeActions}>
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={exporting ? 'Preparing export' : 'Export date range'}
                accessibilityState={{ disabled: busy }}
                onPress={() => void handleJsonBackup(true)}
              >
                <Text style={[styles.rowTitle, { color: theme.colors.primary }]}>
                  {exporting ? 'Preparing export…' : 'Export date range'}
                </Text>
              </Pressable>
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Cancel date range backup"
                accessibilityState={{ disabled: busy }}
                onPress={() => setShowBackupRange(false)}
              >
                <Text style={[styles.rowTitle, { color: theme.colors.textMuted }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={
            restoring
              ? 'Restoring backup'
              : 'Restore JSON, import a previously exported JSON backup'
          }
          accessibilityState={{ disabled: busy }}
          onPress={() => void handleJsonRestore()}
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
            (pressed || busy) && { opacity: 0.65 },
          ]}
        >
          <HardDriveDownload size={18} color={theme.colors.good} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
              {restoring ? 'Restoring backup…' : 'Restore JSON'}
            </Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Import a previously exported JSON backup
            </Text>
          </View>
          <ChevronRight size={18} color={theme.colors.textMuted} />
        </Pressable>

        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Rebuild from Android, re-import all available days while keeping app preferences"
          accessibilityState={{ disabled: busy }}
          onPress={() => {
            Alert.alert(
              'Rebuild aggregates?',
              'Refreshes the days Android can reread and keeps saved days when Android returns no data or less detail.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Rebuild', onPress: () => { setLocalNotice(null); void rebuild(); } },
              ]
            );
          }}
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
            (pressed || busy) && { opacity: 0.65 },
          ]}
        >
          <RotateCcw size={18} color={theme.colors.warn} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>
              Rebuild from Android
            </Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Re-import all available days while keeping app preferences
            </Text>
          </View>
        </Pressable>

        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Reset local data, clear SQLite history, preferences, and cached exports"
          accessibilityState={{ disabled: busy }}
          onPress={() => {
            Alert.alert(
              'Reset all local data?',
              'Deletes stored usage history, usage preferences, and cached exports on this device.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Reset', style: 'destructive', onPress: () => void handleResetAll() },
              ]
            );
          }}
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle },
            (pressed || busy) && { opacity: 0.65 },
          ]}
        >
          <Trash2 size={18} color={theme.colors.danger} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.danger }]}>Reset local data</Text>
            <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>
              Clear SQLite history, preferences, and cached exports
            </Text>
          </View>
        </Pressable>
      </Card>

      <Text style={[styles.groupLabel, { color: theme.colors.textMuted }]}>PRIVACY</Text>
      <Card>
        <View style={styles.privacyRow}>
          <Shield size={20} color={theme.colors.primary} />
          <Text style={[styles.privacyTitle, { color: theme.colors.text }]}>
            Local usage storage
          </Text>
        </View>
        <Text style={[styles.privacyBody, { color: theme.colors.textSecondary }]}>
          Metron saves usage aggregates, app metadata, and preferences in SQLite on this
          device. You choose where to send CSV exports and JSON backups.
        </Text>
      </Card>

      {feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[
            styles.feedback,
            { color: localNotice && localNoticeIsError ? theme.colors.danger : theme.colors.primary },
          ]}
        >
          {feedback}
        </Text>
      ) : null}

      <Text style={[styles.version, { color: theme.colors.textMuted }]}>
        {appVersion ? `Metron ${appVersion}` : 'Metron'}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
    marginTop: 4,
  },
  groupCard: {
    paddingVertical: 4,
    paddingHorizontal: 14,
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  goalChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rangePresetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  rangePresetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  backupRange: {
    gap: 12,
    paddingBottom: 15,
  },
  csvToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backupRangeFields: {
    flexDirection: 'row',
    gap: 12,
  },
  backupRangeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  privacyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  privacyBody: {
    fontSize: 13,
    lineHeight: 20,
  },
  feedback: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  prefError: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
  },
  version: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 14,
  },
});
