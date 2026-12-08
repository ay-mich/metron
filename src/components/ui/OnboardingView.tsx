import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { Card, PrimaryButton, SecondaryButton } from './primitives';

export function OnboardingView({
  statusMessage,
  onOpenSettings,
  onRecheck,
}: {
  statusMessage: string | null;
  onOpenSettings: () => void;
  onRecheck: () => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      contentContainerStyle={styles.onboarding}
    >
      <View style={[styles.onboardingIcon, { backgroundColor: theme.colors.primaryContainer }]}>
        <ShieldCheck size={36} color={theme.colors.primary} />
      </View>
      <Text style={[styles.onboardingTitle, { color: theme.colors.text }]}>
        Welcome to Metron
      </Text>
      <Text style={[styles.onboardingBody, { color: theme.colors.textSecondary }]}>
        Understand your screen time with private, on-device analytics. Everything stays in local
        SQLite on your phone—no accounts, no cloud sync, and no tracking.
      </Text>

      <Card style={{ marginTop: 8, marginBottom: 8 }}>
        <Text style={[styles.stepTitle, { color: theme.colors.text }]}>
          Android Usage Access Required
        </Text>
        <Text style={[styles.stepBody, { color: theme.colors.textSecondary }]}>
          1. Tap &ldquo;Open Usage Access Settings&rdquo; below.{'\n'}
          2. Select Metron from the list and allow access.{'\n'}
          3. Come back here and tap &ldquo;I&apos;ve enabled access&rdquo;.
        </Text>
      </Card>

      <PrimaryButton label="Open Usage Access Settings" onPress={onOpenSettings} />
      <SecondaryButton label="I've enabled access" onPress={onRecheck} />

      {Platform.OS !== 'android' ? (
        <Text style={[styles.warning, { color: theme.colors.warn }]}>
          Usage Access is only available on Android devices.
        </Text>
      ) : null}
      {statusMessage ? (
        <Text style={[styles.statusText, { color: theme.colors.primary }]}>{statusMessage}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  onboarding: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  onboardingIcon: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  onboardingTitle: {
    fontSize: 28,
    fontWeight: '800',
  },
  onboardingBody: {
    fontSize: 15,
    lineHeight: 22,
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  stepBody: {
    fontSize: 14,
    lineHeight: 22,
  },
  warning: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});
