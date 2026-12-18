import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { isValidIsoDate, shiftIsoDate } from '@/periods/dates';
import { colors, fonts, radius } from '@/theme/tokens';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Fri, Nov 20, 2026" for a valid ISO date, otherwise null. */
function formatPickerDate(iso: string): string | null {
  if (!isValidIsoDate(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${MONTHS[m - 1]} ${d}, ${y}`;
}

/** The picker works in device-local time; keep the calendar day intact both ways. */
function isoToLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function localDateToIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * ISO date input with −1d / Today / +1d shortcuts: the browser's date picker on
 * web; on Android a field that opens the native date picker. Other native
 * platforms (not shipped) fall back to a YYYY-MM-DD text field. It never gets
 * narrower than a full date needs, so rows of date fields should wrap.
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
        <>
          {createElement('input', {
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
          })}
          {!disabled ? <QuickShortcuts accessibilityLabel={accessibilityLabel} onChange={onChange} today={today} value={value} /> : null}
        </>
      ) : Platform.OS === 'android' ? (
        <>
          <Pressable
            accessibilityLabel={`${accessibilityLabel}: ${formatPickerDate(value) ?? 'not set'}. Change date`}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() =>
              DateTimePickerAndroid.open({
                value: isoToLocalDate(isValidIsoDate(value) ? value : today),
                mode: 'date',
                onChange: (event, date) => {
                  if (event.type === 'set' && date) onChange(localDateToIso(date));
                },
              })
            }
            style={[styles.input, styles.pickerField, disabled && styles.inputDisabled]}
          >
            <Text style={[styles.pickerText, !isValidIsoDate(value) && styles.pickerPlaceholder]}>
              {formatPickerDate(value) ?? 'Pick a date'}
            </Text>
            <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.pickerIcon}>
              ▾
            </Text>
          </Pressable>
          {!disabled ? <QuickShortcuts accessibilityLabel={accessibilityLabel} onChange={onChange} today={today} value={value} /> : null}
        </>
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
          {!disabled ? <QuickShortcuts accessibilityLabel={accessibilityLabel} onChange={onChange} today={today} value={value} /> : null}
        </>
      )}
    </View>
  );
}

function QuickShortcuts({
  accessibilityLabel,
  value,
  today,
  onChange,
}: {
  accessibilityLabel: string;
  value: string;
  today: string;
  onChange: (next: string) => void;
}) {
  return (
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
  );
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
    // Room for "12/19/2026" plus the browser's calendar icon, and the shortcut chips.
    minWidth: 170,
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
  pickerField: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  pickerText: {
    flexShrink: 1,
    fontFamily: fonts.body.regular,
    fontSize: 14,
    color: colors.mutedPlum,
  },
  pickerPlaceholder: {
    color: colors.plumSoft,
  },
  pickerIcon: {
    fontSize: 12,
    color: colors.berry,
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
