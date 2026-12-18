import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fonts, radius } from '@/theme/tokens';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const pad = (n: number) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad(i));
/** Height of the time controls, so a button beside them can line up. */
export const CONTROL_HEIGHT = 32;

function webSelectStyle(disabled: boolean) {
  return {
    boxSizing: 'border-box',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.line,
    borderRadius: radius.sm,
    height: CONTROL_HEIGHT,
    padding: '0 6px',
    fontFamily: fonts.body.regular,
    fontSize: 14,
    color: colors.mutedPlum,
    backgroundColor: colors.white,
    opacity: disabled ? 0.45 : 1,
  };
}

/**
 * 24-hour HH:MM input: hour and minute dropdowns on web; on Android a field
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
    // Two 24-hour dropdowns rather than <input type="time">, whose display
    // follows the computer's locale (for example "08:00 AM").
    const match = TIME_RE.exec(value);
    const hour = match ? match[1] : '08';
    const minute = match ? match[2] : '00';
    const select = (part: 'hour' | 'minute', current: string, options: string[]) =>
      createElement(
        'select',
        {
          'aria-label': `${accessibilityLabel}: ${part}`,
          value: current,
          disabled,
          onChange: (e: { target: { value: string } }) =>
            onChange(part === 'hour' ? `${e.target.value}:${minute}` : `${hour}:${e.target.value}`),
          style: webSelectStyle(disabled),
        },
        // `label` rather than a text child, which React Native's renderer rejects in tests.
        options.map((option) => createElement('option', { key: option, value: option, label: option })),
      );
    return (
      <View style={styles.webRow}>
        {select('hour', hour, HOURS)}
        <Text style={styles.text}>:</Text>
        {select('minute', minute, MINUTES)}
      </View>
    );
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
    height: CONTROL_HEIGHT,
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 8,
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  text: { textAlign: 'center', fontSize: 14, color: colors.mutedPlum, fontFamily: fonts.body.regular },
  disabled: { opacity: 0.45 },
  webRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
