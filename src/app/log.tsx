import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { getTodayIsoDate, shiftIsoDate, validatePeriodForm } from '@/periods/dates';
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
  const { periodId } = useLocalSearchParams<{ periodId?: string }>();
  const { periods, loading, error, refreshPeriods } = usePeriods();
  const desktop = useShellLayout() === 'desktop';
  const insets = useSafeAreaInsets();
  const [submitting, setSubmitting] = useState(false);

  const normalizedPeriodId =
    typeof periodId === 'string' && periodId.trim().length > 0 ? periodId.trim() : undefined;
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
            key={existingPeriod?.id ?? 'new'}
            existingPeriod={existingPeriod}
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
          <Ionicons name="close" size={22} color={colors.mutedPlum} />
        </Pressable>
      </View>
      <View style={styles.body}>
        <Text style={error ? styles.errorText : styles.helperText}>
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
  value,
  today,
  onChange,
}: {
  label: string;
  value: string;
  today: string;
  onChange: (next: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.plumSoft}
        style={styles.input}
        value={value}
      />
      <View style={styles.quickRow}>
        <Pressable
          accessibilityLabel={`${label}: −1 day`}
          accessibilityRole="button"
          onPress={() => onChange(shiftIsoDate(value, -1))}
          style={styles.quickChip}
        >
          <Text style={styles.quickChipText}>−1 day</Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`${label}: Today`}
          accessibilityRole="button"
          onPress={() => onChange(today)}
          style={styles.quickChip}
        >
          <Text style={styles.quickChipText}>Today</Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`${label}: +1 day`}
          accessibilityRole="button"
          onPress={() => onChange(shiftIsoDate(value, 1))}
          style={styles.quickChip}
        >
          <Text style={styles.quickChipText}>+1 day</Text>
        </Pressable>
      </View>
    </View>
  );
}

function LogPeriodForm({
  existingPeriod,
  submitting,
  onSubmittingChange,
  onDismiss,
}: {
  existingPeriod: ReturnType<typeof usePeriods>['periods'][number] | null;
  submitting: boolean;
  onSubmittingChange: (next: boolean) => void;
  onDismiss: () => void;
}) {
  const { member, members } = useAuth();
  const { createPeriod, updatePeriod } = usePeriods();
  const isEditing = existingPeriod !== null;
  const today = getTodayIsoDate();

  const defaultMemberId = existingPeriod?.member_id ?? member?.id ?? members[0]?.id ?? '';

  const [selectedMemberId, setSelectedMemberId] = useState(defaultMemberId);
  const [startDate, setStartDate] = useState(existingPeriod?.start_date ?? today);
  const [stillGoing, setStillGoing] = useState(existingPeriod ? existingPeriod.end_date === null : true);
  const [endDate, setEndDate] = useState(existingPeriod?.end_date ?? today);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => onSubmittingChange(false), [onSubmittingChange]);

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
            <Ionicons name="close" size={22} color={colors.mutedPlum} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={styles.label}>Who is this for?</Text>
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
                    <View style={[styles.dot, { backgroundColor: dotColor }]} />
                    <Text style={[styles.memberChipText, selected && styles.memberChipTextSelected]}>
                      {item.display_name}
                      {item.id === member?.id ? ' (You)' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <DateField
            label="Start date"
            onChange={(next) => {
              setStartDate(next);
              setError(null);
            }}
            today={today}
            value={startDate}
          />

          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.label}>Still going</Text>
              <Text style={styles.helperText}>
                Leave the end date open and fill it in once the period finishes.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Still going"
              onValueChange={handleToggleStillGoing}
              thumbColor={colors.white}
              trackColor={{ false: colors.line, true: colors.berry }}
              value={stillGoing}
            />
          </View>

          {!stillGoing ? (
            <DateField
              label="End date"
              onChange={(next) => {
                setEndDate(next);
                setError(null);
              }}
              today={today}
              value={endDate}
            />
          ) : null}

          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              disabled={submitting}
              onPress={onDismiss}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </Pressable>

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
                  {isEditing ? 'Save changes' : 'Save period'}
                </Text>
              )}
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
    backgroundColor: 'rgba(112, 82, 96, 0.36)',
  },
  surface: {
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    maxHeight: '90%',
  },
  dialogSurface: {
    width: '100%',
    maxWidth: 480,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  sheetSurface: {
    width: '100%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderBottomWidth: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
    marginBottom: spacing.sm,
  },
  loadingState: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  title: {
    fontFamily: fonts.display.extraBold,
    fontSize: 22,
    color: colors.berry,
  },
  closeIcon: {
    padding: 4,
  },
  body: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  helperText: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.plumSoft,
  },
  memberRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.warmIvory,
  },
  memberChipSelected: {
    borderColor: colors.berry,
    backgroundColor: colors.blush,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
  memberChipText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  memberChipTextSelected: {
    fontFamily: fonts.body.semiBold,
    color: colors.berry,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontFamily: fonts.body.regular,
    fontSize: 15,
    color: colors.mutedPlum,
    backgroundColor: colors.warmIvory,
  },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.blush,
  },
  quickChipText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: '#B4234F',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 14,
    color: colors.white,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 14,
    color: colors.berry,
  },
  pressed: { opacity: 0.8 },
});
