import { memo } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import {
  formatDuration,
  formatPercent,
  formatSessionDuration,
  formatSignedDuration,
} from '../../domain/time';
import type { AppRangeSummary } from '../../domain/types';
import { CATEGORY_COLORS, useTheme } from '../../theme';
import { AppIcon } from './AppIcon';
import { formatAppRowAccessibilityLabel } from './accessibility';

export const AppListRow = memo(function AppListRow({
  app,
  maxDurationMs,
  onPress,
  showToggle = false,
  showDelta = false,
  onToggle,
}: {
  app: AppRangeSummary;
  maxDurationMs?: number;
  onPress: () => void;
  showToggle?: boolean;
  showDelta?: boolean;
  onToggle?: (nextIncluded: boolean) => void;
}) {
  const theme = useTheme();
  const barRatio =
    maxDurationMs && maxDurationMs > 0 ? Math.min(1, Math.max(0.02, app.durationMs / maxDurationMs)) : 0;
  const barColor = CATEGORY_COLORS[app.category] ?? theme.colors.primary;
  const deltaMs = app.deltaDurationMs;
  const showDeltaPill = showDelta && deltaMs != null && Math.abs(deltaMs) >= 60_000;
  const rowAccessibilityLabel = formatAppRowAccessibilityLabel(app, showDelta);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rowAccessibilityLabel}
      style={({ pressed }) => [
        styles.appRow,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
          opacity: pressed ? 0.78 : app.included ? 1 : 0.65,
        },
      ]}
      onPress={onPress}
    >
      <AppIcon appName={app.appName} packageName={app.packageName} iconUri={app.iconUri} size={40} />
      <View style={styles.flex}>
        <View style={styles.appTopLine}>
          <Text style={[styles.appName, { color: theme.colors.text }]} numberOfLines={1}>
            {app.appName}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {showDeltaPill ? (
              <View
                style={[
                  styles.deltaBadge,
                  { backgroundColor: deltaMs > 0 ? theme.colors.warnBg : theme.colors.goodBg },
                ]}
              >
                <Text
                  style={[
                    styles.deltaBadgeText,
                    { color: deltaMs > 0 ? theme.colors.warn : theme.colors.good },
                  ]}
                >
                  {formatSignedDuration(deltaMs)}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.appDuration, { color: theme.colors.text }]}>
              {formatDuration(app.durationMs)}
            </Text>
          </View>
        </View>
        <View style={styles.appMetaRow}>
          <Text style={[styles.appMeta, { color: theme.colors.textMuted }]} numberOfLines={1}>
            {app.category}
            {app.openCount > 0 ? ` · ${app.openCount} opens` : ''}
            {app.avgSessionMs > 0 ? ` · ${formatSessionDuration(app.avgSessionMs)} avg` : ''}
            {app.included && app.sharePercent > 0 && app.avgSessionMs === 0
              ? ` · ${formatPercent(app.sharePercent)}`
              : ''}
            {!app.included ? ' · Excluded' : ''}
          </Text>
          {app.dailyLimitMinutes != null && app.dailyLimitMinutes > 0 ? (
            <View style={[styles.limitPill, { backgroundColor: theme.colors.primaryContainer }]}>
              <Text style={[styles.limitPillText, { color: theme.colors.onPrimaryContainer }]}>
                {formatDuration(app.dailyLimitMinutes * 60_000)} limit
              </Text>
            </View>
          ) : null}
        </View>
        {barRatio > 0 && app.durationMs > 0 ? (
          <View style={[styles.usageTrack, { backgroundColor: theme.colors.surfaceTonal }]}>
            <View
              style={[
                styles.usageFill,
                { width: `${Math.round(barRatio * 100)}%`, backgroundColor: barColor },
              ]}
            />
          </View>
        ) : null}
      </View>
      {showToggle && onToggle ? (
        <Switch
          accessibilityLabel={`Include ${app.appName} in totals`}
          value={app.included}
          onValueChange={onToggle}
          trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
          thumbColor="#FFFFFF"
        />
      ) : (
        <ChevronRight size={18} color={theme.colors.textMuted} />
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  appTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  appName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  appDuration: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  appMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  appMeta: {
    flexShrink: 1,
    fontSize: 12,
  },
  limitPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  limitPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  usageTrack: {
    height: 4,
    borderRadius: 999,
    marginTop: 7,
    overflow: 'hidden',
  },
  usageFill: {
    height: '100%',
    borderRadius: 999,
  },
  deltaBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  deltaBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
