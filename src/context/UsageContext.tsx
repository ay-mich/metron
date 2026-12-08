import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import {
  clearAppPreference,
  getDailyGoalMinutes,
  getThemeMode,
  setAppCustomCategory,
  setAppDailyLimit,
  setAppIncluded,
  setDailyGoalMinutes,
  setThemeMode,
} from '../db';
import type { AppCategory } from '../domain/types';
import {
  getDailyUsageRefreshState,
  reconcileDailyUsageRefresh,
} from '../services/backgroundRefresh';
import {
  hasUsageAccess,
  openUsageAccessSettings,
  rebuildUsageData,
  refreshUsageData,
  resetUsageData,
} from '../services/capture';
import { pruneStaleExports, resetDataAndExports } from '../services/exportCache';
import { ThemeModeProvider, type ThemeMode } from '../theme';

type BackgroundState = { available: string; enabled: boolean | null };

type UsageContextValue = {
  ready: boolean;
  permissionGranted: boolean;
  refreshing: boolean;
  dataVersion: number;
  statusMessage: string | null;
  backgroundState: BackgroundState | null;
  dailyGoalMinutes: number | null;
  themeMode: ThemeMode;
  syncPreferences: () => Promise<void>;
  checkPermission: () => boolean;
  openSettings: () => void;
  refresh: () => Promise<void>;
  toggleAppIncluded: (packageName: string, included: boolean) => Promise<void>;
  resetAppPreference: (packageName: string) => Promise<void>;
  updateAppCategory: (packageName: string, category: AppCategory | null) => Promise<void>;
  updateAppDailyLimit: (packageName: string, minutes: number | null) => Promise<void>;
  updateDailyGoal: (minutes: number | null) => Promise<void>;
  updateThemeMode: (mode: ThemeMode) => Promise<void>;
  toggleBackgroundRefresh: (enabled: boolean) => Promise<void>;
  rebuild: () => Promise<void>;
  resetAll: () => Promise<void>;
};

const UsageContext = createContext<UsageContextValue | null>(null);

const AUTO_REFRESH_COOLDOWN_MS = 60_000;

