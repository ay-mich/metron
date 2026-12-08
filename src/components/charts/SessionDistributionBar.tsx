import { Text, View } from 'react-native';
import type { SessionDistribution } from '../../domain/types';
import { useTheme } from '../../theme';
import { chartStyles } from './scale';

export function SessionDistributionBar({
  distribution,
  appsPerUnlock,
  title = 'Session Length Profile',
}: {
  distribution: SessionDistribution;
  appsPerUnlock?: number | null;
  title?: string;
}) {
  const theme = useTheme();
  if (distribution.total <= 0) {
    return null;
  }

  const segments = [
    { key: 'quick', label: '<1m', count: distribution.quick, color: '#F59E0B' },
    { key: 'short', label: '1–5m', count: distribution.short, color: '#3B82F6' },
    { key: 'medium', label: '5–15m', count: distribution.medium, color: '#0F766E' },
    { key: 'deep', label: '15m+', count: distribution.deep, color: '#8B5CF6' },
  ];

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
          <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted }]}>
            {distribution.quickPercent}% quick checks (&lt;1m)
            {appsPerUnlock != null ? ` · avg ${appsPerUnlock} apps / unlock` : ''}
          </Text>
        </View>
        <Text style={[chartStyles.subtitle, { color: theme.colors.textSecondary, fontWeight: '700' }]}>
          {distribution.total} visits
        </Text>
      </View>

      <View style={[chartStyles.stackedBar, { backgroundColor: theme.colors.surfaceTonal, height: 12 }]}>
        {segments
          .filter((s) => s.count > 0)
          .map((s) => (
            <View
              key={s.key}
              style={{
                flex: Math.max(s.count, 1),
                backgroundColor: s.color,
                height: '100%',
              }}
            />
          ))}
      </View>

      <View style={chartStyles.legendWrap}>
        {segments.map((s) => {
          const pct = Math.round((s.count / distribution.total) * 100);
          return (
            <View key={s.key} style={chartStyles.legendItem}>
              <View style={[chartStyles.legendDot, { backgroundColor: s.color }]} />
              <Text style={[chartStyles.legendLabel, { color: theme.colors.text }]}>{s.label}</Text>
              <Text style={[chartStyles.legendValue, { color: theme.colors.textMuted }]}>
                {s.count} ({pct}%)
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
