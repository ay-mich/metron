import { createContext, createElement, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

export { ALL_CATEGORIES } from '../domain/types';

export type ThemeMode = 'system' | 'light' | 'dark';

type ThemeColors = {
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceTonal: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryContainer: string;
  onPrimary: string;
  onPrimaryContainer: string;
  accent: string;
  good: string;
  goodBg: string;
  warn: string;
  warnBg: string;
  danger: string;
  dangerBg: string;
  chartBar: string;
  chartBarSelected: string;
  chartBarToday: string;
  chartGrid: string;
  chartAvgLine: string;
  tabBarBg: string;
  tabBarBorder: string;
};

export type AppTheme = {
  dark: boolean;
  mode: ThemeMode;
  colors: ThemeColors;
  radius: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
  };
};

const lightColors: ThemeColors = {
  bg: '#F4F7F6',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceTonal: '#E9F0ED',
  border: '#D7E0DC',
  borderSubtle: '#E8EEEB',
  text: '#111C19',
  textSecondary: '#3E4F4A',
  textMuted: '#6A7B76',
  primary: '#0F766E',
  primaryContainer: '#D7F3EE',
  onPrimary: '#FFFFFF',
  onPrimaryContainer: '#0A4B46',
  accent: '#2563EB',
  good: '#15803D',
  goodBg: '#DCFCE7',
  warn: '#B45309',
  warnBg: '#FEF3C7',
  danger: '#B91C1C',
  dangerBg: '#FEE2E2',
  chartBar: '#0F766E',
  chartBarSelected: '#0B4F4A',
  chartBarToday: '#2563EB',
  chartGrid: '#E4ECE9',
  chartAvgLine: '#D97706',
  tabBarBg: '#FFFFFF',
  tabBarBorder: '#E2E9E6',
};

const darkColors: ThemeColors = {
  bg: '#080C0C',
  surface: '#151E1D',
  surfaceElevated: '#1D2927',
  surfaceTonal: '#22302E',
  border: '#384B48',
  borderSubtle: '#293836',
  text: '#F3F8F7',
  textSecondary: '#C5D5D1',
  textMuted: '#92A6A1',
  primary: '#2DD4BF',
  primaryContainer: '#11423D',
  onPrimary: '#042220',
  onPrimaryContainer: '#99F6E4',
  accent: '#60A5FA',
  good: '#4ADE80',
  goodBg: '#123A24',
  warn: '#FBBF24',
  warnBg: '#3E2B0A',
  danger: '#FCA5A5',
  dangerBg: '#451818',
  chartBar: '#2DD4BF',
  chartBarSelected: '#99F6E4',
  chartBarToday: '#60A5FA',
  chartGrid: '#283836',
  chartAvgLine: '#F59E0B',
  tabBarBg: '#0F1615',
  tabBarBorder: '#263533',
};

const sharedMetrics = {
  radius: { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20 },
};

export const CATEGORY_COLORS: Record<string, string> = {
  Social: '#EC4899',
  Video: '#EF4444',
  Audio: '#8B5CF6',
  Games: '#F59E0B',
  Productivity: '#0F766E',
  News: '#3B82F6',
  Navigation: '#10B981',
  'Photo & Design': '#F97316',
  Utilities: '#6366F1',
  Other: '#64748B',
};

const ThemeModeContext = createContext<ThemeMode>('system');

export function ThemeModeProvider({
  mode,
  children,
}: {
  mode: ThemeMode;
  children: ReactNode;
}) {
  return createElement(ThemeModeContext.Provider, { value: mode }, children);
}

export function useTheme(): AppTheme {
  const mode = useContext(ThemeModeContext);
  const systemScheme = useColorScheme();
  const dark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  return {
    dark,
    mode,
    colors: dark ? darkColors : lightColors,
    ...sharedMetrics,
  };
}
