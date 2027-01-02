import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Search, X } from 'lucide-react-native';
import { AppListRow, SegmentedControl } from '../../components/ui';
import { useUsage } from '../../context/UsageContext';
import { ALL_CATEGORIES, CATEGORY_COLORS, useTheme } from '../../theme';
import { matchesAppQuickFilter, type AppQuickFilter } from '../../domain/filters';
import { formatDuration, lastNDays, previousNDays } from '../../domain/time';
import type {
  AppCategory,
  AppFilter,
  AppRangeSummary,
  AppSortMode,
  OverviewPeriod,
} from '../../domain/types';
import { loadAppsForRange } from '../../services/queries';

const PERIOD_OPTIONS: { value: OverviewPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
];

const FILTER_OPTIONS: { value: AppFilter; label: string }[] = [
  { value: 'included', label: 'Included' },
  { value: 'excluded', label: 'Excluded' },
  { value: 'all', label: 'All' },
];

const QUICK_FILTER_OPTIONS: { value: AppQuickFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'budgeted', label: 'Budgeted' },
  { value: 'customized', label: 'Customized' },
];

function getAppsEmptyMessage(params: {
  quickFilter: AppQuickFilter;
  sortMode: AppSortMode;
  quickFilterCount: number;
}): string {
  const { quickFilter, sortMode, quickFilterCount } = params;
  if (quickFilter === 'budgeted') {
    if (quickFilterCount === 0) {
      return 'No apps with a daily budget in this view. Set a daily limit from an app’s detail screen.';
    }
    if (sortMode === 'quick_checks') {
      return 'No budgeted apps with at least 3 opens in this period.';
    }
    return 'No budgeted apps match your current filter.';
  }
  if (quickFilter === 'customized') {
    if (quickFilterCount === 0) {
      return 'No customized apps in this view yet. Set a budget, custom category, or inclusion override on an app.';
    }
    if (sortMode === 'quick_checks') {
      return 'No customized apps with at least 3 opens in this period.';
    }
    return 'No customized apps match your current filter.';
  }
  return sortMode === 'quick_checks'
    ? 'No apps with at least 3 opens in this period yet.'
    : 'No apps match your current filter.';
}

const SORT_OPTIONS: { value: AppSortMode; label: string }[] = [
  { value: 'time', label: 'Most Time' },
  { value: 'opens', label: 'Most Opens' },
  { value: 'quick_checks', label: 'Quick Checks' },
  { value: 'trending', label: 'Trending Up' },
];

const MemoizedAppItem = memo(function MemoizedAppItem({
  item,
  maxDurationMs,
  showDelta,
  onToggle,
  onPressPackage,
}: {
  item: AppRangeSummary;
  maxDurationMs: number;
  showDelta: boolean;
  onToggle: (packageName: string, nextIncluded: boolean) => Promise<void> | void;
  onPressPackage: (packageName: string) => void;
}) {
  const handleToggle = useCallback(
    (next: boolean) => {
      void onToggle(item.packageName, next);
    },
    [item.packageName, onToggle]
  );
  const handlePress = useCallback(
    () => onPressPackage(item.packageName),
    [item.packageName, onPressPackage]
  );

  return (
    <AppListRow
      app={item}
      maxDurationMs={maxDurationMs}
      showToggle
      showDelta={showDelta}
      onToggle={handleToggle}
      onPress={handlePress}
    />
  );
});

