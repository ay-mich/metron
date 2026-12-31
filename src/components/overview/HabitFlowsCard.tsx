import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Repeat } from 'lucide-react-native';
import { formatPercent } from '../../domain/time';
import type { GatewayAppItem, HabitChainItem } from '../../domain/types';
import { useTheme } from '../../theme';
import { AppIcon, Card } from '../ui';
import {
  formatGatewayAppAccessibilityLabel,
  formatHabitChainAppAccessibilityLabel,
} from '../ui/accessibility';

export function HabitFlowsCard({
  gatewayApps,
  habitChains,
  onPressApp,
}: {
  gatewayApps: GatewayAppItem[];
  habitChains: HabitChainItem[];
  onPressApp: (packageName: string) => void;
}) {
  const theme = useTheme();
  if (gatewayApps.length === 0 && habitChains.length === 0) {
    return null;
  }

  return (
    <Card>
      <View style={styles.header}>
        <Repeat size={16} color={theme.colors.accent} />
        <Text style={[styles.title, { color: theme.colors.text }]}>Habit Flows</Text>
      </View>

      {gatewayApps.length > 0 ? (
        <View style={{ marginBottom: habitChains.length > 0 ? 14 : 0 }}>
          <Text style={[styles.subGroupLabel, { color: theme.colors.textMuted }]}>
            OPENED FIRST AFTER UNLOCKING
          </Text>
          <View style={{ gap: 8 }}>
            {gatewayApps.slice(0, 3).map((g) => (
              <Pressable
                key={g.packageName}
                accessibilityRole="button"
                accessibilityLabel={formatGatewayAppAccessibilityLabel(g)}
                onPress={() => onPressApp(g.packageName)}
                style={({ pressed }) => [styles.flowRow, pressed && { opacity: 0.7 }]}
              >
                <AppIcon
                  appName={g.appName}
                  packageName={g.packageName}
                  iconUri={g.iconUri}
                  size={26}
                />
                <Text style={[styles.flowName, { color: theme.colors.text }]} numberOfLines={1}>
                  {g.appName}
                </Text>
                <Text style={[styles.flowStat, { color: theme.colors.textSecondary }]}>
                  {g.gatewayOpens}× ({formatPercent(g.sharePercent)})
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {habitChains.length > 0 ? (
        <View>
          <Text style={[styles.subGroupLabel, { color: theme.colors.textMuted }]}>
            COMMON APP-TO-APP JUMPS
          </Text>
          <View style={{ gap: 7 }}>
            {habitChains.slice(0, 4).map((c) => (
              <View key={`${c.fromPackage}-${c.toPackage}`} style={styles.flowRow}>
                <View style={styles.chainApps}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={formatHabitChainAppAccessibilityLabel(c, 'from')}
                    hitSlop={{ top: 6, bottom: 6 }}
                    onPress={() => onPressApp(c.fromPackage)}
                    style={({ pressed }) => [styles.chainAppBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[styles.chainApp, { color: theme.colors.text }]} numberOfLines={1}>
                      {c.fromAppName}
                    </Text>
                  </Pressable>
                  <ArrowRight size={13} color={theme.colors.textMuted} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={formatHabitChainAppAccessibilityLabel(c, 'to')}
                    hitSlop={{ top: 6, bottom: 6 }}
                    onPress={() => onPressApp(c.toPackage)}
                    style={({ pressed }) => [styles.chainAppBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[styles.chainApp, { color: theme.colors.text }]} numberOfLines={1}>
                      {c.toAppName}
                    </Text>
                  </Pressable>
                </View>
                <Text style={[styles.flowStat, { color: theme.colors.primary }]}>
                  {c.count}×
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subGroupLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flowName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  chainApps: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  chainAppBtn: {
    flexShrink: 1,
    maxWidth: '45%',
  },
  chainApp: {
    fontSize: 13,
    fontWeight: '600',
  },
  flowStat: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
