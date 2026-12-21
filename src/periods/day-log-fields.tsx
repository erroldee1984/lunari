import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatShortDayTitle } from '@/calendar/month';
import { computePeriodLengthDays, shiftIsoDate } from '@/periods/dates';
import { FLOW_LABELS, PERIOD_SYMPTOMS, type PeriodFlow, type PeriodSymptom } from '@/periods/types';
import { colors, fonts, radius } from '@/theme/tokens';

const FLOW_OPTIONS = ['light', 'medium', 'heavy'] as const;
const DAYS_PER_BATCH = 10;

export function DayLogFields({
  startDate,
  lastFlowDate,
  flows,
  symptoms,
  note,
  disabled,
  onToggleFlow,
  onToggleSymptom,
  onNoteChange,
}: {
  startDate: string;
  lastFlowDate: string;
  flows: Partial<Record<string, PeriodFlow>>;
  symptoms: readonly PeriodSymptom[];
  note: string;
  disabled: boolean;
  onToggleFlow: (date: string, flow: PeriodFlow) => void;
  onToggleSymptom: (tag: PeriodSymptom) => void;
  onNoteChange: (note: string) => void;
}) {
  const [visibleDays, setVisibleDays] = useState(DAYS_PER_BATCH);
  const dayCount = computePeriodLengthDays(startDate, lastFlowDate) ?? 0;
  const shown = Math.min(visibleDays, dayCount);

  return (
    <>
      {shown > 0 ? (
        <View style={styles.field}>
          <Text style={styles.label}>Flow each day</Text>
          {Array.from({ length: shown }, (_, index) => {
            const date = shiftIsoDate(startDate, index);
            const label = formatShortDayTitle(date);
            return (
              <View key={date} style={styles.flowRow}>
                <Text style={styles.date}>{label}</Text>
                <View style={styles.segments}>
                  {FLOW_OPTIONS.map((flow) => {
                    const selected = flows[date] === flow;
                    return (
                      <Pressable
                        key={flow}
                        accessibilityRole="button"
                        accessibilityLabel={`${FLOW_LABELS[flow]} flow on ${label}`}
                        accessibilityState={{ selected }}
                        aria-pressed={selected}
                        disabled={disabled}
                        onPress={() => onToggleFlow(date, flow)}
                        style={[styles.segment, selected && styles.segmentSelected]}
                      >
                        <Text style={[styles.optionText, selected && styles.selectedFlowText]}>
                          {FLOW_LABELS[flow]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
          {shown < dayCount ? (
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => setVisibleDays(shown + DAYS_PER_BATCH)}
              style={styles.more}
            >
              <Text style={[styles.optionText, styles.selectedFlowText]}>Show more days</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>Period symptoms</Text>
        <SymptomChips symptoms={symptoms} onToggle={onToggleSymptom} disabled={disabled} />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Note (optional)</Text>
        <TextInput
          accessibilityLabel="Note (optional)"
          editable={!disabled}
          maxLength={1000}
          multiline
          onChangeText={onNoteChange}
          placeholder="e.g. stressful month, travelled"
          placeholderTextColor={colors.plumSoft}
          style={[styles.note, Platform.OS === 'android' && styles.noteAndroid]}
          value={note}
        />
        <Text style={styles.hint}>Visible to everyone in the household, like the dates.</Text>
      </View>
    </>
  );
}

export function SymptomChips({ symptoms, onToggle, disabled }: {
  symptoms: readonly PeriodSymptom[];
  onToggle: (tag: PeriodSymptom) => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.chips}>
      {PERIOD_SYMPTOMS.map((tag) => {
        const checked = symptoms.includes(tag);
        return (
          <Pressable
            key={tag}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            aria-checked={checked}
            disabled={disabled}
            onPress={() => onToggle(tag)}
            style={[styles.chip, checked && styles.chipSelected]}
          >
            <Text style={[styles.optionText, checked && styles.selectedChipText]}>{tag}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontFamily: fonts.body.bold, fontSize: 12, color: colors.mutedPlum },
  flowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  date: { width: 76, fontFamily: fonts.body.regular, fontSize: 12, color: colors.mutedPlum },
  segments: {
    flex: 1,
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.blush,
  },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: radius.pill },
  segmentSelected: { backgroundColor: colors.white },
  optionText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.mutedPlum },
  selectedFlowText: { color: colors.berry },
  more: { alignSelf: 'flex-start', paddingVertical: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.dustyRose,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.berry, borderColor: colors.berry },
  selectedChipText: { color: colors.white },
  note: {
    minHeight: 60,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    color: colors.mutedPlum,
    fontFamily: fonts.body.regular,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  // Keep a long note scrollable within the field on a keyboard-sized sheet.
  noteAndroid: { maxHeight: 112 },
  hint: { fontFamily: fonts.body.regular, fontSize: 11, lineHeight: 16, color: colors.plumSoft },
});
