import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { BrandSwitch } from '@/components/brand-switch';
import { DateField } from '@/components/date-field';
import { DestructiveConfirmation } from '@/components/destructive-confirmation';
import { closeModalPanel, ModalPanel } from '@/components/modal-panel';
import { ViewOnlyPanel } from '@/components/view-only-panel';
import { isPlanner, trackedMembers } from '@/household/roles';
import { formatPeriodError } from '@/periods/api';
import { formatShortDate, getTodayIsoDate, isValidIsoDate, validatePeriodForm } from '@/periods/dates';
import { DayLogFields } from '@/periods/day-log-fields';
import { usePeriods } from '@/periods/periods-context';
import type { PeriodFlow, PeriodInput } from '@/periods/types';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function LogScreen() {
  const { periodId, memberId, startDate } = useLocalSearchParams<{
    periodId?: string;
    memberId?: string;
    startDate?: string;
  }>();
  const { member } = useAuth();
  const { periods, loading, error, refreshPeriods } = usePeriods();
  const [submitting, setSubmitting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const normalizedPeriodId =
    typeof periodId === 'string' && periodId.trim().length > 0 ? periodId.trim() : undefined;
  const normalizedMemberId =
    typeof memberId === 'string' && memberId.trim().length > 0 ? memberId.trim() : undefined;
  const normalizedStartDate =
    typeof startDate === 'string' && isValidIsoDate(startDate) ? startDate : undefined;
  const existingPeriod = normalizedPeriodId
    ? periods.find((p) => p.id === normalizedPeriodId) ?? null
    : null;
  const waitingForPeriod = Boolean(normalizedPeriodId) && !existingPeriod && loading;
  const missingPeriod = Boolean(normalizedPeriodId) && !existingPeriod && !loading;

  const handleDismiss = () => {
    if (!submitting) {
      closeModalPanel();
    }
  };

  if (isPlanner(member)) return <ViewOnlyPanel name="log" />;

  return (
    <ModalPanel name="log" onDismiss={handleDismiss} dismissDisabled={submitting}>
        {waitingForPeriod ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={colors.berry} size="small" />
          </View>
        ) : missingPeriod ? (
          <MissingPeriodView
            error={error}
            onClose={handleDismiss}
            onRetry={() => {
              void refreshPeriods();
            }}
          />
        ) : (
          <LogPeriodForm
            key={existingPeriod?.id ?? `new-${normalizedMemberId ?? ''}-${normalizedStartDate ?? ''}`}
            existingPeriod={existingPeriod}
            initialMemberId={normalizedMemberId}
            initialStartDate={normalizedStartDate}
            onDismiss={handleDismiss}
            onDeleted={() => { if (mountedRef.current) closeModalPanel(); }}
            onSubmittingChange={setSubmitting}
            submitting={submitting}
          />
        )}
    </ModalPanel>
  );
}

