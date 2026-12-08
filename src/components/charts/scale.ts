import { StyleSheet } from 'react-native';

export function niceMaxDurationMs(rawMaxMs: number): number {
  const minMs = 30 * 60_000;
  const target = Math.max(rawMaxMs, minMs);
  const steps = [
    30 * 60_000,
    60 * 60_000,
    90 * 60_000,
    2 * 3600_000,
    3 * 3600_000,
    4 * 3600_000,
    6 * 3600_000,
    8 * 3600_000,
    10 * 3600_000,
    12 * 3600_000,
    16 * 3600_000,
    24 * 3600_000,
  ];
  for (const step of steps) {
    if (target <= step) return step;
  }
  return Math.ceil(target / (4 * 3600_000)) * (4 * 3600_000);
}

export const chartStyles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  pillGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
  },
  flex: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  avgPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  avgPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  readoutBar: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  readoutPrimary: {
    fontSize: 13,
    fontWeight: '700',
  },
  readoutSecondary: {
    fontSize: 12,
    marginTop: 2,
  },
  readoutCategories: {
    fontSize: 11,
    marginTop: 2,
  },
  inlineLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
    paddingTop: 8,
  },
  inlineLegendText: {
    fontSize: 11,
    fontWeight: '600',
  },
  readoutHint: {
    fontSize: 12,
  },
  inspectBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  inspectBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  stackedBar: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    gap: 2,
    marginBottom: 12,
  },
  legendWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  legendValue: {
    fontSize: 12,
  },
  hmRowLabel: {
    width: 34,
    fontSize: 11,
    fontWeight: '600',
  },
  wdBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 110,
  },
  wdCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
  },
  wdValue: {
    fontSize: 9.5,
    fontWeight: '600',
    height: 14,
  },
  wdTrack: {
    flex: 1,
    width: '72%',
    justifyContent: 'flex-end',
    marginVertical: 4,
  },
  wdBar: {
    width: '100%',
    borderRadius: 5,
    minHeight: 3,
  },
  wdLabel: {
    fontSize: 10.5,
    fontWeight: '600',
  },
});
