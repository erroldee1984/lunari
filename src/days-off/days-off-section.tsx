import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { formatShortDayTitle } from '@/calendar/month';
import { DateField } from '@/components/date-field';
import { useDaysOff } from '@/days-off/days-off-context';
import type { Holiday } from '@/days-off/types';
import { getTodayIsoDate, isValidIsoDate } from '@/periods/dates';
import { colors, fonts, radius } from '@/theme/tokens';

const COUNTRY_NAMES: Record<string, string> = { PH: 'Philippines' };
const LABEL_MAX = 60;

function importedYears(holidays: readonly Holiday[]): string {
  const years = [...new Set(holidays.map((h) => h.date.slice(0, 4)))].sort();
  if (years.length === 0) return 'not imported yet';
  return years.length === 1 ? years[0] : `${years[0]}–${years[years.length - 1]}`;
}

/** Settings › Days off: holiday country, manual holiday refresh, and custom days off. */
export function DaysOffSection() {
  const { members } = useAuth();
  const { country, holidays, customDaysOff, error, refreshHolidays, addCustomDayOff, removeCustomDayOff } =
    useDaysOff();
  const today = getTodayIsoDate();

  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [draftDate, setDraftDate] = useState(today);
  const [draftLabel, setDraftLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const membersById = new Map(members.map((m) => [m.id, m.display_name]));
  const countryLabel = country ? (COUNTRY_NAMES[country] ?? country) : 'Philippines';

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setMessage(null);
    try {
      const { imported } = await refreshHolidays();
      setMessage({ text: `Imported ${imported} public holidays.`, isError: false });
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), isError: true });
    } finally {
      setRefreshing(false);
    }
  };

  const openForm = () => {
    setAdding(true);
    setDraftDate(today);
    setDraftLabel('');
    setMessage(null);
  };

  const handleSave = async () => {
    if (saving) return;
    const label = draftLabel.trim();
    if (!label) {
      setMessage({ text: 'Add a short label, like "School break".', isError: true });
      return;
    }
    if (!isValidIsoDate(draftDate)) {
      setMessage({ text: 'Enter a valid date (YYYY-MM-DD).', isError: true });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await addCustomDayOff({ date: draftDate, label });
      setAdding(false);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), isError: true });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (removingId) return;
    setRemovingId(id);
    setMessage(null);
    try {
      await removeCustomDayOff(id);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), isError: true });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <View testID="settings-days-off" style={styles.section}>
      <Text style={styles.sectionTitle}>Days off</Text>
      <View style={styles.card}>
        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}

        <View style={styles.setRow}>
          <View style={styles.rowFlex}>
            <Text style={styles.rowLabel}>Public holidays</Text>
            <Text style={styles.rowSub}>
              {countryLabel} · {importedYears(holidays)}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Refresh public holidays"
            accessibilityRole="button"
            disabled={refreshing}
            onPress={handleRefresh}
            style={({ pressed }) => [styles.softButton, pressed && styles.pressed]}
          >
            <Text style={styles.softButtonText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
          </Pressable>
        </View>

        {customDaysOff.map((day) => {
          const title = formatShortDayTitle(day.date);
          const addedBy = day.added_by_member_id ? membersById.get(day.added_by_member_id) : undefined;
          return (
            <View key={day.id} style={styles.setRow}>
              <Text style={styles.rowLabel}>{title}</Text>
              <View style={styles.dayRight}>
                <View style={styles.dayText}>
                  <Text style={styles.dayLabel}>{day.label}</Text>
                  {addedBy ? <Text style={styles.rowSub}>added by {addedBy}</Text> : null}
                </View>
                <Pressable
                  accessibilityLabel={`Remove day off ${day.label} on ${title}`}
                  accessibilityRole="button"
                  disabled={removingId !== null}
                  onPress={() => {
                    void handleRemove(day.id);
                  }}
                  style={({ pressed }) => [styles.iconChip, pressed && styles.pressed]}
                >
                  <Ionicons name="close" size={14} color={colors.berry} />
                </Pressable>
              </View>
            </View>
          );
        })}

        {adding ? (
          <View style={styles.form}>
            <DateField
              accessibilityLabel="Day off date"
              label="Date"
              onChange={setDraftDate}
              today={today}
              value={draftDate}
            />
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Label</Text>
              <TextInput
                accessibilityLabel="Day off label"
                maxLength={LABEL_MAX}
                onChangeText={setDraftLabel}
                placeholder="School break, leave day"
                placeholderTextColor={colors.plumSoft}
                style={styles.input}
                value={draftLabel}
              />
            </View>
            <View style={styles.formActions}>
              <Pressable
                accessibilityLabel="Save day off"
                accessibilityRole="button"
                disabled={saving}
                onPress={handleSave}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.primaryButtonText}>{saving ? 'Saving…' : 'Save'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => {
                  setAdding(false);
                  setMessage(null);
                }}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.addRow}>
            <Pressable
              accessibilityRole="button"
              onPress={openForm}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>+ Add a day off</Text>
            </Pressable>
          </View>
        )}

        {message ? (
          <Text
            accessibilityRole={message.isError ? 'alert' : undefined}
            style={message.isError ? styles.errorText : styles.feedbackText}
          >
            {message.text}
          </Text>
        ) : null}

        <Text style={styles.hint}>
          Weekends, public holidays and these days off count as free days when nobody has a period or buffer day.
          Special non-working days proclaimed late can be added here.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: {
    fontFamily: fonts.display.extraBold,
    fontSize: 16,
    color: colors.mutedPlum,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 6,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowFlex: { flex: 1 },
  rowLabel: { fontFamily: fonts.body.regular, fontSize: 13, color: colors.mutedPlum },
  rowSub: { fontFamily: fonts.body.regular, fontSize: 11, color: colors.plumSoft, marginTop: 2 },
  dayRight: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  dayText: { alignItems: 'flex-end', flexShrink: 1 },
  dayLabel: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.mutedPlum, textAlign: 'right' },
  iconChip: { backgroundColor: colors.blush, borderRadius: radius.pill, padding: 6 },
  softButton: {
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  softButtonText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry },
  addRow: { flexDirection: 'row', paddingTop: 10, paddingBottom: 4 },
  form: { gap: 10, paddingTop: 10 },
  field: { gap: 5 },
  fieldLabel: { fontFamily: fonts.body.bold, fontSize: 12, color: colors.mutedPlum },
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
  formActions: { flexDirection: 'row', gap: 8 },
  primaryButton: {
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 16,
  },
  primaryButtonText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.white },
  secondaryButton: {
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  secondaryButtonText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry },
  pressed: { opacity: 0.78 },
  feedbackText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry, paddingTop: 8 },
  errorText: { fontFamily: fonts.body.regular, fontSize: 13, color: '#B4234F', paddingTop: 8 },
  hint: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
    paddingTop: 8,
    paddingBottom: 6,
  },
});