function MissingPeriodView({
  error,
  onRetry,
  onClose,
}: {
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {error ? 'Could not load period' : 'Period not found'}
        </Text>
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          onPress={onClose}
          style={styles.closeIcon}
        >
          <Ionicons name="close" size={20} color={colors.mutedPlum} />
        </Pressable>
      </View>
      <View style={styles.body}>
        <Text style={error ? styles.errorText : styles.hint}>
          {error ?? 'This period may have been deleted or is no longer available.'}
        </Text>
        <View style={styles.actions}>
          {error ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Try again"
              onPress={onRetry}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={({ pressed }) => [
              error ? styles.secondaryButton : styles.primaryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={error ? styles.secondaryButtonText : styles.primaryButtonText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}

function LogPeriodForm({
  existingPeriod,
  initialMemberId,
  initialStartDate,
  submitting,
  onSubmittingChange,
  onDismiss,
  onDeleted,
}: {
  existingPeriod: ReturnType<typeof usePeriods>['periods'][number] | null;
  initialMemberId?: string;
  initialStartDate?: string;
  submitting: boolean;
  onSubmittingChange: (next: boolean) => void;
  onDismiss: () => void;
  onDeleted: () => void;
}) {
  const { member, members: people } = useAuth();
  const members = trackedMembers(people);
  const { createPeriod, updatePeriod, deletePeriod } = usePeriods();
  const isEditing = existingPeriod !== null;
  const today = getTodayIsoDate();

  const defaultMemberId =
    existingPeriod?.member_id ??
    (initialMemberId && members.some((m) => m.id === initialMemberId) ? initialMemberId : null) ??
    member?.id ??
    members[0]?.id ??
    '';

  const [selectedMemberId, setSelectedMemberId] = useState(defaultMemberId);
  const [startDate, setStartDate] = useState(existingPeriod?.start_date ?? initialStartDate ?? today);
  const [stillGoing, setStillGoing] = useState(existingPeriod ? existingPeriod.end_date === null : true);
  const [endDate, setEndDate] = useState(
    existingPeriod?.end_date ?? (initialStartDate && initialStartDate > today ? initialStartDate : today),
  );
  const [initialDetails] = useState(() => {
    const savedDays = existingPeriod?.period_days ?? [];
    const flows: Partial<Record<string, PeriodFlow>> = Object.fromEntries(
      savedDays.map(({ date, flow }) => [date, flow]),
    );
    return {
      flows,
      symptoms: existingPeriod?.period_symptoms?.map(({ tag }) => tag) ?? [],
      note: existingPeriod?.note?.trim() ?? '',
    };
  });
  const [flows, setFlows] = useState(initialDetails.flows);
  const [symptoms, setSymptoms] = useState(initialDetails.symptoms);
  const [note, setNote] = useState(initialDetails.note);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deletingRef = useRef(false);

  useEffect(() => () => onSubmittingChange(false), [onSubmittingChange]);

  const selectedMember = members.find((m) => m.id === selectedMemberId);
  const loggingForOther =
    selectedMember != null && member != null && selectedMember.id !== member.id;
  const lastRecordedFlowDate = Object.keys(initialDetails.flows).sort().at(-1) ?? today;
  const lastFlowDate = stillGoing
    ? (lastRecordedFlowDate > today ? lastRecordedFlowDate : today)
    : endDate.trim();

  const handleToggleStillGoing = (next: boolean) => {
    setStillGoing(next);
    setError(null);
    if (!next && (!endDate || endDate < startDate)) {
      setEndDate(today >= startDate ? today : startDate);
    }
  };

  const handleSave = async () => {
    if (submitting) return;
    const validated = validatePeriodForm({
      memberId: selectedMemberId,
      startDate,
      endDate,
      stillGoing,
    });

    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    onSubmittingChange(true);
    setError(null);
    try {
      const { startDate: savedStart, endDate: savedEnd } = validated.value;
      const datesInRange = Object.keys(flows).sort().filter((date) =>
        date >= savedStart && (savedEnd === null || date <= savedEnd),
      );
      const details: NonNullable<PeriodInput['details']> = {};
      if (datesInRange.some((date) => flows[date] !== initialDetails.flows[date])) {
        details.flows = datesInRange.flatMap((date) => {
          const flow = flows[date];
          return flow ? [{ date, flow }] : [];
        });
      }
      if (
        symptoms.length !== initialDetails.symptoms.length ||
        symptoms.some((tag) => !initialDetails.symptoms.includes(tag))
      ) {
        details.symptoms = symptoms;
      }
      const trimmedNote = note.trim();
      if (trimmedNote !== initialDetails.note) details.note = trimmedNote;
      const input = Object.keys(details).length
        ? { ...validated.value, details }
        : validated.value;
      if (isEditing && existingPeriod) {
        await updatePeriod(existingPeriod.id, input);
      } else {
        await createPeriod(input);
      }
      closeModalPanel();
    } catch (err) {
      setError(formatPeriodError(err));
    } finally {
      onSubmittingChange(false);
    }
  };

  const savedMember = existingPeriod && members.find((item) => item.id === existingPeriod.member_id);
  if (confirmingDelete && existingPeriod && savedMember) {
    return (
      <DestructiveConfirmation
        title={`Delete ${savedMember.display_name}’s period starting ${formatShortDate(existingPeriod.start_date, false)}?`}
        detail="This deletes the period and all its day logs."
        action="Delete period"
        busy={submitting}
        error={deleteError}
        onCancel={() => { setConfirmingDelete(false); setDeleteError(null); }}
        onConfirm={() => {
          if (deletingRef.current) return;
          deletingRef.current = true;
          onSubmittingChange(true);
          setDeleteError(null);
          void deletePeriod(existingPeriod.id)
            .then(onDeleted)
            .catch((err) => setDeleteError(formatPeriodError(err)))
            .finally(() => { deletingRef.current = false; onSubmittingChange(false); });
        }}
      />
    );
  }

  return (
    <>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {isEditing ? 'Edit period' : 'Log a period'}
        </Text>
        {savedMember ? (
          <Pressable
            accessibilityLabel="Delete period"
            accessibilityRole="button"
            disabled={submitting}
            hitSlop={8}
            onPress={() => setConfirmingDelete(true)}
            style={({ pressed }) => [styles.deleteButton, (pressed || submitting) && styles.pressed]}
          >
            <Ionicons name="trash-outline" size={14} color={colors.error} />
            <Text style={styles.deleteText}>Delete</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          disabled={submitting}
          onPress={onDismiss}
          style={styles.closeIcon}
        >
          <Ionicons name="close" size={20} color={colors.mutedPlum} />
        </Pressable>
      </View>

      <ScrollView testID="log-fields" contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={styles.label}>For</Text>
          <View style={styles.memberRow}>
            {members.map((item) => {
              const selected = item.id === selectedMemberId;
              const dotColor = getMemberColorHex(item.color);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  onPress={() => {
                    setSelectedMemberId(item.id);
                    setError(null);
                  }}
                  style={[styles.memberChip, selected && styles.memberChipSelected]}
                >
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: dotColor },
                      selected && styles.dotSelected,
                    ]}
                  />
                  <Text style={[styles.memberChipText, selected && styles.memberChipTextSelected]}>
                    {item.display_name}
                    {item.id === member?.id ? ' (You)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>
            Any Member can log for anyone.
            {loggingForOther
              ? ` ${selectedMember.display_name} will see it was logged by ${member.display_name}.`
              : ''}
          </Text>
        </View>

        <View style={styles.dateRow}>
          <DateField
            accessibilityLabel="Start date"
            label="Started"
            onChange={(next) => {
              setStartDate(next);
              setError(null);
            }}
            today={today}
            value={startDate}
          />
          <DateField
            accessibilityLabel="End date"
            disabled={stillGoing}
            label="Ended"
            onChange={(next) => {
              setEndDate(next);
              setError(null);
            }}
            today={today}
            value={endDate}
          />
        </View>

        <View style={styles.switchRow}>
          <BrandSwitch
            accessibilityLabel="Still going"
            onValueChange={handleToggleStillGoing}
            value={stillGoing}
          />
          <Text style={styles.switchLabel}>
            Still going (end date filled in later)
          </Text>
        </View>

        <DayLogFields
          key={startDate.trim()}
          startDate={startDate.trim()}
          lastFlowDate={lastFlowDate}
          flows={flows}
          symptoms={symptoms}
          note={note}
          disabled={submitting}
          onToggleFlow={(date, flow) => setFlows((current) => ({
            ...current,
            [date]: current[date] === flow ? undefined : flow,
          }))}
          onToggleSymptom={(tag) => setSymptoms((current) => current.includes(tag)
            ? current.filter((item) => item !== tag)
            : [...current, tag])}
          onNoteChange={setNote}
        />
      </ScrollView>

      <View style={styles.footer}>
        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isEditing ? 'Save changes' : 'Save period'}
            disabled={submitting}
            onPress={() => {
              void handleSave();
            }}
            style={({ pressed }) => [styles.primaryButton, (pressed || submitting) && styles.pressed]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {isEditing ? 'Save changes' : 'Save'}
              </Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            disabled={submitting}
            onPress={onDismiss}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  loadingState: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontFamily: fonts.display.extraBold,
    fontSize: 19,
    color: colors.mutedPlum,
  },
  closeIcon: {
    padding: 4,
  },
  body: {
    gap: 12,
    paddingBottom: spacing.xs,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.error,
    backgroundColor: colors.white,
  },
  deleteText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.error },
  // Stays below the scrolling fields, so Save is always in view.
  footer: {
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: fonts.body.bold,
    fontSize: 12,
    color: colors.mutedPlum,
  },
  hint: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
  },
  memberRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.dustyRose,
    backgroundColor: colors.white,
  },
  memberChipSelected: {
    borderColor: colors.berry,
    backgroundColor: colors.berry,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  dotSelected: {
    borderWidth: 1.5,
    borderColor: colors.white,
    width: 10,
    height: 10,
  },
  memberChipText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.mutedPlum,
  },
  memberChipTextSelected: {
    color: colors.white,
  },
  dateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  switchLabel: {
    flex: 1,
    fontFamily: fonts.body.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedPlum,
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.error,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.white,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.berry,
  },
  pressed: { opacity: 0.8 },
});
