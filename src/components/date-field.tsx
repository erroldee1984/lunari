import { createElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { shiftIsoDate } from '@/periods/dates';
import { colors, fonts, radius } from '@/theme/tokens';

/**
 * ISO date input: a native date picker on web, and a YYYY-MM-DD text field with
 * −1d / Today / +1d shortcuts on Android.
 */
export function DateField({
  label,
  accessibilityLabel,
  value,
  today,
  disabled = false,
  onChange,
}: {
  label: string;
  accessibilityLabel: string;
  value: string;
  today: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <View style={styles.column}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'web' ? (
        createElement('input', {
          type: 'date',
          'aria-label': accessibilityLabel,
          value,
          disabled,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: {
            width: '100%',
            boxSizing: 'border-box',
            borderWidth: 1.5,
            borderStyle: 'solid',
            borderColor: colors.line,
            borderRadius: radius.sm,
            padding: '9px 10px',
            fontFamily: fonts.body.regular,
            fontSize: 14,
            color: colors.mutedPlum,
            backgroundColor: colors.white,
            opacity: disabled ? 0.45 : 1,
          },
        })
      ) : (
        <>
          <TextInput
            accessibilityLabel={accessibilityLabel}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!disabled}
            onChangeText={onChange}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.plumSoft}
            style={[styles.input, disabled && styles.inputDisabled]}
            value={value}
          />
          {!disabled ? (
            <View style={styles.quickRow}>
              <Pressable
                accessibilityLabel={`${accessibilityLabel}: −1 day`}
                accessibilityRole="button"
                onPress={() => onChange(shiftIsoDate(value, -1))}
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText}>−1d</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={`${accessibilityLabel}: Today`}
                accessibilityRole="button"
                onPress={() => onChange(today)}
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText}>Today</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={`${accessibilityLabel}: +1 day`}
                accessibilityRole="button"
                onPress={() => onChange(shiftIsoDate(value, 1))}
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText}>+1d</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
    gap: 5,
  },
  label: {
    fontFamily: fonts.body.bold,
    fontSize: 12,
    color: colors.mutedPlum,
  },
  input: {
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontFamily: fonts.body.regular,
    fontSize: 14,
    color: colors.mutedPlum,
    backgroundColor: colors.white,
  },
  inputDisabled: {
    opacity: 0.45,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 4,
    flexWrap: 'wrap',
  },
  quickChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.blush,
  },
  quickChipText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 11,
    color: colors.berry,
  },
});
