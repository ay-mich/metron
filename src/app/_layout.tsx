import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OnboardingView } from '../components/ui';
import { UsageProvider, useUsage } from '../context/UsageContext';
import { useTheme } from '../theme';

function RootNavigator() {
  const theme = useTheme();
  const { ready, permissionGranted, statusMessage, openSettings, checkPermission, refresh } = useUsage();

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
        }}
      >
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <ActivityIndicator color={theme.colors.primary} size="large" />
        <Text style={{ color: theme.colors.textMuted, fontSize: 14 }}>Loading Metron…</Text>
      </View>
    );
  }

  if (!permissionGranted) {
    return (
      <>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <OnboardingView
          statusMessage={statusMessage}
          onOpenSettings={openSettings}
          onRecheck={async () => {
            if (checkPermission()) {
              await refresh();
            }
          }}
        />
      </>
    );
  }

  return (
    <>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.colors.surface },
          headerTintColor: theme.colors.text,
          headerTitleStyle: { fontWeight: '700', fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="app/[packageName]" options={{ title: 'App Details' }} />
        <Stack.Screen name="day/[date]" options={{ title: 'Daily Breakdown' }} />
        <Stack.Screen name="data-health" options={{ title: 'Data Health' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <UsageProvider>
        <RootNavigator />
      </UsageProvider>
    </SafeAreaProvider>
  );
}
