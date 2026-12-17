import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { createElement, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-context';
import { formatPeriodError } from '@/periods/api';
import { getTodayIsoDate, isValidIsoDate, shiftIsoDate, validatePeriodForm } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { useShellLayout } from '@/shell/use-shell-layout';
import { getMemberColorHex } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

function closeLogModal() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

export default function LogScreen() {
  const { periodId, memberId, startDate } = useLocalSearchParams<{
    periodId?: string;
    memberId?: string;
    startDate?: string;
  }>();
  const { periods, loading, error, refreshPeriods } = usePeriods();
  const desktop = useShellLayout() === 'desktop';
  const insets = useSafeAreaInsets();
  const [submitting, setSubmitting] = useState(false);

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
      closeLogModal();
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.overlay, desktop ? styles.overlayDesktop : styles.overlayPhone]}
    >
      <Pressable
        accessibilityLabel="Dismiss"
        accessibilityRole="button"
        disabled={submitting}
        onPress={handleDismiss}
        style={styles.backdrop}
      />

      <View
        testID={desktop ? 'log-dialog' : 'log-bottom-sheet'}
        style={[
          styles.surface,
          desktop
            ? styles.dialogSurface
            : [styles.sheetSurface, { paddingBottom: Math.max(insets.bottom, spacing.md) }],
        ]}
      >
        {!desktop ? <View style={styles.handle} /> : null}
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
            onSubmittingChange={setSubmitting}
            submitting={submitting}
          />
        )}
      </View>
    </KeyboardAvoidingView>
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

function DateField({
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
    <View style={styles.dateColumn}>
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

function LogPeriodForm({
  existingPeriod,
  initialMemberId,
  initialStartDate,
  submitting,
  onSubmittingChange,
  onDismiss,
}: {
  existingPeriod: ReturnType<typeof usePeriods>['periods'][number] | null;
  initialMemberId?: string;
  initialStartDate?: string;
  submitting: boolean;
  onSubmittingChange: (next: boolean) => void;
  onDismiss: () => void;
}) {
  const { member, members } = useAuth();
  const { createPeriod, updatePeriod } = usePeriods();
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => onSubmittingChange(false), [onSubmittingChange]);

  const selectedMember = members.find((m) => m.id === selectedMemberId);
  const loggingForOther =
    selectedMember != null && member != null && selectedMember.id !== member.id;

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
      if (isEditing && existingPeriod) {
        await updatePeriod(existingPeriod.id, validated.value);
      } else {
        await createPeriod(validated.value);
      }
      closeLogModal();
    } catch (err) {
      setError(formatPeriodError(err));
    } finally {
      onSubmittingChange(false);
    }
  };

  return (
    <>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {isEditing ? 'Edit period' : 'Log a period'}
        </Text>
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

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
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
            Anyone in the household can log for anyone.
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
          <Switch
            accessibilityLabel="Still going"
            onValueChange={handleToggleStillGoing}
            thumbColor={colors.white}
            trackColor={{ false: colors.line, true: colors.berry }}
            value={stillGoing}
          />
          <Text style={styles.switchLabel}>
            Still going (end date filled in later)
          </Text>
        </View>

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
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    position: 'relative',
  },
  overlayDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  overlayPhone: {
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(112, 82, 96, 0.35)',
  },
  surface: {
    backgroundColor: colors.warmIvory,
    borderColor: colors.line,
    borderWidth: 1,
    maxHeight: '88%',
  },
  dialogSurface: {
    width: '100%',
    maxWidth: 500,
    borderRadius: radius.lg,
    paddingHorizontal: 22,
    paddingVertical: 18,
    shadowColor: colors.mutedPlum,
    shadowOpacity: 0.28,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  sheetSurface: {
    width: '100%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.dustyRose,
    marginBottom: 12,
  },
  loadingState: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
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
    gap: 8,
  },
  dateColumn: {
    flex: 1,
    gap: 5,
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
    color: '#B4234F',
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
