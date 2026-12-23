import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDuration, formatHoursAxis } from '../../domain/time';
import type { HeatmapRow } from '../../domain/types';
import { useTheme } from '../../theme';
import { chartStyles } from './scale';

const HEATMAP_BLOCKS = [
  { label: 'Morning', range: '6a–12p' },
  { label: 'Afternoon', range: '12p–6p' },
  { label: 'Evening', range: '6p–11p' },
  { label: 'Late', range: '11p–6a' },
] as const;

export function TimeOfDayHeatmap({ rows }: { rows: HeatmapRow[] }) {
  const theme = useTheme();
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);

  const maxMs = useMemo(() => {
    let max = 0;
    for (const r of rows) {
      for (const v of r.blocks) {
        if (v > max) max = v;
      }
    }
    return max;
  }, [rows]);

  if (maxMs <= 0) {
    return null;
  }

  const activeCell =
    selected != null
      ? {
          day: rows[selected.row].label,
          block: HEATMAP_BLOCKS[selected.col],
          ms: rows[selected.row].blocks[selected.col],
        }
      : null;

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
      <Text style={[chartStyles.title, { color: theme.colors.text }]}>Habit Heatmap</Text>
      <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted, marginBottom: 10 }]}>
        Average screen time by day & time of day
      </Text>

      <View style={[chartStyles.readoutBar, { backgroundColor: theme.colors.surfaceTonal }]}>
        {activeCell ? (
          <Text style={[chartStyles.readoutPrimary, { color: theme.colors.text }]}>
            {activeCell.day} {activeCell.block.label} ({activeCell.block.range}) · avg{' '}
            {formatDuration(activeCell.ms)}
          </Text>
        ) : (
          <Text style={[chartStyles.readoutHint, { color: theme.colors.textMuted }]}>
            Tap any cell to inspect your typical rhythm
          </Text>
        )}
      </View>

      <View style={styles.hmHeaderRow}>
        <View style={{ width: 34 }} />
        {HEATMAP_BLOCKS.map((b) => (
          <Text key={b.label} style={[styles.hmColLabel, { color: theme.colors.textMuted }]}>
            {b.label}
          </Text>
        ))}
      </View>

      {rows.map((row, rowIdx) => (
        <View key={row.label} style={styles.hmRow}>
          <Text style={[chartStyles.hmRowLabel, { color: theme.colors.textSecondary }]}>{row.label}</Text>
          {row.blocks.map((ms, colIdx) => {
            const intensity = maxMs > 0 ? ms / maxMs : 0;
            const isSelected = selected?.row === rowIdx && selected?.col === colIdx;
            const block = HEATMAP_BLOCKS[colIdx];
            return (
              <Pressable
                key={colIdx}
                accessibilityRole="button"
                accessibilityLabel={`${row.label} ${block.label}: average ${formatDuration(ms)}`}
                accessibilityState={{ selected: isSelected }}
                onPress={() =>
                  setSelected((prev) =>
                    prev?.row === rowIdx && prev?.col === colIdx ? null : { row: rowIdx, col: colIdx }
                  )
                }
                style={[
                  styles.hmCell,
                  {
                    backgroundColor: theme.colors.surfaceTonal,
                    borderColor: isSelected ? theme.colors.text : 'transparent',
                    borderWidth: isSelected ? 1.5 : 0,
                  },
                ]}
              >
                {intensity > 0.02 ? (
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        borderRadius: 6,
                        backgroundColor: theme.colors.primary,
                        opacity: 0.16 + intensity * 0.84,
                      },
                    ]}
                  />
                ) : null}
                {ms >= 10 * 60_000 ? (
                  <Text
                    style={[
                      styles.hmCellText,
                      {
                        color:
                          intensity > 0.52 ? theme.colors.onPrimary : theme.colors.text,
                      },
                    ]}
                  >
                    {formatHoursAxis(ms)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hmHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  hmColLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  hmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
  },
  hmCell: {
    flex: 1,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  hmCellText: {
    fontSize: 10,
    fontWeight: '700',
  },
});