export default function AppsTabScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { category: routeCategory } = useLocalSearchParams<{ category?: string }>();
  const { refreshing, dataVersion, refresh, toggleAppIncluded } = useUsage();
  const [period, setPeriod] = useState<OverviewPeriod>('7d');
  const [filter, setFilter] = useState<AppFilter>('included');
  const [quickFilter, setQuickFilter] = useState<AppQuickFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<AppCategory | null>(null);
  const [sortMode, setSortMode] = useState<AppSortMode>('time');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [apps, setApps] = useState<AppRangeSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!routeCategory) return;
    const matched = ALL_CATEGORIES.find((c) => c === routeCategory) ?? null;
    if (matched) {
      setSelectedCategory(matched);
      setFilter('included');
    }
  }, [routeCategory]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const count = period === 'today' ? 1 : period === '7d' ? 7 : 30;
    const keys = lastNDays(count);
    const prevKeys = previousNDays(count);
    loadAppsForRange(
      keys[0],
      keys[keys.length - 1],
      prevKeys[0],
      prevKeys[prevKeys.length - 1]
    )
      .then((result) => {
        if (active) setApps(result);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load apps.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, dataVersion]);

  const quickFilterCounts = useMemo(() => {
    let all = 0;
    let budgeted = 0;
    let customized = 0;
    for (const app of apps ?? []) {
      if (filter === 'included' && !app.included) continue;
      if (filter === 'excluded' && app.included) continue;
      all += 1;
      if (matchesAppQuickFilter(app, 'budgeted')) budgeted += 1;
      if (matchesAppQuickFilter(app, 'customized')) customized += 1;
    }
    return { all, budgeted, customized };
  }, [apps, filter]);

  const availableCategories = useMemo(() => {
    const present = new Set<AppCategory>();
    for (const app of apps ?? []) {
      if (filter === 'included' && !app.included) continue;
      if (filter === 'excluded' && app.included) continue;
      if (!matchesAppQuickFilter(app, quickFilter)) continue;
      present.add(app.category);
    }
    if (selectedCategory) present.add(selectedCategory);
    return ALL_CATEGORIES.filter((cat) => present.has(cat));
  }, [apps, filter, quickFilter, selectedCategory]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = (apps ?? []).filter((app) => {
      if (filter === 'included' && !app.included) return false;
      if (filter === 'excluded' && app.included) return false;
      if (!matchesAppQuickFilter(app, quickFilter)) return false;
      if (selectedCategory && app.category !== selectedCategory) return false;
      if (sortMode === 'quick_checks' && app.openCount < 3) return false;
      if (!q) return true;
      return (
        app.appName.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      switch (sortMode) {
        case 'opens':
          return b.openCount - a.openCount || b.durationMs - a.durationMs;
        case 'quick_checks':
          return a.avgSessionMs - b.avgSessionMs || b.openCount - a.openCount;
        case 'trending':
          return (b.deltaDurationMs ?? -Infinity) - (a.deltaDurationMs ?? -Infinity);
        case 'time':
        default:
          return b.durationMs - a.durationMs || a.appName.localeCompare(b.appName);
      }
    });
  }, [apps, filter, quickFilter, selectedCategory, deferredSearch, sortMode]);

  const includedSummary = useMemo(() => {
    const inc = (apps ?? []).filter((a) => a.included && a.durationMs > 0);
    const biggestTime = inc.slice().sort((a, b) => b.durationMs - a.durationMs)[0] ?? null;
    const mostOpened =
      inc
        .filter((a) => a.openCount > 0)
        .sort((a, b) => b.openCount - a.openCount)[0] ?? null;
    return {
      totalMs: inc.reduce((s, a) => s + a.durationMs, 0),
      count: inc.length,
      biggestTime,
      mostOpened,
    };
  }, [apps]);

  const maxDurationMs = useMemo(
    () => Math.max(...filtered.map((a) => a.durationMs), 0),
    [filtered]
  );

  const handleToggleApp = useCallback(
    async (packageName: string, next: boolean) => {
      setError(null);
      try {
        await toggleAppIncluded(packageName, next);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update app preference.');
      }
    },
    [toggleAppIncluded]
  );

  const handlePressApp = useCallback(
    (packageName: string) => {
      Keyboard.dismiss();
      router.push({
        pathname: '/app/[packageName]',
        params: { packageName },
      });
    },
    [router]
  );

  const renderAppItem = useCallback(
    ({ item }: { item: AppRangeSummary }) => (
      <MemoizedAppItem
        item={item}
        maxDurationMs={maxDurationMs}
        showDelta={sortMode === 'trending'}
        onToggle={handleToggleApp}
        onPressPackage={handlePressApp}
      />
    ),
    [maxDurationMs, sortMode, handleToggleApp, handlePressApp]
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <View style={styles.controls}>
        <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />

        <View
          style={[
            styles.searchWrap,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Search size={16} color={theme.colors.textMuted} />
          <TextInput
            accessibilityLabel="Search apps or categories"
            value={search}
            onChangeText={setSearch}
            placeholder="Search apps or categories"
            placeholderTextColor={theme.colors.textMuted}
            style={[styles.searchInput, { color: theme.colors.text }]}
            returnKeyType="search"
          />
          {search.length > 0 ? (
            <Pressable accessibilityLabel="Clear search" onPress={() => setSearch('')} hitSlop={8}>
              <X size={16} color={theme.colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <SegmentedControl options={FILTER_OPTIONS} value={filter} onChange={setFilter} />

        {/* Quick Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sortRow}
        >
          {QUICK_FILTER_OPTIONS.map((opt) => {
            const active = quickFilter === opt.value;
            const count = quickFilterCounts[opt.value];
            const countLabel = count === 1 ? '1 app' : `${count} apps`;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityLabel={apps ? `${opt.label}, ${countLabel}` : opt.label}
                accessibilityState={{ selected: active }}
                onPress={() =>
                  setQuickFilter((prev) =>
                    opt.value === 'all' ? 'all' : prev === opt.value ? 'all' : opt.value
                  )
                }
                style={[
                  styles.sortChip,
                  styles.quickFilterChip,
                  {
                    backgroundColor: active
                      ? theme.colors.primaryContainer
                      : theme.colors.surface,
                    borderColor: active ? theme.colors.primary : theme.colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    { color: active ? theme.colors.onPrimaryContainer : theme.colors.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
                {apps ? (
                  <Text
                    style={[
                      styles.quickFilterCount,
                      {
                        color: active ? theme.colors.onPrimaryContainer : theme.colors.textMuted,
                      },
                    ]}
                  >
                    {count}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Sort Insight Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sortRow}
        >
          {SORT_OPTIONS.map((opt) => {
            const active = sortMode === opt.value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSortMode(opt.value)}
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: active
                      ? theme.colors.primaryContainer
                      : theme.colors.surface,
                    borderColor: active ? theme.colors.primary : theme.colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    { color: active ? theme.colors.onPrimaryContainer : theme.colors.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Category Filter Chips */}
        {availableCategories.length > 1 || selectedCategory ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sortRow}
          >
            <Pressable
              accessibilityLabel="All categories"
              accessibilityRole="button"
              accessibilityState={{ selected: selectedCategory == null }}
              onPress={() => setSelectedCategory(null)}
              style={[
                styles.sortChip,
                {
                  backgroundColor:
                    selectedCategory == null
                      ? theme.colors.primaryContainer
                      : theme.colors.surface,
                  borderColor:
                    selectedCategory == null ? theme.colors.primary : theme.colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  styles.sortChipText,
                  {
                    color:
                      selectedCategory == null
                        ? theme.colors.onPrimaryContainer
                        : theme.colors.textSecondary,
                  },
                ]}
              >
                All categories
              </Text>
            </Pressable>
            {availableCategories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <Pressable
                  key={cat}
                  accessibilityLabel={`Filter by ${cat}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSelectedCategory((prev) => (prev === cat ? null : cat))}
                  style={[
                    styles.sortChip,
                    styles.catChip,
                    {
                      backgroundColor: active
                        ? theme.colors.primaryContainer
                        : theme.colors.surface,
                      borderColor: active ? theme.colors.primary : theme.colors.borderSubtle,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.catDot,
                      { backgroundColor: CATEGORY_COLORS[cat] ?? theme.colors.primary },
                    ]}
                  />
                  <Text
                    style={[
                      styles.sortChipText,
                      { color: active ? theme.colors.onPrimaryContainer : theme.colors.textSecondary },
                    ]}
                  >
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {apps ? (
          <Text style={[styles.summaryText, { color: theme.colors.textMuted }]}>
            {quickFilter !== 'all' || selectedCategory
              ? `${filtered.length} ${quickFilter === 'budgeted' ? 'budgeted ' : quickFilter === 'customized' ? 'customized ' : ''}${filtered.length === 1 ? 'app' : 'apps'}${selectedCategory ? ` in ${selectedCategory}` : ''} · `
              : ''}
            {formatDuration(includedSummary.totalMs)} across {includedSummary.count} included apps
          </Text>
        ) : null}

        {error ? (
          <View
            accessibilityLiveRegion="polite"
            style={[
              styles.errorBanner,
              { backgroundColor: theme.colors.dangerBg, borderColor: theme.colors.danger },
            ]}
          >
            <Text style={[styles.errorText, { color: theme.colors.danger }]}>{error}</Text>
          </View>
        ) : null}

        {includedSummary.biggestTime && !search ? (
          <View style={styles.highlightRow}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/app/[packageName]',
                  params: { packageName: includedSummary.biggestTime!.packageName },
                })
              }
              style={[
                styles.highlightCard,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderSubtle },
              ]}
            >
              <Text style={[styles.highlightLabel, { color: theme.colors.textMuted }]}>
                Biggest time sink
              </Text>
              <Text style={[styles.highlightName, { color: theme.colors.text }]} numberOfLines={1}>
                {includedSummary.biggestTime.appName}
              </Text>
              <Text style={[styles.highlightValue, { color: theme.colors.primary }]}>
                {formatDuration(includedSummary.biggestTime.durationMs)}
              </Text>
            </Pressable>

            {includedSummary.mostOpened ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/app/[packageName]',
                    params: { packageName: includedSummary.mostOpened!.packageName },
                  })
                }
                style={[
                  styles.highlightCard,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderSubtle },
                ]}
              >
                <Text style={[styles.highlightLabel, { color: theme.colors.textMuted }]}>
                  Most opened
                </Text>
                <Text
                  style={[styles.highlightName, { color: theme.colors.text }]}
                  numberOfLines={1}
                >
                  {includedSummary.mostOpened.appName}
                </Text>
                <Text style={[styles.highlightValue, { color: theme.colors.warn }]}>
                  {includedSummary.mostOpened.openCount} opens
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <FlatList
        data={apps ? filtered : []}
        keyExtractor={(item) => item.packageName}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        ListEmptyComponent={
          loading && !apps ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color={theme.colors.primary} accessibilityLabel="Loading apps" />
            </View>
          ) : error ? undefined : (
            <View style={styles.emptyWrap}>
              <Text style={[styles.empty, { color: theme.colors.textMuted }]}>
                {getAppsEmptyMessage({
                  quickFilter,
                  sortMode,
                  quickFilterCount: quickFilterCounts[quickFilter],
                })}
              </Text>
              {quickFilter !== 'all' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Show all apps"
                  onPress={() => setQuickFilter('all')}
                  style={[
                    styles.emptyResetBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={[styles.emptyResetText, { color: theme.colors.primary }]}>
                    Show all apps
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        renderItem={renderAppItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  controls: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 10,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  sortRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sortChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  quickFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  quickFilterCount: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  catDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  errorBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  emptyWrap: {
    alignItems: 'center',
    marginTop: 32,
    paddingHorizontal: 20,
    gap: 12,
  },
  empty: {
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
  emptyResetBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  emptyResetText: {
    fontSize: 13,
    fontWeight: '700',
  },
  highlightRow: {
    flexDirection: 'row',
    gap: 8,
  },
  highlightCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  highlightLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  highlightName: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 3,
  },
  highlightValue: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
