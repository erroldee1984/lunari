import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput } from 'react-native';

import { colors, fonts, radius } from '@/theme/tokens';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * 24-hour HH:MM input: the browser's time picker on web; on Android a field
 * that opens the native 24-hour time picker. Other native platforms (not
 * shipped) fall back to a text field.
 */
export function TimeField({
  accessibilityLabel,
  value,
  disabled = false,
  onChange,
}: {
  accessibilityLabel: string;
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  if (Platform.OS === 'web') {
    return createElement('input', {
      type: 'time',
      'aria-label': accessibilityLabel,
      value,
      disabled,
      onChange: (e: { target: { value: string } }) => onChange(e.target.value),
      style: {
        minWidth: 62,
        boxSizing: 'border-box',
        borderWidth: 1,
        borderStyle: 'solid',
        borderColor: colors.line,
        borderRadius: radius.sm,
        padding: '5px 8px',
        fontFamily: fonts.body.regular,
        fontSize: 14,
        color: colors.mutedPlum,
        backgroundColor: colors.white,
        opacity: disabled ? 0.45 : 1,
      },
    });
  }

  if (Platform.OS === 'android') {
    const open = () => {
      const match = TIME_RE.exec(value);
      const initial = new Date();
      initial.setHours(match ? Number(match[1]) : 8, match ? Number(match[2]) : 0, 0, 0);
      DateTimePickerAndroid.open({
        value: initial,
        mode: 'time',
        is24Hour: true,
        onChange: (event, date) => {
          if (event.type !== 'set' || !date) return;
          const pad = (n: number) => String(n).padStart(2, '0');
          onChange(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
        },
      });
    };
    return (
      <Pressable
        accessibilityLabel={`${accessibilityLabel}: ${value || 'not set'}. Change time`}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={open}
        style={[styles.input, disabled && styles.disabled]}
      >
        <Text style={styles.text}>{value || '--:--'}</Text>
      </Pressable>
    );
  }

  return (
    <TextInput
      accessibilityLabel={accessibilityLabel}
      autoCorrect={false}
      editable={!disabled}
      maxLength={5}
      value={value}
      onChangeText={onChange}
      style={[styles.input, styles.text]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minWidth: 62,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  text: { textAlign: 'center', fontSize: 14, color: colors.mutedPlum, fontFamily: fonts.body.regular },
  disabled: { opacity: 0.45 },
});