export function UsageProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [backgroundState, setBackgroundState] = useState<BackgroundState | null>(null);
  const [dailyGoalMinutes, setDailyGoalState] = useState<number | null>(null);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const lastRefreshTimeRef = useRef<number>(0);
  const updatingBackgroundRefresh = useRef(false);

  const bumpVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const syncPreferences = useCallback(async () => {
    const [savedGoal, savedTheme] = await Promise.all([
      getDailyGoalMinutes().catch(() => null),
      getThemeMode().catch(() => 'system' as ThemeMode),
    ]);
    setDailyGoalState(savedGoal);
    setThemeModeState(savedTheme);
    bumpVersion();
  }, [bumpVersion]);

  const checkPermission = useCallback(() => {
    const granted = Platform.OS === 'android' && hasUsageAccess();
    setPermissionGranted(granted);
    return granted;
  }, []);

  const updateBackgroundState = useCallback(async () => {
    try {
      setBackgroundState(await getDailyUsageRefreshState());
    } catch {
      setBackgroundState({ available: 'Unavailable', enabled: null });
    }
  }, []);

  const refresh = useCallback(
    async () => {
      setRefreshing(true);
      setStatusMessage(null);
      try {
        const granted = checkPermission();
        if (!granted) {
          setStatusMessage('Usage access is not granted yet.');
          return;
        }
        await refreshUsageData();
        lastRefreshTimeRef.current = Date.now();
        bumpVersion();
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'Refresh failed.');
      } finally {
        setRefreshing(false);
      }
    },
    [bumpVersion, checkPermission]
  );

  useEffect(() => {
    let mounted = true;
    void pruneStaleExports().catch(() => {});
    async function boot() {
      try {
        const granted = checkPermission();
        const [savedGoal, savedTheme] = await Promise.all([
          getDailyGoalMinutes().catch(() => null),
          getThemeMode().catch(() => 'system' as ThemeMode),
        ]);
        if (mounted) {
          setDailyGoalState(savedGoal);
          setThemeModeState(savedTheme);
          setReady(true);
        }
        if (mounted && granted) {
          await refresh();
        }
      } catch (error) {
        if (mounted) {
          setStatusMessage(error instanceof Error ? error.message : 'Failed to initialize Metron.');
          setReady(true);
        }
      }
    }
    void boot();
    return () => {
      mounted = false;
    };
  }, [checkPermission, refresh]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const updateCapture = async () => {
      try {
        await reconcileDailyUsageRefresh();
      } catch {
        // Settings reports the current background task availability.
      }
      if (active) await updateBackgroundState();
    };
    void updateCapture();
    return () => {
      active = false;
    };
  }, [permissionGranted, ready, updateBackgroundState]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const granted = checkPermission();
        if (granted && Date.now() - lastRefreshTimeRef.current > AUTO_REFRESH_COOLDOWN_MS) {
          void refresh();
        }
      }
    });
    return () => sub.remove();
  }, [checkPermission, refresh]);

  const toggleAppIncluded = useCallback(
    async (packageName: string, included: boolean) => {
      await setAppIncluded(packageName, included);
      bumpVersion();
    },
    [bumpVersion]
  );

  const resetAppPreference = useCallback(
    async (packageName: string) => {
      await clearAppPreference(packageName);
      bumpVersion();
    },
    [bumpVersion]
  );

  const updateAppCategory = useCallback(
    async (packageName: string, category: AppCategory | null) => {
      await setAppCustomCategory(packageName, category);
      bumpVersion();
    },
    [bumpVersion]
  );

  const updateAppDailyLimit = useCallback(
    async (packageName: string, minutes: number | null) => {
      await setAppDailyLimit(packageName, minutes);
      bumpVersion();
    },
    [bumpVersion]
  );

  const updateDailyGoal = useCallback(
    async (minutes: number | null) => {
      await setDailyGoalMinutes(minutes);
      setDailyGoalState(minutes);
      bumpVersion();
    },
    [bumpVersion]
  );

  const updateThemeMode = useCallback(async (mode: ThemeMode) => {
    await setThemeMode(mode);
    setThemeModeState(mode);
  }, []);

  const toggleBackgroundRefresh = useCallback(
    async (enabled: boolean) => {
      if (updatingBackgroundRefresh.current) return;
      updatingBackgroundRefresh.current = true;
      try {
        await reconcileDailyUsageRefresh({ enabled });
        setStatusMessage(`Automatic daily capture ${enabled ? 'enabled' : 'disabled'}.`);
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'Could not update background capture.');
      } finally {
        await updateBackgroundState();
        updatingBackgroundRefresh.current = false;
      }
    },
    [updateBackgroundState]
  );

  const rebuild = useCallback(async () => {
    setRefreshing(true);
    setStatusMessage(null);
    try {
      await rebuildUsageData();
      lastRefreshTimeRef.current = Date.now();
      bumpVersion();
      setStatusMessage('Usage data rebuilt from Android.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Rebuild failed.');
    } finally {
      setRefreshing(false);
    }
  }, [bumpVersion]);

  const resetAll = useCallback(async () => {
    try {
      await resetDataAndExports(resetUsageData);
      setDailyGoalState(null);
      setThemeModeState('system');
      bumpVersion();
      setStatusMessage('Local usage history and cached exports cleared.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not clear local data.');
    }
  }, [bumpVersion]);

  return (
    <ThemeModeProvider mode={themeMode}>
      <UsageContext.Provider
        value={{
          ready,
          permissionGranted,
          refreshing,
          dataVersion,
          statusMessage,
          backgroundState,
          dailyGoalMinutes,
          themeMode,
          syncPreferences,
          checkPermission,
          openSettings: openUsageAccessSettings,
          refresh,
          toggleAppIncluded,
          resetAppPreference,
          updateAppCategory,
          updateAppDailyLimit,
          updateDailyGoal,
          updateThemeMode,
          toggleBackgroundRefresh,
          rebuild,
          resetAll,
        }}
      >
        {children}
      </UsageContext.Provider>
    </ThemeModeProvider>
  );
}

export function useUsage() {
  const ctx = useContext(UsageContext);
  if (!ctx) {
    throw new Error('useUsage must be used within UsageProvider');
  }
  return ctx;
}
