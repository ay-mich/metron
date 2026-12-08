import { StyleSheet, Text, View } from 'react-native';
import { Flame, Sparkles, TrendingUp } from 'lucide-react-native';
import type { InsightItem } from '../../domain/types';
import { useTheme } from '../../theme';

export function InsightStrip({ insights }: { insights: InsightItem[] }) {
  const theme = useTheme();
  if (insights.length === 0) {
    return null;
  }
  return (
    <View style={{ gap: 8, marginBottom: 14 }}>
      {insights.map((item) => {
        const bg =
          item.tone === 'good'
            ? theme.colors.goodBg
            : item.tone === 'warn'
            ? theme.colors.warnBg
            : theme.colors.primaryContainer;
        const fg =
          item.tone === 'good'
            ? theme.colors.good
            : item.tone === 'warn'
            ? theme.colors.warn
            : theme.colors.onPrimaryContainer;
        const Icon =
          item.tone === 'good' ? Flame : item.tone === 'warn' ? TrendingUp : Sparkles;

        return (
          <View
            key={item.id}
            style={[
              styles.insightCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderSubtle },
            ]}
          >
            <View style={[styles.insightIconWrap, { backgroundColor: bg }]}>
              <Icon size={16} color={fg} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.insightTitle, { color: theme.colors.text }]}>{item.title}</Text>
              <Text style={[styles.insightDetail, { color: theme.colors.textMuted }]}>
                {item.detail}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  insightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  insightIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  insightDetail: {
    fontSize: 12,
    marginTop: 1,
  },
});
