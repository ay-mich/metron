export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(`${value}T`);
}

export function startOfLocalDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

export function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return next;
}

export function dateKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function shiftDateKey(key: string, days: number): string {
  return dateKey(addDays(parseDateKey(key), days));
}

/** 0 = Mon .. 6 = Sun */
export function isoWeekdayIndex(key: string): number {
  const jsDay = parseDateKey(key).getDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

export function dateRangeKeys(startDate: string, endDate: string): string[] {
  if (!isValidDateKey(startDate) || !isValidDateKey(endDate)) {
    return [];
  }
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }
  const keys: string[] = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
    keys.push(dateKey(cursor));
  }
  return keys;
}

export function lastNDays(count: number, now = new Date()): string[] {
  const today = startOfLocalDay(now);
  return Array.from({ length: count }, (_, index) => dateKey(addDays(today, index - count + 1)));
}

export function previousNDays(count: number, now = new Date()): string[] {
  const today = startOfLocalDay(now);
  return Array.from({ length: count }, (_, index) => dateKey(addDays(today, index - count * 2 + 1)));
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0m';
  }

  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes === 0) {
    return '<1m';
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${minutes}m`;
}

export function formatSessionDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0s';
  }
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 10 && seconds >= 10) {
    return `${minutes}m ${seconds}s`;
  }
  return formatDuration(ms);
}

export function formatSignedDuration(ms: number): string {
  const sign = ms >= 0 ? '+' : '-';
  return `${sign}${formatDuration(Math.abs(ms))}`;
}

export function formatHoursAxis(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0';
  }
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

export function formatWeekdayShort(key: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(parseDateKey(key));
}

export function formatShortDate(key: string): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(parseDateKey(key));
}

export function formatFullDate(key: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(parseDateKey(key));
}

export function formatHourLabel(hour: number): string {
  if (hour === 0) return '12a';
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return '12p';
  return `${hour - 12}p`;
}

export function formatTimeOfDay(ms: number | null): string {
  if (!ms) return '—';
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatClockTime(ms: number | null): string {
  if (!ms) {
    return 'Never';
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatRelativeUpdate(ms: number | null): string {
  if (!ms) {
    return 'Not synced yet';
  }
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Updated just now';
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  return `Updated ${formatClockTime(ms)}`;
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0%';
  }
  if (value < 1) {
    return '<1%';
  }
  return `${Math.round(value)}%`;
}

export function formatDeltaPercent(ratio: number | null): string | null {
  if (ratio == null || !Number.isFinite(ratio)) {
    return null;
  }
  const pct = Math.round(ratio * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}
