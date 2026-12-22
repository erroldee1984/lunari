import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { BrandSymbol } from '@/components/brand-logo';
import { FormScrollView } from '@/components/form-keyboard';
import { formatHouseholdError } from '@/household/api';
import { FULL_SHARING_NOTICE, isValidInviteCode, normalizeInviteCode } from '@/household/invite';
import { RoleChoice } from '@/household/role-choice';
import type { InvitePreview, MemberRole } from '@/household/types';
import { NotificationSetup } from '@/reminders/notification-setup';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

type Mode = 'create' | 'join';

function getDefaultDisplayName(
  user: { email?: string; user_metadata?: Record<string, unknown> } | null,
): string {
  const fullName = user?.user_metadata?.full_name ?? user?.user_metadata?.name;
  if (typeof fullName === 'string' && fullName.trim().length > 0) {
    return fullName.trim();
  }
  if (user?.email) {
    return user.email.split('@')[0] ?? '';
  }
  return '';
}

export default function OnboardingScreen() {
  const { user, pendingInviteCode, createHousehold, previewInvite, joinHousehold, signOut, error: authError } = useAuth();

  const [mode, setMode] = useState<Mode>(pendingInviteCode ? 'join' : 'create');
  const [householdName, setHouseholdName] = useState('');
  const [displayName, setDisplayName] = useState(() => getDefaultDisplayName(user));
  const [inviteInput, setInviteInput] = useState(pendingInviteCode ?? '');
  const [syncedPendingCode, setSyncedPendingCode] = useState<string | null>(pendingInviteCode);
  const [previewState, setPreviewState] = useState<{
    code: string;
    preview: InvitePreview | null;
    error: string | null;
  } | null>(null);
  const [role, setRole] = useState<MemberRole | null>(null);
  const [sharingAccepted, setSharingAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (pendingInviteCode && pendingInviteCode !== syncedPendingCode) {
    setSyncedPendingCode(pendingInviteCode);
    setMode('join');
    setInviteInput(pendingInviteCode);
  }

  const normalizedCode = normalizeInviteCode(inviteInput);
  const validCode = isValidInviteCode(normalizedCode);
  const activePreview =
    mode === 'join' && validCode && previewState?.code === normalizedCode ? previewState : null;
  const invitePreview = activePreview?.preview ?? null;
  const checkingInvite = mode === 'join' && validCode && activePreview === null;
  const canJoin = sharingAccepted && role !== null;
  const displayError = error ?? activePreview?.error ?? authError;

  useEffect(() => {
    if (mode !== 'join' || !validCode) return;

    let active = true;
    previewInvite(normalizedCode)
      .then((preview) => {
        if (active) setPreviewState({ code: normalizedCode, preview, error: null });
      })
      .catch((err) => {
        if (active) setPreviewState({ code: normalizedCode, preview: null, error: formatHouseholdError(err) });
      });

    return () => {
      active = false;
    };
  }, [mode, normalizedCode, validCode, previewInvite]);

  const handleCreate = async () => {
    if (!householdName.trim()) {
      setError('Please enter a household name.');
      return;
    }
    if (!displayName.trim()) {
      setError('Please enter your name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createHousehold({ householdName: householdName.trim(), displayName: displayName.trim() });
    } catch (err) {
      setError(formatHouseholdError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async () => {
    if (!validCode) {
      setError('Enter a 6-character invite code or paste an invite link.');
      return;
    }
    if (!displayName.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!role) {
      setError('Please choose how you’ll use Lunari.');
      return;
    }
    if (!sharingAccepted) {
      setError('Please confirm that you understand household sharing before joining.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await joinHousehold({ inviteCode: normalizedCode, displayName: displayName.trim(), role });
    } catch (err) {
      setError(formatHouseholdError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormScrollView contentContainerStyle={styles.container} style={styles.root}>
      <View style={styles.card}>
        <BrandSymbol size={48} />
        <Text accessibilityRole="header" style={styles.title}>
          Set up your household
        </Text>
        <Text style={styles.subtitle}>
          Create a new household for your family, or join an existing one with a 6-character invite code.
        </Text>

        <View style={styles.modeRow}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'create' }}
            onPress={() => {
              setMode('create');
              setError(null);
            }}
            style={[styles.modeTab, mode === 'create' && styles.modeTabActive]}
          >
            <Text style={[styles.modeTabText, mode === 'create' && styles.modeTabTextActive]}>
              Create household
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'join' }}
            onPress={() => {
              setMode('join');
              setError(null);
            }}
            style={[styles.modeTab, mode === 'join' && styles.modeTabActive]}
          >
            <Text style={[styles.modeTabText, mode === 'join' && styles.modeTabTextActive]}>
              Join with code
            </Text>
          </Pressable>
        </View>

        <NotificationSetup />

        {mode === 'create' ? (
          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Household name</Text>
              <TextInput
                accessibilityLabel="Household name"
                autoCapitalize="words"
                onChangeText={setHouseholdName}
                placeholder="e.g. Dee Family"
                placeholderTextColor={colors.plumSoft}
                style={styles.input}
                value={householdName}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Your name</Text>
              <TextInput
                accessibilityLabel="Your name"
                autoCapitalize="words"
                onChangeText={setDisplayName}
                placeholder="How your family sees you"
                placeholderTextColor={colors.plumSoft}
                style={styles.input}
                value={displayName}
              />
            </View>

            {displayError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {displayError}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create household"
              disabled={submitting}
              onPress={handleCreate}
              style={({ pressed }) => [styles.primaryButton, (pressed || submitting) && styles.pressed]}
            >
              {submitting ? (
                <ActivityIndicator color={colors.white} size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>Create household</Text>
              )}
            </Pressable>
          </View>
        ) : (
          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Invite code or link</Text>
              <TextInput
                accessibilityLabel="Invite code or link"
                autoCapitalize="characters"
                autoCorrect={false}
                onChangeText={(text) => {
                  setInviteInput(text);
                  setError(null);
                }}
                placeholder="e.g. K7M2XP"
                placeholderTextColor={colors.plumSoft}
                style={styles.input}
                value={inviteInput}
              />
              {checkingInvite ? (
                <Text style={styles.helperText}>Checking invite code…</Text>
              ) : invitePreview ? (
                <View style={styles.previewPill}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.berry} />
                  <Text style={styles.previewText}>
                    Joining {invitePreview.name} ({invitePreview.member_count}{' '}
                    {invitePreview.member_count === 1 ? 'member' : 'members'})
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Your name</Text>
              <TextInput
                accessibilityLabel="Your name"
                autoCapitalize="words"
                onChangeText={setDisplayName}
                placeholder="How your family sees you"
                placeholderTextColor={colors.plumSoft}
                style={styles.input}
                value={displayName}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>How will you use Lunari?</Text>
              <RoleChoice
                disabled={submitting}
                onChange={(next) => {
                  setRole(next);
                  setError(null);
                }}
                value={role}
              />
              <Text style={styles.helperText}>A Member can change this later in Settings.</Text>
            </View>

            <View style={styles.sharingBox}>
              <View style={styles.sharingHeader}>
                <Ionicons name="information-circle-outline" size={18} color={colors.berry} />
                <Text style={styles.sharingTitle}>Before you join</Text>
              </View>
              <Text style={styles.sharingBody}>{FULL_SHARING_NOTICE}</Text>

              <Pressable
                accessibilityLabel="I understand everything in this household is shared"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: sharingAccepted }}
                onPress={() => {
                  setSharingAccepted((prev) => !prev);
                  setError(null);
                }}
                style={styles.checkboxRow}
              >
                <Ionicons
                  name={sharingAccepted ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={colors.berry}
                />
                <Text style={styles.checkboxLabel}>
                  I understand everything in this household is shared
                </Text>
              </Pressable>
            </View>

            {displayError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {displayError}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Join household"
              disabled={submitting || !canJoin}
              onPress={handleJoin}
              style={({ pressed }) => [
                styles.primaryButton,
                (!canJoin || submitting) && styles.primaryButtonDisabled,
                pressed && styles.pressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={colors.white} size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>Join household</Text>
              )}
            </Pressable>
          </View>
        )}

        <Pressable accessibilityRole="button" onPress={signOut} style={styles.signOutLink}>
          <Text style={styles.signOutText}>
            Signed in as {user?.email ?? 'Google account'} · Sign out
          </Text>
        </Pressable>
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.warmIvory },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.display.extraBold,
    fontSize: 24,
    color: colors.berry,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.plumSoft,
    textAlign: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    padding: 4,
    width: '100%',
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabActive: { backgroundColor: colors.white },
  modeTabText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.plumSoft,
    textAlign: 'center',
  },
  modeTabTextActive: { color: colors.berry },
  form: { width: '100%', gap: spacing.md },
  field: { gap: 6 },
  label: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontFamily: fonts.body.regular,
    fontSize: 15,
    color: colors.mutedPlum,
    backgroundColor: colors.warmIvory,
  },
  helperText: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
  },
  previewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  previewText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.berry,
  },
  sharingBox: {
    backgroundColor: colors.blush,
    borderColor: colors.dustyRose,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sharingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sharingTitle: {
    fontFamily: fonts.display.bold,
    fontSize: 14,
    color: colors.mutedPlum,
  },
  sharingBody: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedPlum,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: 4,
  },
  checkboxLabel: {
    flex: 1,
    fontFamily: fonts.body.semiBold,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.error,
  },
  primaryButton: {
    width: '100%',
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonDisabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  primaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 15,
    color: colors.white,
  },
  signOutLink: { paddingTop: spacing.xs },
  signOutText: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
    textDecorationLine: 'underline',
  },
});
