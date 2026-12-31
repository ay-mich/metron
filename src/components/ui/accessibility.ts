import {
  formatDuration,
  formatFullDate,
  formatPercent,
  formatSessionDuration,
  formatSignedDuration,
  formatWeekdayShort,
} from '../../domain/time';
import type {
  ActiveSpanDay,
  AppRangeSummary,
  BackgroundAudioItem,
  DailyTotal,
  GatewayAppItem,
  HabitChainItem,
  MorningRoutineItem,
  WatchlistItem,
  WeekdayProfileItem,
} from '../../domain/types';


const WEEKDAY_FULL_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/**
 * Returns the full English weekday name for a `0..6` (Mon..Sun) index.
 */
export function formatWeekdayFullName(weekday: number, fallback = ''): string {
  return WEEKDAY_FULL_NAMES[weekday] ?? fallback;
}

/**
 * Formats a compact, screen-reader-friendly summary for an AppListRow pressable.
 */
export function formatAppRowAccessibilityLabel(
  app: AppRangeSummary,
  showDelta = false
): string {
  const parts = [app.appName, formatDuration(app.durationMs), app.category];

  if (showDelta && app.deltaDurationMs != null && Math.abs(app.deltaDurationMs) >= 60_000) {
    parts.push(formatSignedDuration(app.deltaDurationMs));
  }

  if (app.openCount > 0) {
    parts.push(`${app.openCount} ${app.openCount === 1 ? 'open' : 'opens'}`);
  }

  if (app.avgSessionMs > 0) {
    parts.push(`${formatSessionDuration(app.avgSessionMs)} avg`);
  } else if (app.included && app.sharePercent > 0) {
    parts.push(formatPercent(app.sharePercent));
  }

  if (app.dailyLimitMinutes != null && app.dailyLimitMinutes > 0) {
    parts.push(`${formatDuration(app.dailyLimitMinutes * 60_000)} limit`);
  }

  if (!app.included) {
    parts.push('Excluded');
  }

  return parts.join(', ');
}

/**
 * Formats a compact, screen-reader-friendly summary for a Today's App Budgets row.
 */
export function formatWatchlistRowAccessibilityLabel(item: WatchlistItem): string {
  const limitMs = item.dailyLimitMinutes * 60_000;
  const pct = limitMs > 0 ? Math.min(100, Math.round((item.todayDurationMs / limitMs) * 100)) : 0;
  const over = limitMs > 0 && item.todayDurationMs > limitMs;
  const status = over ? 'over limit' : `${pct}%`;

  return `${item.appName}, ${formatDuration(item.todayDurationMs)} of ${formatDuration(limitMs)} daily limit, ${status}`;
}

/**
 * Formats a minute offset within a local day (`0..1439`) into compact 12-hour clock text.
 */
export function formatMinuteOfDayShort(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const ampm = h >= 12 ? 'p' : 'a';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')}${ampm}`;
}

/**
 * Formats a concise combined summary for an Active Day Span timeline row.
 */
export function formatActiveSpanDayAccessibilityLabel(
  day: ActiveSpanDay,
  weekdayLabel = formatWeekdayShort(day.date)
): string {
  if (day.firstMinuteOfDay == null || day.lastMinuteOfDay == null) {
    return `${weekdayLabel}: no active span recorded`;
  }

  const parts = [
    `${weekdayLabel}: ${formatMinuteOfDayShort(day.firstMinuteOfDay)} to ${formatMinuteOfDayShort(day.lastMinuteOfDay)}`,
  ];

  if (day.overnightBreakMs != null && day.overnightBreakMs > 0) {
    parts.push(`${formatDuration(day.overnightBreakMs)} overnight`);
  }

  if (day.lastMinuteOfDay >= 23 * 60) {
    parts.push('late bedtime');
  }

  return parts.join(', ');
}

/**
 * Formats a concise accessibility label for a WeekdayProfileChart bar.
 */
export function formatWeekdayProfileAccessibilityLabel(item: WeekdayProfileItem): string {
  const dayName = formatWeekdayFullName(item.weekday, item.label);
  if (item.avgDurationMs <= 0) {
    return `${dayName}: no recorded usage`;
  }
  return `${dayName}: average ${formatDuration(item.avgDurationMs)} per day`;
}

/**
 * Formats an accessibility label for a tappable Personal Best StatTile.
 */
export function formatPersonalBestAccessibilityLabel(
  label: string,
  valueText: string,
  date: string,
  dateLabel = formatFullDate(date)
): string {
  return `${label}: ${valueText} on ${dateLabel}, open day detail`;
}

/**
 * Formats a compact, screen-reader-friendly summary for a BackgroundAudioCard row.
 */
export function formatBackgroundAudioAccessibilityLabel(item: BackgroundAudioItem): string {
  return `${item.appName}, ${formatDuration(item.bgServiceMs)} screen-off`;
}

/**
 * Formats a compact, screen-reader-friendly summary for a HabitFlowsCard gateway app row.
 */
export function formatGatewayAppAccessibilityLabel(item: GatewayAppItem): string {
  return `${item.appName}, ${item.gatewayOpens} ${
    item.gatewayOpens === 1 ? 'time' : 'times'
  } after unlock, ${formatPercent(item.sharePercent)}`;
}

/**
 * Formats a screen-reader-friendly label for either app button in a HabitFlowsCard chain row.
 */
export function formatHabitChainAppAccessibilityLabel(
  item: HabitChainItem,
  endpoint: 'from' | 'to'
): string {
  const countLabel = `${item.count} ${item.count === 1 ? 'time' : 'times'}`;
  if (endpoint === 'from') {
    return `${item.fromAppName}, jumped to ${item.toAppName} ${countLabel}`;
  }
  return `${item.toAppName}, opened from ${item.fromAppName} ${countLabel}`;
}

/**
 * Formats a compact, screen-reader-friendly summary for a MorningRoutineCard row.
 */
export function formatMorningRoutineAccessibilityLabel(item: MorningRoutineItem): string {
  return `${item.appName}, ${formatDuration(item.morningMs)} in first 30 minutes, ${formatPercent(
    item.sharePercent
  )}`;
}

/**
 * Formats a compact, screen-reader-friendly summary for a History Daily Breakdown row.
 */
export function formatHistoryDayRowAccessibilityLabel(day: DailyTotal): string {
  const dayLabel = `${formatFullDate(day.date)}${day.isToday ? ' (Today)' : ''}`;
  if (day.isMissing) {
    return `${dayLabel}, No data`;
  }
  if (day.openCount > 0) {
    return `${dayLabel}, ${formatDuration(day.durationMs)}, ${day.openCount} ${
      day.openCount === 1 ? 'app open' : 'app opens'
    }`;
  }
  return `${dayLabel}, ${formatDuration(day.durationMs)}, Recorded`;
}
