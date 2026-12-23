import { Pressable, Text, View } from 'react-native';
import { formatDuration, formatPercent } from '../../domain/time';
import type { AppCategory, CategoryTotal } from '../../domain/types';
import { CATEGORY_COLORS, useTheme } from '../../theme';
import { chartStyles } from './scale';

export function CategoryBreakdownBar({
  categories,
  onSelectCategory,
}: {
  categories: CategoryTotal[];
  onSelectCategory?: (category: AppCategory) => void;
}) {
  const theme = useTheme();
  if (categories.length === 0) {
    return null;
  }

  const top = categories.slice(0, 5);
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
          <Text style={[chartStyles.title, { color: theme.colors.text }]}>By Category</Text>
          {onSelectCategory ? (
            <Text style={[chartStyles.subtitle, { color: theme.colors.textMuted }]}>
              Tap a category to filter apps
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[chartStyles.stackedBar, { backgroundColor: theme.colors.surfaceTonal }]}>
        {top.map((cat) =>
          onSelectCategory ? (
            <Pressable
              key={cat.category}
              accessibilityRole="button"
              accessibilityLabel={`Filter apps by ${cat.category}`}
              onPress={() => onSelectCategory(cat.category)}
              style={({ pressed }) => ({
                flex: Math.max(cat.sharePercent, 2),
                backgroundColor: CATEGORY_COLORS[cat.category] ?? theme.colors.primary,
                height: '100%',
                opacity: pressed ? 0.75 : 1,
              })}
            />
          ) : (
            <View
              key={cat.category}
              style={{
                flex: Math.max(cat.sharePercent, 2),
                backgroundColor: CATEGORY_COLORS[cat.category] ?? theme.colors.primary,
                height: '100%',
              }}
            />
          )
        )}
      </View>
      <View style={chartStyles.legendWrap}>
        {top.map((cat) =>
          onSelectCategory ? (
            <Pressable
              key={cat.category}
              accessibilityRole="button"
              accessibilityLabel={`Filter apps by ${cat.category}`}
              onPress={() => onSelectCategory(cat.category)}
              style={({ pressed }) => [chartStyles.legendItem, pressed && { opacity: 0.65 }]}
            >
              <View
                style={[
                  chartStyles.legendDot,
                  { backgroundColor: CATEGORY_COLORS[cat.category] ?? theme.colors.primary },
                ]}
              />
              <Text style={[chartStyles.legendLabel, { color: theme.colors.text }]}>
                {cat.category}
              </Text>
              <Text style={[chartStyles.legendValue, { color: theme.colors.textMuted }]}>
                {formatDuration(cat.durationMs)} ({formatPercent(cat.sharePercent)})
              </Text>
            </Pressable>
          ) : (
            <View key={cat.category} style={chartStyles.legendItem}>
              <View
                style={[
                  chartStyles.legendDot,
                  { backgroundColor: CATEGORY_COLORS[cat.category] ?? theme.colors.primary },
                ]}
              />
              <Text style={[chartStyles.legendLabel, { color: theme.colors.text }]}>
                {cat.category}
              </Text>
              <Text style={[chartStyles.legendValue, { color: theme.colors.textMuted }]}>
                {formatDuration(cat.durationMs)} ({formatPercent(cat.sharePercent)})
              </Text>
            </View>
          )
        )}
      </View>
    </View>
  );
}
