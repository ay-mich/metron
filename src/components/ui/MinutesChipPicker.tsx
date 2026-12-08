import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatDuration } from '../../domain/time';
import { useTheme } from '../../theme';

export type MinuteChipOption = {
  label: string;
  minutes: number | null;
};

export function MinutesChipPicker({
  options,
  value,
  onChange,
  inputAccessibilityLabel,
  disabled = false,
}: {
  options: readonly MinuteChipOption[];
  value: number | null;
  onChange: (minutes: number | null) => void;
  inputAccessibilityLabel: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const matchesPreset = options.some((opt) => opt.minutes === value);
  const isCustomActive = value != null && !matchesPreset;
  const [editingCustom, setEditingCustom] = useState(false);
  const [draft, setDraft] = useState(value != null ? String(value) : '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (value != null && !editingCustom) {
      setDraft(String(value));
    }
  }, [value, editingCustom]);

  const handleToggleCustom = () => {
    setError(null);
    if (!editingCustom && value != null) {
      setDraft(String(value));
    }
    setEditingCustom((prev) => !prev);
  };

  const handleSaveCustom = () => {
    const trimmed = draft.trim();
    if (!/^\d+$/.test(trimmed)) {
      setError('Enter a whole number of minutes (1–1440).');
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1440) {
      setError('Enter between 1 and 1440 minutes (24h).');
      return;
    }
    setError(null);
    setEditingCustom(false);
    onChange(parsed);
  };

  return (
    <View>
      <View style={styles.chipWrap}>
        {options.map((opt) => {
          const active = value === opt.minutes;
          return (
            <Pressable
              key={opt.label}
              disabled={disabled}
              onPress={() => {
                setError(null);
                setEditingCustom(false);
                onChange(opt.minutes);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.colors.primary : theme.colors.surfaceTonal,
                  opacity: disabled ? 0.55 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: active ? theme.colors.onPrimary : theme.colors.text },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          disabled={disabled}
          accessibilityLabel={`Custom ${inputAccessibilityLabel}`}
          onPress={handleToggleCustom}
          style={[
            styles.chip,
            {
              backgroundColor:
                isCustomActive || editingCustom ? theme.colors.primary : theme.colors.surfaceTonal,
              opacity: disabled ? 0.55 : 1,
            },
          ]}
        >
          <Text
            style={[
              styles.chipText,
              {
                color:
                  isCustomActive || editingCustom ? theme.colors.onPrimary : theme.colors.text,
              },
            ]}
          >
            {isCustomActive ? `Custom (${formatDuration(value * 60_000)})` : 'Custom'}
          </Text>
        </Pressable>
      </View>

      {editingCustom ? (
        <View style={styles.customRow}>
          <TextInput
            accessibilityLabel={inputAccessibilityLabel}
            value={draft}
            onChangeText={(next) => {
              setDraft(next);
              if (error) setError(null);
            }}
            editable={!disabled}
            keyboardType="number-pad"
            maxLength={4}
            placeholder="Minutes (1–1440)"
            placeholderTextColor={theme.colors.textMuted}
            returnKeyType="done"
            onSubmitEditing={handleSaveCustom}
            style={[
              styles.input,
              {
                color: theme.colors.text,
                borderColor: error ? theme.colors.danger : theme.colors.border,
                backgroundColor: theme.colors.surfaceTonal,
              },
            ]}
          />
          <Pressable
            disabled={disabled}
            onPress={handleSaveCustom}
            style={[styles.saveBtn, { backgroundColor: theme.colors.primary }]}
          >
            <Text style={[styles.saveBtnText, { color: theme.colors.onPrimary }]}>Save</Text>
          </Pressable>
        </View>
      ) : null}

      {error ? <Text style={[styles.error, { color: theme.colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  input: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  saveBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  error: {
    fontSize: 12,
    marginTop: 6,
  },
});
